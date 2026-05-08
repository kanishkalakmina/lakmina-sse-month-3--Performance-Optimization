# STORY-002 — Replace single pg.Client with pg.Pool

**Status:** done

## Problem
`backend/src/db.js` uses a singleton `pg.Client`. All queries serialize through one TCP connection, so concurrent requests queue.

## Solution
Use `pg.Pool` with `max: 10`, idle/timeout settings. Export `query()` directly so callers don't pass clients around.

## Acceptance criteria
- [x] `db.query(sql, params)` works for all routes
- [x] No regression in single-request latency
- [x] autocannon at 10 concurrent connections shows ≥ 5x throughput vs baseline
