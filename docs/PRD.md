# Product Requirements Document — Month 3 Performance Challenge

## 1. Vision
"Slow Shop" is a deliberately-degraded e-commerce catalog. The mission is to apply systematic profiling and optimization to cut average page load time by **at least 70%** across four pages (Home, Product List, Product Detail, Search) while preserving every existing functional behaviour.

## 2. Stakeholders
| Role | Person | Interest |
|------|--------|----------|
| Product Owner | BISTEC Hearts Academy | Pass criteria (≥75/100, ≥70% reduction) |
| Engineer | Lakmina Egodawatta | Implementation + deliverables |
| Reviewer | SSE Track Mentors | Audit + metrics + optimizations + caching docs |

## 3. Functional Requirements (must NOT regress)
- FR-1: `/home` returns featured, newArrivals, topRated sections with category + rating data
- FR-2: `/products` returns full product list with category + rating
- FR-3: `/products/:id` returns product detail incl. reviews and a thumbnail
- FR-4: `/search?q=` returns matching products (name OR description)
- FR-5: `PATCH /products/:id` continues to update price/stock/featured
- FR-6: Frontend pages render the same data shape (Home, ProductList, ProductDetail, Search)

## 4. Non-Functional Requirements (the actual goal)
| ID | Requirement | Target |
|----|-------------|--------|
| NFR-1 | Average load time reduction | ≥ 70 % |
| NFR-2 | Backend P95 latency on list/home/search | < 400 ms |
| NFR-3 | Largest Contentful Paint (LCP) on Home | < 2.5 s |
| NFR-4 | Bundle size for initial JS | < 250 KB gzipped |
| NFR-5 | Cache hit ratio for hot endpoints | ≥ 80 % after warm-up |
| NFR-6 | Zero N+1 queries (verified via `pg_stat_statements`) | 0 |

## 5. Constraints
- Cannot meaningfully change DB schema (allowed: indexes, materialized views, extensions).
- Must keep all existing API contracts.
- 3-hour session budget; offline milestones afterwards.

## 6. Out of Scope
- Auth, checkout, payment integration
- Mobile native apps
- Multi-region CDN deployment (documented as strategy, not implemented)

## 7. Success Metrics
- Re-running `benchmarks/autocannon-api.js` and `benchmarks/lighthouse.sh` after changes shows ≥70 % reduction across the four targets.
- All four deliverable Markdown files completed.
