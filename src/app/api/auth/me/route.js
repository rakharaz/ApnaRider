import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ACCESS_COOKIE, verifyToken } from '@/lib/jwt';

// Protected API: needs a valid access token (cookie or "Authorization: Bearer <token>")
export async function GET(req) {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const token = req.cookies.get(ACCESS_COOKIE)?.value || bearer;
  const session = token ? await verifyToken(token) : null;
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = await prisma.user.findUnique({
    where: { id: Number(session.uid) },
    select: { id: true, name: true, mobile: true, email: true, role: true, status: true, createdAt: true, city: { select: { name: true } } }
  });
  if (!user || user.status !== 'ACTIVE') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ user });
}
