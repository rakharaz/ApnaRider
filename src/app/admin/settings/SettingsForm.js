'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';
import ProfileSecurityForm from './ProfileSecurityForm';

export default function SettingsForm({ initialSettings, initialProfile }) {
  const [form, setForm] = useState({
    defaultToleranceType: initialSettings.defaultToleranceType || 'PERCENT',
    defaultToleranceValue: String(initialSettings.defaultToleranceValue ?? 5),
    approvalTimeoutMinutes: String(initialSettings.approvalTimeoutMinutes ?? 5),
    timeoutAction: initialSettings.timeoutAction || 'EXPIRED',
    disputeWindowHours: String(initialSettings.disputeWindowHours ?? 24),
    deliveryFeeFlat: String(initialSettings.deliveryFeeFlat ?? 100),
    deliveryFeeRule: initialSettings.deliveryFeeRule || 'FLAT'
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const data = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          defaultToleranceType: form.defaultToleranceType,
          defaultToleranceValue: Number(form.defaultToleranceValue),
          approvalTimeoutMinutes: Number(form.approvalTimeoutMinutes),
          timeoutAction: form.timeoutAction,
          disputeWindowHours: Number(form.disputeWindowHours),
          deliveryFeeFlat: Number(form.deliveryFeeFlat),
          deliveryFeeRule: form.deliveryFeeRule
        })
      });
      setForm({
        defaultToleranceType: data.settings.defaultToleranceType,
        defaultToleranceValue: String(data.settings.defaultToleranceValue),
        approvalTimeoutMinutes: String(data.settings.approvalTimeoutMinutes),
        timeoutAction: data.settings.timeoutAction,
        disputeWindowHours: String(data.settings.disputeWindowHours),
        deliveryFeeFlat: String(data.settings.deliveryFeeFlat),
        deliveryFeeRule: data.settings.deliveryFeeRule
      });
      setMessage('System settings saved.');
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <ProfileSecurityForm initialProfile={initialProfile} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">System settings</h1>
          <p className="text-sm text-slate-500">
            Configure global price tolerance, approval timeouts, bill dispute window, and delivery charges.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/rates" className="btn-outline">Item & category tolerances</Link>
          <Link href="/admin" className="btn-outline">← Admin panel</Link>
        </div>
      </div>

      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <form onSubmit={onSubmit} className="card grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label">Default price tolerance type</label>
          <select
            className="input"
            value={form.defaultToleranceType}
            onChange={(e) => setForm({ ...form, defaultToleranceType: e.target.value })}
          >
            <option value="PERCENT">Percentage (%)</option>
            <option value="FIXED_PKR">Fixed amount (PKR)</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Price increases within this tolerance are auto-accepted; lower prices are always accepted.
          </p>
        </div>

        <div>
          <label className="label">
            Default tolerance value ({form.defaultToleranceType === 'PERCENT' ? '%' : 'PKR'})
          </label>
          <input
            type="number"
            min="0"
            max={form.defaultToleranceType === 'PERCENT' ? 100 : 50000}
            required
            className="input"
            value={form.defaultToleranceValue}
            onChange={(e) => setForm({ ...form, defaultToleranceValue: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">
            Can be overridden per category or per item on the Official rates page.
          </p>
        </div>

        <div>
          <label className="label">Approval timeout (minutes)</label>
          <input
            type="number"
            min="1"
            max="120"
            required
            className="input"
            value={form.approvalTimeoutMinutes}
            onChange={(e) => setForm({ ...form, approvalTimeoutMinutes: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">How long the customer has to approve or reject a flagged price increase.</p>
        </div>

        <div>
          <label className="label">When approval times out</label>
          <select
            className="input"
            value={form.timeoutAction}
            onChange={(e) => setForm({ ...form, timeoutAction: e.target.value })}
          >
            <option value="EXPIRED">Mark expired (never auto-approve increase)</option>
            <option value="ESCALATED">Escalate to Admin for manual review</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">Excessive price increases are never approved automatically on timeout.</p>
        </div>

        <div>
          <label className="label">Bill dispute window (hours)</label>
          <input
            type="number"
            min="1"
            max="168"
            required
            className="input"
            value={form.disputeWindowHours}
            onChange={(e) => setForm({ ...form, disputeWindowHours: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">Period after delivery during which a customer may dispute a finalized bill.</p>
        </div>

        <div>
          <label className="label">Flat delivery charge (PKR)</label>
          <input
            type="number"
            min="0"
            max="10000"
            required
            className="input"
            value={form.deliveryFeeFlat}
            onChange={(e) => setForm({ ...form, deliveryFeeFlat: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">Applied to every finalized order bill (Cash on Delivery).</p>
        </div>

        <div className="sm:col-span-2 flex justify-end border-t border-slate-100 pt-4">
          <button type="submit" className="btn" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
