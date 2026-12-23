import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { resolveItemTolerance, getSystemSettings } from '@/lib/settings';
import { lockOrder, touchStats } from '@/lib/orders';
import { calculatePriceDifference, isPriceIncreaseBeyondTolerance } from '@/lib/orderRules';
import { notifyOrderStatus, notifyPriceApprovalRequest } from '@/lib/notifications';

const ITEM_STATUSES = ['PURCHASED', 'UNAVAILABLE', 'SUBSTITUTED', 'SKIPPED'];
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// PATCH /api/rider/orders/:id/items
// body: { items: [{ orderItemId, itemStatus, actualRate?, substitutionNote? }] }
export const PATCH = withAuth(['RIDER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (!body || !Array.isArray(body.items) || body.items.length === 0) return bad('Submit every order item');

  const settings = await getSystemSettings();
  const profile = await prisma.riderProfile.findUnique({
    where: { userId: user.id },
    select: { id: true }
  });
  if (!profile) return bad('Rider profile not found', 404);

  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const order = await tx.order.findFirst({
      where: { id: orderId, riderId: profile.id },
      include: {
        items: {
          include: {
            item: { include: { category: true } },
            approvals: { where: { decision: 'APPROVED' }, select: { actualRate: true } }
          }
        }
      }
    });
    if (!order) return { error: 'Order not found', status: 404 };
    if (order.status !== 'SHOPPING') return { error: 'Market prices can only be submitted while shopping', status: 409 };
    if (body.items.length !== order.items.length) return { error: 'Submit every order item exactly once' };

    const rows = new Map();
    const orderItemsById = new Map(order.items.map((item) => [item.id, item]));
    const expiresAt = new Date(Date.now() + settings.approvalTimeoutMinutes * 60 * 1000);
    for (const row of body.items) {
      if (!row || typeof row !== 'object') return { error: 'Invalid order item details' };
      const orderItemId = Number(row && row.orderItemId);
      if (!Number.isInteger(orderItemId) || rows.has(orderItemId)) return { error: 'Invalid or duplicate order item' };
      if (!ITEM_STATUSES.includes(row.itemStatus)) return { error: 'Each item must be PURCHASED, UNAVAILABLE, SUBSTITUTED, or previously skipped' };
      const orderItem = orderItemsById.get(orderItemId);
      if (!orderItem) return { error: 'An item does not belong to this order' };
      if (row.itemStatus === 'SKIPPED' && orderItem.itemStatus !== 'SKIPPED') {
        return { error: 'Only a customer-skipped item can remain SKIPPED' };
      }
      rows.set(orderItemId, row);
    }

    const prepared = [];
    const approvals = [];
    for (const orderItem of order.items) {
      const row = rows.get(orderItem.id);
      if (!row) return { error: 'Submit every order item exactly once' };

      if (orderItem.itemStatus !== 'PENDING') {
        prepared.push({
          id: orderItem.id,
          itemStatus: orderItem.itemStatus,
          actualRate: orderItem.actualRate,
          difference: orderItem.difference,
          substitutionNote: orderItem.substitutionNote
        });
        continue;
      }

      let actualRate = null;
      let difference = null;
      let substitutionNote = null;

      if (row.itemStatus === 'PURCHASED' || row.itemStatus === 'SUBSTITUTED') {
        actualRate = Number(row.actualRate);
        if (!Number.isInteger(actualRate) || actualRate < 1 || actualRate > 100000) {
          return { error: `Enter a whole-number actual price for ${orderItem.name}` };
        }
        difference = calculatePriceDifference(orderItem.officialRate, actualRate).difference;
      }

      if (row.itemStatus === 'SUBSTITUTED') {
        substitutionNote = String(row.substitutionNote || '').trim();
        if (substitutionNote.length < 2 || substitutionNote.length > 180) {
          return { error: `Enter the replacement item for ${orderItem.name} (2-180 characters)` };
        }
      }

      const alreadyApprovedAtThisPrice = actualRate !== null &&
        orderItem.approvals.some((approval) => approval.actualRate === actualRate);
      if (actualRate !== null && difference > 0 && !alreadyApprovedAtThisPrice) {
        const tolerance = resolveItemTolerance(orderItem.item, orderItem.item?.category, settings);
        if (isPriceIncreaseBeyondTolerance(orderItem.officialRate, actualRate, tolerance)) {
          approvals.push({
            orderId,
            orderItemId: orderItem.id,
            officialRate: orderItem.officialRate,
            actualRate,
            diffAmount: difference,
            diffPercent: calculatePriceDifference(orderItem.officialRate, actualRate).differencePercent,
            toleranceType: tolerance.type,
            toleranceValue: tolerance.value,
            expiresAt
          });
        }
      }

      prepared.push({
        id: orderItem.id,
        itemStatus: row.itemStatus,
        actualRate,
        difference,
        substitutionNote
      });
    }

    const pendingApprovals = await tx.priceApproval.count({ where: { orderId, decision: 'PENDING' } });
    if (pendingApprovals > 0) return { error: 'This order already has pending price approvals', status: 409 };

    const nextStatus = approvals.length > 0 ? 'AWAITING_APPROVAL' : 'PURCHASED';
    const updated = await tx.order.updateMany({
      where: { id: orderId, riderId: profile.id, status: 'SHOPPING' },
      data: { status: nextStatus }
    });
    if (updated.count === 0) return { error: 'The order has just changed, please refresh', status: 409 };

    for (const item of prepared) {
      await tx.orderItem.updateMany({
        where: { id: item.id, orderId },
        data: {
          itemStatus: item.itemStatus,
          actualRate: item.actualRate,
          difference: item.difference,
          substitutionNote: item.substitutionNote
        }
      });
    }

    if (approvals.length > 0) {
      await tx.priceApproval.createMany({ data: approvals });
    }
    await tx.orderStatusLog.create({
      data: {
        orderId,
        status: nextStatus,
        note: approvals.length > 0
          ? `${approvals.length} item price(s) require customer approval`
          : 'Shopping completed; all item prices are within the configured tolerance'
      }
    });
    const statusNote = approvals.length > 0
      ? `${approvals.length} item price(s) require customer approval`
      : 'Shopping completed; all item prices are within the configured tolerance';
    await notifyOrderStatus(tx, { orderId, status: nextStatus, note: statusNote });
    if (approvals.length > 0) {
      await notifyPriceApprovalRequest(tx, { orderId, count: approvals.length });
    }

    return { status: nextStatus, approvalsRequired: approvals.length };
  });

  if (result.error) return bad(result.error, result.status || 400);
  if (result.approvalsRequired > 0) await touchStats();
  return NextResponse.json(result);
});
