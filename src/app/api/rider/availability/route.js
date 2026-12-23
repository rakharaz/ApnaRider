import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { ACTIVE_STATUSES } from '@/lib/orderRules';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// GET /api/rider/availability   (RIDER)
export const GET = withAuth(['RIDER'], async (req, { user }) => {
  const profile = await prisma.riderProfile.findUnique({ where: { userId: user.id }, select: { availability: true, verification: true } });
  return NextResponse.json(profile);
});

// PATCH /api/rider/availability   body: { "availability": "AVAILABLE" | "BUSY" | "OFFLINE" }   (RIDER)
// Going AVAILABLE makes eligible city requests appear in the rider's incoming queue.
export const PATCH = withAuth(['RIDER'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (!['AVAILABLE', 'BUSY', 'OFFLINE'].includes(body.availability)) return bad('availability must be AVAILABLE, BUSY or OFFLINE');

  const profile = await prisma.riderProfile.findUnique({ where: { userId: user.id } });
  if (!profile) return bad('Rider profile not found', 404);
  if (profile.verification !== 'APPROVED') return bad('Your account must be approved by the Admin first', 403);

  if (body.availability === 'OFFLINE') {
    const active = await prisma.order.count({ where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } } });
    if (active > 0) return bad('Finish your active orders before going offline', 409);
  }

  await prisma.riderProfile.update({ where: { id: profile.id }, data: { availability: body.availability } });
  return NextResponse.json({ availability: body.availability });
});
