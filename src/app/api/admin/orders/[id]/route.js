import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { touchStats } from '@/lib/orders';
import { ACTIVE_STATUSES, canAssignRider } from '@/lib/orderRules';
import { notifyOrderStatus } from '@/lib/notifications';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// PATCH /api/admin/orders/12   (ADMIN)
//   { "riderId": 4 }       assign or re-assign the order to an approved rider of the same city
//   { "cancel": true }     cancel the order
export const PATCH = withAuth(['ADMIN'], async (req, { params }) => {
  const id = Number(params.id);
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }

  const order = await prisma.order.findUnique({ where: { id: id || -1 } });
  if (!order) return bad('Order not found', 404);
  if (['DELIVERED', 'CANCELLED'].includes(order.status)) return bad(`The order is already ${order.status}`, 409);

  if (body.cancel === true) {
    const cancelled = await prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { id, status: order.status },
        data: { status: 'CANCELLED' }
      });
      if (result.count === 0) return false;
      await tx.orderStatusLog.create({ data: { orderId: id, status: 'CANCELLED', note: 'Cancelled by the admin' } });
      await notifyOrderStatus(tx, { orderId: id, status: 'CANCELLED', note: 'Cancelled by the admin' });
      return true;
    });
    if (!cancelled) return bad('The order has just changed, please refresh', 409);
    await touchStats();
    return NextResponse.json({ ok: true, status: 'CANCELLED' });
  }

  const riderId = Number(body.riderId);
  if (!riderId) return bad('Send { "riderId": <id> } or { "cancel": true }');
  const assignment = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT id FROM RiderProfile WHERE id = ${riderId} FOR UPDATE`;
    if (locked.length === 0) return { error: 'Rider not found or not approved', status: 404 };

    const rider = await tx.riderProfile.findUnique({ where: { id: riderId } });
    if (!rider || rider.verification !== 'APPROVED') {
      return { error: 'Rider not found or not approved', status: 404 };
    }
    if (rider.cityId !== order.cityId) return { error: 'The rider belongs to a different city', status: 409 };
    if (rider.availability !== 'AVAILABLE') return { error: 'The rider is not available', status: 409 };

    const currentOrder = await tx.order.findUnique({ where: { id } });
    if (!currentOrder) return { error: 'Order not found', status: 404 };
    if (!['PENDING', 'ASSIGNED'].includes(currentOrder.status)) {
      return { error: 'Only a pending or newly assigned order can be re-assigned', status: 409 };
    }

    const active = await tx.order.count({
      where: { riderId, status: { in: ACTIVE_STATUSES }, id: { not: id } }
    });
    if (!canAssignRider({ ...rider, id: riderId }, currentOrder, active)) {
      return { error: 'The rider already has the maximum number of active orders', status: 409 };
    }

    const result = await tx.order.updateMany({
      where: { id, status: currentOrder.status, riderId: currentOrder.riderId },
      data: { status: 'ASSIGNED', riderId, assignedAt: new Date() }
    });
    if (result.count === 0) return { error: 'The order has just changed, please refresh', status: 409 };

    await tx.orderStatusLog.create({
      data: { orderId: id, status: 'ASSIGNED', note: `Assigned to rider #${riderId} by the admin` }
    });
    await notifyOrderStatus(tx, {
      orderId: id,
      status: 'ASSIGNED',
      note: `Assigned to rider #${riderId} by the admin`
    });
    return { ok: true };
  });
  if (assignment.error) return bad(assignment.error, assignment.status);

  await touchStats();
  return NextResponse.json({ ok: true, status: 'ASSIGNED', riderId });
});
