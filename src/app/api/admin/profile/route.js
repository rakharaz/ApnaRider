import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { isValidEmail, isValidMobile, normalizeMobile } from '@/lib/validators';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export const PATCH = withAuth(['ADMIN'], async (req, { user }) => {
  let body;
  try {
    body = await req.json();
  } catch {
    return bad('Invalid JSON body.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Invalid JSON body.');

  const email = String(body.email || '').trim().toLowerCase();
  const mobile = normalizeMobile(body.mobile);
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (!isValidEmail(email)) return bad('Enter a valid email address.');
  if (!isValidMobile(mobile)) return bad('Enter a valid mobile number (e.g. 03001234567).');
  if (newPassword && newPassword.length < 8) return bad('New password must be at least 8 characters.');
  if (currentPassword && !newPassword) return bad('Enter a new password to change your password.');

  try {
    const duplicate = await prisma.user.findFirst({
      where: {
        id: { not: user.id },
        OR: [{ email }, { mobile }]
      },
      select: { id: true }
    });
    if (duplicate) return bad('This email or mobile number is already in use.', 409);

    let passwordHash;
    if (newPassword) {
      const account = await prisma.user.findUnique({
        where: { id: user.id },
        select: { passwordHash: true }
      });
      if (!account || !(await bcrypt.compare(currentPassword, account.passwordHash))) {
        return bad('Current password is incorrect.', 403);
      }
      passwordHash = await bcrypt.hash(newPassword, 10);
    }

    const now = new Date();
    const update = prisma.user.update({
      where: { id: user.id },
      data: { email, mobile, ...(passwordHash ? { passwordHash } : {}) },
      select: { id: true, name: true, email: true, mobile: true }
    });
    const operations = passwordHash
      ? [
          update,
          prisma.refreshToken.updateMany({
            where: { userId: user.id, revokedAt: null },
            data: { revokedAt: now }
          })
        ]
      : [update];
    const [profile] = await prisma.$transaction(operations);
    return NextResponse.json({ profile });
  } catch (error) {
    if (error?.code === 'P2002') return bad('This email or mobile number is already in use.', 409);
    console.error('[admin/profile]', error);
    return bad('Unable to update the admin profile. Please try again.', 500);
  }
});
