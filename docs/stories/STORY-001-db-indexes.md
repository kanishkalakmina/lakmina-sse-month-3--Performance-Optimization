# STORY-001 — Add database indexes

**Status:** done
**Owner:** Lakmina
**Estimate:** S

## User story
As a backend engineer, I want appropriate indexes on `products`, `reviews`, and `categories` so that catalog and search queries stop sequentially scanning ~5k product rows and ~50k review rows.

## Acceptance criteria
- [x] Migration `002_indexes.sql` adds:
  - `idx_products_category_id`
  - `idx_products_featured`
  - `idx_products_created_at_desc`
  - `idx_reviews_product_id`
  - `idx_categories_slug`
  - `pg_trgm` extension + GIN index on `products(name)`, `products(description)` for fast `ILIKE`
- [x] `EXPLAIN ANALYZE` on hot queries shows index scans, not seq scans
- [x] No schema changes; existing data preserved

## Tasks
- [x] Write migration file
- [x] Add `npm run migrate:indexes` script
- [x] Document timing before/after in metrics doc
