import { NextResponse } from 'next/server';
import { getCityRatesInfo } from '@/lib/rates';

export const dynamic = 'force-dynamic';

// GET /api/rates?cityId=3   (public) official rates of one city, served from the Redis cache
export async function GET(req) {
  const cityId = Number(req.nextUrl.searchParams.get('cityId'));
  if (!cityId) return NextResponse.json({ error: 'cityId is required' }, { status: 400 });
  const { value, hit, store } = await getCityRatesInfo(cityId);
  return NextResponse.json({ cityId, count: value.length, rates: value }, { headers: { 'X-Cache': hit ? 'HIT' : 'MISS', 'X-Cache-Store': store } });
}
