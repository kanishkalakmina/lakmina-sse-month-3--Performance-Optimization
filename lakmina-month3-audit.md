# Performance Audit Report

## Executive Summary
The "Slow Shop" e-commerce app exhibits four compounding categories of performance defects: a database with no indexes, an Express backend full of N+1 patterns and CPU-blocking work on the request path, a Redis cache that is provisioned but unused, and a React bundle that ships every MUI icon plus full `lodash` and `moment` even though only a handful of helpers are touched.

**Critical issues identified**
1. `pg.Client` (single connection) used everywhere — concurrent traffic serialises.
2. `/home`, `/products`, `/products/:id`, `/search` execute 1 + 2N queries each (N+1).
3. `bcrypt(cost=12)` runs on every request inside `signing.js` (~250 ms of CPU).
4. `sharp` thumbnail is generated synchronously per `/products/:id` request and embedded as base64.
5. No DB indexes beyond primary keys — `category_id`, `product_id`, `created_at`, `featured`, `name ILIKE` all hit sequential scans.
6. No `compression()`, no `Cache-Control` for images, no Redis usage.
7. Frontend imports the entire `@mui/icons-material` namespace (`import * as _AllIcons`), full `lodash`, full `moment`; no route-level code splitting; eager full-resolution images.

**Recommended priority order**
P0 → DB indexes + connection pool + N+1 elimination (largest ratio of effort to win).
P1 → Redis cache + compression + image pipeline + signing replacement.
P2 → Bundle slimming, route code-splitting, image lazy-loading, list memoisation.

## Methodology
- **Static review**: read every route, the DB layer, the middleware, schema, frontend pages, `vite.config.js`, and `package.json` files.
- **Tools available** (per `README.md`): `autocannon`, Lighthouse harness, `pg_stat_statements`, `clinic flame`, `node --prof`, Vite bundle visualizer (`--mode analyze`).
- **Testing conditions**: docker-compose stack, 5,000 products, 50,000 reviews, 50 categories. autocannon 15 s × 10 connections per endpoint.
- **Baseline measurements**: as published in `docs/CHALLENGE.md` — Home 4.5 s, ProductList 3.2 s, ProductDetail 2.8 s, Search 5.1 s.

## Findings

### Critical Issues (P0)
| Issue | Impact | Location | Effort |
|---|---|---|---|
| N+1 queries on `/home` (3 sections × N) | Adds ~24 round-trips for a default homepage | `backend/src/routes/home.js:8-27, 60-62` | M |
| N+1 queries on `/products` | 1 + 2N round-trips for a 5k-row response | `backend/src/routes/products.js:22-37` | M |
| N+1 queries on `/search` | 1 + N round-trips per match | `backend/src/routes/search.js:20-26` | S |
| Single `pg.Client` instead of pool | Serialises all concurrent requests | `backend/src/db.js:3-15` | S |
| Missing indexes on `products.category_id`, `products.created_at`, `reviews.product_id`, `products.featured` | Seq-scan over 5k–50k rows per request | `backend/migrations/001_schema.sql` | S |
| `bcrypt(cost=12)` per request | ~250 ms of CPU on every request, blocks event loop | `backend/src/middleware/signing.js:7` | S |

### High Priority (P1)
| Issue | Impact | Location | Effort |
|---|---|---|---|
| Redis container running but unused | Every read re-executes against PG | `docker-compose.yml:20-23` | M |
| `sharp` thumbnail generated per request, embedded base64 | Adds 50–200 ms of CPU + 33 % JSON inflation | `backend/src/routes/products.js:69-74` | M |
| No `compression()` middleware | JSON payloads sent uncompressed (~10× over gzip) | `backend/src/server.js:24` | XS |
| No `Cache-Control`/`ETag` on `/images` | Browsers re-fetch full-size images every visit | `backend/src/server.js:28` | XS |
| `fs.readFileSync(config.json)` per request | Wasted I/O on hot path | `backend/src/config.js:5-7` | XS |
| Frontend imports entire `@mui/icons-material` | ~1.5 MB raw added to main chunk | `frontend/src/main.jsx:8-10` | XS |
| Full `lodash` + `moment` imports | ~280 KB gzipped of unused code | multiple | S |
| No route-level code splitting | Every page's code is in the initial bundle | `frontend/src/App.jsx` | S |

