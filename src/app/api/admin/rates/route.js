import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidateCityRates } from '@/lib/rates';
import { getSystemSettings, resolveItemTolerance } from '@/lib/settings';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// GET /api/admin/rates?cityId=3   (ADMIN) every active item with its official price in that city (null = not set yet)
export const GET = withAuth(['ADMIN'], async (req) => {
  const cityId = Number(req.nextUrl.searchParams.get('cityId'));
  if (!cityId) return bad('cityId is required');
  const [items, rates, settings] = await Promise.all([
    prisma.item.findMany({
      where: { isActive: true },
      orderBy: [{ categoryId: 'asc' }, { name: 'asc' }],
      include: { category: { select: { id: true, name: true, toleranceType: true, toleranceValue: true } } }
    }),
    prisma.officialRate.findMany({ where: { cityId } }),
    getSystemSettings()
  ]);
  const priceByItem = new Map(rates.map((r) => [r.itemId, r.price]));
  return NextResponse.json({
    cityId,
    rates: items.map((i) => ({
      itemId: i.id,
      name: i.name,
      unit: i.unit,
      categoryId: i.categoryId,
      category: i.category.name,
      price: priceByItem.get(i.id) ?? null,
      toleranceType: i.toleranceType,
      toleranceValue: i.toleranceValue,
      effectiveTolerance: resolveItemTolerance(i, i.category, settings)
    }))
  });
});

// PUT /api/admin/rates   body: { "cityId": 3, "itemId": 5, "price": 140 }   (ADMIN) create or change one official rate
export const PUT = withAuth(['ADMIN'], async (req) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const cityId = Number(body.cityId);
  const itemId = Number(body.itemId);
  const price = Math.round(Number(body.price));
  if (!cityId || !itemId) return bad('cityId and itemId are required');
  if (!Number.isFinite(price) || price < 1 || price > 100000) return bad('price must be between 1 and 100000 (PKR)');
  if (!(await prisma.city.findUnique({ where: { id: cityId } }))) return bad('City not found', 404);
  if (!(await prisma.item.findUnique({ where: { id: itemId } }))) return bad('Item not found', 404);

  const rate = await prisma.officialRate.upsert({
    where: { itemId_cityId: { itemId, cityId } },
    update: { price },
    create: { itemId, cityId, price }
  });
  await invalidateCityRates(cityId); // customers must see the new price immediately
  return NextResponse.json({ rate });
});
