import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    riderProfile: { findUnique: vi.fn() },
    $transaction: vi.fn()
  },
  lockOrder: vi.fn(),
  touchStats: vi.fn(),
  getSystemSettings: vi.fn(),
  resolveItemTolerance: vi.fn(),
  notifyOrderStatus: vi.fn(),
  notifyPriceApprovalRequest: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({
  lockOrder: mocks.lockOrder,
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/settings', () => ({
  getSystemSettings: mocks.getSystemSettings,
  resolveItemTolerance: mocks.resolveItemTolerance
}));
vi.mock('@/lib/notifications', () => ({
  notifyOrderStatus: mocks.notifyOrderStatus,
  notifyPriceApprovalRequest: mocks.notifyPriceApprovalRequest
}));

import { PATCH } from '@/app/api/rider/orders/[id]/items/route';

describe('PATCH /api/rider/orders/:id/items', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    mocks.getSystemSettings.mockResolvedValue({
      approvalTimeoutMinutes: 5,
      defaultToleranceType: 'PERCENT',
      defaultToleranceValue: 5
    });
    mocks.resolveItemTolerance.mockReturnValue({ type: 'PERCENT', value: 5, source: 'GLOBAL' });
    mocks.prisma.riderProfile.findUnique.mockResolvedValue({ id: 14 });
    tx = {
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 30,
          status: 'SHOPPING',
          items: [{
            id: 41,
            orderId: 30,
            itemId: 11,
            name: 'Rice',
            quantity: 1,
            officialRate: 100,
            itemStatus: 'PENDING',
            approvals: [],
            item: { category: {} }
          }]
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      priceApproval: {
        count: vi.fn().mockResolvedValue(0),
        createMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      orderItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      orderStatusLog: { create: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  it('creates a pending approval and moves the order to AWAITING_APPROVAL over tolerance', async () => {
    const request = new Request('http://localhost/api/rider/orders/30/items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ orderItemId: 41, itemStatus: 'PURCHASED', actualRate: 120 }] })
    });
    const response = await PATCH(request, {
      params: { id: '30' },
      user: { id: 9 }
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'AWAITING_APPROVAL', approvalsRequired: 1 });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 30, status: 'SHOPPING' }),
      data: { status: 'AWAITING_APPROVAL' }
    }));
    expect(tx.priceApproval.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        orderId: 30,
        orderItemId: 41,
        officialRate: 100,
        actualRate: 120,
        diffAmount: 20,
        diffPercent: 20,
        toleranceType: 'PERCENT',
        toleranceValue: 5
      })]
    });
  });
});
