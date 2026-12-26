import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from './db';
import { sendOtpEmail } from './mailer';

export const OTP_PURPOSES = ['REGISTER', 'RESET_PASSWORD'];
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_HOURLY_LIMIT = 5;
export const OTP_MAX_ATTEMPTS = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_REQUESTS = 15;

const ipBuckets = globalThis.__apnaOtpIpBuckets || (globalThis.__apnaOtpIpBuckets = new Map());

export function getClientIp(req) {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

export function generateOtpCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function checkSendOtpRateLimit({ email, purpose, ip }) {
  const now = Date.now();
  if (ip && ip !== 'unknown') {
    const entry = ipBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      ipBuckets.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    } else if (entry.count >= IP_MAX_REQUESTS) {
      return { ok: false, error: 'Too many OTP requests from this network. Please try again later.' };
    } else {
      entry.count += 1;
    }
  }

  const oneHourAgo = new Date(now - 60 * 60 * 1000);
  const recent = await prisma.otpCode.findMany({
    where: { email, purpose, createdAt: { gte: oneHourAgo } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true }
  });

  if (recent.length > 0) {
    const elapsedMs = now - new Date(recent[0].createdAt).getTime();
    if (elapsedMs < OTP_COOLDOWN_MS) {
      const waitSecs = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsedMs) / 1000));
      return { ok: false, error: `Please wait ${waitSecs} second(s) before requesting another OTP.` };
    }
  }

  if (recent.length >= OTP_HOURLY_LIMIT) {
    return { ok: false, error: 'Maximum OTP requests reached for this hour. Please try again later.' };
  }

  return { ok: true };
}

export async function createAndSendOtp({ email, purpose, sendEmail = sendOtpEmail }) {
  const now = new Date();
  await prisma.otpCode.updateMany({
    where: { email, purpose, usedAt: null },
    data: { usedAt: now }
  });

  const code = generateOtpCode();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  await prisma.otpCode.create({
    data: { email, purpose, codeHash, expiresAt }
  });

  try {
    const mailResult = await sendEmail({ to: email, code, purpose });
    return { mailResult, expiresAt };
  } catch (error) {
    await prisma.otpCode.updateMany({
      where: { email, purpose, codeHash, usedAt: null },
      data: { usedAt: new Date() }
    });
    throw error;
  }
}

export async function verifyAndConsumeOtp({ email, purpose, code }) {
  const normalizedCode = String(code || '').trim();
  if (!/^\d{6}$/.test(normalizedCode)) {
    return { ok: false, error: 'Enter the 6-digit OTP sent to your email.' };
  }

  const now = new Date();
  const record = await prisma.otpCode.findFirst({
    where: { email, purpose, usedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' }
  });

  if (!record) {
    return { ok: false, error: 'Invalid or expired OTP code. Please request a new one.' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many incorrect OTP attempts. Please request a new OTP.' };
  }

  const match = await bcrypt.compare(normalizedCode, record.codeHash);
  if (!match) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } }
    });
    return { ok: false, error: 'Invalid OTP code.' };
  }

  const consumed = await prisma.otpCode.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() }
  });

  if (consumed.count !== 1) {
    return { ok: false, error: 'OTP code has already been used. Please request a new one.' };
  }

  return { ok: true };
}
