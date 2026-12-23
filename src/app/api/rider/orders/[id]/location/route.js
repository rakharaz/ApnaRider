import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { calculateDeliveryEta } from '@/lib/eta';
import { lockOrder } from '@/lib/orders';
import { ACTIVE_STATUSES } from '@/lib/orderRules';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const PATCH = withAuth(['RIDER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const latitude = body?.latitude;
  const longitude = body?.longitude;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return bad('latitude must be between -90 and 90');
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return bad('longitude must be between -180 and 180');

  const profile = await prisma.riderProfile.findUnique({
    where: { userId: user.id },
    select: { id: true }
  });
  if (!profile) return bad('Rider profile not found', 404);

  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const order = await tx.order.findFirst({
      where: { id: orderId, riderId: profile.id, status: { in: ACTIVE_STATUSES } },
      select: {
        address: { select: { latitude: true, longitude: true } },
        approvals: { select: { requestedAt: true, decidedAt: true } }
      }
    });
    if (!order) return { error: 'Only your own active order can receive location updates', status: 409 };

    const locationUpdatedAt = new Date();
    await tx.riderProfile.update({
      where: { id: profile.id },
      data: { currentLatitude: latitude, currentLongitude: longitude, locationUpdatedAt }
    });
    const eta = calculateDeliveryEta({
      latitude,
      longitude,
      destinationLatitude: order.address?.latitude,
      destinationLongitude: order.address?.longitude,
      locationUpdatedAt,
      approvals: order.approvals,
      now: locationUpdatedAt
    });
    return { latitude, longitude, locationUpdatedAt, eta };
  });
  if (result.error) return bad(result.error, result.status);
  return NextResponse.json(result);
});
