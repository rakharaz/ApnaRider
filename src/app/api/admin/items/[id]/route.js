import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidateAllRates } from '@/lib/rates';
import { validateToleranceInput } from '@/lib/settings';

const UNITS = ['kg', 'dozen', 'litre', 'piece', 'pack'];
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// PATCH /api/admin/items/5   body: { "isActive": false }, { "name": "...", "unit": "kg" }, and/or { "toleranceType", "toleranceValue" }   (ADMIN)
export const PATCH = withAuth(['ADMIN'], async (req, { params }) => {
  const id = Number(params.id);
  if (!id) return bad('Invalid item id');
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }

  const data = {};
  if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 60) return bad('Item name must be 2-60 characters');
    data.name = name;
  }
  if (body.unit !== undefined) {
    if (!UNITS.includes(body.unit)) return bad(`unit must be one of: ${UNITS.join(', ')}`);
    data.unit = body.unit;
  }
  if (body.toleranceType !== undefined || body.toleranceValue !== undefined) {
    const tol = validateToleranceInput(body.toleranceType ?? null, body.toleranceValue ?? null, true);
    if (tol.error) return bad(tol.error);
    data.toleranceType = tol.toleranceType;
    data.toleranceValue = tol.toleranceValue;
  }
  if (Object.keys(data).length === 0) return bad('Nothing to update');
  if (!(await prisma.item.findUnique({ where: { id } }))) return bad('Item not found', 404);

  try {
    const item = await prisma.item.update({ where: { id }, data });
    await invalidateAllRates();
    return NextResponse.json({ item });
  } catch {
    return bad('An item with this name already exists', 409);
  }
});
