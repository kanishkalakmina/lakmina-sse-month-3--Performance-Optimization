# STORY-004 — Redis read-through cache + compression + headers

**Status:** done

## Problem
- Redis container is provisioned but unused.
- No `compression()` middleware; payloads sent uncompressed.
- No `Cache-Control` / `ETag` for static images.
- `bcrypt(cost=12)` on every request CPU-saturates the event loop.
- `fs.readFileSync(config.json)` per request.

## Solution
- Add `ioredis` client. Wrap GET handlers with `cacheGetJson(key, ttl, loader)`.
- Add `compression()` middleware.
- Add `Cache-Control: public, max-age=31536000, immutable` for `/images/*`.
- Replace bcrypt signing with HMAC-SHA256 (pre-allocated secret) — same header, ~250× faster.
- Cache config in module memory.

## Acceptance criteria
- [x] Cold cache request hits DB; warm request returns from Redis
- [x] `PATCH /products/:id` invalidates `product:{id}:v1`, `products:list:v1`, `home:v1`
- [x] gzip enabled for JSON > 1 KB
- [x] Hot endpoint P95 < 50 ms warm
