import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { activeCounts } from '@/lib/orders';

// GET /api/admin/riders?cityId=3   (ADMIN) approved riders with their current workload (used by the assign dropdown)
export const GET = withAuth(['ADMIN'], async (req) => {
  const cityId = Number(req.nextUrl.searchParams.get('cityId'));
  const riders = await prisma.riderProfile.findMany({
    where: { verification: 'APPROVED', ...(cityId ? { cityId } : {}) },
    select: { id: true, cityId: true, availability: true, vehicleType: true, user: { select: { name: true } }, city: { select: { name: true } } },
    orderBy: { id: 'asc' }
  });
  const counts = await activeCounts(riders.map((r) => r.id));
  return NextResponse.json({
    riders: riders.map((r) => ({ id: r.id, name: r.user.name, city: r.city.name, cityId: r.cityId, availability: r.availability, vehicleType: r.vehicleType, activeOrders: counts.get(r.id) || 0 }))
  });
});
