import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { isValidEmail } from '@/lib/validators';
import { checkSendOtpRateLimit, createAndSendOtp, getClientIp, OTP_PURPOSES } from '@/lib/otp';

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
  const purpose = String(body.purpose || '').trim().toUpperCase();
  if (!isValidEmail(email)) return bad('Enter a valid email address.');
  if (!OTP_PURPOSES.includes(purpose)) return bad('Invalid OTP purpose.');

  try {
    const rateLimit = await checkSendOtpRateLimit({ email, purpose, ip: getClientIp(req) });
    if (!rateLimit.ok) {
      return purpose === 'RESET_PASSWORD'
        ? NextResponse.json({ ok: true })
        : bad(rateLimit.error, 429);
    }

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (purpose === 'REGISTER' && existingUser) {
      return bad('This email is already registered.', 409);
    }
    if (purpose === 'RESET_PASSWORD' && !existingUser) {
      return NextResponse.json({ ok: true });
    }

    await createAndSendOtp({ email, purpose });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[auth/send-otp]', error);
    return bad('Unable to send an OTP right now. Please try again later.', 500);
  }
}
