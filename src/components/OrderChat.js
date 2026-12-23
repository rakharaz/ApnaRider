'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/clientApi';

function telHref(message) {
  const phone = String(message || '').replace(/[^\d+]/g, '');
  return /^\+?\d{6,15}$/.test(phone) ? `tel:${phone}` : null;
}

export default function OrderChat({ orderId, canShareContact = false, contactPhone = '', initiallyOpen = true }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const result = await api(`/api/orders/${orderId}/messages`);
      setMessages(result.messages);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [orderId]);

  useEffect(() => {
    if (!open) return undefined;
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [open, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length]);

  async function sendMessage(payload) {
    setSending(true);
    setError('');
    try {
      await api(`/api/orders/${orderId}/messages`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (payload.message) setDraft('');
      await refresh();
    } catch (e) {
      setError(e.message);
    }
    setSending(false);
  }

  function submit(event) {
    event.preventDefault();
    const message = draft.trim();
    if (message) sendMessage({ message });
  }

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Order chat</h2>
          <p className="text-xs text-slate-500">Messages refresh automatically.</p>
        </div>
        <button type="button" className="btn-outline" onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide chat' : 'Open chat'}
        </button>
      </div>
      {open && (
        <>
          <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg bg-slate-50 p-3" aria-live="polite">
            {messages.length === 0 && <p className="text-sm text-slate-500">No messages yet. Start the conversation.</p>}
            {messages.map((message) => {
              const callHref = message.isContactShare ? telHref(message.message) : null;
              return (
                <article key={message.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold">{message.sender.name} <span className="font-normal text-slate-500">({message.senderRole.toLowerCase()})</span></p>
                    <time className="text-xs text-slate-500" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString()}</time>
                  </div>
                  {message.isContactShare ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                      <span>Rider shared: {message.message}</span>
                      {callHref && <a className="font-semibold text-brand-700 underline" href={callHref}>Call rider</a>}
                    </div>
                  ) : (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.message}</p>
                  )}
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <form className="space-y-2" onSubmit={submit}>
            <label className="sr-only" htmlFor={`order-chat-${orderId}`}>Message</label>
            <textarea
              id={`order-chat-${orderId}`}
              className="input min-h-20"
              maxLength={1000}
              placeholder="Write a message…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={sending}
            />
            <div className="flex flex-wrap justify-end gap-2">
              {canShareContact && contactPhone && (
                <button
                  type="button"
                  className="btn-outline"
                  disabled={sending}
                  onClick={() => sendMessage({ isContactShare: true })}
                >
                  Share phone number / Call
                </button>
              )}
              <button type="submit" className="btn" disabled={sending || !draft.trim()}>
                {sending ? 'Sending…' : 'Send message'}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
