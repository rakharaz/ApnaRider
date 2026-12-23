import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import crypto from 'crypto';
import { ACCESS_COOKIE, REFRESH_COOKIE, ACCESS_MAX_AGE, REFRESH_MAX_AGE, signAccessToken, verifyToken } from './jwt';
import { prisma } from './db';

const GRACE_MS = 10000; // allow a just-rotated refresh token for 10s (parallel requests)

export const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function dashboardFor(role) {
  return { CUSTOMER: '/customer', RIDER: '/rider', ADMIN: '/admin' }[role] || '/';
}

// ---------- reading the session (server components) ----------
export async function getSession() {
  const token = cookies().get(ACCESS_COOKIE)?.value;
  return token ? verifyToken(token) : null;
}

export async function getCurrentUser() {
  const s = await getSession();
  if (!s) return null;
  return prisma.user.findUnique({
    where: { id: Number(s.uid) },
    include: { city: true, riderProfile: true, addresses: true }
  });
}

export async function requireRole(role) {
  const user = await getCurrentUser();
  if (!user || user.status !== 'ACTIVE') redirect('/login');
  if (user.role !== role) redirect(dashboardFor(user.role));
  return user;
}

// ---------- issuing / clearing tokens (route handlers) ----------
const cookieOptions = (maxAge) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge
});

async function createRefreshToken(userId) {
  const raw = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: { userId, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + REFRESH_MAX_AGE * 1000) }
  });
  return raw;
}

// Puts a fresh access token (short) + refresh token (long) on a NextResponse
export async function issueTokens(res, user) {
  const access = await signAccessToken({ uid: user.id, role: user.role, name: user.name });
  const refresh = await createRefreshToken(user.id);
  res.cookies.set(ACCESS_COOKIE, access, cookieOptions(ACCESS_MAX_AGE));
  res.cookies.set(REFRESH_COOKIE, refresh, cookieOptions(REFRESH_MAX_AGE));
}

export function clearTokens(res) {
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
}

// Refresh-token rotation: old token is revoked, caller issues a new pair.
// Returns the user, or null if the token is invalid/expired/revoked.
export async function rotateRefreshToken(raw) {
  if (!raw) return null;
  const rec = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { user: true } });
  const now = new Date();
  if (!rec || rec.expiresAt < now || rec.user.status !== 'ACTIVE') return null;

  if (rec.revokedAt) {
    if (now - rec.revokedAt <= GRACE_MS) return rec.user; // parallel request, allow
    // an old token was reused later -> possible theft, revoke every session of this user
    await prisma.refreshToken.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: now } });
    return null;
  }
  await prisma.refreshToken.update({ where: { id: rec.id }, data: { revokedAt: now } });
  return rec.user;
}
