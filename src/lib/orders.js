import { prisma } from './db';
import { invalidate } from './cache';
import { ADMIN_STATS_KEY } from './stats';
import { ACTIVE_STATUSES } from './orderRules';
import { notifyOrderStatus } from './notifications';

export async function logStatus(orderId, status, note) {
  const log = await prisma.orderStatusLog.create({ data: { orderId, status, note } });
  await notifyOrderStatus(prisma, { orderId, status, note });
  return log;
}

export function touchStats() {
  return invalidate(ADMIN_STATS_KEY); // dashboard counters changed
}

export async function lockOrder(tx, orderId) {
  const rows = await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
  return rows.length > 0;
}

export async function activeCounts(riderIds) {
  if (riderIds.length === 0) return new Map();
  const rows = await prisma.order.groupBy({
    by: ['riderId'],
    where: { riderId: { in: riderIds }, status: { in: ACTIVE_STATUSES } },
    _count: { _all: true }
  });
  return new Map(rows.map((row) => [row.riderId, row._count._all]));
}
