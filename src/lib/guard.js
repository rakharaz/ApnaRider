import { NextResponse } from 'next/server';
import { prisma } from './db';
import { ACCESS_COOKIE, verifyToken } from './jwt';

/**
 * Role guard for API routes.
 *
 *   export const GET = withAuth(['ADMIN'], async (req, { user }) => { ... });
 *   export const GET = withAuth(null, async (req, { user }) => { ... }); // any logged-in user
 *
 * 401 Unauthorized = not logged in (no / bad / expired token)
 * 403 Forbidden    = logged in, but this role is not allowed here
 */
export function withAuth(roles, handler) {
  return async (req, ctx) => {
    const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const token = req.cookies.get(ACCESS_COOKIE)?.value || bearer;
    const session = token ? await verifyToken(token) : null;
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // re-check the database: a blocked user is rejected immediately, even with a valid token
    const user = await prisma.user.findUnique({
      where: { id: Number(session.uid) },
      select: { id: true, name: true, mobile: true, email: true, role: true, status: true, cityId: true, createdAt: true, city: { select: { name: true } } }
    });
    if (!user || user.status !== 'ACTIVE') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (roles && roles.length > 0 && !roles.includes(user.role)) {
      return NextResponse.json({ error: 'Forbidden', message: `This API is only for: ${roles.join(', ')}` }, { status: 403 });
    }
    const res = await handler(req, { ...ctx, user });
    res.headers.set('Cache-Control', 'no-store'); // private data must never be cached
    return res;
  };
}
