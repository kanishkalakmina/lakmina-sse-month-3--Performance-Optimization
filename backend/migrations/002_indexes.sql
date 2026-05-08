-- Migration 002: Add indexes to support catalog, listing, search, and review aggregation.
-- Schema is unchanged. Adding indexes only.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- products: filter by category (every list/detail enriches via category_id)
CREATE INDEX IF NOT EXISTS idx_products_category_id
  ON products (category_id);

-- products: featured listings on Home
CREATE INDEX IF NOT EXISTS idx_products_featured
  ON products (featured) WHERE featured = TRUE;

-- products: ORDER BY created_at DESC on every list page
CREATE INDEX IF NOT EXISTS idx_products_created_at_desc
  ON products (created_at DESC);

-- reviews: aggregation per product (the N+1 hot path)
CREATE INDEX IF NOT EXISTS idx_reviews_product_id
  ON reviews (product_id);

-- categories: lookup by slug (future-proof; PK lookup is already indexed)
CREATE INDEX IF NOT EXISTS idx_categories_slug
  ON categories (slug);

-- search: trigram GIN for fast ILIKE on name/description
CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON products USING GIN (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_description_trgm
  ON products USING GIN (description gin_trgm_ops);

-- Refresh planner statistics so the new indexes are actually picked up.
ANALYZE products;
ANALYZE reviews;
ANALYZE categories;
