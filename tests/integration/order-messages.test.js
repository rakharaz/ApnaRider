import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    order: { findUnique: vi.fn(), count: vi.fn() },
    orderMessage: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    orderDecline: { findUnique: vi.fn() },
    riderProfile: { findUnique: vi.fn() }
  }
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));

import { GET, POST } from '@/app/api/orders/[id]/messages/route';

describe('/api/orders/:id/messages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.order.findUnique.mockResolvedValue({
      id: 30,
      customerId: 10,
      riderId: null,
      cityId: 3,
      status: 'PENDING',
      rider: null
    });
    mocks.prisma.orderMessage.findFirst.mockResolvedValue(null);
    mocks.prisma.orderDecline.findUnique.mockResolvedValue(null);
    mocks.prisma.orderMessage.findMany.mockResolvedValue([]);
    mocks.prisma.riderProfile.findUnique.mockResolvedValue({
      id: 14,
      cityId: 3,
      verification: 'APPROVED',
      availability: 'AVAILABLE'
    });
    mocks.prisma.order.count.mockResolvedValue(0);
    mocks.prisma.orderMessage.create.mockImplementation(async ({ data }) => ({
      id: 55,
      ...data,
      createdAt: new Date('2026-12-21T12:00:00Z'),
      sender: { name: 'Rider' }
    }));
  });

  it('only returns chat to the order customer or another authorized participant', async () => {
    const request = new Request('http://localhost/api/orders/30/messages');
    const forbidden = await GET(request, { params: { id: '30' }, user: { id: 11, role: 'CUSTOMER' } });

    expect(forbidden.status).toBe(403);
    expect(mocks.prisma.orderMessage.findMany).not.toHaveBeenCalled();

    const allowed = await GET(request, { params: { id: '30' }, user: { id: 10, role: 'CUSTOMER' } });
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ messages: [] });
  });

  it('lets an eligible nearby rider share their registered phone number', async () => {
    const request = new Request('http://localhost/api/orders/30/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isContactShare: true })
    });
    const response = await POST(request, {
      params: { id: '30' },
      user: { id: 14, role: 'RIDER', mobile: '+15551234567' }
    });

    expect(response.status).toBe(201);
    expect(mocks.prisma.orderMessage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: {
        orderId: 30,
        senderId: 14,
        senderRole: 'RIDER',
        message: '+15551234567',
        isContactShare: true
      }
    }));
  });
});
