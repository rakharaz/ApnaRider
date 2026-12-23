import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { getCityRates } from '@/lib/rates';
import { buildOrderLines } from '@/lib/orderRules';
import { touchStats } from '@/lib/orders';
import { parseListQuery } from '@/lib/query';
import { notifyOrderStatus } from '@/lib/notifications';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// GET /api/customer/orders?sort=createdAt&order=desc&page=1&limit=10   (CUSTOMER) only my own orders
export const GET = withAuth(['CUSTOMER'], async (req, { user }) => {
  const { sort, order, page, limit, skip } = parseListQuery(req.nextUrl.searchParams, {
    sortable: ['id', 'createdAt', 'status', 'estimatedTotal'],
    defaultSort: 'createdAt',
    defaultOrder: 'desc',
    maxLimit: 50
  });
  const where = { customerId: user.id };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: sort === 'id' ? [{ id: order }] : [{ [sort]: order }, { id: 'desc' }],
      skip,
      take: limit,
      select: { id: true, status: true, estimatedTotal: true, createdAt: true, _count: { select: { items: true } } }
    })
  ]);
  return NextResponse.json({ page, limit, total, totalPages: Math.ceil(total / limit), orders });
});

// POST /api/customer/orders   body: { "items": [{ "itemId": 1, "quantity": 2 }], "notes": "..." }   (CUSTOMER)
// Places the order as a city-wide request for eligible riders to accept.
export const POST = withAuth(['CUSTOMER'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Invalid request body');
  if (!user.cityId) return bad('Your account has no city');

  let stage = 'load city rates';
  try {
    const result = buildOrderLines(await getCityRates(user.cityId), body.items);
    if (result.error) return bad(result.error);

    stage = 'find delivery address';
    const address =
      (await prisma.address.findFirst({ where: { userId: user.id, isDefault: true } })) ||
      (await prisma.address.findFirst({ where: { userId: user.id } }));
    if (!address) return bad('Please add a delivery address first');

    const notes = String(body.notes || '').trim().slice(0, 500) || null;
    stage = 'create order and notify recipients';
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          customerId: user.id,
          cityId: user.cityId,
          addressId: address.id,
          estimatedTotal: result.total,
          notes,
          items: { create: result.lines },
          logs: { create: { status: 'PENDING', note: 'Order placed' } }
        },
        select: { id: true, status: true, estimatedTotal: true }
      });

      await notifyOrderStatus(tx, { orderId: created.id, status: 'PENDING', note: 'Order placed' });
      return created;
    });

    stage = 'invalidate order statistics';
    await touchStats();
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('[api/customer/orders] Failed to place order', {
      customerId: user.id,
      stage,
      error
    });
    return bad('Failed to place order', 500);
  }
});
