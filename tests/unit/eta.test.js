import { describe, expect, it } from 'vitest';
import { calculateApprovalWaitMinutes, calculateArrivalMinutes, calculateDistanceKm, calculateDeliveryEta } from '@/lib/eta';

describe('delivery ETA', () => {
  const now = new Date('2026-12-17T12:00:00Z');

  it('calculates city-rider distance and a usable arrival estimate', () => {
    const distance = calculateDistanceKm(31.52, 74.35, 31.53, 74.36);

    expect(distance).toBeGreaterThan(1);
    expect(calculateArrivalMinutes(distance)).toBeGreaterThan(0);
    expect(calculateDistanceKm(null, null, 31.53, 74.36)).toBeNull();
  });

  it('calculates remaining travel time and arrival from fresh rider and destination coordinates', () => {
    const eta = calculateDeliveryEta({
      latitude: 31.5204,
      longitude: 74.3587,
      destinationLatitude: 31.5304,
      destinationLongitude: 74.3687,
      locationUpdatedAt: now,
      approvals: [],
      now
    });

    expect(eta.distanceKm).toBeGreaterThan(1);
    expect(eta.remainingMinutes).toBeGreaterThan(0);
    expect(eta.arrivalAt.getTime()).toBe(now.getTime() + eta.remainingMinutes * 60000);
    expect(eta.approvalWaitMinutes).toBe(0);
  });

  it('withholds ETA when location data is stale or no delivery pin exists', () => {
    const eta = calculateDeliveryEta({
      latitude: 31.5,
      longitude: 74.3,
      destinationLatitude: null,
      destinationLongitude: null,
      locationUpdatedAt: new Date(now.getTime() - 3 * 60000),
      now
    });

    expect(eta).toEqual({
      distanceKm: null,
      arrivalAt: null,
      remainingMinutes: null,
      approvalWaitMinutes: 0
    });
  });

  it('reports the accumulated price-approval wait in minutes', () => {
    expect(calculateApprovalWaitMinutes([
      { requestedAt: new Date(now.getTime() - 5 * 60000), decidedAt: now },
      { requestedAt: new Date(now.getTime() - 150000), decidedAt: now }
    ], now)).toBe(8);
  });
});
