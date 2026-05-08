const express = require('express');
const { query } = require('../db');
const { loadConfig } = require('../config');
const cache = require('../cache');

const router = express.Router();

const CACHE_KEY = 'home:v1';
const CACHE_TTL = 60; // seconds

// Batched query: products + their category + their review aggregates in ONE
// round-trip. Replaces the previous 1 + 2N pattern.
async function fetchSection(sql, params) {
  const { rows } = await query(sql, params);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    price: r.price,
    category_id: r.category_id,
    image_path: r.image_path,
    created_at: r.created_at,
    category: r.cat_id ? { id: r.cat_id, name: r.cat_name, slug: r.cat_slug } : null,
    avg_rating: r.avg_rating,
    review_count: r.review_count,
  }));
}

const SELECT_BASE = `
  SELECT
    p.id, p.name, p.price, p.category_id, p.image_path, p.created_at,
    c.id   AS cat_id,
    c.name AS cat_name,
    c.slug AS cat_slug,
    COALESCE(r.avg_rating, 0)::float AS avg_rating,
    COALESCE(r.review_count, 0)::int AS review_count
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN (
    SELECT product_id,
           AVG(rating) AS avg_rating,
           COUNT(*)    AS review_count
    FROM reviews
    GROUP BY product_id
  ) r ON r.product_id = p.id
`;

router.get('/', async (req, res, next) => {
  try {
    const config = loadConfig();

    const { value, hit } = await cache.getOrSet(CACHE_KEY, CACHE_TTL, async () => {
      const [featured, newArrivals, topRated] = await Promise.all([
        fetchSection(
          `${SELECT_BASE}
           WHERE p.featured = TRUE
           ORDER BY p.created_at DESC
           LIMIT $1`,
          [config.featuredLimit]
        ),
        fetchSection(
          `${SELECT_BASE}
           ORDER BY p.created_at DESC
           LIMIT $1`,
          [config.newArrivalsLimit]
        ),
        fetchSection(
          `${SELECT_BASE}
           WHERE COALESCE(r.review_count, 0) >= 3
           ORDER BY r.avg_rating DESC NULLS LAST, r.review_count DESC NULLS LAST
           LIMIT $1`,
          [config.topRatedLimit]
        ),
      ]);
      return { site: config.siteName, featured, newArrivals, topRated };
    });

    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    res.json(value);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
