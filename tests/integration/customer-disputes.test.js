import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  getSystemSettings: vi.fn(),
  lockOrder: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/settings', () => ({ getSystemSettings: mocks.getSystemSettings }));
vi.mock('@/lib/orders', () => ({ lockOrder: mocks.lockOrder }));

import { POST } from '@/app/api/customer/orders/[id]/disputes/route';

describe('POST /api/customer/orders/:id/disputes', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    mocks.getSystemSettings.mockResolvedValue({ disputeWindowHours: 24 });
    tx = {
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 30,
          status: 'DELIVERED',
          deliveredAt: new Date(),
          bill: { id: 18, isFinalized: true }
        })
      },
      dispute: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 5, status: 'OPEN' })
      }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  it('allows the order owner to raise a dispute within the configured window', async () => {
    const request = new Request('http://localhost/api/customer/orders/30/disputes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'The item total does not match the shop slip.' })
    });
    const response = await POST(request, { params: { id: '30' }, user: { id: 6 } });

    expect(response.status).toBe(201);
    expect(tx.dispute.create).toHaveBeenCalledWith({
      data: {
        orderId: 30,
        billId: 18,
        customerId: 6,
        reason: 'The item total does not match the shop slip.'
      }
    });
  });

  it('rejects disputes after the configured window', async () => {
    tx.order.findFirst.mockResolvedValue({
      id: 30,
      status: 'DELIVERED',
      deliveredAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      bill: { id: 18, isFinalized: true }
    });
    const request = new Request('http://localhost/api/customer/orders/30/disputes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'The item total does not match the shop slip.' })
    });
    const response = await POST(request, { params: { id: '30' }, user: { id: 6 } });

    expect(response.status).toBe(409);
    expect(tx.dispute.create).not.toHaveBeenCalled();
  });
});
