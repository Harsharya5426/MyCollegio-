# Prerequisites

Before setting up MyCollegio locally or deploying to staging, ensure you have the following tools and accounts ready.

## Software Requirements
- **Node.js:** `v20+` LTS or `v24.x` (tested locally on `v24.16.0` and on Render with `NODE_VERSION=24`).
- **npm:** Included with Node.js.
- **Git:** For cloning and branch management (`recovery/render-supabase`).

## Cloud & External Accounts (For Staging / Production)
- **Supabase Project:** Provides PostgreSQL (`DATABASE_URL`) and Supabase Storage (`documents` private bucket, `avatars` public bucket).
- **Render Account:** Hosts the Node.js Web Service (`npm start`, health check `/api/health`).
- **Brevo Account:** Required for live transactional Email OTP delivery (`BREVO_API_KEY` and a verified `EMAIL_FROM_ADDRESS`).
- **Google Gemini API Key:** Optional; enables live LLM responses in MyCollegio AI (falls back to the local database-grounded synthesizer when unset).
- **Brabble.ai & API.SH Keys:** Optional; required only for live opportunity/hackathon synchronization.

> [!TIP]
> For **local development and automated tests**, you do **not** need Supabase, Brevo, Gemini, Brabble, or API.SH credentials—the server automatically falls back to local SQLite (`mycollegio.db`) in `NODE_ENV=development` and isolated `test_*.db` files in `NODE_ENV=test`.
