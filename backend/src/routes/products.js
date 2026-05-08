const express = require('express');
const sharp = require('sharp');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { query } = require('../db');
const { loadConfig } = require('../config');
const cache = require('../cache');

const router = express.Router();

const LIST_KEY = 'products:list:v1';
const LIST_TTL = 60;
const DETAIL_KEY = (id) => `product:${id}:v1`;
const DETAIL_TTL = 600;

const THUMB_DIR = path.join(__dirname, '..', 'images', 'thumb-cache');
fs.mkdirSync(THUMB_DIR, { recursive: true });

function shapeRow(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    price: r.price,
    stock: r.stock,
    category_id: r.category_id,
    image_path: r.image_path,
    featured: r.featured,
    created_at: r.created_at,
    category: r.cat_id ? { id: r.cat_id, name: r.cat_name, slug: r.cat_slug } : null,
    avg_rating: r.avg_rating,
    review_count: r.review_count,
  };
}

// GET /products — single SQL with JOIN + aggregate. No N+1.
router.get('/', async (req, res, next) => {
  try {
    const config = loadConfig();
    const { value, hit } = await cache.getOrSet(LIST_KEY, LIST_TTL, async () => {
      const { rows } = await query(`
        SELECT
          p.id, p.name, p.description, p.price, p.stock, p.category_id,
          p.image_path, p.featured, p.created_at,
          c.id   AS cat_id,
          c.name AS cat_name,
          c.slug AS cat_slug,
          COALESCE(r.avg_rating, 0)::float AS avg_rating,
          COALESCE(r.review_count, 0)::int AS review_count
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN (
          SELECT product_id, AVG(rating) AS avg_rating, COUNT(*) AS review_count
          FROM reviews GROUP BY product_id
        ) r ON r.product_id = p.id
        ORDER BY p.created_at DESC
      `);
      const products = rows.map(shapeRow);
      return { site: config.siteName, count: products.length, products };
    });
    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    res.json(value);
  } catch (err) {
    next(err);
  }
});

// GET /products/:id — detail. Reviews are returned, but the heavy thumbnail
// generation has moved off the JSON response into GET /thumb/:id.
router.get('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad id' });

    const { value, hit } = await cache.getOrSet(DETAIL_KEY(id), DETAIL_TTL, async () => {
      const { rows } = await query(`
        SELECT
          p.id, p.name, p.description, p.price, p.stock, p.category_id,
          p.image_path, p.featured, p.created_at,
          c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.id = $1
      `, [id]);
      if (!rows[0]) return null;

      const product = shapeRow(rows[0]);

      const { rows: reviewRows } = await query(
        'SELECT id, rating, body, created_at FROM reviews WHERE product_id = $1 ORDER BY created_at DESC',
        [id]
      );

      return {
        ...product,
        reviews: reviewRows,
        thumbnail_url: `/thumb/${id}`,
      };
    });

    if (!value) return res.status(404).json({ error: 'not found' });
    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    res.json(value);
  } catch (err) {
    next(err);
  }
});

// GET /thumb/:id — disk-cached, async thumbnail. Long-lived browser cache.
router.get('/_thumb_marker', (req, res) => res.sendStatus(404)); // unused, kept for clarity

// PATCH /products/:id — admin update. Invalidates relevant cache entries.
router.patch('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad id' });

    const fields = ['price', 'stock', 'featured'];
    const updates = [];
    const values = [];
    let i = 1;
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        updates.push(`${f} = $${i++}`);
        values.push(req.body[f]);
      }
    }
    if (!updates.length) return res.status(400).json({ error: 'no fields to update' });
    values.push(id);
    const { rows } = await query(
      `UPDATE products SET ${updates.join(', ')} WHERE id = $${i} RETURNING *`,
      values
    );
    if (!rows[0]) return res.status(404).json({ error: 'not found' });

    // Invalidate caches that include this product.
    await cache.del(DETAIL_KEY(id), LIST_KEY, 'home:v1');

    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Helper exported for the dedicated thumb route in server.js
async function serveThumb(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).end();

    const cached = path.join(THUMB_DIR, `${id}.jpg`);
    if (fs.existsSync(cached)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Type', 'image/jpeg');
      return fs.createReadStream(cached).pipe(res);
    }

    const { rows } = await query('SELECT image_path FROM products WHERE id = $1', [id]);
    if (!rows[0]) return res.status(404).end();

    const src = path.join(__dirname, '..', 'images', rows[0].image_path);
    if (!fs.existsSync(src)) return res.status(404).end();

    const buf = await sharp(src)
      .resize(400, 400, { fit: 'cover' })
      .jpeg({ quality: 80, progressive: true })
      .toBuffer();

    // Write to disk in the background; respond now.
    fsp.writeFile(cached, buf).catch(() => { /* non-fatal */ });

    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', 'image/jpeg');
    res.end(buf);
  } catch (err) {
    next(err);
  }
}

module.exports = router;
module.exports.serveThumb = serveThumb;
