import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidateAllRates } from '@/lib/rates';
import { validateToleranceInput } from '@/lib/settings';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// PATCH /api/admin/categories/:id   body: { toleranceType, toleranceValue } (both null to clear override)   (ADMIN only)
export const PATCH = withAuth(['ADMIN'], async (req, { params }) => {
  const id = Number(params.id);
  if (!id) return bad('Invalid category id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }

  if (body.toleranceType === undefined && body.toleranceValue === undefined) {
    return bad('Nothing to update');
  }

  const tol = validateToleranceInput(body.toleranceType ?? null, body.toleranceValue ?? null, true);
  if (tol.error) return bad(tol.error);

  if (!(await prisma.category.findUnique({ where: { id } }))) {
    return bad('Category not found', 404);
  }

  const category = await prisma.category.update({
    where: { id },
    data: { toleranceType: tol.toleranceType, toleranceValue: tol.toleranceValue }
  });
  await invalidateAllRates();
  return NextResponse.json({ category });
});
