'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/clientApi';
import StatusBadge from '@/components/StatusBadge';
import OrderChat from '@/components/OrderChat';

const AVAILABILITY = [
  ['AVAILABLE', 'Available', 'bg-emerald-600 text-white'],
  ['BUSY', 'Busy', 'bg-amber-500 text-white'],
  ['OFFLINE', 'Offline', 'bg-slate-500 text-white']
];

// next button(s) for every status
const ACTIONS = {
  ASSIGNED: [['accept', 'Accept', 'btn'], ['decline', 'Decline', 'btn-outline']],
  ACCEPTED: [['start', 'Start shopping', 'btn']],
  PURCHASED: [['out', 'Out for delivery', 'btn']],
  OUT_FOR_DELIVERY: [['deliver', 'Mark delivered', 'btn']]
};

const ITEM_STATUSES = [
  ['', 'Select item status'],
  ['PURCHASED', 'Purchased'],
  ['UNAVAILABLE', 'Unavailable'],
  ['SUBSTITUTED', 'Substituted'],
  ['SKIPPED', 'Skipped (customer decision)']
];

export default function RiderOrders() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const locationWatch = useRef(null);

  const stopLocationSharing = useCallback(() => {
    if (locationWatch.current && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatch.current);
      locationWatch.current = null;
    }
  }, []);

  const load = useCallback(() => api('/api/rider/orders').then((next) => {
    setData(next);
    setError('');
  }).catch((e) => setError(e.message)), []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000); // new orders appear by themselves
    return () => clearInterval(timer);
  }, [load]);

  const shouldShareLocation = Boolean(data && data.verification === 'APPROVED' &&
    (data.availability === 'AVAILABLE' || data.active.length > 0));

  useEffect(() => {
    if (!shouldShareLocation || !navigator.geolocation) {
      if (shouldShareLocation && !navigator.geolocation) setNotice('GPS unavailable. Enter a manual location below.');
      stopLocationSharing();
      return undefined;
    }

    let active = true;
    let lastSentAt = 0;
    setNotice('Sharing your live location while available or handling active orders.');
    const watchId = navigator.geolocation.watchPosition((position) => {
      if (!active || Date.now() - lastSentAt < 10000) return;
      lastSentAt = Date.now();
      api('/api/rider/location', {
        method: 'PATCH',
        body: JSON.stringify({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        })
      }).catch((e) => {
        if (active) setError(e.message);
      });
    }, (locationError) => {
      if (active) setNotice(`GPS unavailable. Enter a manual location below. ${locationError.message || ''}`.trim());
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    locationWatch.current = watchId;
    return () => {
      active = false;
      stopLocationSharing();
    };
  }, [shouldShareLocation, stopLocationSharing]);

  async function setManualLocation() {
    setError('');
    setNotice('');
    try {
      const latitude = Number(manualLatitude);
      const longitude = Number(manualLongitude);
      await api('/api/rider/location', {
        method: 'PATCH',
        body: JSON.stringify({ latitude, longitude })
      });
      setNotice('Manual location shared with customers who can view your active order or nearby rider list.');
    } catch (e) {
      setError(e.message);
    }
  }

  async function setAvailability(value) {
    setBusy(true); setError('');
    try { await api('/api/rider/availability', { method: 'PATCH', body: JSON.stringify({ availability: value }) }); await load(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  }

  async function act(id, action) {
    setBusy(true); setError('');
    try {
      await api(`/api/rider/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) });
      await load();
    }
    catch (e) { setError(e.message); await load(); }
    setBusy(false);
  }

  function updateItem(orderId, itemId, field, value) {
    setDrafts((current) => ({
      ...current,
      [orderId]: {
        ...current[orderId],
        [itemId]: { ...current[orderId]?.[itemId], [field]: value }
      }
    }));
  }

  function itemDraft(order, item) {
    return {
      itemStatus: item.itemStatus === 'PENDING' ? '' : item.itemStatus,
      actualRate: item.actualRate ?? '',
      substitutionNote: item.substitutionNote || '',
      ...drafts[order.id]?.[item.id]
    };
  }

  async function submitMarketPrices(order) {
    setBusy(true); setError(''); setNotice('');
    try {
      const items = order.items.map((item) => {
        const draft = itemDraft(order, item);
        return {
          orderItemId: item.id,
          itemStatus: draft.itemStatus,
          actualRate: draft.actualRate,
          substitutionNote: draft.substitutionNote
        };
      });
      const result = await api(`/api/rider/orders/${order.id}/items`, {
        method: 'PATCH',
        body: JSON.stringify({ items })
      });
      setDrafts((current) => ({ ...current, [order.id]: {} }));
      setNotice(result.approvalsRequired
        ? `${result.approvalsRequired} price difference(s) sent to the customer for approval.`
        : 'Market prices saved. You can now mark the order out for delivery.');
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  async function uploadSlip(order, item, fileInput) {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      form.append('file', file);
      await api(`/api/rider/orders/${order.id}/items/${item.id}/slip`, { method: 'POST', body: form });
      setNotice(`Receipt saved for ${item.name}.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
    fileInput.value = '';
    setBusy(false);
  }

  if (!data) return error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : <p className="text-slate-500">Loading…</p>;

  const approved = data.verification === 'APPROVED';

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">My orders</h1>

      <div className="card">
        <h2 className="mb-2 font-semibold">Availability</h2>
        {!approved && <p className="mb-2 text-sm text-amber-700">Your account must be approved by the Admin before you can receive orders.</p>}
        <div className="flex flex-wrap gap-2">
          {AVAILABILITY.map(([value, label, active]) => (
            <button
              key={value}
              disabled={busy || !approved}
              onClick={() => setAvailability(value)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${data.availability === value ? active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'} disabled:opacity-50`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Orders are given only to riders who are Available. You can carry at most 3 orders at the same time.</p>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
      {approved && (data.availability === 'AVAILABLE' || data.active.length > 0) && (
        <div className="card space-y-3">
          <div>
            <h2 className="font-semibold">Live location sharing</h2>
            <p className="text-sm text-slate-600">Your location updates automatically while Available or carrying an active order. If GPS is blocked, share a manual pin.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input className="input" type="number" step="any" min="-90" max="90" placeholder="Latitude" value={manualLatitude} onChange={(e) => setManualLatitude(e.target.value)} />
            <input className="input" type="number" step="any" min="-180" max="180" placeholder="Longitude" value={manualLongitude} onChange={(e) => setManualLongitude(e.target.value)} />
            <button type="button" className="btn-outline" disabled={busy} onClick={setManualLocation}>Share manual pin</button>
          </div>
        </div>
      )}

      <section className="space-y-4">
        <h2 className="font-semibold">Incoming requests ({data.incomingOrders.length})</h2>
        {data.incomingOrders.length === 0 ? (
          <p className="card text-sm text-slate-500">No incoming requests right now. Stay Available to receive city orders.</p>
        ) : data.incomingOrders.map((request) => (
          <article key={request.id} className="card space-y-3 border-l-4 border-l-emerald-500" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">New order request #{request.id}</h3>
                <p className="text-sm text-slate-600">Customer: {request.customer.name} • {new Date(request.createdAt).toLocaleTimeString()}</p>
              </div>
              <p className="font-semibold text-brand-700">Rs {request.estimatedTotal}</p>
            </div>
            <p className="text-sm text-slate-600">Deliver to: {request.address?.fullAddress || 'Address not provided'}</p>
            <p className="text-sm text-slate-600">{request.items.map((item) => `${item.name} × ${item.quantity} ${item.unit}`).join(' · ')}</p>
            {request.notes && <p className="text-sm text-slate-600">Customer note: {request.notes}</p>}
            <OrderChat orderId={request.id} canShareContact contactPhone={data.contactPhone} initiallyOpen={false} />
            <button type="button" className="btn" disabled={busy} onClick={() => act(request.id, 'accept-request')}>Accept request</button>
          </article>
        ))}
      </section>

      <div className="space-y-4">
        <h2 className="font-semibold">Active orders ({data.active.length})</h2>
        {data.active.length === 0 && <p className="card text-slate-500">No active orders. Stay Available to receive new orders.</p>}
        {data.active.map((o) => (
          <div key={o.id} className="card space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Order #{o.id} • {o.customer.name}</p>
              <StatusBadge status={o.status} />
            </div>
            <p className="text-sm text-slate-600">Deliver to: {o.address?.fullAddress || '—'}</p>
            {o.status === 'OUT_FOR_DELIVERY' && <p className="text-xs text-slate-500">Your live location is shared automatically with this order’s customer.</p>}
            {o.notes && <p className="text-sm text-slate-600">Customer note: {o.notes}</p>}
            <ul className="divide-y divide-slate-100 text-sm">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between py-1">
                  <span>{i.name} × {i.quantity} {i.unit}</span>
                  <span className="text-right text-slate-500">
                    official Rs {i.officialRate}/{i.unit}
                    {i.actualRate !== null && <span className="block">actual Rs {i.actualRate}/{i.unit}</span>}
                    {i.slipImageUrl && (
                      <a className="block text-xs text-brand-700 underline" href={i.slipImageUrl} target="_blank" rel="noreferrer">
                        View uploaded receipt
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <OrderChat orderId={o.id} canShareContact contactPhone={data.contactPhone} />
            {['SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED'].includes(o.status) && (
              <section className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div>
                  <h3 className="font-semibold">Market prices and receipts</h3>
                  {o.status === 'AWAITING_APPROVAL' ? (
                    <p className="text-xs text-rose-700">Wait for customer approval before continuing to delivery.</p>
                  ) : o.status === 'PURCHASED' ? (
                    <p className="text-xs text-slate-500">Shopping is complete. Add any remaining slip photos before delivery.</p>
                  ) : (
                    <p className="text-xs text-slate-500">Price increases beyond the configured tolerance require customer approval.</p>
                  )}
                </div>
                {o.items.map((item) => {
                  const draft = itemDraft(o, item);
                  const canEdit = o.status === 'SHOPPING' && item.itemStatus === 'PENDING';
                  const needsPrice = ['PURCHASED', 'SUBSTITUTED'].includes(draft.itemStatus);
                  return (
                    <div key={item.id} className="space-y-2 border-t border-slate-100 pt-3">
                      <p className="text-sm font-medium">{item.name} × {item.quantity} {item.unit}</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          className="input"
                          value={draft.itemStatus}
                          disabled={!canEdit || busy || item.itemStatus === 'SKIPPED'}
                          onChange={(e) => updateItem(o.id, item.id, 'itemStatus', e.target.value)}
                        >
                          {ITEM_STATUSES.map(([value, label]) => <option key={value || 'empty'} value={value}>{label}</option>)}
                        </select>
                        {needsPrice && (
                          <input
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            className="input"
                            placeholder={`Actual price per ${item.unit} (PKR)`}
                            value={draft.actualRate}
                            disabled={!canEdit || busy}
                            onChange={(e) => updateItem(o.id, item.id, 'actualRate', e.target.value)}
                          />
                        )}
                        {draft.itemStatus === 'SUBSTITUTED' && (
                          <input
                            className="input sm:col-span-2"
                            maxLength={180}
                            placeholder="Replacement item or substitution note"
                            value={draft.substitutionNote}
                            disabled={!canEdit || busy}
                            onChange={(e) => updateItem(o.id, item.id, 'substitutionNote', e.target.value)}
                          />
                        )}
                      </div>
                      {['PURCHASED', 'SUBSTITUTED'].includes(item.itemStatus) && (
                        <label className="block text-xs text-slate-600">
                          Shop slip photo (JPEG, PNG, or WebP; max 5 MB)
                          <input
                            className="mt-1 block w-full text-sm"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={busy}
                            onChange={(e) => uploadSlip(o, item, e.currentTarget)}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
                {o.status === 'SHOPPING' && (
                  <button className="btn" disabled={busy} onClick={() => submitMarketPrices(o)}>
                    Save market prices
                  </button>
                )}
              </section>
            )}
            <div className="flex items-center justify-between">
              <p className="font-medium">Estimated total: Rs {o.estimatedTotal}</p>
              <div className="flex gap-2">
                {(ACTIONS[o.status] || []).map(([action, label, cls]) => (
                  <button key={action} className={cls} disabled={busy} onClick={() => act(o.id, action)}>{label}</button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Rider earnings</h2>
          <p className="text-sm font-semibold text-brand-700">Total earned: Rs {data.totalEarnings}</p>
        </div>
        <h3 className="mb-2 text-sm font-medium text-slate-600">Last deliveries</h3>
        {data.history.length === 0 ? <p className="text-sm text-slate-500">Nothing delivered yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="grid gap-1 py-1.5 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                <span>Order #{h.id}</span>
                {h.items.length > 0 && (
                  <div className="flex flex-wrap gap-x-3">
                    {h.items.map((item) => (
                      <a key={item.id} className="text-xs text-brand-700 underline" href={item.slipImageUrl} target="_blank" rel="noreferrer">
                        Receipt: {item.name}
                      </a>
                    ))}
                  </div>
                )}
                <span className="text-right text-slate-500">{new Date(h.deliveredAt).toLocaleString()} • earned Rs {h.earning?.amount ?? 0}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
