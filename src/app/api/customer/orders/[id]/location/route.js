import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { lockOrder } from '@/lib/orders';
import { ACTIVE_STATUSES } from '@/lib/orderRules';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const PATCH = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const latitude = body?.latitude;
  const longitude = body?.longitude;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return bad('latitude must be between -90 and 90');
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return bad('longitude must be between -180 and 180');

  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const order = await tx.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: { status: true, addressId: true }
    });
    if (!order) return { error: 'Order not found', status: 404 };
    if (!ACTIVE_STATUSES.includes(order.status) && order.status !== 'PENDING') {
      return { error: 'The delivery pin can only be updated while the order is active', status: 409 };
    }
    if (!order.addressId) return { error: 'This order has no delivery address', status: 409 };

    await tx.address.update({
      where: { id: order.addressId },
      data: { latitude, longitude }
    });
    return { latitude, longitude };
  });
  if (result.error) return bad(result.error, result.status);
  return NextResponse.json({ ok: true, ...result });
});
