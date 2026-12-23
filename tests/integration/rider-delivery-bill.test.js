import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    riderProfile: { findUnique: vi.fn() },
    order: { findFirst: vi.fn() },
    $transaction: vi.fn()
  },
  lockOrder: vi.fn(),
  assignPendingOrders: vi.fn(),
  logStatus: vi.fn(),
  touchStats: vi.fn(),
  getSystemSettings: vi.fn(),
  notifyOrderStatus: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({
  assignPendingOrders: mocks.assignPendingOrders,
  lockOrder: mocks.lockOrder,
  logStatus: mocks.logStatus,
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/settings', () => ({ getSystemSettings: mocks.getSystemSettings }));
vi.mock('@/lib/notifications', () => ({ notifyOrderStatus: mocks.notifyOrderStatus }));

import { PATCH } from '@/app/api/rider/orders/[id]/route';

describe('PATCH /api/rider/orders/:id delivery finalization', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    mocks.getSystemSettings.mockResolvedValue({ deliveryFeeFlat: 125 });
    mocks.prisma.riderProfile.findUnique.mockResolvedValue({ id: 14 });
    mocks.prisma.order.findFirst.mockResolvedValue({ id: 30, status: 'OUT_FOR_DELIVERY' });
    tx = {
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 30,
          status: 'OUT_FOR_DELIVERY',
          items: [
            { id: 1, itemStatus: 'PURCHASED', actualRate: 120, quantity: 2, slipImageUrl: '/uploads/a.jpg' },
            { id: 2, itemStatus: 'UNAVAILABLE', actualRate: null, quantity: 1, slipImageUrl: '/uploads/b.jpg' },
            { id: 3, itemStatus: 'SKIPPED', actualRate: null, quantity: 1, slipImageUrl: null }
          ]
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      priceApproval: { count: vi.fn().mockResolvedValue(0) },
      bill: { create: vi.fn().mockResolvedValue({ id: 20 }) },
      riderEarning: { create: vi.fn().mockResolvedValue({ id: 21 }) },
      orderStatusLog: { create: vi.fn().mockResolvedValue({ id: 22 }) }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  it('creates a finalized itemized bill and matching rider earning atomically', async () => {
    const request = new Request('http://localhost/api/rider/orders/30', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deliver' })
    });
    const response = await PATCH(request, { params: { id: '30' }, user: { id: 9 } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      status: 'DELIVERED',
      grandTotal: 365,
      riderEarning: 125
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 30, status: 'OUT_FOR_DELIVERY', riderId: 14 },
      data: expect.objectContaining({ status: 'DELIVERED', finalTotal: 365 })
    }));
    expect(tx.bill.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        orderId: 30,
        subtotal: 240,
        deliveryCharge: 125,
        grandTotal: 365,
        isFinalized: true,
        slipImages: JSON.stringify(['/uploads/a.jpg'])
      })
    }));
    expect(tx.riderEarning.create).toHaveBeenCalledWith({
      data: { riderId: 14, orderId: 30, amount: 125 }
    });
  });

  it('does not deliver while an approval is still unresolved', async () => {
    tx.priceApproval.count.mockResolvedValue(1);
    const request = new Request('http://localhost/api/rider/orders/30', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deliver' })
    });
    const response = await PATCH(request, { params: { id: '30' }, user: { id: 9 } });

    expect(response.status).toBe(409);
    expect(tx.bill.create).not.toHaveBeenCalled();
    expect(tx.riderEarning.create).not.toHaveBeenCalled();
  });
});
