import { prisma } from './db';
import { getOrSet } from './cache';
import { ACTIVE_STATUSES } from './orderRules';

export const ADMIN_STATS_KEY = 'admin:stats';

// Dashboard counters: cached for 30 seconds, and invalidated when a rider is approved/suspended
export async function getAdminStats() {
  const { value } = await getOrSet(ADMIN_STATS_KEY, 30, async () => {
    const [customers, riders, pending, cities, pendingOrders, activeOrders] = await Promise.all([
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.riderProfile.count({ where: { verification: 'APPROVED' } }),
      prisma.riderProfile.count({ where: { verification: 'PENDING' } }),
      prisma.city.count({ where: { isActive: true } }),
      prisma.order.count({ where: { status: 'PENDING' } }),
      prisma.order.count({ where: { status: { in: ACTIVE_STATUSES } } })
    ]);
    return { customers, riders, pending, cities, pendingOrders, activeOrders };
  });
  return value;
}
