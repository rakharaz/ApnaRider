import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: { notification: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() } }
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));

import { GET, PATCH } from '@/app/api/notifications/route';

describe('/api/notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.notification.findMany.mockResolvedValue([{ id: 7, isRead: false }]);
    mocks.prisma.notification.count.mockResolvedValue(1);
    mocks.prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  });

  it('returns only the current user feed and unread count', async () => {
    const response = await GET(new Request('http://localhost/api/notifications'), {
      user: { id: 6, role: 'CUSTOMER' }
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ notifications: [{ id: 7, isRead: false }], unreadCount: 1 });
    expect(mocks.prisma.notification.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 6 }
    }));
  });

  it('marks a notification read only for its owner', async () => {
    const request = new Request('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId: 7 })
    });
    const response = await PATCH(request, { user: { id: 6, role: 'CUSTOMER' } });

    expect(response.status).toBe(200);
    expect(mocks.prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 7, userId: 6, isRead: false },
      data: { isRead: true }
    });
  });
});