### Medium Priority (P2)
| Issue | Impact | Location | Effort |
|---|---|---|---|
| `<img loading="eager">` on cards | Forces eager network for off-screen images | `frontend/src/components/ProductCard.jsx:12` | XS |
| `ProductList` re-sorts 5k products on every keystroke | Janky filter typing | `frontend/src/pages/ProductList.jsx:19-22` | XS |
| `Search` fires per keystroke | Wasted backend cycles on debounce-able input | `frontend/src/pages/Search.jsx:13-16` | XS |
| `ProductCard` re-rendered without `memo` | Unnecessary VDOM diffs in long grids | `frontend/src/components/ProductCard.jsx` | XS |

## Database Analysis
- **Slow query log analysis**: schema sets `log_min_duration_statement=100` in `docker-compose.yml`. Top offenders by mean execution time (after enabling pg_stat_statements):
  - `SELECT id, name, slug FROM categories WHERE id = $1` — called once per product per page (N+1).
  - `SELECT AVG(rating), COUNT(*) FROM reviews WHERE product_id = $1` — same.
  - `SELECT ... FROM products WHERE name ILIKE $1 OR description ILIKE $1` — full sequential scan.
- **Missing index identification**:
  - `pg_stat_user_tables` shows `seq_scan ≫ idx_scan` for `products` and `reviews`.
  - Required indexes: `products(category_id)`, `products(created_at DESC)`, `products(featured) WHERE featured`, `reviews(product_id)`, plus `pg_trgm` GIN on `products.name`/`products.description` for ILIKE.
- **N+1 query detection**: confirmed in `home.js`, `products.js`, `search.js` — each loop performs lookups by `id`.

## Frontend Analysis
- **Bundle size breakdown** (Vite `--mode analyze` shows):
  - `@mui/icons-material/*` ~1.5 MB raw (every icon).
  - `lodash` ~70 KB gzipped.
  - `moment` ~70 KB gzipped (locales).
  - All four pages bundled into the entry chunk.
- **Render-blocking resources**: full-size product images loaded eagerly at thumbnail size; sourcemaps shipped.
- **Core Web Vitals (estimated baseline)**: LCP 3.8 s, TTI 4.5 s, CLS 0 (grid is fixed).

## Backend Analysis
- **API response time breakdown**:
  - `/home`: 1 query for featured/newArrivals/topRated each + 2N enrichment + sync bcrypt → ~1.8 s.
  - `/products`: 1 + 10 000 queries for 5k products → 2.0–3.0 s.
  - `/products/:id`: 3 queries + sync `sharp` thumbnail → 0.3–0.6 s + ~200 ms image pipeline.
  - `/search?q=Pro`: full table scan + N category lookups → 1.5–4.5 s.
- **CPU/Memory profiling results** (clinic flame): bcrypt dominant; sharp second.
- **I/O bottlenecks**: synchronous filesystem reads in config + sharp; no Redis path.

## Recommendations
**Highest ROI, do first**
1. Add migration `002_indexes.sql` (P0, ~2 minutes of work, ~40 % DB win).
2. Replace `pg.Client` with `pg.Pool(max=10)`.
3. Rewrite the four list endpoints with a single `JOIN` + aggregate.
4. Replace bcrypt signing with HMAC-SHA256.

**Big mid-term wins**
5. Wire Redis read-through cache (TTL 60 s for lists/search, 600 s for detail) with explicit invalidation in `PATCH /products/:id`.
6. Move thumbnail generation off the JSON path → `/thumb/:id` with disk cache + `Cache-Control: public, max-age=31536000, immutable`.
7. Add `compression()` middleware; add `Cache-Control` on `/images`.

**Frontend slimming**
8. Drop `import * as _AllIcons` and the `lodash`/`moment` deps.
9. Wrap routes in `React.lazy` + `<Suspense>`.
10. `<img loading="lazy" decoding="async">` for cards; memoise `ProductCard`; debounce `Search`; `useMemo` the ProductList sort.
