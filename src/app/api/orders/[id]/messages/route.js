import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { ACTIVE_STATUSES, MAX_ACTIVE_ORDERS } from '@/lib/orderRules';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const MAX_MESSAGE_LENGTH = 1000;

async function getOrder(orderId) {
  if (!Number.isInteger(orderId) || orderId < 1) return null;
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      customerId: true,
      riderId: true,
      cityId: true,
      status: true,
      rider: { select: { userId: true } }
    }
  });
}

async function canAccessMessages(order, user) {
  if (user.role === 'ADMIN' || order.customerId === user.id || order.rider?.userId === user.id) return true;
  if (user.role !== 'RIDER' || order.status !== 'PENDING') return false;

  const profile = await prisma.riderProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, cityId: true, verification: true, availability: true }
  });
  if (!profile) return false;

  const [existingMessage, decline] = await Promise.all([
    prisma.orderMessage.findFirst({
      where: { orderId: order.id, senderId: user.id, senderRole: 'RIDER' },
      select: { id: true }
    }),
    prisma.orderDecline.findUnique({
      where: { orderId_riderId: { orderId: order.id, riderId: profile.id } },
      select: { orderId: true }
    })
  ]);
  if (existingMessage) return !decline;
  if (profile.cityId !== order.cityId ||
      profile.verification !== 'APPROVED' || profile.availability !== 'AVAILABLE' || decline) return false;

  const activeOrders = await prisma.order.count({
    where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } }
  });
  return activeOrders < MAX_ACTIVE_ORDERS;
}

export const GET = withAuth(null, async (_req, { params, user }) => {
  const order = await getOrder(Number(params.id));
  if (!order) return bad('Order not found', 404);
  if (!(await canAccessMessages(order, user))) return bad('You cannot access this order chat', 403);

  const newestFirst = await prisma.orderMessage.findMany({
    where: { orderId: order.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
    include: { sender: { select: { name: true } } }
  });
  return NextResponse.json({ messages: newestFirst.reverse() });
});

export const POST = withAuth(null, async (req, { params, user }) => {
  const order = await getOrder(Number(params.id));
  if (!order) return bad('Order not found', 404);
  if (!(await canAccessMessages(order, user))) return bad('You cannot access this order chat', 403);

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (body?.isContactShare !== undefined && typeof body.isContactShare !== 'boolean') {
    return bad('isContactShare must be a boolean');
  }
  const isContactShare = body.isContactShare === true;
  if (isContactShare && user.role !== 'RIDER') return bad('Only a rider can share a contact number');
  if (!isContactShare && typeof body?.message !== 'string') return bad('message must be a string');

  const message = isContactShare ? user.mobile : String(body?.message || '').trim();
  if (!message) return bad('Message cannot be empty');
  if (message.length > MAX_MESSAGE_LENGTH) return bad(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`);

  const saved = await prisma.orderMessage.create({
    data: {
      orderId: order.id,
      senderId: user.id,
      senderRole: user.role,
      message,
      isContactShare
    },
    include: { sender: { select: { name: true } } }
  });
  return NextResponse.json({ message: saved }, { status: 201 });
});
