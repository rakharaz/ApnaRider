import { getRedis } from './redis';

const PREFIX = 'apnarider:';
const HITS = PREFIX + 'stats:hits';
const MISSES = PREFIX + 'stats:misses';

// In-memory fallback: used when REDIS_URL is not set or Redis is down.
const mem = globalThis.__apnaCache || (globalThis.__apnaCache = new Map());
const memStats = globalThis.__apnaCacheStats || (globalThis.__apnaCacheStats = { hits: 0, misses: 0 });

// Returns the Redis client only if it is connected right now
function redisReady() {
  const r = getRedis();
  return r && r.status === 'ready' ? r : null;
}

async function scanKeys(r, pattern) {
  let cursor = '0';
  const keys = [];
  do {
    const [next, batch] = await r.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = next;
    keys.push(...batch);
  } while (cursor !== '0');
  return keys;
}

/**
 * Cache-aside pattern with Redis:
 *  1. key found in Redis            -> return it (HIT)
 *  2. not found                     -> run loader() (database), save in Redis with expiry (EX = TTL), return it (MISS)
 *  3. Redis missing/down            -> same logic with the in-memory Map
 * Returns { value, hit, store } where store is "redis" or "memory".
 */
export async function getOrSet(key, ttlSeconds, loader) {
  let r = redisReady();

  if (r) {
    try {
      const raw = await r.get(PREFIX + key);
      if (raw !== null) {
        r.incr(HITS).catch(() => {});
        return { value: JSON.parse(raw), hit: true, store: 'redis' };
      }
      r.incr(MISSES).catch(() => {});
    } catch {
      r = null; // Redis failed -> use memory below
    }
  }

  if (!r) {
    const entry = mem.get(key);
    if (entry && entry.expires > Date.now()) {
      memStats.hits++;
      return { value: entry.value, hit: true, store: 'memory' };
    }
    memStats.misses++;
  }

  const value = await loader(); // MISS: read from the database

  if (r) {
    try { await r.set(PREFIX + key, JSON.stringify(value), 'EX', ttlSeconds); } catch { /* cache is optional */ }
    return { value, hit: false, store: 'redis' };
  }
  mem.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  return { value, hit: false, store: 'memory' };
}

// Invalidation: delete a key when the underlying data changes
export async function invalidate(key) {
  mem.delete(key);
  const r = redisReady();
  if (r) {
    try { await r.del(PREFIX + key); } catch { /* the TTL will clean it later */ }
  }
}

// Deletes every key that starts with a prefix, e.g. all "rates:city:*" keys
export async function invalidatePrefix(prefix) {
  for (const k of [...mem.keys()]) {
    if (k.startsWith(prefix)) mem.delete(k);
  }
  const r = redisReady();
  if (r) {
    try {
      const keys = await scanKeys(r, PREFIX + prefix + '*');
      if (keys.length) await r.del(...keys);
    } catch { /* the TTL will clean it later */ }
  }
}

export async function clearCache() {
  mem.clear();
  memStats.hits = 0;
  memStats.misses = 0;
  const r = redisReady();
  if (r) {
    try {
      const keys = await scanKeys(r, PREFIX + '*');
      if (keys.length) await r.del(...keys);
    } catch { /* ignore */ }
  }
}

export async function cacheStats() {
  const r = redisReady();
  if (r) {
    try {
      const keys = (await scanKeys(r, PREFIX + '*')).filter((k) => k !== HITS && k !== MISSES);
      const entries = [];
      for (const k of keys) {
        entries.push({ key: k.slice(PREFIX.length), expiresInSeconds: Math.max(0, await r.ttl(k)) });
      }
      const [hits, misses] = await r.mget(HITS, MISSES);
      return { store: 'redis', hits: Number(hits) || 0, misses: Number(misses) || 0, keys: entries.length, entries };
    } catch { /* fall back to memory stats */ }
  }
  const now = Date.now();
  const entries = [...mem.entries()].map(([key, e]) => ({ key, expiresInSeconds: Math.max(0, Math.round((e.expires - now) / 1000)) }));
  return { store: 'memory', hits: memStats.hits, misses: memStats.misses, keys: mem.size, entries };
}
