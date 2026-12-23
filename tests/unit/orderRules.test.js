import { describe, expect, it } from 'vitest';
import {
  ACTIVE_STATUSES,
  CUSTOMER_CANCELLABLE,
  MAX_ACTIVE_ORDERS,
  RIDER_ACTIONS,
  buildOrderLines,
  calculatePriceDifference,
  canAssignRider,
  isPriceIncreaseBeyondTolerance,
  pickRider
} from '@/lib/orderRules';

describe('price comparison rules', () => {
  it('calculates positive and negative differences from the official rate', () => {
    expect(calculatePriceDifference(200, 230)).toEqual({
      difference: 30,
      differencePercent: 15
    });
    expect(calculatePriceDifference(200, 180)).toEqual({
      difference: -20,
      differencePercent: -10
    });
  });

  it('validates rates and applies percentage or fixed tolerance only to increases', () => {
    expect(() => calculatePriceDifference(0, 10)).toThrow(RangeError);
    expect(() => calculatePriceDifference(10, 1.5)).toThrow(RangeError);
    expect(isPriceIncreaseBeyondTolerance(200, 210, { type: 'PERCENT', value: 5 })).toBe(false);
    expect(isPriceIncreaseBeyondTolerance(200, 211, { type: 'PERCENT', value: 5 })).toBe(true);
    expect(isPriceIncreaseBeyondTolerance(200, 230, { type: 'FIXED_PKR', value: 30 })).toBe(false);
    expect(isPriceIncreaseBeyondTolerance(200, 231, { type: 'FIXED_PKR', value: 30 })).toBe(true);
    expect(isPriceIncreaseBeyondTolerance(200, 150, { type: 'PERCENT', value: 0 })).toBe(false);
    expect(() => isPriceIncreaseBeyondTolerance(200, 210, { type: 'BAD', value: 5 })).toThrow(RangeError);
  });
});

describe('order creation and transitions', () => {
  const rates = [{ itemId: 7, name: 'Rice', unit: 'kg', price: 250 }];

  it('uses official rates and validates requested items and quantities', () => {
    const result = buildOrderLines(rates, [{ itemId: 7, quantity: 1.5, price: 1 }]);
    expect(result).toEqual({
      lines: [{
        itemId: 7,
        name: 'Rice',
        unit: 'kg',
        quantity: 1.5,
        officialRate: 250,
        lineTotal: 375
      }],
      total: 375
    });
    expect(buildOrderLines(rates, [])).toHaveProperty('error');
    expect(buildOrderLines(rates, [{ itemId: 8, quantity: 1 }])).toHaveProperty('error');
    expect(buildOrderLines(rates, [{ itemId: 7, quantity: 0.01 }])).toHaveProperty('error');
    expect(buildOrderLines(rates, [
      { itemId: 7, quantity: 1 },
      { itemId: 7, quantity: 2 }
    ]).error).toMatch(/listed twice/);
  });

  it('exposes valid rider actions and order-capacity status rules', () => {
    expect(RIDER_ACTIONS.accept).toEqual(expect.objectContaining({ from: 'ASSIGNED', to: 'ACCEPTED' }));
    expect(RIDER_ACTIONS.start).toEqual(expect.objectContaining({ from: 'ACCEPTED', to: 'SHOPPING' }));
    expect(RIDER_ACTIONS.out).toEqual(expect.objectContaining({ from: 'PURCHASED', to: 'OUT_FOR_DELIVERY' }));
    expect(RIDER_ACTIONS.deliver).toEqual(expect.objectContaining({ from: 'OUT_FOR_DELIVERY', to: 'DELIVERED' }));
    expect(CUSTOMER_CANCELLABLE).toEqual(['PENDING', 'ASSIGNED', 'ACCEPTED']);
    expect(ACTIVE_STATUSES).toContain('AWAITING_APPROVAL');
    expect(MAX_ACTIVE_ORDERS).toBe(3);
  });
});

describe('rider eligibility and capacity', () => {
  const rider = { id: 3, cityId: 2, verification: 'APPROVED', availability: 'AVAILABLE' };
  const order = { id: 9, cityId: 2 };

  it('rejects riders outside eligibility and capacity limits', () => {
    expect(canAssignRider(rider, order, 2)).toBe(true);
    expect(canAssignRider(rider, order, 3)).toBe(false);
    expect(canAssignRider({ ...rider, availability: 'BUSY' }, order, 0)).toBe(false);
    expect(canAssignRider({ ...rider, verification: 'PENDING' }, order, 0)).toBe(false);
    expect(canAssignRider(rider, { ...order, cityId: 8 }, 0)).toBe(false);
    expect(canAssignRider(null, order, 0)).toBe(false);
    expect(canAssignRider(rider, order, 0, [rider.id])).toBe(false);
  });

  it('chooses the least-loaded eligible rider with a stable tie break', () => {
    expect(pickRider([{ id: 4, active: 2 }, { id: 2, active: 1 }, { id: 1, active: 1 }])).toEqual({
      id: 1,
      active: 1
    });
    expect(pickRider([{ id: 1, active: 3 }])).toBeNull();
  });
});
