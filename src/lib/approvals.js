import { prisma } from './db';
import { getSystemSettings } from './settings';
import { lockOrder } from './orders';
import { notifyEscalatedApproval, notifyOrderStatus } from './notifications';

const UNRESOLVED_DECISIONS = ['PENDING', 'ESCALATED'];

export async function finishPriceApprovalCycle(tx, orderId) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order) return { orderStatus: null, statusChanged: false };
  if (order.status !== 'AWAITING_APPROVAL') return { orderStatus: order.status, statusChanged: false };

  const unresolved = await tx.priceApproval.count({
    where: { orderId, decision: { in: UNRESOLVED_DECISIONS } }
  });
  if (unresolved > 0) return { orderStatus: 'AWAITING_APPROVAL', statusChanged: false };

  const itemsToFind = await tx.orderItem.count({ where: { orderId, itemStatus: 'PENDING' } });
  const nextStatus = itemsToFind > 0 ? 'SHOPPING' : 'PURCHASED';
  const updated = await tx.order.updateMany({
    where: { id: orderId, status: 'AWAITING_APPROVAL' },
    data: { status: nextStatus }
  });
  if (updated.count === 0) {
    const current = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
    return { orderStatus: current?.status || null, statusChanged: false };
  }

  const note = nextStatus === 'SHOPPING'
    ? 'Price decisions complete; rider will find another shop for rejected item(s)'
    : 'All price approvals resolved; shopping completed';
  await tx.orderStatusLog.create({
    data: {
      orderId,
      status: nextStatus,
      note
    }
  });
  await notifyOrderStatus(tx, { orderId, status: nextStatus, note });
  return { orderStatus: nextStatus, statusChanged: true };
}

export async function resolveExpiredApprovals(tx, order, settings, now = new Date()) {
  if (!order || order.status !== 'AWAITING_APPROVAL') {
    return { expiredCount: 0, statusChanged: false, orderStatus: order?.status || null };
  }

  const expired = await tx.priceApproval.findMany({
    where: { orderId: order.id, decision: 'PENDING', expiresAt: { lte: now } },
    select: { id: true, orderItemId: true }
  });
  if (expired.length === 0) {
    return { expiredCount: 0, statusChanged: false, orderStatus: order.status };
  }

  const customer = await tx.user.findUnique({
    where: { id: order.customerId },
    select: { approvalTimeoutPref: true }
  });
  const escalate = settings.timeoutAction === 'ESCALATED' || customer?.approvalTimeoutPref === 'ESCALATE';

  for (const approval of expired) {
    await tx.priceApproval.updateMany({
      where: { id: approval.id, decision: 'PENDING' },
      data: {
        decision: escalate ? 'ESCALATED' : 'EXPIRED',
        customerAction: escalate ? 'ESCALATE' : 'SKIP',
        decidedAt: now,
        resolutionNote: escalate
          ? 'Approval timed out and was escalated for admin review'
          : 'Approval timed out; item skipped according to the timeout policy'
      }
    });
    if (!escalate) {
      await tx.orderItem.update({
        where: { id: approval.orderItemId },
        data: { itemStatus: 'SKIPPED' }
      });
    }
  }

  if (escalate) await notifyEscalatedApproval(tx, { orderId: order.id, count: expired.length });
  const completion = await finishPriceApprovalCycle(tx, order.id);
  return {
    expiredCount: expired.length,
    statusChanged: completion.statusChanged,
    orderStatus: completion.orderStatus
  };
}

export async function expireCustomerOrderApprovals(orderId, customerId) {
  const settings = await getSystemSettings();
  return prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { notFound: true, statusChanged: false };
    const order = await tx.order.findFirst({
      where: { id: orderId, customerId },
      select: { id: true, customerId: true, status: true }
    });
    if (!order) return { notFound: true, statusChanged: false };

    const result = await resolveExpiredApprovals(tx, order, settings);
    return { notFound: false, ...result };
  });
}
