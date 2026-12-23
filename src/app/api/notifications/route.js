import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';

export const GET = withAuth(['CUSTOMER', 'RIDER', 'ADMIN'], async (req, { user }) => {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        orderId: true,
        type: true,
        title: true,
        message: true,
        metadata: true,
        isRead: true,
        createdAt: true
      }
    }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } })
  ]);
  return NextResponse.json({ notifications, unreadCount });
});

export const PATCH = withAuth(['CUSTOMER', 'RIDER', 'ADMIN'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (body?.markAllRead === true) {
    await prisma.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true }
    });
    return NextResponse.json({ ok: true });
  }

  const notificationId = Number(body?.notificationId);
  if (!Number.isInteger(notificationId) || notificationId < 1) {
    return NextResponse.json({ error: 'notificationId is required' }, { status: 400 });
  }
  const updated = await prisma.notification.updateMany({
    where: { id: notificationId, userId: user.id, isRead: false },
    data: { isRead: true }
  });
  if (updated.count === 0) {
    const notification = await prisma.notification.findFirst({
      where: { id: notificationId, userId: user.id },
      select: { id: true }
    });
    if (!notification) return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
});
