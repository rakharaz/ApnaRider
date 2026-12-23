import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    order: { findUnique: vi.fn() },
    $transaction: vi.fn()
  },
  assignPendingOrders: vi.fn(),
  touchStats: vi.fn(),
  notifyOrderStatus: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({
  assignPendingOrders: mocks.assignPendingOrders,
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/notifications', () => ({ notifyOrderStatus: mocks.notifyOrderStatus }));

import { PATCH } from '@/app/api/admin/orders/[id]/route';

describe('PATCH /api/admin/orders/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.order.findUnique.mockResolvedValue({
      id: 30,
      cityId: 2,
      status: 'PENDING',
      riderId: null
    });
  });

  it('rejects a manual assignment when the rider already has three active orders', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 14 }]),
      riderProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: 14,
          cityId: 2,
          verification: 'APPROVED',
          availability: 'AVAILABLE'
        })
      },
      order: {
        findUnique: vi.fn().mockResolvedValue({ id: 30, cityId: 2, status: 'PENDING', riderId: null }),
        count: vi.fn().mockResolvedValue(3),
        updateMany: vi.fn()
      },
      orderStatusLog: { create: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));

    const request = new Request('http://localhost/api/admin/orders/30', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ riderId: 14 })
    });
    const response = await PATCH(request, { params: { id: '30' } });

    expect(response.status).toBe(409);
    expect(await response.json()).toHaveProperty('error');
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('assigns a rider with free capacity in the same city', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 14 }]),
      riderProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: 14,
          cityId: 2,
          verification: 'APPROVED',
          availability: 'AVAILABLE'
        })
      },
      order: {
        findUnique: vi.fn().mockResolvedValue({ id: 30, cityId: 2, status: 'PENDING', riderId: null }),
        count: vi.fn().mockResolvedValue(2),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      orderStatusLog: { create: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));

    const request = new Request('http://localhost/api/admin/orders/30', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ riderId: 14 })
    });
    const response = await PATCH(request, { params: { id: '30' } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: 'ASSIGNED', riderId: 14 });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'ASSIGNED', riderId: 14 })
    }));
  });

  it('cancels the order without auto-assigning another waiting request', async () => {
    const tx = {
      order: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      orderStatusLog: { create: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));

    const request = new Request('http://localhost/api/admin/orders/30', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cancel: true })
    });
    const response = await PATCH(request, { params: { id: '30' } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: 'CANCELLED' });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 30, status: 'PENDING' },
      data: { status: 'CANCELLED' }
    });
    expect(mocks.assignPendingOrders).not.toHaveBeenCalled();
  });
});
