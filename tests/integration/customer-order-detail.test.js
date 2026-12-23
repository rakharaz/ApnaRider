import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    order: { findFirst: vi.fn(), groupBy: vi.fn() },
    riderProfile: { findMany: vi.fn() },
    priceApproval: { findMany: vi.fn() }
  },
  expireCustomerOrderApprovals: vi.fn(),
  touchStats: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/guard', () => ({ withAuth: (_roles, handler) => handler }));
vi.mock('@/lib/approvals', () => ({
  expireCustomerOrderApprovals: mocks.expireCustomerOrderApprovals
}));
vi.mock('@/lib/orders', () => ({ touchStats: mocks.touchStats }));

import { GET } from '@/app/api/customer/orders/[id]/route';

describe('GET /api/customer/orders/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.expireCustomerOrderApprovals.mockResolvedValue({
      notFound: false,
      statusChanged: false
    });
    mocks.prisma.order.findFirst.mockResolvedValue({
      id: 6,
      customerId: 7,
      cityId: 3,
      riderId: null,
      status: 'PENDING',
      estimatedTotal: 640,
      createdAt: new Date('2026-12-22T00:00:00Z'),
      notes: null,
      items: [],
      logs: [],
      approvals: [],
      city: { name: 'Lahore' },
      address: { fullAddress: 'Test address', latitude: null, longitude: null },
      rider: null
    });
    mocks.prisma.riderProfile.findMany.mockResolvedValue([{
      id: 14,
      vehicleType: 'Motorcycle',
      vehicleNo: 'ABC-123',
      rating: 4.5,
      currentLatitude: null,
      currentLongitude: null,
      locationUpdatedAt: null,
      user: { name: 'Rider' }
    }]);
    mocks.prisma.order.groupBy.mockResolvedValue([]);
  });

  it('returns order details when nearby riders have no location coordinates', async () => {
    const request = new Request('http://localhost/api/customer/orders/6');
    const response = await GET(request, { params: { id: '6' }, user: { id: 7 } });

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.order.id).toBe(6);
    expect(data.order.nearbyRiders).toEqual([expect.objectContaining({
      id: 14,
      currentLatitude: null,
      currentLongitude: null,
      distanceKm: null,
      arrivalMinutes: null
    })]);
  });
});
