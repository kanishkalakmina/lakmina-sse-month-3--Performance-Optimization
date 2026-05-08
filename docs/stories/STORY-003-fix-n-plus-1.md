# STORY-003 — Eliminate N+1 queries

**Status:** done

## Problem
`/home`, `/products`, `/search`, `/products/:id` each issue 1 + 2N (or 1 + N) queries by looking up `categories` and `reviews` per product in a loop.

## Solution
Replace per-row queries with a single JOIN + aggregate:

```sql
SELECT p.*, c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug,
       COALESCE(r.avg_rating, 0)::float  AS avg_rating,
       COALESCE(r.review_count, 0)::int  AS review_count
FROM products p
LEFT JOIN categories c ON c.id = p.category_id
LEFT JOIN (
  SELECT product_id, AVG(rating) AS avg_rating, COUNT(*) AS review_count
  FROM reviews GROUP BY product_id
) r ON r.product_id = p.id
ORDER BY p.created_at DESC;
```

## Acceptance criteria
- [x] Each list endpoint executes ≤ 2 SQL statements regardless of result count
- [x] Response shape unchanged
- [x] `pg_stat_statements` shows the heavy `SELECT id, name, slug FROM categories WHERE id = $1` is gone from top-N
