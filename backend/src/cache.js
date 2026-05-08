// Tiny Redis read-through helper. Falls back to a no-op cache if Redis is
// unreachable so the app stays functional in environments without it.
const Redis = require('ioredis');

const url = process.env.REDIS_URL || 'redis://localhost:6379';
let redis = null;
let healthy = false;

try {
  redis = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  redis.connect()
    .then(() => { healthy = true; })
    .catch((e) => {
      console.warn('redis disabled:', e.message);
      healthy = false;
    });
  redis.on('error', () => { healthy = false; });
  redis.on('ready', () => { healthy = true; });
} catch (e) {
  console.warn('redis init failed:', e.message);
  redis = null;
}

async function get(key) {
  if (!healthy || !redis) return null;
  try {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function set(key, value, ttlSeconds) {
  if (!healthy || !redis) return;
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch { /* swallow */ }
}

async function del(...keys) {
  if (!healthy || !redis || keys.length === 0) return;
  try {
    await redis.del(...keys);
  } catch { /* swallow */ }
}

// Read-through wrapper. Loader is only invoked on miss.
async function getOrSet(key, ttlSeconds, loader) {
  const hit = await get(key);
  if (hit !== null) return { value: hit, hit: true };
  const value = await loader();
  await set(key, value, ttlSeconds);
  return { value, hit: false };
}

module.exports = { get, set, del, getOrSet, isHealthy: () => healthy };
