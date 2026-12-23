'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/clientApi';

function notificationHref(notification, role) {
  if (role === 'CUSTOMER' && notification.orderId) {
    let status;
    try { status = JSON.parse(notification.metadata || '{}').status; } catch { status = null; }
    return status === 'DELIVERED'
      ? `/customer/orders/${notification.orderId}/bill`
      : `/customer/orders/${notification.orderId}`;
  }
  if (role === 'RIDER') return '/rider/orders';
  return ['PRICE_APPROVAL_REQUEST', 'PRICE_APPROVAL_ESCALATED'].includes(notification.type)
    ? '/admin/disputes'
    : '/admin/orders';
}

export default function NotificationBell({ role }) {
  const [data, setData] = useState({ notifications: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/api/notifications').then((next) => {
    setData(next);
    setError('');
  }).catch((e) => setError(e.message)), []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  async function markRead(id) {
    try {
      await api('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ notificationId: id })
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function markAllRead() {
    try {
      await api('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ markAllRead: true })
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="relative rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-slate-100"
        aria-label={`Notifications${data.unreadCount ? `, ${data.unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </svg>
          Notifications
        </span>
        {data.unreadCount > 0 && (
          <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-xs text-white">
            {data.unreadCount > 99 ? '99+' : data.unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold">Notifications</h2>
            {data.unreadCount > 0 && (
              <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={markAllRead}>
                Mark all read
              </button>
            )}
          </div>
          {error && <p className="px-4 py-2 text-xs text-rose-700">{error}</p>}
          {data.notifications.length === 0 ? (
            <p className="px-4 py-5 text-sm text-slate-500">You are all caught up.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.notifications.map((notification) => (
                <li key={notification.id}>
                  <Link
                    href={notificationHref(notification, role)}
                    onClick={() => {
                      setOpen(false);
                      if (!notification.isRead) markRead(notification.id);
                    }}
                    className={`block px-4 py-3 hover:bg-slate-50 ${notification.isRead ? '' : 'bg-brand-50/60'}`}
                  >
                    <p className="text-sm font-semibold">{notification.title}</p>
                    <p className="mt-1 text-xs text-slate-600">{notification.message}</p>
                    <time className="mt-1 block text-[11px] text-slate-400">{new Date(notification.createdAt).toLocaleString()}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
