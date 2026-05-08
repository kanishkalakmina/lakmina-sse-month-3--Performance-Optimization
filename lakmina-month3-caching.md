# Caching Strategy

## Overview
The optimized Slow Shop now relies on a four-tier cache hierarchy: browser → CDN (described, not deployed in dev) → application Redis → PostgreSQL query plans. The catalog read-to-write ratio is overwhelmingly read-heavy, so most policies favour aggressive caching with short TTLs and explicit invalidation on the few write paths (`PATCH /products/:id`).

Technology choices and rationale:
- **Redis 7** — already provisioned in `docker-compose.yml`, ubiquitous, fits the read-through pattern.
- **`ioredis`** — non-blocking, supports pipelines, lazy connect with offline queue disabled (so a Redis outage degrades to direct-DB rather than blocking the event loop).
- **HTTP caching** — `Cache-Control: public, max-age=31536000, immutable` for hashed JS/CSS and for thumbnails (paths are stable per product).

## Cache Hierarchy

```
Client Browser Cache  (static assets — 1y immutable, hashed names)
        ↓
CDN Cache (edge locations) [recommended for prod; honours the same Cache-Control]
        ↓
Application Cache (Redis — keys with TTL + explicit invalidation)
        ↓
Database Query Cache (PostgreSQL plan + buffer cache; pg_stat_statements visible)
```

## Caching Policies

### Static Assets
| Asset Type      | Cache Duration | Strategy                                  |
|-----------------|----------------|-------------------------------------------|
| Images (full)   | 1 year         | `public, max-age=31536000, immutable` (path is content-stable). |
| Thumbnails      | 1 year         | Same — first request generates+stores on disk; subsequent are served as static files. |
| CSS/JS chunks   | 1 year         | Vite emits content-hashed filenames; `immutable`. |
| HTML            | No cache       | `Cache-Control: no-cache` so a deploy is picked up immediately. |

### API Responses
| Endpoint            | TTL    | Invalidation                                                |
|---------------------|--------|-------------------------------------------------------------|
| `GET /home`         | 60 s   | On any product update; TTL fallback                         |
| `GET /products`     | 60 s   | On any product update; TTL fallback                         |
| `GET /products/:id` | 600 s  | On `PATCH /products/:id` for that id                        |
| `GET /search?q=…`   | 60 s   | TTL only (queries are diverse; explicit invalidation is impractical) |
| `PATCH /products/*` | n/a    | Writes — never cached                                       |

### Database Queries
| Query Pattern              | Cache Key            | TTL    |
|----------------------------|----------------------|--------|
| Product detail JSON        | `product:{id}:v1`    | 10 min |
| Product list JSON          | `products:list:v1`   | 1 min  |
| Home sections JSON         | `home:v1`            | 1 min  |
| Search results JSON        | `search:{q}:v1`      | 1 min  |

> Keys are versioned with `:v1`. To flush the entire cache after a code change to the response shape, bump the version constant in code rather than running `FLUSHDB`.

## Invalidation Strategy

**Event-based invalidation** (preferred): `PATCH /products/:id` deletes the affected product detail key plus the broad list keys (`products:list:v1`, `home:v1`). This is correct because every list view embeds the product's price/featured/stock fields.

**TTL fallback** (safety net): every cached entry has a TTL. If event-based invalidation is missed or fails (Redis down → silent skip), staleness is bounded by the TTL.

**Cache warming procedures**:
- After a deploy: hit `/home`, `/products`, top-N most-viewed `/products/:id`, and the top-K search queries from the previous day's logs.
- A simple shell script in CI can call `curl -s http://app/home > /dev/null; curl -s http://app/products > /dev/null` etc. before flipping the load balancer.

## Monitoring

| Metric                       | Target | How to read it                                  |
|------------------------------|--------|-------------------------------------------------|
| Cache hit ratio (hot paths)  | ≥ 80 % | `redis-cli INFO stats` → `keyspace_hits/misses` |
| Eviction rate                | ~ 0    | `redis-cli INFO stats` → `evicted_keys`         |
| Memory used                  | < 70 % | `redis-cli INFO memory` → `used_memory_rss`     |
| `X-Cache: HIT` header ratio  | ≥ 80 % | Sample logs / synthetic monitor                 |

Alerts:
- Eviction rate > 0 → bump TTLs down or `maxmemory-policy allkeys-lru`.
- Memory > 80 % → consider `volatile-lru` or scale Redis.
- Hit ratio drops > 10 pp → check for an invalidation bug after a deploy.

## Implementation Details

`backend/src/cache.js` (excerpt):
```js
const Redis = require('ioredis');
const redis = new Redis(process.env.REDIS_URL, {
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
});

async function getOrSet(key, ttlSeconds, loader) {
  const hit = await get(key);
  if (hit !== null) return { value: hit, hit: true };
  const value = await loader();
  await set(key, value, ttlSeconds);
  return { value, hit: false };
}
```

Usage in `backend/src/routes/home.js`:
```js
const { value, hit } = await cache.getOrSet('home:v1', 60, async () => {
  const [featured, newArrivals, topRated] = await Promise.all([...]);
  return { site: config.siteName, featured, newArrivals, topRated };
});
res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
res.json(value);
```

Invalidation in `backend/src/routes/products.js` (PATCH handler):
```js
await cache.del(`product:${id}:v1`, 'products:list:v1', 'home:v1');
```

Static-asset headers in `backend/src/server.js`:
```js
app.use('/images', express.static(imagesDir, { maxAge: '365d', immutable: true }));
app.get('/thumb/:id', serveThumb);   // sets Cache-Control: public, max-age=31536000, immutable
```
