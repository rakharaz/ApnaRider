'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';
import StatusBadge from '@/components/StatusBadge';

export default function OrdersList() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () => api('/api/customer/orders?limit=20').then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    load();
    const timer = setInterval(load, 10000); // refresh the statuses every 10 seconds
    return () => { alive = false; clearInterval(timer); };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">My orders</h1>
        <Link href="/customer/shopping-list" className="btn">New order</Link>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="text-slate-500">Loading…</p>}
      {data && data.orders.length === 0 && <p className="card text-slate-500">You have not placed any order yet.</p>}
      <div className="space-y-3">
        {data && data.orders.map((o) => (
          <Link key={o.id} href={`/customer/orders/${o.id}`} className="card flex items-center justify-between hover:border-brand-500">
            <div>
              <p className="font-semibold">Order #{o.id}</p>
              <p className="text-xs text-slate-500">{new Date(o.createdAt).toLocaleString()} • {o._count.items} items</p>
            </div>
            <div className="text-right">
              <StatusBadge status={o.status} />
              <p className="mt-1 text-sm font-medium">Rs {o.estimatedTotal}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
