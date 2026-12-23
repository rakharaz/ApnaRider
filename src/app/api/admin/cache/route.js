import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/guard';
import { cacheStats, clearCache } from '@/lib/cache';

// GET /api/admin/cache     -> hits, misses and cached keys  (ADMIN only)
export const GET = withAuth(['ADMIN'], async () => NextResponse.json(await cacheStats()));

// DELETE /api/admin/cache  -> clears the whole cache        (ADMIN only)
export const DELETE = withAuth(['ADMIN'], async () => {
  await clearCache();
  return NextResponse.json({ cleared: true });
});
