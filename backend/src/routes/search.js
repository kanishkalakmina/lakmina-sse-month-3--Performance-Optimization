const express = require('express');
const { query } = require('../db');
const cache = require('../cache');

const router = express.Router();

const SEARCH_TTL = 60;
const keyFor = (q) => `search:${q.toLowerCase()}:v1`;

// GET /search?q=... — single SQL with trigram-friendly ILIKE + JOIN for category.
router.get('/', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    if (!q) return res.json({ query: q, count: 0, results: [] });

    const { value, hit } = await cache.getOrSet(keyFor(q), SEARCH_TTL, async () => {
      const { rows } = await query(`
        SELECT
          p.id, p.name, p.description, p.price, p.category_id, p.image_path,
          c.id   AS cat_id,
          c.name AS cat_name,
          c.slug AS cat_slug
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.name ILIKE $1 OR p.description ILIKE $1
        ORDER BY p.created_at DESC
        LIMIT 200
      `, [`%${q}%`]);

      const results = rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        price: r.price,
        category_id: r.category_id,
        image_path: r.image_path,
        category: r.cat_id ? { id: r.cat_id, name: r.cat_name, slug: r.cat_slug } : null,
      }));
      return { query: q, count: results.length, results };
    });

    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    res.json(value);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
