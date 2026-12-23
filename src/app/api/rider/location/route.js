import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { ACTIVE_STATUSES } from '@/lib/orderRules';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const PATCH = withAuth(['RIDER'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  const latitude = body?.latitude;
  const longitude = body?.longitude;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return bad('latitude must be between -90 and 90');
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return bad('longitude must be between -180 and 180');

  const profile = await prisma.riderProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, availability: true, verification: true }
  });
  if (!profile) return bad('Rider profile not found', 404);
  if (profile.verification !== 'APPROVED') return bad('Your account must be approved before sharing a location', 403);

  const activeOrders = await prisma.order.count({
    where: { riderId: profile.id, status: { in: ACTIVE_STATUSES } }
  });
  if (profile.availability !== 'AVAILABLE' && activeOrders === 0) {
    return bad('Location sharing is only enabled while available or carrying an active order', 409);
  }

  const locationUpdatedAt = new Date();
  await prisma.riderProfile.update({
    where: { id: profile.id },
    data: { currentLatitude: latitude, currentLongitude: longitude, locationUpdatedAt }
  });
  return NextResponse.json({ ok: true, locationUpdatedAt });
});
