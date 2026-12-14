# Environment Variables Reference

All staging and production secrets belong in **Render Dashboard → Environment** (or a local untracked `.env` for development)—**never** commit real secrets to GitHub.

## Core, Server & Security
| Variable Name | Required? | Default | Secret? | Purpose & Consumer |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | **Yes** | `development` | No | `staging` or `production` (`env.js`, `sqlite.js`) |
| `PORT` | Auto (Render) | `3000` | No | HTTP listen port (`server.js`) |
| `SESSION_SECRET` / `APP_SECRET` | **Yes** (`>=32` chars in prod) | Dev fallback (blocked in prod) | **Yes** | Signs auth/session tokens (`env.js`, `auth.js`) |
| `APP_URL`, `FRONTEND_URL`, `BACKEND_URL` | **Yes** (staging/prod) | `http://localhost:3000` | No | Canonical URLs for links & CORS (`env.js`) |
| `CORS_ALLOWED_ORIGINS` *(or `ALLOWED_ORIGINS`/`CORS_ORIGINS`)* | **Yes** in prod | `""` | No | Comma-separated allowed origins (`server.js`) |
| `API_BASE_URL` | Optional | `/api` | No | API base path (`env.js`) |
| `EMAIL_REDIRECT_URL` | Optional | `${FRONTEND_URL}/index.html` | No | Post-verification redirect (`env.js`) |
| `AUTH_CALLBACK_URL` | Optional | `${BACKEND_URL}/api/auth/google` | No | OAuth callback URL (`env.js`) |

## Database & Supabase Storage
| Variable Name | Required? | Default | Secret? | Purpose & Consumer |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | **Yes** in staging/prod | `""` (SQLite in dev) | **Yes** | Supabase PostgreSQL connection URI (`sqlite.js`, `postgres.js`) |
| `SQLITE_PATH` / `DB_PATH` | Optional (dev/test) | `./mycollegio.db` | No | Local SQLite file path (`env.js`) |
| `RUN_STARTUP_SEED` | Optional | `false` (staging/prod), `true` (dev) | No | Gates `seedDatabase()` on startup (`sqlite.js`) |
| `SUPABASE_URL` | **Yes** (for Storage) | `""` | No | Supabase project base URL (`env.js`, `supabase.js`) |
| `SUPABASE_ANON_KEY` | **Yes** (for Storage) | `""` | Public JWT/Key | Supabase anon key (`env.js`, `supabase.js`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** (for Storage) | `""` | **Yes** | Server-side Storage admin key (`env.js`, `supabase.js`) |

## Brevo Email OTP
| Variable Name | Required? | Default | Secret? | Purpose & Consumer |
| --- | --- | --- | --- | --- |
| `BREVO_API_KEY` *(or `EMAIL_API_KEY`)* | **Yes** (live OTP) | `""` | **Yes** | Brevo HTTP API key (`otp_delivery_service.js`) |
| `EMAIL_FROM_ADDRESS` | **Yes** (live OTP) | `""` | No | Verified Brevo sender email (`otp_delivery_service.js`) |
| `EMAIL_FROM_NAME` | Optional | `MyCollegio` | No | Sender display name (`otp_delivery_service.js`) |
| `EMAIL_PROVIDER` | Optional | `brevo` if key set, else `mock` | No | `brevo` or `mock` (`env.js`, `otp_delivery_service.js`) |

## Google Gemini AI
| Variable Name | Required? | Default | Secret? | Purpose & Consumer |
| --- | --- | --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** (live LLM) | `""` (DB fallback) | **Yes** | Google Gemini API key (`ai_service.js`) |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | No | Primary Gemini model (`ai_service.js`) |
| `GEMINI_FALLBACK_MODEL` | Optional | `gemini-3.5-flash` | No | Fallback Gemini model (`ai_service.js`) |
| `AI_PROVIDER` | Optional | `gemini` | No | AI provider identifier (`env.js`) |

## Opportunity Discovery (Brabble.ai & API.SH) & Scheduling
| Variable Name | Required? | Default | Secret? | Purpose & Consumer |
| --- | --- | --- | --- | --- |
| `BRABBLE_API_KEY` | **Yes** (Brabble sync) | `""` | **Yes** | Bearer token for Brabble (`opportunity_discovery_service.js`) |
| `BRABBLE_BASE_URL` | Optional | `https://brabble.ai/api/listings` | No | Brabble API endpoint (`env.js`) |
| `APISH_API_KEY` | **Yes** (API.sh sync) | `""` | **Yes** | `x-api-key` for Unstop sync (`opportunity_discovery_service.js`) |
| `APISH_BASE_URL` | Optional | `https://api.api.sh/unstop/v1` | No | API.sh endpoint (`env.js`) |
| `SYNC_INTERVAL_HOURS` | Optional | `12` | No | Scheduler interval in hours (`server.js`) |
| `CRON_SECRET` | **Yes** (if external cron) | `""` | **Yes** | `X-Cron-Secret` for `/api/cron/sync-opportunities` (`server.js`) |

## Optional / Frozen Variables
- **Zoom (`zoom_service.js`):** `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` (secrets, optional).
- **Payments ([FROZEN]):** `PAYMENT_PROVIDER=mock`, `ALLOW_MOCK_PAYMENT_IN_PROD=true` (required only if `NODE_ENV=production` is used while payments remain frozen).
