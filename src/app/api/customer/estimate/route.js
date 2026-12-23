import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/guard';
import { getCityRates } from '@/lib/rates';
import { buildOrderLines } from '@/lib/orderRules';

// POST /api/customer/estimate   body: { "items": [{ "itemId": 1, "quantity": 2.5 }] }   (CUSTOMER)
// Returns the estimated total using the official rates of the customer's city.
export const POST = withAuth(['CUSTOMER'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (!user.cityId) return NextResponse.json({ error: 'Your account has no city' }, { status: 400 });

  const result = buildOrderLines(await getCityRates(user.cityId), body.items);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ lines: result.lines, total: result.total });
});
