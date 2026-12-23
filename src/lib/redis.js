import Redis from 'ioredis';

// One shared Redis client (kept on globalThis so hot reload does not open many connections).
// Returns null when REDIS_URL is not set, so the project still works without Redis.
export function getRedis() {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  if (!globalThis.__apnaRedis) {
    const client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false, // fail fast when Redis is down (cache.js then uses memory)
      connectTimeout: 3000,
      retryStrategy: (times) => Math.min(times * 500, 5000) // keep trying to reconnect
    });
    client.on('ready', () => {
      globalThis.__apnaRedisWarned = false;
      console.log('[redis] connected');
    });
    client.on('error', (err) => {
      if (!globalThis.__apnaRedisWarned) {
        console.warn('[redis] ' + err.message + ' (using the in-memory cache instead)');
        globalThis.__apnaRedisWarned = true;
      }
    });
    globalThis.__apnaRedis = client;
  }
  return globalThis.__apnaRedis;
}
