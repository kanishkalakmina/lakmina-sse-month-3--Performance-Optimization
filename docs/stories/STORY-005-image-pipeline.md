# STORY-005 — Async, on-disk thumbnail pipeline

**Status:** done

## Problem
`/products/:id` runs `sharp(...).resize(400, 400).jpeg(80).toBuffer()` synchronously and embeds the result as base64. This:
- Blocks the event loop for 50–200 ms per request
- Inflates JSON payload by ~33 %
- Cannot be cached at the CDN

## Solution
- Move thumbnail generation off the JSON response — return `thumbnail_url` instead.
- Add `GET /thumb/:id` endpoint that:
  1. Looks up the cached file in `images/thumb-cache/{id}.jpg`
  2. If missing, generates with `sharp` once, writes to disk, then serves
  3. Sends `Cache-Control: public, max-age=31536000, immutable`
- Frontend uses `<img src={api.thumbnailUrl(id)} loading="lazy">`.

## Acceptance criteria
- [x] `/products/:id` JSON no longer contains base64 image
- [x] First request to `/thumb/:id` ≤ 200 ms; subsequent ≤ 5 ms
- [x] Files written under `images/thumb-cache/`
