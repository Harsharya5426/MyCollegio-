# Installation

Follow these steps to install MyCollegio on your local machine.

## 1. Clone the Repository
```bash
git clone https://github.com/Harsharya5426/MyCollegio-.git
cd MyCollegio-
git checkout recovery/render-supabase
```

## 2. Install Dependencies
```bash
npm install
```

Direct runtime dependencies defined in `package.json`:
- `express` (`^5.2.1`) — HTTP server, routing, and static asset serving
- `cors` (`^2.8.6`) — Origin-allowlist CORS middleware
- `pg` (`^8.23.1`) — PostgreSQL client for Supabase
- `sqlite3` (`^6.0.1`) — Lazy-loaded SQLite 3 driver for local development and isolated tests
- `@supabase/supabase-js` (`^2.120.0`) — Supabase Storage client

## 3. Configure Environment Variables (Optional for Local Dev)
Copy the template file to `.env` in the repository root:
```bash
cp .env.example .env
```
In `development` mode, leaving `DATABASE_URL` empty uses local SQLite (`mycollegio.db`). Never commit `.env` to Git.

## 4. Verify Installation
```bash
npm run lint
```
See [Local Development](local-development.md) to start the server and [Testing Guide](../testing/testing-guide.md) to run the test suite.
