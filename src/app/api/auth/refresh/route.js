import { NextResponse } from 'next/server';
import { REFRESH_COOKIE } from '@/lib/jwt';
import { rotateRefreshToken, issueTokens, clearTokens, dashboardFor } from '@/lib/auth';

// only allow relative paths like /customer (blocks open-redirect attacks)
const safeNext = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : null);

// Used by the middleware: renew the access token, then go back to the page
export async function GET(req) {
  const user = await rotateRefreshToken(req.cookies.get(REFRESH_COOKIE)?.value);
  if (!user) {
    const res = NextResponse.redirect(new URL('/login', req.url));
    clearTokens(res);
    return res;
  }
  const next = safeNext(req.nextUrl.searchParams.get('next')) || dashboardFor(user.role);
  const res = NextResponse.redirect(new URL(next, req.url));
  await issueTokens(res, user);
  return res;
}

// Used by API clients (JSON)
export async function POST(req) {
  const user = await rotateRefreshToken(req.cookies.get(REFRESH_COOKIE)?.value);
  if (!user) {
    const res = NextResponse.json({ error: 'Invalid or expired refresh token' }, { status: 401 });
    clearTokens(res);
    return res;
  }
  const res = NextResponse.json({ ok: true });
  await issueTokens(res, user);
  return res;
}
