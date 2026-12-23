import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { getSystemSettings } from '@/lib/settings';
import { lockOrder } from '@/lib/orders';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const POST = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 10 || reason.length > 2000) {
    return bad('Describe the bill issue in 10 to 2000 characters');
  }

  const settings = await getSystemSettings();
  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const order = await tx.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: {
        id: true,
        status: true,
        deliveredAt: true,
        bill: { select: { id: true, isFinalized: true } }
      }
    });
    if (!order) return { error: 'Order not found', status: 404 };
    if (order.status !== 'DELIVERED' || !order.bill?.isFinalized || !order.deliveredAt) {
      return { error: 'A dispute can only be raised for a delivered order with a finalized bill', status: 409 };
    }
    const deadline = new Date(order.deliveredAt.getTime() + settings.disputeWindowHours * 60 * 60 * 1000);
    if (new Date() > deadline) return { error: 'The bill dispute window has closed', status: 409 };

    const existing = await tx.dispute.findFirst({
      where: { billId: order.bill.id, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
      select: { id: true }
    });
    if (existing) return { error: 'A dispute for this bill is already being reviewed', status: 409 };

    const dispute = await tx.dispute.create({
      data: { orderId, billId: order.bill.id, customerId: user.id, reason }
    });
    return { dispute };
  });
  if (result.error) return bad(result.error, result.status);
  return NextResponse.json({ dispute: result.dispute }, { status: 201 });
});
