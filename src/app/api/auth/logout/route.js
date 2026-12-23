import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { REFRESH_COOKIE } from '@/lib/jwt';
import { hashToken, clearTokens } from '@/lib/auth';

export async function POST(req) {
  const raw = req.cookies.get(REFRESH_COOKIE)?.value;
  if (raw) {
    // revoke the refresh token in the database, so it can never be used again
    await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(raw), revokedAt: null }, data: { revokedAt: new Date() } });
  }
  const res = NextResponse.redirect(new URL('/login', req.url), 303);
  clearTokens(res);
  return res;
}
