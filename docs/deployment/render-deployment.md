# Render Deployment Guide

MyCollegio runs on Render as a **Node.js Web Service** connected to **Supabase PostgreSQL & Storage**.

## 1. Recommended Render Web Service Settings
| Setting | Recommended Value |
| --- | --- |
| **Service Type** | Web Service (Node.js) |
| **Repository** | `Harsharya5426/MyCollegio-` |
| **Branch** | `recovery/render-supabase` |
| **Node Version** | `NODE_VERSION=24` |
| **Build Command** | `npm install` |
| **Start Command** | `npm start` (`node server.js`) |
| **Health Check Path** | `/api/health` |
| **Startup Seed** | `RUN_STARTUP_SEED=false` (automatic seeding disabled in staging/production) |

## 2. Proxy, Cookies & Security Behind Render TLS
- `server.js` sets `app.set('trust proxy', 1)` so `X-Forwarded-Proto: https` is honored.
- `mc_session` (`HttpOnly; SameSite=Lax; Path=/`) and `mc_csrf` (`SameSite=Lax`) automatically include `; Secure` on HTTPS requests.
- `CORS_ALLOWED_ORIGINS` must list exact `https://...` origins (never `*` with credentials).

## 3. Instance Tier & Scheduled Jobs Note
- On **Render Free**, the container sleeps after ~15 minutes of inactivity, pausing in-process `setInterval` timers. On wake-up, `boot_due_check` / `startup_sync` recover missed 12-hour runs for Opportunity Discovery and Official Announcements, while Data Integration runs its `boot_due_check` 4 seconds after boot.
- For guaranteed 12-hour execution while asleep, either use a **Starter** (always-on) instance or configure one external 12-hour cron request to `GET /api/cron/sync-opportunities` with `X-Cron-Secret`.

See also: [Environment Variables](environment-variables.md) · [Supabase Setup](supabase-setup.md) · [Staging Workflow](staging-workflow.md)
