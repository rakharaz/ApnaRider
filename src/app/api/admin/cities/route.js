import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { invalidate } from '@/lib/cache';
import { CITIES_KEY } from '@/lib/cities';
import { ADMIN_STATS_KEY } from '@/lib/stats';

// POST /api/admin/cities   body: { "name": "Sialkot" }   (ADMIN only)
export const POST = withAuth(['ADMIN'], async (req) => {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 40) return NextResponse.json({ error: 'City name must be 2-40 characters' }, { status: 400 });
  if (await prisma.city.findUnique({ where: { name } })) return NextResponse.json({ error: 'City already exists' }, { status: 409 });

  const city = await prisma.city.create({ data: { name } });
  await invalidate(CITIES_KEY); // the cached city list is now outdated
  await invalidate(ADMIN_STATS_KEY);
  return NextResponse.json({ city }, { status: 201 });
});
