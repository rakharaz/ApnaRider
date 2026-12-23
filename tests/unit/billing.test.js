import { describe, expect, it } from 'vitest';
import { calculateFinalBill } from '@/lib/billing';

describe('calculateFinalBill', () => {
  it('charges only purchased and substituted items and includes unique shop slips', () => {
    const bill = calculateFinalBill([
      { id: 1, itemStatus: 'PURCHASED', actualRate: 120, quantity: 2, slipImageUrl: '/slips/a.jpg' },
      { id: 2, itemStatus: 'SUBSTITUTED', actualRate: 75, quantity: 1.5, slipImageUrl: '/slips/a.jpg' },
      { id: 3, itemStatus: 'UNAVAILABLE', actualRate: 300, quantity: 1, slipImageUrl: '/slips/b.jpg' },
      { id: 4, itemStatus: 'SKIPPED', actualRate: 200, quantity: 1, slipImageUrl: null },
      { id: 5, itemStatus: 'PENDING', actualRate: null, quantity: 1, slipImageUrl: null }
    ], 100);

    expect(bill).toEqual({
      subtotal: 353,
      deliveryCharge: 100,
      discount: 0,
      grandTotal: 453,
      slipImages: ['/slips/a.jpg']
    });
  });

  it('rejects invalid delivery charges', () => {
    expect(() => calculateFinalBill([], -1)).toThrow(RangeError);
  });
});
