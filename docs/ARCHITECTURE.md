# Architecture — Optimized Slow Shop

## Stack (unchanged at the boundary)
- **Frontend:** React 18 + Vite 5 + react-router-dom 6
- **Backend:** Node.js + Express 4
- **Database:** PostgreSQL 16
- **Cache:** Redis 7 (now wired up)

## Layered architecture (after optimization)

```
┌────────────────────────────────────────────────────────────┐
│ Browser                                                    │
│  ├─ HTML (no-cache)                                        │
│  ├─ Hashed JS/CSS chunks (immutable, 1y)                   │
│  └─ <img loading="lazy">  ────► /images/* (Cache-Control)  │
└────────────────────────────┬───────────────────────────────┘
                             │ gzip on
┌────────────────────────────▼───────────────────────────────┐
│ Express                                                    │
│  ├─ compression()  (gzip)                                  │
│  ├─ Redis cache middleware (read-through, TTL)             │
│  ├─ Static /images with Cache-Control: public, max-age=… │
│  ├─ Routes (home, products, search) — batched queries      │
│  └─ Async, on-disk thumbnail pipeline (sharp + cache dir)  │
└────────────────────────────┬───────────────────────────────┘
                             │ pg.Pool (max 10)
┌────────────────────────────▼───────────────────────────────┐
│ PostgreSQL                                                 │
│  ├─ Indexes: products(category_id), products(featured),    │
│  │           products(created_at DESC),                    │
│  │           reviews(product_id), categories(slug),        │
│  │           pg_trgm GIN on products(name)+description     │
│  └─ pg_stat_statements                                     │
└────────────────────────────────────────────────────────────┘

Redis caches:
  home:v1                       TTL 60s
  products:list:v1              TTL 60s
  product:{id}:v1               TTL 600s
  search:{q}:v1                 TTL 60s
  thumb:{id}:v1                 stored on disk + 1y Cache-Control
```

## Key architectural decisions

| ID | Decision | Why |
|----|----------|-----|
| ADR-1 | Replace `pg.Client` with `pg.Pool(max=10)` | Single client serializes all queries; pool enables concurrent SQL |
| ADR-2 | Single SQL JOIN instead of N+1 loops | One round-trip vs O(N); leverages indexes |
| ADR-3 | Add Redis read-through cache | Hot endpoints (home, products) re-hit DB unnecessarily |
| ADR-4 | Move image thumbnailing off the request path | `sharp` synchronously per request blocks event loop |
| ADR-5 | Drop bcrypt(cost=12) signing or move to HMAC | bcrypt is ~250 ms per request; HMAC-SHA256 < 1 ms |
| ADR-6 | Tree-shake lodash/moment, replace with native + date-fns | Cuts ~280 KB gzipped from main bundle |
| ADR-7 | Code-split routes via `React.lazy` + `Suspense` | Initial JS only loads what Home needs |
| ADR-8 | Cache config in module memory | `fs.readFileSync` per request is wasted I/O |

## Cache invalidation
- `PATCH /products/:id` deletes `product:{id}:v1`, `products:list:v1`, `home:v1` (broad invalidation acceptable for catalog write rate).
- TTL is the safety net.
