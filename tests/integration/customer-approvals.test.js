import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  lockOrder: vi.fn(),
  touchStats: vi.fn(),
  getSystemSettings: vi.fn(),
  resolveExpiredApprovals: vi.fn(),
  notifyOrderStatus: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({
  lockOrder: mocks.lockOrder,
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/settings', () => ({ getSystemSettings: mocks.getSystemSettings }));
vi.mock('@/lib/notifications', () => ({ notifyOrderStatus: mocks.notifyOrderStatus }));
vi.mock('@/lib/approvals', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    resolveExpiredApprovals: mocks.resolveExpiredApprovals
  };
});

import { POST } from '@/app/api/customer/orders/[id]/approvals/route';

describe('POST /api/customer/orders/:id/approvals', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    mocks.getSystemSettings.mockResolvedValue({ timeoutAction: 'EXPIRED' });
    mocks.resolveExpiredApprovals.mockResolvedValue({ statusChanged: false });
    tx = {
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 30,
          customerId: 6,
          status: 'AWAITING_APPROVAL'
        }),
        findUnique: vi.fn().mockResolvedValue({ status: 'AWAITING_APPROVAL' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      priceApproval: {
        findFirst: vi.fn().mockResolvedValue({
          id: 50,
          orderItemId: 41,
          decision: 'PENDING',
          expiresAt: new Date(Date.now() + 60000)
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(0)
      },
      orderItem: { update: vi.fn(), count: vi.fn().mockResolvedValue(0) },
      orderStatusLog: { create: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  async function submitDecision(decision, rejectionAction) {
    const request = new Request('http://localhost/api/customer/orders/30/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvalId: 50, decision, rejectionAction })
    });
    return POST(request, { params: { id: '30' }, user: { id: 6 } });
  }

  it('approves the price and completes the cycle as PURCHASED', async () => {
    const response = await submitDecision('APPROVED');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, decision: 'APPROVED', orderStatus: 'PURCHASED' });
    expect(tx.priceApproval.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ decision: 'APPROVED', customerAction: 'APPROVED' })
    }));
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'PURCHASED' }
    }));
  });

  it('returns to SHOPPING when the customer requests another shop', async () => {
    tx.orderItem.count.mockResolvedValue(1);
    const response = await submitDecision('REJECTED', 'FIND_ANOTHER_SHOP');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, decision: 'REJECTED_FIND_OTHER', orderStatus: 'SHOPPING' });
    expect(tx.orderItem.update).toHaveBeenCalledWith({
      where: { id: 41 },
      data: { itemStatus: 'PENDING', actualRate: null, difference: null, substitutionNote: null }
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'SHOPPING' }
    }));
  });

  it('skips a rejected item when requested and completes as PURCHASED', async () => {
    const response = await submitDecision('REJECTED', 'SKIP');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, decision: 'REJECTED_SKIP', orderStatus: 'PURCHASED' });
    expect(tx.orderItem.update).toHaveBeenCalledWith({
      where: { id: 41 },
      data: { itemStatus: 'SKIPPED' }
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'PURCHASED' }
    }));
  });
});
