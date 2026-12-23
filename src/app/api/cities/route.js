import { NextResponse } from 'next/server';
import { getActiveCitiesInfo } from '@/lib/cities';

export const dynamic = 'force-dynamic';

// Public API. X-Cache shows whether the server cache was used; Cache-Control lets browsers/CDNs cache it too.
export async function GET() {
  const { value, hit, store } = await getActiveCitiesInfo();
  return NextResponse.json(
    { cities: value },
    { headers: { 'X-Cache': hit ? 'HIT' : 'MISS', 'X-Cache-Store': store, 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=60' } }
  );
}
