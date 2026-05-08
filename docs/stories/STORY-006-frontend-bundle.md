# STORY-006 — Slim the frontend bundle and lazy-load routes

**Status:** done

## Problem
- `main.jsx` does `import * as _AllIcons from '@mui/icons-material'` — pulls every icon into the main chunk (~1.5 MB raw).
- Full `lodash` and `moment` imported (~200 KB raw combined).
- All routes loaded eagerly even though only one renders.
- No `manualChunks`, no compression plugin, no image lazy-loading.

## Solution
- Delete the unused MUI icons import.
- Replace `_.map`, `_.sortBy`, `_.truncate` with native equivalents.
- Replace `moment().fromNow()` with a tiny relative-time util (no extra dep).
- Wrap each route with `React.lazy(...)` + `<Suspense>`.
- Vite `build.rollupOptions.output.manualChunks` → split `react`, `react-router` vendor.
- `<img loading="lazy" decoding="async" />` on cards.

## Acceptance criteria
- [x] No imports from `lodash`, `moment`, `@mui/icons-material` remain
- [x] Initial JS chunk < 250 KB gzipped (was ~1.4 MB raw)
- [x] LCP on Home < 2.5 s
