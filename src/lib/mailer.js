import nodemailer from 'nodemailer';

function getSmtpConfig() {
  const user = String(process.env.SMTP_EMAIL || '').trim();
  const pass = String(process.env.SMTP_APP_PASSWORD || '').trim();
  if (!user || !pass) return null;
  return { user, pass };
}

function createTransporter(config) {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: config.user,
      pass: config.pass
    }
  });
}

export async function sendMail({ to, subject, text, html }) {
  const config = getSmtpConfig();
  if (!config) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP_EMAIL and SMTP_APP_PASSWORD must be configured in production.');
    }
    console.info('[mailer] SMTP_EMAIL / SMTP_APP_PASSWORD not configured; console fallback:', {
      to,
      subject,
      text
    });
    return { ok: true, mode: 'console' };
  }

  const transporter = createTransporter(config);
  const info = await transporter.sendMail({
    from: `"ApnaRider" <${config.user}>`,
    to,
    subject,
    text,
    html
  });
  return { ok: true, mode: 'smtp', messageId: info.messageId };
}

export function sendOtpEmail({ to, code, purpose }) {
  const isReset = purpose === 'RESET_PASSWORD';
  const actionLabel = isReset ? 'Password Reset' : 'Account Registration';
  const subject = `ApnaRider ${actionLabel} OTP: ${code}`;
  const text = [
    `Your ApnaRider ${actionLabel.toLowerCase()} verification code is: ${code}`,
    '',
    'This code expires in 10 minutes. Do not share it with anyone.',
    isReset ? 'If you did not request a password reset, you can safely ignore this email.' : ''
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;color:#0b1a33;">
      <h2 style="margin:0 0 8px;">Apna<span style="color:#ff6a00;">Rider</span></h2>
      <p style="margin:0 0 16px;color:#475569;font-size:14px;">${actionLabel} Verification Code</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:16px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#0b1a33;">
        ${code}
      </div>
      <p style="margin:16px 0 0;color:#64748b;font-size:13px;">
        This code is valid for <strong>10 minutes</strong>. Do not share it with anyone.
      </p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}
