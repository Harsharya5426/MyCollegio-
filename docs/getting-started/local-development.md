# Local Development

## Starting the Server
Run the Node.js application from the repository root:
```bash
npm start
```
By default, `server.js` listens on `http://localhost:3000` (overridable via `PORT`).

## What Happens on Local Startup (`NODE_ENV=development`)
1. **Database Selection (`src/db/sqlite.js`):**
   - If `DATABASE_URL` is unset or empty, MyCollegio falls back to local SQLite (`mycollegio.db`).
   - `sqlite3` is **lazy-loaded** only when SQLite mode is active.
2. **Automatic Seeding (`shouldRunStartupSeed()`):**
   - In `development`, baseline admission, announcement, cutoff, and senior video seed data is initialized automatically on first boot (set `RUN_STARTUP_SEED=false` to skip).
3. **Email OTP (`otp_delivery_service.js`):**
   - If `EMAIL_PROVIDER=mock` (or `BREVO_API_KEY` is unset), OTPs are mocked locally so no real emails are sent.
   - In non-production mode, registration responses include `devSharedOtp` for local testing.
4. **AI Assistant (`ai_service.js`):**
   - If `GEMINI_API_KEY` is unset, `/api/chat` and `/api/ai/chat` use the local database-grounded synthesizer.

## Useful Local Commands
| Command | Purpose |
| --- | --- |
| `npm start` | Start `node server.js` |
| `npm run seed` | Explicitly run `src/db/run_seed.js` (`RUN_STARTUP_SEED=true`) |
| `npm run lint` | Run `node check-errors.js` syntax/error checks |
| `npm run audit` | Run `node audit-events.js` |
| `node --test tests/api.test.js` | Run an individual test suite |

> [!WARNING]
> Do **not** put production Supabase credentials in your local `.env` unless you intentionally want local runs to connect to the remote database. Automated tests (`NODE_ENV=test` or `node --test`) automatically block PostgreSQL connections unless `ALLOW_TEST_POSTGRES=true`.
