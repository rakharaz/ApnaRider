'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';

const money = (amount) => `PKR ${Number(amount).toLocaleString()}`;

function approvalLabel(item) {
  if (item.itemStatus === 'UNAVAILABLE') return 'Unavailable — excluded';
  if (item.itemStatus === 'SKIPPED') return 'Rejected / skipped — excluded';
  const approval = item.approvals.find((row) => row.actualRate === item.actualRate);
  if (approval?.decision === 'APPROVED') return 'Approved';
  return 'Within tolerance';
}

export default function BillReceipt({ id }) {
  const [bill, setBill] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/api/customer/orders/${id}/bill`).then((data) => {
    setBill(data.bill);
    setError('');
  }).catch((e) => setError(e.message)), [id]);

  useEffect(() => { load(); }, [load]);

  async function raiseDispute(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/api/customer/orders/${id}/disputes`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      setReason('');
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  if (!bill) {
    return error
      ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      : <p className="text-slate-500">Loading receipt…</p>;
  }

  const billable = bill.items.filter((item) => ['PURCHASED', 'SUBSTITUTED'].includes(item.itemStatus) && item.actualRate !== null);
  const adjustedAmount = bill.adjustments.reduce((sum, adjustment) => sum + adjustment.amount, 0);
  const activeDispute = bill.disputes.some((dispute) => ['OPEN', 'UNDER_REVIEW'].includes(dispute.status));
  const disputeWindowOpen = bill.disputeDeadline && Date.now() <= new Date(bill.disputeDeadline).getTime();

  return (
    <div className="space-y-5">
      <div className="receipt-hide-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/customer/orders/${id}`} className="text-sm text-brand-700">← Order #{id}</Link>
        <button className="btn" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      {error && <p className="receipt-hide-print rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <article className="print-receipt mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">ApnaRider</p>
            <h1 className="mt-1 text-2xl font-bold">Final bill</h1>
            <p className="mt-1 text-sm text-slate-500">Order #{id}</p>
          </div>
          <div className="text-right text-sm text-slate-600">
            <p>Delivered: {bill.deliveredAt ? new Date(bill.deliveredAt).toLocaleString() : '—'}</p>
            <p>Bill finalized: {new Date(bill.finalizedAt).toLocaleString()}</p>
            <p className="font-semibold text-slate-800">All amounts in PKR</p>
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-2">Item</th><th className="px-2">Qty</th>
                <th className="px-2">Official rate</th><th className="px-2">Actual rate</th>
                <th className="px-2">Price difference</th><th className="px-2">Approval status</th>
                <th className="py-2 pl-2 text-right">Line total</th>
              </tr>
            </thead>
            <tbody>
              {billable.map((item) => {
                const lineTotal = Math.round(item.actualRate * item.quantity);
                const difference = Math.round((item.actualRate - item.officialRate) * item.quantity);
                return (
                  <tr key={item.id} className="border-b border-slate-100 align-top">
                    <td className="py-3 pr-2 font-medium">
                      {item.name}
                      {item.substitutionNote && <span className="block text-xs font-normal text-slate-500">{item.substitutionNote}</span>}
                    </td>
                    <td className="px-2 py-3">{item.quantity} {item.unit}</td>
                    <td className="px-2 py-3">{money(item.officialRate)} / {item.unit}</td>
                    <td className="px-2 py-3">{money(item.actualRate)} / {item.unit}</td>
                    <td className="px-2 py-3">{difference >= 0 ? '+' : '−'}{money(Math.abs(difference))}</td>
                    <td className="px-2 py-3">{approvalLabel(item)}</td>
                    <td className="py-3 pl-2 text-right font-medium">{money(lineTotal)}</td>
                  </tr>
                );
              })}
              {billable.length === 0 && (
                <tr><td className="py-4 text-slate-500" colSpan={7}>No purchased items were charged.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="ml-auto max-w-sm space-y-2 border-t border-slate-200 pt-4 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{money(bill.subtotal)}</span></div>
          <div className="flex justify-between"><span>Delivery fee</span><span>{money(bill.deliveryCharge)}</span></div>
          {bill.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>−{money(bill.discount)}</span></div>}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
            <span>Grand total</span><span>{money(bill.grandTotal)}</span>
          </div>
        </div>

        {bill.slipImages.length > 0 && (
          <section className="border-t border-slate-200 pt-4">
            <h2 className="mb-2 text-sm font-semibold">Shop slips</h2>
            <div className="flex flex-wrap gap-3">
              {bill.slipImages.map((url) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="max-w-full rounded border border-slate-200 p-2 text-sm text-brand-700 underline">
                  <img src={url} alt={`Shop slip ${url.split('/').pop()}`} loading="eager" className="mb-1 max-h-48 max-w-full object-contain" />
                  {url.split('/').pop()}
                </a>
              ))}
            </div>
          </section>
        )}

        {bill.adjustments.length > 0 && (
          <section className="border-t border-slate-200 pt-4">
            <h2 className="mb-2 text-sm font-semibold">Adjustment notes (separate from the finalized bill)</h2>
            <ul className="space-y-2 text-sm">
              {bill.adjustments.map((adjustment) => (
                <li key={adjustment.id} className="flex justify-between gap-4">
                  <span>{adjustment.reason}<span className="block text-xs text-slate-500">{new Date(adjustment.createdAt).toLocaleString()}</span></span>
                  <span className="whitespace-nowrap font-medium">{adjustment.amount < 0 ? '−' : '+'}{money(Math.abs(adjustment.amount))}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                <span>Net adjustment notes</span><span>{adjustedAmount < 0 ? '−' : '+'}{money(Math.abs(adjustedAmount))}</span>
              </li>
            </ul>
          </section>
        )}
        <p className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">Thank you for using ApnaRider.</p>
      </article>

      <section className="receipt-hide-print card space-y-3">
        <div>
          <h2 className="font-semibold">Bill disputes</h2>
          <p className="text-sm text-slate-500">
            {disputeWindowOpen
              ? `You may raise a dispute until ${new Date(bill.disputeDeadline).toLocaleString()}.`
              : 'The dispute window for this bill has closed.'}
          </p>
        </div>
        {bill.disputes.map((dispute) => (
          <div key={dispute.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <p className="font-medium">Dispute #{dispute.id} · {dispute.status}</p>
            <p className="mt-1 whitespace-pre-wrap">{dispute.reason}</p>
            {dispute.resolution && <p className="mt-2 text-slate-600">Admin response: {dispute.resolution}</p>}
          </div>
        ))}
        {disputeWindowOpen && !activeDispute && (
          <form onSubmit={raiseDispute} className="space-y-2">
            <label className="block text-sm">
              Describe the issue with this bill
              <textarea
                className="input mt-1 min-h-24"
                minLength={10}
                maxLength={2000}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button className="btn" disabled={busy}>{busy ? 'Submitting…' : 'Raise dispute'}</button>
          </form>
        )}
        {activeDispute && <p className="text-sm text-amber-700">Your dispute is awaiting admin review.</p>}
      </section>
    </div>
  );
}
