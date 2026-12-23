import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  lockOrder: vi.fn(),
  touchStats: vi.fn(),
  notifyOrderStatus: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({
  lockOrder: mocks.lockOrder,
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/notifications', () => ({ notifyOrderStatus: mocks.notifyOrderStatus }));

import { POST } from '@/app/api/customer/orders/[id]/select-rider/route';

describe('POST /api/customer/orders/:id/select-rider', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 14 }]),
      order: {
        findFirst: vi.fn().mockResolvedValue({ id: 30, cityId: 3, status: 'PENDING' }),
        count: vi.fn().mockResolvedValue(0),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      orderStatusLog: { create: vi.fn() },
      riderProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: 14,
          cityId: 3,
          verification: 'APPROVED',
          availability: 'AVAILABLE'
        })
      },
      orderDecline: { findUnique: vi.fn().mockResolvedValue(null) }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  it('assigns the customer-owned waiting order to an eligible rider', async () => {
    const request = new Request('http://localhost/api/customer/orders/30/select-rider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ riderId: 14 })
    });
    const response = await POST(request, { params: { id: '30' }, user: { id: 7 } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: 'ASSIGNED' });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 30, customerId: 7, status: 'PENDING' },
      data: expect.objectContaining({ status: 'ASSIGNED', riderId: 14 })
    }));
  });

  it('does not exceed the rider active-order limit', async () => {
    tx.order.count.mockResolvedValue(3);
    const request = new Request('http://localhost/api/customer/orders/30/select-rider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ riderId: 14 })
    });
    const response = await POST(request, { params: { id: '30' }, user: { id: 7 } });

    expect(response.status).toBe(409);
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });
});
