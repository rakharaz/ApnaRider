'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';
import StatusBadge, { STATUS_LABEL } from '@/components/StatusBadge';
import LiveOrderMap from '@/components/LiveOrderMap';
import OrderChat from '@/components/OrderChat';

const CANCELLABLE = ['PENDING', 'ASSIGNED', 'ACCEPTED'];
const MAP_STATUSES = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED', 'OUT_FOR_DELIVERY'];

export default function OrderDetail({ id }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyApprovalId, setBusyApprovalId] = useState(null);
  const [rejectionActions, setRejectionActions] = useState({});
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [selectingRiderId, setSelectingRiderId] = useState(null);
  const manualPin = useRef(false);

  const load = useCallback(() => api(`/api/customer/orders/${id}`).then((d) => {
    setOrder(d.order);
    setError('');
  }).catch((e) => setError(e.message)), [id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000); // live status: refresh every 5 seconds
    return () => clearInterval(timer);
  }, [load]);

  async function cancel() {
    if (!window.confirm('Cancel this order?')) return;
    setBusy(true);
    try {
      await api(`/api/customer/orders/${id}/cancel`, { method: 'POST' });
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  async function decideApproval(approvalId, decision) {
    setBusyApprovalId(approvalId);
    setError('');
    try {
      await api(`/api/customer/orders/${id}/approvals`, {
        method: 'POST',
        body: JSON.stringify({
          approvalId,
          decision,
          ...(decision === 'REJECTED'
            ? { rejectionAction: rejectionActions[approvalId] || 'SKIP' }
            : {})
        })
      });
      await load();
    } catch (e) {
      setError(e.message);
      await load();
    }
    setBusyApprovalId(null);
  }

  const saveDeliveryPin = useCallback(async (latitude, longitude, manual = false) => {
    if (manual) manualPin.current = true;
    setPinBusy(true);
    setPinMessage('');
    try {
      await api(`/api/customer/orders/${id}/location`, {
        method: 'PATCH',
        body: JSON.stringify({ latitude, longitude })
      });
      setPinMessage(manual ? 'Delivery pin updated from the map.' : 'Delivery pin updated from your location.');
      await load();
    } catch (e) {
      setPinMessage(e.message);
    }
    setPinBusy(false);
  }, [id, load]);

  function setDeliveryPin() {
    if (!navigator.geolocation) {
      setPinMessage('Location is not available in this browser.');
      return;
    }
    setPinBusy(true);
    navigator.geolocation.getCurrentPosition(async (position) => {
      manualPin.current = false;
      await saveDeliveryPin(position.coords.latitude, position.coords.longitude);
    }, (locationError) => {
      setPinMessage(locationError.message || 'Could not get your location.');
      setPinBusy(false);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }

  useEffect(() => {
    if (!order || !MAP_STATUSES.includes(order.status) || !navigator.geolocation) return undefined;
    let lastSentAt = 0;
    let active = true;
    const watchId = navigator.geolocation.watchPosition((position) => {
      if (!active || manualPin.current || Date.now() - lastSentAt < 15000) return;
      lastSentAt = Date.now();
      api(`/api/customer/orders/${id}/location`, {
        method: 'PATCH',
        body: JSON.stringify({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        })
      }).then(() => {
        if (active) setPinMessage('Sharing your delivery location from this device.');
        return active ? load() : undefined;
      }).catch((e) => {
        if (active) setPinMessage(e.message);
      });
    }, (locationError) => {
      if (active) setPinMessage(`GPS unavailable; click the map to set your delivery pin. ${locationError.message || ''}`.trim());
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });

    return () => {
      active = false;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [id, load, order?.status]);

  async function selectRider(riderId) {
    setSelectingRiderId(riderId);
    setError('');
    try {
      await api(`/api/customer/orders/${id}/select-rider`, {
        method: 'POST',
        body: JSON.stringify({ riderId })
      });
      await load();
    } catch (e) {
      setError(e.message);
      await load();
    }
    setSelectingRiderId(null);
  }

  if (error && !order) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!order) return <p className="text-slate-500">Loading…</p>;

  return (
    <div className="space-y-5">
      <Link href="/customer/orders" className="text-sm text-brand-700">← My orders</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Order #{order.id}</h1>
          <p className="text-sm text-slate-500">{new Date(order.createdAt).toLocaleString()} • {order.city.name}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>
      {order.status === 'DELIVERED' && (
        <Link href={`/customer/orders/${id}/bill`} className="btn">View final bill / receipt</Link>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {MAP_STATUSES.includes(order.status) && (
        <section className="card space-y-4 border-l-4 border-l-brand-600">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{order.status === 'PENDING' ? 'Nearby riders' : 'Live delivery map'}</h2>
              {order.status === 'OUT_FOR_DELIVERY' && order.eta?.remainingMinutes !== null && order.eta?.remainingMinutes !== undefined ? (
                <p className="mt-1 text-sm text-slate-700">
                  Estimated arrival <strong>{new Date(order.eta.arrivalAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</strong>
                  {' '}· <strong>{order.eta.remainingMinutes} min</strong> remaining
                </p>
              ) : order.status === 'PENDING' ? (
                <p className="mt-1 text-sm text-slate-600">Available verified riders nearby are refreshed automatically. Select one or wait for a rider to accept.</p>
              ) : order.rider ? (
                <p className="mt-1 text-sm text-slate-600">Showing your assigned rider’s latest shared location.</p>
              ) : (
                <p className="mt-1 text-sm text-slate-600">Waiting for a fresh rider location and delivery map pin.</p>
              )}
              {order.status === 'OUT_FOR_DELIVERY' && order.eta && (
                <p className="mt-1 text-xs text-slate-500">
                  Approval wait before dispatch: {order.eta.approvalWaitMinutes} min
                  {order.eta.distanceKm !== null && ` · Approx. ${order.eta.distanceKm} km away`}
                </p>
              )}
            </div>
            <button type="button" className="btn-outline" disabled={pinBusy} onClick={setDeliveryPin}>
              {pinBusy ? 'Updating pin…' : 'Use my current location'}
            </button>
          </div>
          {pinMessage && <p className="text-sm text-slate-600" role="status">{pinMessage}</p>}
          <p className="text-xs text-slate-500">Click anywhere on the map to set or adjust your delivery pin if GPS is unavailable.</p>
          <LiveOrderMap
            delivery={{ latitude: order.address?.latitude, longitude: order.address?.longitude }}
            riders={order.status === 'PENDING' ? order.nearbyRiders : []}
            assignedRider={order.status !== 'PENDING' && order.rider
              ? { latitude: order.rider.currentLatitude, longitude: order.rider.currentLongitude }
              : null}
            onSelectDelivery={(location) => saveDeliveryPin(location.latitude, location.longitude, true)}
          />
          {order.status === 'PENDING' && (
            <div className="space-y-3">
              <h3 className="font-semibold">Available riders ({order.nearbyRiders?.length || 0})</h3>
              {!order.nearbyRiders?.length ? (
                <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No verified riders are currently available nearby. Your request remains visible to eligible riders.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {order.nearbyRiders.map((rider) => (
                    <article key={rider.id} className="rounded-lg border border-slate-200 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{rider.name}</p>
                          <p className="text-sm text-slate-600">{rider.vehicleType} • {rider.vehicleNo}</p>
                        </div>
                        <span className="text-sm text-amber-700">★ {Number(rider.rating || 0).toFixed(1)}</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600">
                        {rider.distanceKm === null ? 'Distance unavailable' : `${rider.distanceKm} km away`}
                        {' · '}
                        {rider.arrivalMinutes === null ? 'ETA unavailable' : `Arrives in ~${rider.arrivalMinutes} min`}
                      </p>
                      <button
                        type="button"
                        className="btn mt-3 w-full"
                        disabled={selectingRiderId !== null}
                        onClick={() => selectRider(rider.id)}
                      >
                        {selectingRiderId === rider.id ? 'Selecting…' : 'Select rider'}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {MAP_STATUSES.includes(order.status) && <OrderChat orderId={id} />}

      {order.approvals?.length > 0 && (
        <section className="card space-y-4 border-l-4 border-l-rose-500" aria-live="polite">
          <div>
            <h2 className="text-lg font-bold text-rose-800">Price approval needed</h2>
            <p className="text-sm text-slate-600">
              These prices exceed the configured tolerance. Your response is needed before the rider can continue.
            </p>
          </div>
          {order.approvals.map((approval) => (
            <div key={approval.id} className="rounded-lg border border-rose-100 bg-rose-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{approval.orderItem.name}</p>
                  <p className="text-sm text-slate-600">
                    Quantity: {approval.orderItem.quantity} {approval.orderItem.unit}
                  </p>
                </div>
                <p className="text-right text-sm font-semibold text-rose-800">
                  +Rs {approval.diffAmount} ({approval.diffPercent.toFixed(2)}%)
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <div><dt className="text-slate-500">Official rate</dt><dd>Rs {approval.officialRate}/{approval.orderItem.unit}</dd></div>
                <div><dt className="text-slate-500">Market rate</dt><dd>Rs {approval.actualRate}/{approval.orderItem.unit}</dd></div>
                <div><dt className="text-slate-500">Respond by</dt><dd>{new Date(approval.expiresAt).toLocaleTimeString()}</dd></div>
              </dl>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  If you reject
                  <select
                    className="input mt-1"
                    value={rejectionActions[approval.id] || 'SKIP'}
                    disabled={busyApprovalId === approval.id}
                    onChange={(e) => setRejectionActions((current) => ({ ...current, [approval.id]: e.target.value }))}
                  >
                    <option value="SKIP">Skip this item</option>
                    <option value="FIND_ANOTHER_SHOP">Ask rider to find another shop</option>
                  </select>
                </label>
                <button
                  className="btn"
                  disabled={busyApprovalId === approval.id}
                  onClick={() => decideApproval(approval.id, 'APPROVED')}
                >
                  {busyApprovalId === approval.id ? 'Saving…' : 'Approve price'}
                </button>
                <button
                  className="btn-outline !text-rose-700"
                  disabled={busyApprovalId === approval.id}
                  onClick={() => decideApproval(approval.id, 'REJECTED')}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {order.status === 'AWAITING_APPROVAL' && (!order.approvals || order.approvals.length === 0) && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" aria-live="polite">
          Your price request has expired and is awaiting admin review. The rider cannot continue until it is resolved.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Items</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Item</th><th>Qty</th><th>Official rate</th><th>Actual rate</th><th className="text-right">Estimate</th></tr>
            </thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="py-2">{i.name}</td>
                  <td>{i.quantity} {i.unit}</td>
                  <td>Rs {i.officialRate}</td>
                  <td>{i.actualRate === null ? '—' : `Rs ${i.actualRate}`}</td>
                  <td className="text-right">Rs {i.lineTotal}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-bold">
                <td colSpan={4} className="py-2">Estimated total</td>
                <td className="text-right text-brand-700">Rs {order.estimatedTotal}</td>
              </tr>
            </tfoot>
          </table>
          {order.notes && <p className="mt-3 text-sm text-slate-600">Note: {order.notes}</p>}
          <p className="mt-3 text-sm text-slate-500">Deliver to: {order.address?.fullAddress || '—'}</p>
        </div>

        <div className="space-y-5">
          <div className="card">
            <h2 className="mb-2 font-semibold">Rider</h2>
            {order.rider ? (
              <p className="text-sm">{order.rider.name}<br /><span className="text-slate-500">{order.rider.vehicleType} • {order.rider.vehicleNo}</span></p>
            ) : (
              <p className="text-sm text-slate-500">{order.status === 'CANCELLED' ? '—' : 'No rider yet. Available riders can accept your request, or you can select one below.'}</p>
            )}
          </div>

          <div className="card">
            <h2 className="mb-3 font-semibold">Status timeline</h2>
            <ol className="space-y-3 border-l-2 border-brand-100 pl-4">
              {order.logs.map((l) => (
                <li key={l.id} className="relative">
                  <span className="absolute -left-[22px] top-1 h-3 w-3 rounded-full bg-brand-600" />
                  <p className="text-sm font-medium">{STATUS_LABEL[l.status]}</p>
                  <p className="text-xs text-slate-500">{new Date(l.createdAt).toLocaleTimeString()} {l.note ? `• ${l.note}` : ''}</p>
                </li>
              ))}
            </ol>
          </div>

          {CANCELLABLE.includes(order.status) && (
            <button className="btn-outline w-full !text-red-700" disabled={busy} onClick={cancel}>Cancel order</button>
          )}
        </div>
      </div>
    </div>
  );
}
