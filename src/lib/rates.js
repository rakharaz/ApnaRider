import { prisma } from './db';
import { getOrSet, invalidate, invalidatePrefix } from './cache';

const TTL = 120; // seconds
export const ratesKey = (cityId) => `rates:city:${cityId}`;

// Official rates of one city (active items only), cached in Redis for 2 minutes
export function getCityRatesInfo(cityId) {
  return getOrSet(ratesKey(cityId), TTL, async () => {
    const rows = await prisma.officialRate.findMany({
      where: { cityId, item: { isActive: true } },
      select: { price: true, item: { select: { id: true, name: true, unit: true, category: { select: { id: true, name: true } } } } }
    });
    return rows
      .map((r) => ({ itemId: r.item.id, name: r.item.name, unit: r.item.unit, categoryId: r.item.category.id, category: r.item.category.name, price: r.price }))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  });
}

export async function getCityRates(cityId) {
  return (await getCityRatesInfo(cityId)).value;
}

export function invalidateCityRates(cityId) {
  return invalidate(ratesKey(cityId));
}

export function invalidateAllRates() {
  return invalidatePrefix('rates:city:');
}
