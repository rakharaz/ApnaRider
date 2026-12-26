'use client';

import { useState } from 'react';
import PasswordInput from '@/components/PasswordInput';

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function sendOtp() {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address before requesting an OTP.');
      return;
    }
    setError('');
    setMessage('');
    setSendingOtp(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose: 'RESET_PASSWORD' })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to send OTP.');
        return;
      }
      setOtpEmail(email.trim().toLowerCase());
      setMessage('If an account exists for this email, an OTP has been sent.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSendingOtp(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    const formElement = e.currentTarget;
    const form = new FormData(formElement);
    if (String(form.get('email')).trim().toLowerCase() !== otpEmail) {
      setError('Send an OTP to this email address before resetting your password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          otp: form.get('otp'),
          cnic: form.get('cnic'),
          newPassword: form.get('newPassword')
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to reset your password.');
        return;
      }
      setMessage('Password updated. You can now log in with your new password.');
      formElement.reset();
      setOtpEmail('');
      setEmail('');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label">Email</label>
        <div className="flex gap-2">
          <input
            name="email"
            type="email"
            className="input min-w-0 flex-1"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setOtpEmail('');
              setMessage('');
            }}
            required
          />
          <button type="button" className="btn-outline shrink-0" onClick={sendOtp} disabled={sendingOtp}>
            {sendingOtp ? 'Sending…' : 'Send OTP'}
          </button>
        </div>
      </div>
      <div>
        <label className="label">Email OTP</label>
        <input name="otp" className="input" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit code" required />
      </div>
      <div>
        <label className="label">Rider CNIC (riders only)</label>
        <input name="cnic" className="input" inputMode="numeric" maxLength={15} placeholder="Enter the CNIC on your rider account" />
      </div>
      <div>
        <label className="label">New password</label>
        <PasswordInput name="newPassword" minLength={8} placeholder="Min 8 characters" required />
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
      <button className="btn w-full" disabled={loading}>{loading ? 'Updating password…' : 'Reset password'}</button>
    </form>
  );
}
