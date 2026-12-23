'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/clientApi';
import StatusBadge from '@/components/StatusBadge';

const STATUSES = ['', 'PENDING', 'ASSIGNED', 'ACCEPTED', 'SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];

export default function AdminOrders() {
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [riders, setRiders] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const qs = new URLSearchParams({ sort, order, page: String(page), limit: '10' });
    if (status) qs.set('status', status);
    return api(`/api/admin/orders?${qs}`).then(setData).catch((e) => setError(e.message));
  }, [status, sort, order, page]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => { api('/api/admin/riders').then((d) => setRiders(d.riders)).catch(() => {}); }, [data]);

  async function assign(orderId, riderId) {
    if (!riderId) return;
    setError('');
    try { await api(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: JSON.stringify({ riderId: Number(riderId) }) }); await load(); }
    catch (e) { setError(e.message); }
  }
  async function cancel(orderId) {
    if (!window.confirm(`Cancel order #${orderId}?`)) return;
    setError('');
    try { await api(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: JSON.stringify({ cancel: true }) }); await load(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Orders</h1>
      <div className="card flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Status</label>
          <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            {STATUSES.map((s) => <option key={s} value={s}>{s || 'All'}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Sort by</label>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="createdAt">Date</option>
            <option value="estimatedTotal">Total</option>
            <option value="status">Status</option>
            <option value="id">Order number</option>
          </select>
        </div>
        <div>
          <label className="label">Order</label>
          <select className="input" value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="desc">Newest / highest first</option>
            <option value="asc">Oldest / lowest first</option>
          </select>
        </div>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>{['#', 'Customer', 'City', 'Items', 'Total', 'Status', 'Rider / assign', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Loading…</td></tr>}
            {data && data.orders.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No orders.</td></tr>}
            {data && data.orders.map((o) => {
              const canAssign = ['PENDING', 'ASSIGNED'].includes(o.status);
              const cityRiders = riders.filter((r) => r.cityId === o.cityId);
              return (
                <tr key={o.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium">{o.id}</td>
                  <td className="px-4 py-3">{o.customer}</td>
                  <td className="px-4 py-3">{o.city}</td>
                  <td className="px-4 py-3">{o.itemCount}</td>
                  <td className="px-4 py-3">Rs {o.estimatedTotal}</td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-3">
                    {canAssign ? (
                      <select className="input !py-1" value="" onChange={(e) => assign(o.id, e.target.value)}>
                        <option value="">{o.rider ? `${o.rider} (change)` : 'Assign rider…'}</option>
                        {cityRiders.map((r) => <option key={r.id} value={r.id}>{r.name} • {r.availability} • {r.activeOrders} active</option>)}
                      </select>
                    ) : (o.rider || '—')}
                  </td>
                  <td className="px-4 py-3">
                    {!['DELIVERED', 'CANCELLED'].includes(o.status) && <button className="btn-outline !px-3 !py-1" onClick={() => cancel(o.id)}>Cancel</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-slate-500">Page {data.page} of {data.totalPages} • {data.total} orders</span>
          <button className="btn-outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
