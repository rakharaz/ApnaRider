import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { ACTIVE_STATUSES, MAX_ACTIVE_ORDERS } from '@/lib/orderRules';

// GET /api/rider/orders   (RIDER) my active orders (with items and address) and my last deliveries
export const GET = withAuth(['RIDER'], async (req, { user }) => {
  const profile = await prisma.riderProfile.findUnique({ where: { userId: user.id } });
  if (!profile) return NextResponse.json({ error: 'Rider profile not found' }, { status: 404 });

  const [active, history, earnings, activeCount] = await Promise.all([
    prisma.order.findMany({
      where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } },
      orderBy: { assignedAt: 'asc' },
      include: { items: true, address: { select: { fullAddress: true } }, customer: { select: { name: true } } }
    }),
    prisma.order.findMany({
      where: { riderId: profile.id, status: 'DELIVERED' },
      orderBy: { deliveredAt: 'desc' },
      take: 10,
      select: {
        id: true,
        estimatedTotal: true,
        deliveredAt: true,
        earning: { select: { amount: true } },
        items: {
          where: { slipImageUrl: { not: null } },
          select: { id: true, name: true, slipImageUrl: true }
        }
      }
    }),
    prisma.riderEarning.aggregate({
      where: { riderId: profile.id },
      _sum: { amount: true }
    }),
    prisma.order.count({ where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } } })
  ]);
  const incomingOrders = profile.verification === 'APPROVED' &&
    profile.availability === 'AVAILABLE' &&
    activeCount < MAX_ACTIVE_ORDERS
    ? await prisma.order.findMany({
      where: {
        cityId: profile.cityId,
        status: 'PENDING',
        declines: { none: { riderId: profile.id } }
      },
      orderBy: { createdAt: 'asc' },
      include: {
        items: { select: { id: true, name: true, quantity: true, unit: true } },
        address: { select: { fullAddress: true } },
        customer: { select: { name: true } }
      }
    })
    : [];
  return NextResponse.json({
    availability: profile.availability,
    verification: profile.verification,
    contactPhone: user.mobile,
    active,
    incomingOrders,
    history,
    totalEarnings: earnings._sum.amount || 0
  });
});
