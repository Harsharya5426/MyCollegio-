# Project Structure

This document explains how the MyCollegio repository is organized and why specific files remain at the root.

## Root Directory Files (Kept Intentionally)

- `package.json` & `package-lock.json` — Required at root by npm for dependency resolution and `npm start` / `npm test` / `npm run lint`.
- `server.js` — Main Node.js / Express 5 entry point (`"main"` in `package.json`).
- `vercel.json` — Vercel platform configuration (must live at the repository root).
- `README.md` — Primary project overview rendered on GitHub.
- `.gitignore` — Git exclusion rules.
- `.env.example` — Template for local and production environment variables.
- `.env` & `mycollegio.db` — Local runtime configuration and SQLite database (both gitignored).

## Directory Layout

- `src/` — Node.js backend source code:
  - `src/config/` — Environment loading and production validation (`env.js`).
  - `src/db/` — PostgreSQL (`postgres.js`), SQLite (`sqlite.js`), Supabase (`supabase.js`), and seeders (`seed_admissions_data.js`).
  - `src/middleware/` — Auth/CSRF (`auth.js`), RBAC (`rbac.js`), security headers/CORS/rate-limiting (`security.js`), and audit logging (`audit.js`).
  - `src/routes/` — 21 Express route modules mounted in `server.js`.
  - `src/services/` — 16 service modules (including `zoom_service.js` and `data_service.js`).
- `public/` — Static frontend HTML pages (`*.html`), stylesheets (`css/`), client scripts (`js/`), and media (`images/`, `videos/`).
- `database/` — Database schemas (`supabase_schema.sql`, `schema.sql`), migrations (`migrations/`), and baseline seeds (`seed/`).
- `scripts/` — Development and maintenance scripts (`check-errors.js`, `audit-events.js`, `create-dev-admin.js`, `generate-mariadb-schema.js`).
- `tests/` — Automated Node.js test suites (`*.test.js`) and PHP 8.2 migration tests (`tests/php/`).
- `docs/` — Architecture, API, database, security, testing, dependency, and deployment documentation (`docs/deployment/`).
- `storage/documents/` — Local document upload directory (`.gitkeep` tracked; user files gitignored).
- `php-app/` — Isolated PHP 8.2 + MariaDB backend prepared on the `migration-php` branch.
