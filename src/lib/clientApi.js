// fetch helper for the browser: sends JSON, throws a readable error, and renews the access token once if it expired (401).
async function send(url, options) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  return fetch(url, {
    ...options,
    headers: { ...(isFormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) },
    cache: 'no-store'
  });
}

export async function api(url, options = {}) {
  let res = await send(url, options);
  if (res.status === 401) {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (refreshed.ok) res = await send(url, options);
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error((data && (data.error || data.message)) || `Request failed (${res.status})`);
  return data;
}
