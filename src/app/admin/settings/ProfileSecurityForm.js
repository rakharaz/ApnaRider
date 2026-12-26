'use client';

import { useState } from 'react';
import { api } from '@/lib/clientApi';
import PasswordInput from '@/components/PasswordInput';

export default function ProfileSecurityForm({ initialProfile }) {
  const [profile, setProfile] = useState(initialProfile);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const data = await api('/api/admin/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          email: profile.email,
          mobile: profile.mobile,
          currentPassword,
          newPassword
        })
      });
      setProfile(data.profile);
      setCurrentPassword('');
      setNewPassword('');
      setMessage(newPassword ? 'Profile and password updated. Other sessions have been signed out.' : 'Profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card space-y-5">
      <div>
        <h2 className="text-xl font-bold">Profile &amp; Security</h2>
        <p className="text-sm text-slate-500">Update admin contact details and account password.</p>
      </div>
      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Email</label>
          <input
            type="email"
            className="input"
            value={profile.email || ''}
            onChange={(e) => setProfile({ ...profile, email: e.target.value })}
            required
          />
        </div>
        <div>
          <label className="label">Mobile number</label>
          <input
            className="input"
            value={profile.mobile || ''}
            onChange={(e) => setProfile({ ...profile, mobile: e.target.value })}
            required
          />
        </div>
        <div>
          <label className="label">Current password</label>
          <PasswordInput
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Required to change password"
          />
        </div>
        <div>
          <label className="label">New password</label>
          <PasswordInput
            autoComplete="new-password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Leave blank to keep current password"
          />
        </div>
        <div className="sm:col-span-2 flex justify-end border-t border-slate-100 pt-4">
          <button type="submit" className="btn" disabled={saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>
    </section>
  );
}
