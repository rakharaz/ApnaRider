const BILLABLE_ITEM_STATUSES = ['PURCHASED', 'SUBSTITUTED'];

export function calculateFinalBill(items, deliveryCharge) {
  if (!Number.isInteger(deliveryCharge) || deliveryCharge < 0) {
    throw new RangeError('deliveryCharge must be a non-negative whole number');
  }

  const billableItems = items.filter((item) => BILLABLE_ITEM_STATUSES.includes(item.itemStatus));
  if (billableItems.some((item) =>
    !Number.isInteger(item.actualRate) || item.actualRate < 1 ||
    !Number.isFinite(item.quantity) || item.quantity <= 0
  )) {
    throw new RangeError('Every billable item must have a valid actual rate and quantity');
  }
  const subtotal = billableItems.reduce(
    (total, item) => total + Math.round(item.actualRate * item.quantity),
    0
  );
  const slipImages = [...new Set(billableItems.map((item) => item.slipImageUrl).filter(Boolean))];

  return {
    subtotal,
    deliveryCharge,
    discount: 0,
    grandTotal: subtotal + deliveryCharge,
    slipImages,
  };
}
