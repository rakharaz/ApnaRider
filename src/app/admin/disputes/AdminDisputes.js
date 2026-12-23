'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';

export default function AdminDisputes() {
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState({});
  const [adjustments, setAdjustments] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => api('/api/admin/disputes').then((result) => {
    setData(result);
    setError('');
  }).catch((e) => setError(e.message)), []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function resolveDispute(dispute, action) {
    const resolution = (notes[`dispute-${dispute.id}`] || '').trim();
    if (resolution.length < 3) {
      setError('Enter a resolution note (at least 3 characters).');
      return;
    }
    setBusy(`dispute-${dispute.id}`);
    setError('');
    try {
      await api('/api/admin/disputes', {
        method: 'POST',
        body: JSON.stringify({
          type: 'dispute',
          disputeId: dispute.id,
          action,
          resolution,
          adjustmentAmount: action === 'RESOLVE' ? Number(adjustments[dispute.id] || 0) : 0
        })
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  }

  async function resolveApproval(approval, decision) {
    const resolutionNote = (notes[`approval-${approval.id}`] || '').trim();
    if (resolutionNote.length < 3) {
      setError('Enter an approval resolution note (at least 3 characters).');
      return;
    }
    setBusy(`approval-${approval.id}`);
    setError('');
    try {
      await api('/api/admin/disputes', {
        method: 'POST',
        body: JSON.stringify({ type: 'approval', approvalId: approval.id, decision, resolutionNote })
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Disputes & escalations</h1>
          <p className="text-sm text-slate-500">Review customer bill disputes and timed-out price approvals.</p>
        </div>
        <Link href="/admin" className="btn-outline">← Admin panel</Link>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Bill disputes</h2>
        {!data && <p className="text-sm text-slate-500">Loading…</p>}
        {data?.disputes.length === 0 && <p className="card text-sm text-slate-500">No open bill disputes.</p>}
        {data?.disputes.map((dispute) => (
          <article key={dispute.id} className="card space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h3 className="font-semibold">Dispute #{dispute.id} · Order #{dispute.orderId}</h3>
                <p className="text-sm text-slate-500">{dispute.customer.name} · {dispute.customer.mobile} · {new Date(dispute.createdAt).toLocaleString()}</p>
              </div>
              <span className="h-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">{dispute.status}</span>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{dispute.reason}</p>
            <p className="text-sm text-slate-600">
              Bill: Rs {dispute.bill.subtotal} items + Rs {dispute.bill.deliveryCharge} delivery = Rs {dispute.bill.grandTotal}
            </p>
            <label className="block text-sm">
              Resolution note
              <textarea
                className="input mt-1 min-h-20"
                maxLength={2000}
                value={notes[`dispute-${dispute.id}`] || ''}
                onChange={(e) => setNotes((current) => ({ ...current, [`dispute-${dispute.id}`]: e.target.value }))}
              />
            </label>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                Adjustment note (PKR; negative reduces bill)
                <input
                  type="number"
                  step="1"
                  min="-100000"
                  max="100000"
                  className="input mt-1"
                  value={adjustments[dispute.id] ?? '0'}
                  onChange={(e) => setAdjustments((current) => ({ ...current, [dispute.id]: e.target.value }))}
                />
              </label>
              <button className="btn" disabled={busy === `dispute-${dispute.id}`} onClick={() => resolveDispute(dispute, 'RESOLVE')}>Resolve dispute</button>
              <button className="btn-outline !text-rose-700" disabled={busy === `dispute-${dispute.id}`} onClick={() => resolveDispute(dispute, 'REJECT')}>Reject dispute</button>
            </div>
          </article>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Escalated price approvals</h2>
        {!data && <p className="text-sm text-slate-500">Loading…</p>}
        {data?.escalatedApprovals.length === 0 && <p className="card text-sm text-slate-500">No escalated approvals.</p>}
        {data?.escalatedApprovals.map((approval) => (
          <article key={approval.id} className="card space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h3 className="font-semibold">Order #{approval.order.id} · {approval.order.customer.name}</h3>
                <p className="text-sm text-slate-600">{approval.orderItem.name} × {approval.orderItem.quantity} {approval.orderItem.unit}</p>
              </div>
              <p className="text-right text-sm font-semibold">Official Rs {approval.officialRate} → Actual Rs {approval.actualRate}<br />Difference Rs {approval.diffAmount}</p>
            </div>
            <p className="text-xs text-slate-500">Escalated {new Date(approval.requestedAt).toLocaleString()}</p>
            <label className="block text-sm">
              Admin resolution note
              <textarea
                className="input mt-1 min-h-20"
                maxLength={2000}
                value={notes[`approval-${approval.id}`] || ''}
                onChange={(e) => setNotes((current) => ({ ...current, [`approval-${approval.id}`]: e.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button className="btn" disabled={busy === `approval-${approval.id}`} onClick={() => resolveApproval(approval, 'APPROVED')}>Approve actual price</button>
              <button className="btn-outline" disabled={busy === `approval-${approval.id}`} onClick={() => resolveApproval(approval, 'REJECTED_SKIP')}>Reject and skip item</button>
              <button className="btn-outline" disabled={busy === `approval-${approval.id}`} onClick={() => resolveApproval(approval, 'REJECTED_FIND_OTHER')}>Ask rider to find another shop</button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
