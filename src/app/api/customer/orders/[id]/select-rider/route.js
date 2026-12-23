import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { ACTIVE_STATUSES, MAX_ACTIVE_ORDERS } from '@/lib/orderRules';
import { lockOrder, touchStats } from '@/lib/orders';
import { notifyOrderStatus } from '@/lib/notifications';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const POST = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const riderId = Number(body?.riderId);
  if (!Number.isInteger(riderId) || riderId < 1) return bad('riderId must be a positive integer');

  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const riderLock = await tx.$queryRaw`SELECT id FROM RiderProfile WHERE id = ${riderId} FOR UPDATE`;
    if (riderLock.length === 0) return { error: 'Rider is no longer available', status: 409 };
    const order = await tx.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: { id: true, cityId: true, status: true }
    });
    if (!order) return { error: 'Order not found', status: 404 };
    if (order.status !== 'PENDING') return { error: 'A rider can only be selected while the order is waiting', status: 409 };

    const rider = await tx.riderProfile.findUnique({
      where: { id: riderId },
      select: { id: true, cityId: true, verification: true, availability: true }
    });
    if (!rider || rider.cityId !== order.cityId || rider.verification !== 'APPROVED' || rider.availability !== 'AVAILABLE') {
      return { error: 'Rider is no longer available in this city', status: 409 };
    }

    const [active, decline] = await Promise.all([
      tx.order.count({ where: { riderId, status: { in: ACTIVE_STATUSES } } }),
      tx.orderDecline.findUnique({ where: { orderId_riderId: { orderId, riderId } } })
    ]);
    if (active >= MAX_ACTIVE_ORDERS) return { error: 'Rider already has the maximum number of active orders', status: 409 };
    if (decline) return { error: 'This rider declined the request', status: 409 };

    const updated = await tx.order.updateMany({
      where: { id: orderId, customerId: user.id, status: 'PENDING' },
      data: { status: 'ASSIGNED', riderId, assignedAt: new Date() }
    });
    if (updated.count === 0) return { error: 'The order has just changed, please refresh', status: 409 };
    const note = `Selected by customer for rider #${riderId}`;
    await tx.orderStatusLog.create({ data: { orderId, status: 'ASSIGNED', note } });
    await notifyOrderStatus(tx, { orderId, status: 'ASSIGNED', note });
    return { status: 'ASSIGNED' };
  });
  if (result.error) return bad(result.error, result.status);
  await touchStats();
  return NextResponse.json({ ok: true, status: result.status });
});
