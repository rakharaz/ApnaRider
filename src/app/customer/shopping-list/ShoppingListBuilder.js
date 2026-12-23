'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/clientApi';

export default function ShoppingListBuilder({ cityId, cityName }) {
  const router = useRouter();
  const [rates, setRates] = useState([]);
  const [qty, setQty] = useState({}); // itemId -> text typed by the customer
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cityId) { setLoading(false); setError('Your account has no city.'); return; }
    api(`/api/rates?cityId=${cityId}`)
      .then((d) => setRates(d.rates))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [cityId]);

  // lines the customer has filled in, with the estimated price
  const lines = useMemo(
    () => rates.map((r) => ({ ...r, q: parseFloat(qty[r.itemId]) })).filter((r) => r.q > 0).map((r) => ({ ...r, total: Math.round(r.price * r.q) })),
    [rates, qty]
  );
  const total = lines.reduce((sum, l) => sum + l.total, 0);

  const groups = useMemo(() => {
    const map = new Map();
    rates.forEach((r) => map.set(r.category, [...(map.get(r.category) || []), r]));
    return [...map.entries()];
  }, [rates]);

  async function placeOrder() {
    setError('');
    setPlacing(true);
    try {
      const data = await api('/api/customer/orders', {
        method: 'POST',
        body: JSON.stringify({ items: lines.map((l) => ({ itemId: l.itemId, quantity: l.q })), notes })
      });
      router.push(`/customer/orders/${data.order.id}`);
    } catch (e) {
      setError(e.message);
      setPlacing(false);
    }
  }

  if (loading) return <p className="text-slate-500">Loading rates…</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <div>
          <h1 className="text-2xl font-bold">Shopping list</h1>
          <p className="text-sm text-slate-500">Official rates for {cityName}. Type a quantity next to every item you want.</p>
        </div>
        {groups.length === 0 && !error && <p className="card text-slate-500">No rates are available for your city yet.</p>}
        {groups.map(([category, items]) => (
          <div key={category} className="card">
            <h2 className="mb-3 font-semibold text-brand-700">{category}</h2>
            <div className="divide-y divide-slate-100">
              {items.map((r) => (
                <div key={r.itemId} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <p className="font-medium">{r.name}</p>
                    <p className="text-xs text-slate-500">Rs {r.price} per {r.unit}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number" min="0" step="0.5" inputMode="decimal" placeholder="0"
                      value={qty[r.itemId] || ''}
                      onChange={(e) => setQty({ ...qty, [r.itemId]: e.target.value })}
                      className="input !w-24 text-right"
                    />
                    <span className="w-12 text-xs text-slate-500">{r.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="lg:sticky lg:top-4 lg:self-start">
        <div className="card space-y-3">
          <h2 className="font-semibold">Estimated bill</h2>
          {lines.length === 0 ? (
            <p className="text-sm text-slate-500">Your list is empty.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {lines.map((l) => (
                <li key={l.itemId} className="flex justify-between gap-2">
                  <span>{l.name} × {l.q} {l.unit}</span>
                  <span className="font-medium">Rs {l.total}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-3 text-lg font-bold">
            <span>Total</span>
            <span className="text-brand-700">Rs {total}</span>
          </div>
          <textarea className="input" rows={2} maxLength={500} placeholder="Note for the rider (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className="btn w-full" disabled={lines.length === 0 || placing} onClick={placeOrder}>
            {placing ? 'Placing order…' : 'Place order'}
          </button>
          <p className="text-xs text-slate-500">This is an estimate at official rates. Final prices are confirmed when the rider shops.</p>
        </div>
      </div>
    </div>
  );
}
