# Historical Project Audit

*(Preserved from root `PROJECT_AUDIT.md`.)*

## 1. Executive Summary
MyCollegio is a full-stack Node.js (Express 5) web application serving static HTML/CSS/JS pages from `public/` and modular REST APIs under `/api/*` (`src/routes/`, `src/services/`), backed by Supabase PostgreSQL (`pg`) with local SQLite 3 fallback for development and tests.

## 2. Technology Stack & Dependencies (`package.json`)
- **Runtime:** Node.js `v20+` / `v24.x` (CommonJS)
- **Production Dependencies (`5` direct):** `express` (`^5.2.1`), `cors` (`^2.8.6`), `pg` (`^8.23.1`), `sqlite3` (`^6.0.1`), `@supabase/supabase-js` (`^2.120.0`).
- **Vulnerability Scan Note:** 1 high-severity advisory in `tar` (transitive build-time dependency of `sqlite3`/`node-gyp`).
