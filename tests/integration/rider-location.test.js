import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    riderProfile: { findUnique: vi.fn() },
    $transaction: vi.fn()
  },
  lockOrder: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/orders', () => ({ lockOrder: mocks.lockOrder }));

import { PATCH } from '@/app/api/rider/orders/[id]/location/route';

describe('PATCH /api/rider/orders/:id/location', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lockOrder.mockResolvedValue(true);
    mocks.prisma.riderProfile.findUnique.mockResolvedValue({ id: 14 });
    tx = {
      order: {
        findFirst: vi.fn().mockResolvedValue({
          address: { latitude: 31.53, longitude: 74.37 },
          approvals: [{ requestedAt: new Date(Date.now() - 3 * 60000), decidedAt: new Date() }]
        })
      },
      riderProfile: { update: vi.fn() }
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
  });

  it('updates the assigned rider location and returns recalculated ETA', async () => {
    const request = new Request('http://localhost/api/rider/orders/30/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude: 31.52, longitude: 74.35 })
    });
    const response = await PATCH(request, { params: { id: '30' }, user: { id: 9 } });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.eta.remainingMinutes).toBeGreaterThan(0);
    expect(body.eta.approvalWaitMinutes).toBeGreaterThanOrEqual(0);
    expect(tx.riderProfile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 14 },
      data: expect.objectContaining({ currentLatitude: 31.52, currentLongitude: 74.35 })
    }));
    expect(tx.order.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 30, riderId: 14, status: { in: expect.arrayContaining(['ASSIGNED', 'OUT_FOR_DELIVERY']) } }
    }));
  });

  it('rejects invalid coordinates before changing location', async () => {
    const request = new Request('http://localhost/api/rider/orders/30/location', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude: 91, longitude: 74 })
    });
    const response = await PATCH(request, { params: { id: '30' }, user: { id: 9 } });

    expect(response.status).toBe(400);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});
