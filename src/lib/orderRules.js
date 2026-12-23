// Pure business rules (no database): easy to test and easy to explain in the viva.

export const MAX_ACTIVE_ORDERS = 3; // one rider can carry at most 3 orders at the same time
export const ACTIVE_STATUSES = ['ASSIGNED', 'ACCEPTED', 'SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED', 'OUT_FOR_DELIVERY'];
export const CUSTOMER_CANCELLABLE = ['PENDING', 'ASSIGNED', 'ACCEPTED'];

// What a rider may do: action -> allowed current status and the new status
export const RIDER_ACTIONS = {
  accept: { from: 'ASSIGNED', to: 'ACCEPTED', note: 'Rider accepted the order' },
  start: { from: 'ACCEPTED', to: 'SHOPPING', note: 'Rider started shopping' },
  out: { from: 'PURCHASED', to: 'OUT_FOR_DELIVERY', note: 'Rider is on the way' },
  deliver: { from: 'OUT_FOR_DELIVERY', to: 'DELIVERED', note: 'Order delivered' }
};

export function calculatePriceDifference(officialRate, actualRate) {
  if (!Number.isInteger(officialRate) || officialRate < 1) {
    throw new RangeError('officialRate must be a positive whole number');
  }
  if (!Number.isInteger(actualRate) || actualRate < 1) {
    throw new RangeError('actualRate must be a positive whole number');
  }
  const difference = actualRate - officialRate;
  return {
    difference,
    differencePercent: (difference / officialRate) * 100
  };
}

export function isPriceIncreaseBeyondTolerance(officialRate, actualRate, tolerance) {
  if (!tolerance || !['PERCENT', 'FIXED_PKR'].includes(tolerance.type) ||
      !Number.isFinite(tolerance.value) || tolerance.value < 0) {
    throw new RangeError('A valid price tolerance is required');
  }
  const { difference } = calculatePriceDifference(officialRate, actualRate);
  if (difference <= 0) return false;
  return tolerance.type === 'PERCENT'
    ? difference * 100 > officialRate * tolerance.value
    : difference > tolerance.value;
}

export function canAssignRider(rider, order, activeOrders = 0, declinedRiderIds = []) {
  return Boolean(
    rider &&
    order &&
    rider.cityId === order.cityId &&
    rider.verification === 'APPROVED' &&
    rider.availability === 'AVAILABLE' &&
    activeOrders < MAX_ACTIVE_ORDERS &&
    !declinedRiderIds.includes(rider.id)
  );
}

// Chooses the rider with the fewest active orders (ties: lowest id). Riders at the limit are skipped.
export function pickRider(riders) {
  const free = riders
    .filter((r) => r.active < MAX_ACTIVE_ORDERS)
    .sort((a, b) => a.active - b.active || a.id - b.id);
  return free[0] || null;
}

// Turns the customer's request into priced lines. Prices ALWAYS come from the official rates, never from the browser.
export function buildOrderLines(rates, requested) {
  if (!Array.isArray(requested) || requested.length === 0) return { error: 'Add at least one item to the list' };
  if (requested.length > 50) return { error: 'A list can contain at most 50 items' };

  const byId = new Map(rates.map((r) => [r.itemId, r]));
  const seen = new Set();
  const lines = [];
  for (const row of requested) {
    const itemId = Number(row && row.itemId);
    const rate = byId.get(itemId);
    if (!rate) return { error: `Item ${row && row.itemId} is not available in your city` };
    if (seen.has(itemId)) return { error: `${rate.name} is listed twice` };
    seen.add(itemId);

    const quantity = Math.round(Number(row.quantity) * 100) / 100;
    if (!Number.isFinite(quantity) || quantity < 0.1 || quantity > 100) {
      return { error: `Quantity of ${rate.name} must be between 0.1 and 100` };
    }
    lines.push({ itemId, name: rate.name, unit: rate.unit, quantity, officialRate: rate.price, lineTotal: Math.round(rate.price * quantity) });
  }
  return { lines, total: lines.reduce((sum, l) => sum + l.lineTotal, 0) };
}
