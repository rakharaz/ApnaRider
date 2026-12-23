import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidateAllRates } from '@/lib/rates';

const UNITS = ['kg', 'dozen', 'litre', 'piece', 'pack'];
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// GET /api/admin/items   (ADMIN) all items + categories
export const GET = withAuth(['ADMIN'], async () => {
  const [items, categories] = await Promise.all([
    prisma.item.findMany({ orderBy: [{ categoryId: 'asc' }, { name: 'asc' }], include: { category: { select: { name: true } } } }),
    prisma.category.findMany({ orderBy: { name: 'asc' } })
  ]);
  return NextResponse.json({ units: UNITS, categories, items });
});

// POST /api/admin/items   body: { "name": "Spinach", "unit": "kg", "categoryId": 1 }   (ADMIN)
export const POST = withAuth(['ADMIN'], async (req) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const name = String(body.name || '').trim();
  const categoryId = Number(body.categoryId);
  if (name.length < 2 || name.length > 60) return bad('Item name must be 2-60 characters');
  if (!UNITS.includes(body.unit)) return bad(`unit must be one of: ${UNITS.join(', ')}`);
  if (!(await prisma.category.findUnique({ where: { id: categoryId || -1 } }))) return bad('Category not found');
  if (await prisma.item.findUnique({ where: { name } })) return bad('An item with this name already exists', 409);

  const item = await prisma.item.create({ data: { name, unit: body.unit, categoryId } });
  await invalidateAllRates();
  return NextResponse.json({ item }, { status: 201 });
});
