import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/settings', () => ({ getSystemSettings: vi.fn() }));
vi.mock('@/lib/orders', () => ({ lockOrder: vi.fn() }));
vi.mock('@/lib/notifications', () => ({
  notifyOrderStatus: vi.fn(),
  notifyEscalatedApproval: vi.fn()
}));

import { finishPriceApprovalCycle, resolveExpiredApprovals } from '@/lib/approvals';

describe('price approval lifecycle rules', () => {
  let tx;

  beforeEach(() => {
    tx = {
      order: {
        findUnique: vi.fn().mockResolvedValue({ status: 'AWAITING_APPROVAL' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        statusLog: { create: vi.fn() }
      },
      priceApproval: {
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn()
      },
      orderItem: {
        count: vi.fn().mockResolvedValue(0),
        update: vi.fn()
      },
      orderStatusLog: { create: vi.fn() },
      user: { findUnique: vi.fn().mockResolvedValue({ approvalTimeoutPref: 'DEFAULT' }) }
    };
  });

  it('keeps waiting while approvals remain and finishes when all are resolved', async () => {
    tx.priceApproval.count.mockResolvedValueOnce(1);
    expect(await finishPriceApprovalCycle(tx, 15)).toEqual({
      orderStatus: 'AWAITING_APPROVAL',
      statusChanged: false
    });

    expect(await finishPriceApprovalCycle(tx, 15)).toEqual({
      orderStatus: 'PURCHASED',
      statusChanged: true
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 15, status: 'AWAITING_APPROVAL' },
      data: { status: 'PURCHASED' }
    }));
  });

  it('returns to shopping for unresolved skipped-for-replacement items', async () => {
    tx.orderItem.count.mockResolvedValue(1);
    const result = await finishPriceApprovalCycle(tx, 15);

    expect(result).toEqual({ orderStatus: 'SHOPPING', statusChanged: true });
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'SHOPPING' }
    }));
  });

  it('applies the configured timeout default by skipping expired items', async () => {
    const expiredAt = new Date('2025-01-01T00:00:00Z');
    tx.priceApproval.findMany.mockResolvedValue([{ id: 8, orderItemId: 4 }]);
    const result = await resolveExpiredApprovals(
      tx,
      { id: 15, customerId: 6, status: 'AWAITING_APPROVAL' },
      { timeoutAction: 'EXPIRED' },
      expiredAt
    );

    expect(result).toEqual({ expiredCount: 1, statusChanged: true, orderStatus: 'PURCHASED' });
    expect(tx.priceApproval.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 8, decision: 'PENDING' },
      data: expect.objectContaining({ decision: 'EXPIRED', customerAction: 'SKIP', decidedAt: expiredAt })
    }));
    expect(tx.orderItem.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { itemStatus: 'SKIPPED' }
    });
  });

  it('keeps escalated timeouts unresolved for admin review', async () => {
    tx.priceApproval.findMany.mockResolvedValue([{ id: 8, orderItemId: 4 }]);
    tx.priceApproval.count.mockResolvedValue(1);
    const result = await resolveExpiredApprovals(
      tx,
      { id: 15, customerId: 6, status: 'AWAITING_APPROVAL' },
      { timeoutAction: 'ESCALATED' },
      new Date('2025-01-01T00:00:00Z')
    );

    expect(result).toEqual({ expiredCount: 1, statusChanged: false, orderStatus: 'AWAITING_APPROVAL' });
    expect(tx.priceApproval.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ decision: 'ESCALATED', customerAction: 'ESCALATE' })
    }));
    expect(tx.orderItem.update).not.toHaveBeenCalled();
  });
});
