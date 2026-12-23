import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { getSystemSettings } from '@/lib/settings';

export const GET = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) {
    return NextResponse.json({ error: 'Invalid order id' }, { status: 400 });
  }

  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId: user.id },
    select: {
      id: true,
      deliveredAt: true,
      status: true,
      bill: {
        include: {
          adjustments: { orderBy: { createdAt: 'asc' }, select: { id: true, amount: true, reason: true, createdAt: true } },
          disputes: { orderBy: { createdAt: 'desc' }, select: { id: true, reason: true, status: true, resolution: true, createdAt: true, resolvedAt: true } }
        }
      },
      items: {
        orderBy: { id: 'asc' },
        include: {
          approvals: {
            orderBy: { requestedAt: 'desc' },
            select: { id: true, actualRate: true, decision: true, customerAction: true, requestedAt: true }
          }
        }
      }
    }
  });
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (!order.bill || !order.bill.isFinalized) {
    return NextResponse.json({ error: 'The final bill is not available yet' }, { status: 404 });
  }

  const settings = await getSystemSettings();
  const disputeDeadline = order.deliveredAt
    ? new Date(order.deliveredAt.getTime() + settings.disputeWindowHours * 60 * 60 * 1000)
    : null;
  const bill = {
    ...order.bill,
    slipImages: order.bill.slipImages ? JSON.parse(order.bill.slipImages) : [],
    deliveredAt: order.deliveredAt,
    orderStatus: order.status,
    disputeDeadline,
    items: order.items
  };
  return NextResponse.json({ bill });
});
