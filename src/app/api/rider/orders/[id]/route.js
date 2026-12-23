import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { lockOrder, logStatus, touchStats } from '@/lib/orders';
import { ACTIVE_STATUSES, MAX_ACTIVE_ORDERS, RIDER_ACTIONS } from '@/lib/orderRules';
import { calculateFinalBill } from '@/lib/billing';
import { getSystemSettings } from '@/lib/settings';
import { notifyOrderStatus } from '@/lib/notifications';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// PATCH /api/rider/orders/12   body: { "action": "accept" | "decline" | "start" | "out" | "deliver" }   (RIDER)
export const PATCH = withAuth(['RIDER'], async (req, { params, user }) => {
  const id = Number(params.id);
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const action = body.action;

  const profile = await prisma.riderProfile.findUnique({ where: { userId: user.id } });
  if (!profile) return bad('Rider profile not found', 404);

  if (action === 'accept-request') {
    if (profile.verification !== 'APPROVED' || profile.availability !== 'AVAILABLE') {
      return bad('You must be an approved, available rider to accept a request', 403);
    }

    const result = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, id))) return { error: 'Order not found', status: 404 };
      const riderLock = await tx.$queryRaw`SELECT id FROM RiderProfile WHERE id = ${profile.id} FOR UPDATE`;
      if (riderLock.length === 0) return { error: 'Rider profile not found', status: 404 };
      const currentRider = await tx.riderProfile.findUnique({
        where: { id: profile.id },
        select: { cityId: true, verification: true, availability: true }
      });
      if (!currentRider || currentRider.verification !== 'APPROVED' || currentRider.availability !== 'AVAILABLE') {
        return { error: 'You must be an approved, available rider to accept a request', status: 403 };
      }
      const [current, active, decline] = await Promise.all([
        tx.order.findFirst({ where: { id, status: 'PENDING', cityId: currentRider.cityId }, select: { id: true } }),
        tx.order.count({ where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } } }),
        tx.orderDecline.findUnique({ where: { orderId_riderId: { orderId: id, riderId: profile.id } } })
      ]);
      if (!current) return { error: 'This request is no longer available', status: 409 };
      if (active >= MAX_ACTIVE_ORDERS) return { error: 'You already have the maximum number of active orders', status: 409 };
      if (decline) return { error: 'You previously declined this request', status: 409 };

      const acceptedAt = new Date();
      const updated = await tx.order.updateMany({
        where: { id, status: 'PENDING', cityId: currentRider.cityId },
        data: { status: 'ACCEPTED', riderId: profile.id, assignedAt: acceptedAt }
      });
      if (updated.count === 0) return { error: 'This request is no longer available', status: 409 };
      await tx.orderStatusLog.createMany({
        data: [
          { orderId: id, status: 'ASSIGNED', note: `Accepted by rider #${profile.id}` },
          { orderId: id, status: 'ACCEPTED', note: 'Rider accepted the request' }
        ]
      });
      await notifyOrderStatus(tx, { orderId: id, status: 'ASSIGNED', note: `Accepted by rider #${profile.id}` });
      await notifyOrderStatus(tx, { orderId: id, status: 'ACCEPTED', note: 'Rider accepted the request' });
      return { status: 'ACCEPTED' };
    });
    if (result.error) return bad(result.error, result.status);
    await touchStats();
    return NextResponse.json({ ok: true, status: result.status });
  }

  // riderId in the query: a rider can only touch orders assigned to himself
  const order = await prisma.order.findFirst({ where: { id: id || -1, riderId: profile.id } });
  if (!order) return bad('Order not found', 404);

  if (action === 'decline') {
    if (order.status !== 'ASSIGNED') return bad('Only a newly assigned order can be declined', 409);
    const result = await prisma.order.updateMany({
      where: { id, status: 'ASSIGNED', riderId: profile.id },
      data: { status: 'PENDING', riderId: null, assignedAt: null }
    });
    if (result.count === 0) return bad('The order has just changed, please refresh', 409);
    await prisma.orderDecline.upsert({
      where: { orderId_riderId: { orderId: id, riderId: profile.id } },
      update: {},
      create: { orderId: id, riderId: profile.id }
    });
    await logStatus(id, 'PENDING', `Rider #${profile.id} declined, looking for another rider`);
    await touchStats();
    return NextResponse.json({ ok: true, status: 'PENDING' });
  }

  const rule = RIDER_ACTIONS[action];
  if (!rule) return bad('action must be accept, decline, start, out or deliver');
  if (action === 'out') {
    const result = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, id))) return { error: 'Order not found', status: 404 };
      const current = await tx.order.findFirst({ where: { id, riderId: profile.id } });
      if (!current) return { error: 'Order not found', status: 404 };
      if (current.status !== 'PURCHASED') {
        return { error: `This action needs the order to be PURCHASED, but it is ${current.status}`, status: 409 };
      }

      const items = await tx.orderItem.findMany({ where: { orderId: id } });
      if (items.some((item) =>
        item.itemStatus === 'PENDING' ||
        (['PURCHASED', 'SUBSTITUTED'].includes(item.itemStatus) && item.actualRate === null)
      )) {
        return { error: 'Enter the status and actual price for every order item before delivery', status: 409 };
      }

      const pendingApprovals = await tx.priceApproval.count({ where: { orderId: id, decision: 'PENDING' } });
      if (pendingApprovals > 0) return { error: 'Wait for customer price approval before delivery', status: 409 };

      const updated = await tx.order.updateMany({
        where: { id, status: 'PURCHASED', riderId: profile.id },
        data: { status: rule.to }
      });
      if (updated.count === 0) return { error: 'The order has just changed, please refresh', status: 409 };
      await tx.orderStatusLog.create({ data: { orderId: id, status: rule.to, note: rule.note } });
      await notifyOrderStatus(tx, { orderId: id, status: rule.to, note: rule.note });
      return { status: rule.to };
    });
    if (result.error) return bad(result.error, result.status);
    await touchStats();
    return NextResponse.json({ ok: true, status: result.status });
  }

  if (action === 'deliver') {
    const settings = await getSystemSettings();
    const result = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, id))) return { error: 'Order not found', status: 404 };
      const current = await tx.order.findFirst({
        where: { id, riderId: profile.id },
        include: { items: true }
      });
      if (!current) return { error: 'Order not found', status: 404 };
      if (current.status !== rule.from) {
        return { error: `This action needs the order to be ${rule.from}, but it is ${current.status}`, status: 409 };
      }
      if (current.items.some((item) =>
        item.itemStatus === 'PENDING' ||
        (['PURCHASED', 'SUBSTITUTED'].includes(item.itemStatus) &&
          (!Number.isInteger(item.actualRate) || item.actualRate < 1))
      )) {
        return { error: 'Every purchased item must have a valid actual price before delivery', status: 409 };
      }
      const unresolvedApprovals = await tx.priceApproval.count({
        where: { orderId: id, decision: { in: ['PENDING', 'ESCALATED'] } }
      });
      if (unresolvedApprovals > 0) return { error: 'Resolve all price approvals before delivery', status: 409 };

      const bill = calculateFinalBill(current.items, settings.deliveryFeeFlat);
      const deliveredAt = new Date();
      const updated = await tx.order.updateMany({
        where: { id, status: rule.from, riderId: profile.id },
        data: { status: rule.to, deliveredAt, finalTotal: bill.grandTotal }
      });
      if (updated.count === 0) return { error: 'The order has just changed, please refresh', status: 409 };

      await tx.bill.create({
        data: {
          orderId: id,
          subtotal: bill.subtotal,
          deliveryCharge: bill.deliveryCharge,
          discount: bill.discount,
          grandTotal: bill.grandTotal,
          slipImages: bill.slipImages.length ? JSON.stringify(bill.slipImages) : null,
          isFinalized: true,
          generatedAt: deliveredAt,
          finalizedAt: deliveredAt
        }
      });
      await tx.riderEarning.create({
        data: { riderId: profile.id, orderId: id, amount: bill.deliveryCharge }
      });
      await tx.orderStatusLog.create({ data: { orderId: id, status: rule.to, note: rule.note } });
      await notifyOrderStatus(tx, { orderId: id, status: rule.to, note: rule.note });
      return { status: rule.to, grandTotal: bill.grandTotal, riderEarning: bill.deliveryCharge };
    });
    if (result.error) return bad(result.error, result.status);
    await touchStats();
    return NextResponse.json({
      ok: true,
      status: result.status,
      grandTotal: result.grandTotal,
      riderEarning: result.riderEarning
    });
  }

  if (order.status !== rule.from) return bad(`This action needs the order to be ${rule.from}, but it is ${order.status}`, 409);

  const result = await prisma.order.updateMany({
    where: { id, status: rule.from, riderId: profile.id },
    data: { status: rule.to, ...(rule.to === 'DELIVERED' ? { deliveredAt: new Date() } : {}) }
  });
  if (result.count === 0) return bad('The order has just changed, please refresh', 409);

  await logStatus(id, rule.to, rule.note);
  await touchStats();
  return NextResponse.json({ ok: true, status: rule.to });
});
