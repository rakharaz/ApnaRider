import { prisma } from './db';
import { getOrSet } from './cache';

export const CITIES_KEY = 'cities:active';
const CITIES_TTL = 300; // 5 minutes

// Active cities change rarely but are read on every registration page view -> good cache candidate
export function getActiveCitiesInfo() {
  return getOrSet(CITIES_KEY, CITIES_TTL, () =>
    prisma.city.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } })
  );
}

export async function getActiveCities() {
  return (await getActiveCitiesInfo()).value;
}
