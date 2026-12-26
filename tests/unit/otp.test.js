import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    otpCode: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn()
    }
  }
}));

vi.mock('@/lib/db', () => ({ prisma }));

import { createAndSendOtp, generateOtpCode, verifyAndConsumeOtp } from '@/lib/otp';

describe('email OTP handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.otpCode.updateMany.mockResolvedValue({ count: 1 });
  });

  it('creates a hashed OTP and sends the matching six-digit code', async () => {
    let stored;
    let emailedCode;
    prisma.otpCode.create.mockImplementation(async ({ data }) => {
      stored = data;
      return { id: 1, ...data };
    });

    const result = await createAndSendOtp({
      email: 'person@example.com',
      purpose: 'REGISTER',
      sendEmail: async ({ code }) => {
        emailedCode = code;
        return { ok: true };
      }
    });

    expect(generateOtpCode()).toMatch(/^\d{6}$/);
    expect(emailedCode).toMatch(/^\d{6}$/);
    expect(await bcrypt.compare(emailedCode, stored.codeHash)).toBe(true);
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(result.mailResult).toEqual({ ok: true });
  });

  it('invalidates an OTP record when its email cannot be sent', async () => {
    prisma.otpCode.create.mockResolvedValue({ id: 7 });
    const sendEmail = vi.fn().mockRejectedValue(new Error('SMTP unavailable'));

    await expect(createAndSendOtp({
      email: 'person@example.com',
      purpose: 'REGISTER',
      sendEmail
    })).rejects.toThrow('SMTP unavailable');

    expect(prisma.otpCode.updateMany).toHaveBeenCalledTimes(2);
  });

  it('consumes a matching code once and counts incorrect attempts', async () => {
    const codeHash = await bcrypt.hash('123456', 10);
    prisma.otpCode.findFirst.mockResolvedValue({ id: 4, codeHash, attempts: 0 });
    prisma.otpCode.updateMany.mockResolvedValue({ count: 1 });

    await expect(verifyAndConsumeOtp({
      email: 'person@example.com',
      purpose: 'RESET_PASSWORD',
      code: '123456'
    })).resolves.toEqual({ ok: true });
    expect(prisma.otpCode.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 4, usedAt: null }
    }));

    prisma.otpCode.update.mockResolvedValue({});
    await expect(verifyAndConsumeOtp({
      email: 'person@example.com',
      purpose: 'RESET_PASSWORD',
      code: '654321'
    })).resolves.toMatchObject({ ok: false });
    expect(prisma.otpCode.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { attempts: { increment: 1 } }
    });
  });
});
