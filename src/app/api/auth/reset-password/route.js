import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { isValidEmail, isValidCnic, normalizeCnic } from '@/lib/validators';
import { verifyAndConsumeOtp } from '@/lib/otp';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return bad('Invalid request.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Invalid request.');

  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.otp || '').trim();
  const newPassword = String(body.newPassword || '');
  if (!isValidEmail(email)) return bad('Enter a valid email address.');
  if (newPassword.length < 8) return bad('Password must be at least 8 characters.');

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, riderProfile: { select: { cnic: true } } }
    });
    if (!user) return bad('Invalid or expired OTP code. Please request a new one.', 400);
    if (user.role === 'RIDER') {
      const cnic = normalizeCnic(body.cnic);
      if (!isValidCnic(cnic) || cnic !== user.riderProfile?.cnic) {
        return bad('Enter the CNIC registered to this rider account.');
      }
    }

    const otp = await verifyAndConsumeOtp({ email, purpose: 'RESET_PASSWORD', code });
    if (!otp.ok) return bad(otp.error);

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now }
      })
    ]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[auth/reset-password]', error);
    return bad('Unable to reset the password right now. Please try again.', 500);
  }
}
