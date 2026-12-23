import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { parseListQuery } from '@/lib/query';

const STATUSES = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];

// GET /api/admin/orders?status=PENDING&cityId=3&sort=createdAt&order=asc&page=1&limit=20   (ADMIN)
export const GET = withAuth(['ADMIN'], async (req) => {
  const sp = req.nextUrl.searchParams;
  const where = {};
  if (STATUSES.includes(sp.get('status'))) where.status = sp.get('status');
  const cityId = Number(sp.get('cityId'));
  if (cityId) where.cityId = cityId;

  const { sort, order, page, limit, skip } = parseListQuery(sp, {
    sortable: ['id', 'createdAt', 'status', 'estimatedTotal'],
    defaultSort: 'createdAt',
    defaultOrder: 'desc'
  });

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: sort === 'id' ? [{ id: order }] : [{ [sort]: order }, { id: 'desc' }],
      skip,
      take: limit,
      select: {
        id: true, status: true, estimatedTotal: true, createdAt: true, cityId: true, riderId: true,
        city: { select: { name: true } },
        customer: { select: { name: true } },
        rider: { select: { user: { select: { name: true } } } },
        _count: { select: { items: true } }
      }
    })
  ]);

  return NextResponse.json({
    page, limit, total, totalPages: Math.ceil(total / limit), sort, order,
    orders: orders.map((o) => ({
      id: o.id, status: o.status, estimatedTotal: o.estimatedTotal, createdAt: o.createdAt, cityId: o.cityId,
      city: o.city.name, customer: o.customer.name, itemCount: o._count.items,
      riderId: o.riderId, rider: o.rider ? o.rider.user.name : null
    }))
  });
});
