import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { CUSTOMER_CANCELLABLE } from '@/lib/orderRules';
import { logStatus, touchStats } from '@/lib/orders';

// POST /api/customer/orders/12/cancel   (CUSTOMER) allowed until the rider starts shopping
export const POST = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const id = Number(params.id);
  const order = await prisma.order.findFirst({ where: { id: id || -1, customerId: user.id } });
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (!CUSTOMER_CANCELLABLE.includes(order.status)) {
    return NextResponse.json({ error: `An order that is ${order.status} can no longer be cancelled` }, { status: 409 });
  }

  const result = await prisma.order.updateMany({ where: { id, status: order.status }, data: { status: 'CANCELLED' } });
  if (result.count === 0) return NextResponse.json({ error: 'The order has just changed, please refresh' }, { status: 409 });

  await logStatus(id, 'CANCELLED', 'Cancelled by the customer');
  await touchStats();
  return NextResponse.json({ ok: true });
});
