import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, verifyToken } from '@/lib/jwt';

const PREFIX_ROLE = { '/customer': 'CUSTOMER', '/rider': 'RIDER', '/admin': 'ADMIN' };
const HOME = { CUSTOMER: '/customer', RIDER: '/rider', ADMIN: '/admin' };

export async function middleware(req) {
  const { pathname, search } = req.nextUrl;
  const prefix = Object.keys(PREFIX_ROLE).find((p) => pathname === p || pathname.startsWith(p + '/'));
  if (!prefix) return NextResponse.next();

  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const session = access ? await verifyToken(access) : null;

  if (!session) {
    // access token missing/expired: if a refresh token exists, get a new access token first
    if (req.cookies.get(REFRESH_COOKIE)?.value) {
      const url = new URL('/api/auth/refresh', req.url);
      url.searchParams.set('next', pathname + search);
      return NextResponse.redirect(url);
    }
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (session.role !== PREFIX_ROLE[prefix]) return NextResponse.redirect(new URL(HOME[session.role] || '/', req.url));
  return NextResponse.next();
}

export const config = { matcher: ['/customer/:path*', '/rider/:path*', '/admin/:path*'] };
