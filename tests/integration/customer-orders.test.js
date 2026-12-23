import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    address: { findFirst: vi.fn() },
    order: { create: vi.fn() },
    $transaction: vi.fn()
  },
  getCityRates: vi.fn(),
  touchStats: vi.fn(),
  notifyOrderStatus: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/rates', () => ({ getCityRates: mocks.getCityRates }));
vi.mock('@/lib/orders', () => ({
  touchStats: mocks.touchStats
}));
vi.mock('@/lib/notifications', () => ({ notifyOrderStatus: mocks.notifyOrderStatus }));

import { POST } from '@/app/api/customer/orders/route';

describe('POST /api/customer/orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCityRates.mockResolvedValue([
      { itemId: 11, name: 'Rice', unit: 'kg', price: 320 }
    ]);
    mocks.prisma.address.findFirst.mockResolvedValue({ id: 5 });
    mocks.prisma.order.create.mockResolvedValue({
      id: 81,
      status: 'PENDING',
      estimatedTotal: 640
    });
    mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.prisma));
  });

  it('creates line items using the city official-rate snapshot, not client prices', async () => {
    const request = new Request('http://localhost/api/customer/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ itemId: 11, quantity: 2, price: 1, officialRate: 1 }] })
    });
    const response = await POST(request, { user: { id: 6, cityId: 3 } });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      order: { id: 81, status: 'PENDING', estimatedTotal: 640 }
    });
    expect(mocks.prisma.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        customerId: 6,
        cityId: 3,
        addressId: 5,
        estimatedTotal: 640,
        items: {
          create: [{
            itemId: 11,
            name: 'Rice',
            unit: 'kg',
            quantity: 2,
            officialRate: 320,
            lineTotal: 640
          }]
        }
      })
    }));
  });

  it('rejects items without a city rate before creating an order', async () => {
    const request = new Request('http://localhost/api/customer/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ itemId: 404, quantity: 1 }] })
    });
    const response = await POST(request, { user: { id: 6, cityId: 3 } });

    expect(response.status).toBe(400);
    expect(await response.json()).toHaveProperty('error');
    expect(mocks.prisma.order.create).not.toHaveBeenCalled();
  });

  it('logs unexpected failures and returns a server error', async () => {
    const error = new Error('database unavailable');
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.prisma.order.create.mockRejectedValue(error);
    const request = new Request('http://localhost/api/customer/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ itemId: 11, quantity: 2 }] })
    });

    const response = await POST(request, { user: { id: 6, cityId: 3 } });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Failed to place order' });
    expect(logError).toHaveBeenCalledWith('[api/customer/orders] Failed to place order', {
      customerId: 6,
      stage: 'create order and notify recipients',
      error
    });
    logError.mockRestore();
  });
});
