import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidate } from '@/lib/cache';
import { CITIES_KEY } from '@/lib/cities';
import { ADMIN_STATS_KEY } from '@/lib/stats';

// PATCH /api/admin/cities/3   body: { "isActive": false }   (ADMIN only)
export const PATCH = withAuth(['ADMIN'], async (req, { params }) => {
  const id = Number(params.id);
  if (!id) return NextResponse.json({ error: 'Invalid city id' }, { status: 400 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (typeof body.isActive !== 'boolean') return NextResponse.json({ error: 'isActive must be true or false' }, { status: 400 });
  if (!(await prisma.city.findUnique({ where: { id } }))) return NextResponse.json({ error: 'City not found' }, { status: 404 });

  const city = await prisma.city.update({ where: { id }, data: { isActive: body.isActive } });
  await invalidate(CITIES_KEY);
  await invalidate(ADMIN_STATS_KEY);
  return NextResponse.json({ city });
});
