const { Pool } = require('pg');

// Connection pool replaces the single Client. Concurrent requests can now run
// in parallel up to `max` connections instead of serialising through one TCP
// link.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://shop:shop@localhost:5432/shop',
  max: parseInt(process.env.PG_POOL_MAX || '10', 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', (err) => console.error('pg pool error:', err));

function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query };
