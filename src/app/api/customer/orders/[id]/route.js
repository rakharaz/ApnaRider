import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { expireCustomerOrderApprovals } from '@/lib/approvals';
import { touchStats } from '@/lib/orders';
import { calculateArrivalMinutes, calculateDeliveryEta, calculateDistanceKm } from '@/lib/eta';
import { ACTIVE_STATUSES, MAX_ACTIVE_ORDERS } from '@/lib/orderRules';

// GET /api/customer/orders/12   (CUSTOMER) one of MY orders with timeline, rider location and ETA
export const GET = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: 'Invalid order id' }, { status: 400 });

  const expiry = await expireCustomerOrderApprovals(id, user.id);
  if (expiry.notFound) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (expiry.statusChanged) await touchStats();

  // customerId in the query: a customer can never read somebody else's order
  const order = await prisma.order.findFirst({
    where: { id, customerId: user.id },
    include: {
      items: true,
      logs: { orderBy: { createdAt: 'asc' } },
      approvals: {
        where: { decision: 'PENDING', expiresAt: { gt: new Date() } },
        orderBy: { requestedAt: 'asc' },
        include: { orderItem: { select: { name: true, quantity: true, unit: true } } }
      },
      city: { select: { name: true } },
      address: { select: { fullAddress: true, latitude: true, longitude: true } },
      rider: {
        select: {
          vehicleType: true,
          vehicleNo: true,
          currentLatitude: true,
          currentLongitude: true,
          locationUpdatedAt: true,
          user: { select: { name: true } }
        }
      }
    }
  });
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const { rider, ...rest } = order;
  const now = Date.now();
  const nearbyRiders = order.status === 'PENDING'
    ? await prisma.riderProfile.findMany({
      where: {
        cityId: order.cityId,
        verification: 'APPROVED',
        availability: 'AVAILABLE',
        declines: { none: { orderId: id } },
        ...(order.riderId ? { id: { not: order.riderId } } : {})
      },
      select: {
        id: true,
        vehicleType: true,
        vehicleNo: true,
        rating: true,
        currentLatitude: true,
        currentLongitude: true,
        locationUpdatedAt: true,
        user: { select: { name: true } }
      }
    })
    : [];
  const riderIds = nearbyRiders.map((candidate) => candidate.id);
  const activeCounts = riderIds.length
    ? await prisma.order.groupBy({
      by: ['riderId'],
      where: { riderId: { in: riderIds }, status: { in: ACTIVE_STATUSES } },
      _count: { _all: true }
    })
    : [];
  const activeCountById = new Map(activeCounts.map((count) => [count.riderId, count._count._all]));
  const availableRiders = nearbyRiders
    .filter((candidate) => (activeCountById.get(candidate.id) || 0) < MAX_ACTIVE_ORDERS)
    .map((candidate) => {
      const locationIsFresh = candidate.locationUpdatedAt &&
        now - new Date(candidate.locationUpdatedAt).getTime() <= 2 * 60 * 1000;
      const latitude = locationIsFresh ? candidate.currentLatitude : null;
      const longitude = locationIsFresh ? candidate.currentLongitude : null;
      const distanceKm = calculateDistanceKm(
        latitude,
        longitude,
        order.address?.latitude,
        order.address?.longitude
      );
      return {
        id: candidate.id,
        name: candidate.user.name,
        rating: candidate.rating,
        vehicleType: candidate.vehicleType,
        vehicleNo: candidate.vehicleNo,
        currentLatitude: latitude,
        currentLongitude: longitude,
        locationUpdatedAt: candidate.locationUpdatedAt,
        distanceKm,
        arrivalMinutes: calculateArrivalMinutes(distanceKm)
      };
    })
    .sort((a, b) => (a.distanceKm ?? Number.MAX_VALUE) - (b.distanceKm ?? Number.MAX_VALUE));

  const activeOrder = ACTIVE_STATUSES.includes(order.status);
  const riderLocationIsFresh = rider?.locationUpdatedAt &&
    now - new Date(rider.locationUpdatedAt).getTime() <= 2 * 60 * 1000;
  const customerRider = rider ? {
    name: rider.user.name,
    vehicleType: rider.vehicleType,
    vehicleNo: rider.vehicleNo,
    currentLatitude: activeOrder && riderLocationIsFresh ? rider.currentLatitude : null,
    currentLongitude: activeOrder && riderLocationIsFresh ? rider.currentLongitude : null,
    locationUpdatedAt: activeOrder && riderLocationIsFresh ? rider.locationUpdatedAt : null
  } : null;
  const approvalHistory = order.status === 'OUT_FOR_DELIVERY'
    ? await prisma.priceApproval.findMany({
      where: { orderId: id },
      select: { requestedAt: true, decidedAt: true }
    })
    : [];
  const eta = order.status === 'OUT_FOR_DELIVERY' && customerRider
    ? calculateDeliveryEta({
      latitude: customerRider.currentLatitude,
      longitude: customerRider.currentLongitude,
      destinationLatitude: order.address?.latitude,
      destinationLongitude: order.address?.longitude,
      locationUpdatedAt: rider.locationUpdatedAt,
      approvals: approvalHistory
    })
    : null;
  return NextResponse.json({
    order: {
      ...rest,
      eta,
      rider: customerRider,
      nearbyRiders: availableRiders
    }
  });
});
