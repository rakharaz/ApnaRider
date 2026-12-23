'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';

function formatTol(t) {
  if (!t || t.value === null || t.value === undefined) return '—';
  return t.type === 'PERCENT' ? `${t.value}%` : `Rs ${t.value}`;
}

export default function RatesEditor({ cities }) {
  const [cityId, setCityId] = useState(cities[0] ? cities[0].id : '');
  const [rates, setRates] = useState([]);
  const [edit, setEdit] = useState({}); // itemId -> price typed by the admin
  const [itemTol, setItemTol] = useState({}); // itemId -> { type, value }
  const [catTol, setCatTol] = useState({}); // categoryId -> { type, value }
  const [meta, setMeta] = useState({ categories: [], units: [] });
  const [form, setForm] = useState({ name: '', unit: 'kg', categoryId: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadRates = useCallback(() => {
    if (!cityId) return Promise.resolve();
    return api(`/api/admin/rates?cityId=${cityId}`)
      .then((d) => {
        setRates(d.rates);
        setEdit({});
        const nextTol = {};
        d.rates.forEach((r) => {
          nextTol[r.itemId] = {
            type: r.toleranceType || '',
            value: r.toleranceValue !== null && r.toleranceValue !== undefined ? String(r.toleranceValue) : ''
          };
        });
        setItemTol(nextTol);
      })
      .catch((e) => setError(e.message));
  }, [cityId]);

  const loadMeta = useCallback(() => {
    return api('/api/admin/items')
      .then((d) => {
        setMeta({ categories: d.categories, units: d.units });
        setForm((f) => ({ ...f, categoryId: f.categoryId || (d.categories[0] ? d.categories[0].id : '') }));
        const nextCat = {};
        d.categories.forEach((c) => {
          nextCat[c.id] = {
            type: c.toleranceType || '',
            value: c.toleranceValue !== null && c.toleranceValue !== undefined ? String(c.toleranceValue) : ''
          };
        });
        setCatTol(nextCat);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => { loadRates(); }, [loadRates]);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  function show(msg) { setMessage(msg); setError(''); setTimeout(() => setMessage(''), 3000); }

  async function savePrice(itemId, name) {
    setError('');
    try {
      await api('/api/admin/rates', { method: 'PUT', body: JSON.stringify({ cityId: Number(cityId), itemId, price: Number(edit[itemId]) }) });
      show(`Saved the new price of ${name}`);
      await loadRates();
    } catch (e) { setError(e.message); }
  }

  async function saveItemTolerance(itemId, name, clear = false) {
    setError('');
    const current = itemTol[itemId] || { type: '', value: '' };
    const payload = clear || !current.type
      ? { toleranceType: null, toleranceValue: null }
      : { toleranceType: current.type, toleranceValue: Number(current.value) };
    try {
      await api(`/api/admin/items/${itemId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      show(clear || !current.type ? `Cleared custom tolerance for ${name}` : `Saved tolerance for ${name}`);
      await loadRates();
    } catch (e) { setError(e.message); }
  }

  async function saveCategoryTolerance(categoryId, name, clear = false) {
    setError('');
    const current = catTol[categoryId] || { type: '', value: '' };
    const payload = clear || !current.type
      ? { toleranceType: null, toleranceValue: null }
      : { toleranceType: current.type, toleranceValue: Number(current.value) };
    try {
      await api(`/api/admin/categories/${categoryId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      show(clear || !current.type ? `Cleared custom tolerance for ${name}` : `Saved tolerance for ${name}`);
      await Promise.all([loadMeta(), loadRates()]);
    } catch (e) { setError(e.message); }
  }

  async function addItem(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/api/admin/items', { method: 'POST', body: JSON.stringify({ ...form, categoryId: Number(form.categoryId) }) });
      show(`Added ${form.name}. Now set its price for every city.`);
      setForm({ ...form, name: '' });
      await loadRates();
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Official rates</h1>
          <p className="text-sm text-slate-500">The reference price of every item in a city. Customers see these prices and the rider is checked against them.</p>
        </div>
        <Link href="/admin/settings" className="btn-outline">Global settings</Link>
      </div>
      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="card">
        <label className="label">City</label>
        <select className="input max-w-xs" value={cityId} onChange={(e) => setCityId(e.target.value)}>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr><th className="py-2">Item</th><th>Category</th><th>Unit</th><th>Price (Rs)</th><th></th><th>Tolerance override</th></tr>
            </thead>
            <tbody>
              {rates.map((r) => {
                const tol = itemTol[r.itemId] || { type: '', value: '' };
                return (
                  <tr key={r.itemId} className="border-t border-slate-100">
                    <td className="py-2 font-medium">{r.name}</td>
                    <td>{r.category}</td>
                    <td>{r.unit}</td>
                    <td>
                      <input
                        type="number" min="1" className="input !w-28"
                        placeholder={r.price === null ? 'not set' : ''}
                        value={edit[r.itemId] ?? (r.price ?? '')}
                        onChange={(e) => setEdit({ ...edit, [r.itemId]: e.target.value })}
                      />
                    </td>
                    <td>
                      <button className="btn !px-3 !py-1" disabled={edit[r.itemId] === undefined || edit[r.itemId] === ''} onClick={() => savePrice(r.itemId, r.name)}>Save</button>
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          className="input !w-28 !py-1 text-xs"
                          value={tol.type}
                          onChange={(e) => setItemTol({ ...itemTol, [r.itemId]: { ...tol, type: e.target.value } })}
                        >
                          <option value="">Inherit ({formatTol(r.effectiveTolerance)})</option>
                          <option value="PERCENT">%</option>
                          <option value="FIXED_PKR">PKR</option>
                        </select>
                        {tol.type && (
                          <input
                            type="number"
                            min="0"
                            className="input !w-20 !py-1 text-xs"
                            value={tol.value}
                            onChange={(e) => setItemTol({ ...itemTol, [r.itemId]: { ...tol, value: e.target.value } })}
                          />
                        )}
                        <button
                          type="button"
                          className="btn-outline !px-2 !py-1 text-xs"
                          onClick={() => saveItemTolerance(r.itemId, r.name, !tol.type)}
                        >
                          {tol.type ? 'Save' : 'Reset'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">Sample prices are loaded for testing. Replace them with the real government (district administration) rate list.</p>
      </div>

      <form onSubmit={addItem} className="card grid gap-3 sm:grid-cols-4">
        <h2 className="font-semibold sm:col-span-4">Add a new item</h2>
        <input className="input" placeholder="Item name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
          {meta.units.map((u) => <option key={u}>{u}</option>)}
        </select>
        <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
          {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn">Add item</button>
      </form>

      <div className="card space-y-3">
        <div>
          <h2 className="font-semibold">Category tolerance overrides</h2>
          <p className="text-xs text-slate-500">Overrides the global default for all items in a category unless an item has its own override.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {meta.categories.map((c) => {
            const tol = catTol[c.id] || { type: '', value: '' };
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span className="font-medium">{c.name}</span>
                <div className="flex items-center gap-2">
                  <select
                    className="input !w-36 !py-1 text-xs"
                    value={tol.type}
                    onChange={(e) => setCatTol({ ...catTol, [c.id]: { ...tol, type: e.target.value } })}
                  >
                    <option value="">Inherit global</option>
                    <option value="PERCENT">Percentage (%)</option>
                    <option value="FIXED_PKR">Fixed (PKR)</option>
                  </select>
                  {tol.type && (
                    <input
                      type="number"
                      min="0"
                      className="input !w-24 !py-1 text-xs"
                      value={tol.value}
                      onChange={(e) => setCatTol({ ...catTol, [c.id]: { ...tol, value: e.target.value } })}
                    />
                  )}
                  <button
                    type="button"
                    className="btn-outline !px-3 !py-1 text-xs"
                    onClick={() => saveCategoryTolerance(c.id, c.name, !tol.type)}
                  >
                    {tol.type ? 'Save' : 'Clear'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
