# MyCollegio

**MyCollegio** is a full-stack student admission guidance, college cutoff prediction, competition discovery, and senior mentorship platform built with **Node.js (Express 5)**, **Supabase (PostgreSQL & Storage)**, and a **static HTML/CSS/JavaScript frontend** (`public/`), configured for **Render** hosting.

> [!NOTE]
> **Active Branch (`recovery/render-supabase`):** Node.js + Supabase + Render.  
> **Documentation Index:** Browse the complete organized guide in [docs/README.md](docs/README.md).

---

## What MyCollegio Does
- **Authentication & RBAC:** Student and mentor registration with **Brevo Email OTP** verification, `scrypt` password hashing, `HttpOnly` cookie sessions, CSRF protection, and admin approval for mentors.
- **College Predictor & Counselling Hub:** Multi-year cutoff predictor (`/predictor.html`) and national/state counselling hub (`/counselling.html`) covering JEE, NEET, CUET, JoSAA, CSAB, MCC, and state authorities.
- **Official Announcements:** Automated 12-hour sync of public NTA/JoSAA/state notices.
- **Hackathons & Competitions:** Discovery engine (`/hackathons.html`) aggregating **Brabble.ai** and **API.SH (Unstop)** with a 12-hour cache and 48-hour expiry cleanup.
- **MyCollegio AI Assistant:** Grounded admission counsellor (`/mycollegio-ai`) powered by **Google Gemini** with a local database-grounded fallback.
- **Senior Connect & Documents:** Mentorship bookings, campus experience videos, profile avatars (`avatars` bucket), and private document vault (`documents` bucket).

---

## Technology Stack
- **Backend:** Node.js `v20+` / `v24.x`, Express `^5.2.1`, CORS `^2.8.6`
- **Database:** Supabase PostgreSQL (`pg ^8.23.1`) in staging/production; lazy-loaded SQLite 3 (`sqlite3 ^6.0.1`) in local development & tests
- **File Storage:** Supabase Storage (`@supabase/supabase-js ^2.120.0`)
- **External Integrations:** Brevo (Email OTP), Google Gemini (AI), Brabble.ai & API.SH (Opportunities), Zoom (Mentorship meetings)
- **Hosting:** Render Web Service (`npm start`, health check `/api/health`)

---

## Repository Structure
```text
.
├── server.js                 # Express 5 app factory, static serving, cron/scheduler bootstrap
├── package.json              # Scripts (start, seed, test, lint, audit) & dependencies
├── .env.example              # Environment variable template (no real secrets)
├── supabase_schema.sql       # PostgreSQL schema reference
├── public/                   # Frontend HTML pages, CSS, and client JS (platform.js, avatar.js, footer.js)
├── src/
│   ├── config/env.js         # Environment loading & production validation
│   ├── db/                   # postgres.js, sqlite.js (lazy sqlite3 + seed/test guards), supabase.js, run_seed.js
│   ├── middleware/           # auth.js (sessions, RBAC, CSRF), security.js (headers, rate limit)
│   ├── routes/               # 22 Express API routers
│   └── services/             # 14 backend services (auth, OTP, AI, opportunities, announcements, documents)
├── tests/                    # 19 Node.js test suites (node --test)
└── docs/                     # Organized project documentation (start at docs/README.md)
```

---

## Quick Start (Local Development)

### 1. Prerequisites & Installation
```bash
git clone https://github.com/Harsharya5426/MyCollegio-.git
cd MyCollegio-
git checkout recovery/render-supabase
npm install
```
See [Prerequisites](docs/getting-started/prerequisites.md) and [Installation](docs/getting-started/installation.md).

### 2. Start Locally (SQLite Fallback)
```bash
npm start
```
Open `http://localhost:3000`. In `development` mode without `DATABASE_URL`, MyCollegio uses local SQLite (`mycollegio.db`) and mocked OTP delivery. See [Local Development](docs/getting-started/local-development.md).

### 3. Run Tests & Lint
```bash
npm run lint
node --test tests/api.test.js
node --test tests/rbac_auth.test.js tests/security_hardening.test.js tests/shared_otp_csrf.test.js
```
Automated tests automatically isolate against `test_*.db` SQLite files and never touch live Supabase. See [Testing Guide](docs/testing/testing-guide.md) and [Regression Testing](docs/testing/regression-testing.md).

---

## Staging Deployment (Render + Supabase)
1. Configure **Supabase** PostgreSQL (`DATABASE_URL`) and Storage buckets (`documents` private, `avatars` public) — see [Supabase Setup](docs/deployment/supabase-setup.md).
2. Add environment variables in **Render Dashboard → Environment** (never commit secrets to Git) — see [Environment Variables](docs/deployment/environment-variables.md).
3. Deploy `recovery/render-supabase` with Build `npm install`, Start `npm start`, Health Check `/api/health`, and `RUN_STARTUP_SEED=false` — see [Render Deployment](docs/deployment/render-deployment.md) and [Staging Workflow](docs/deployment/staging-workflow.md).

---

## Documentation Directory
- **[Complete Documentation Index](docs/README.md)**
- **Architecture:** [System](docs/architecture/system-architecture.md) · [Backend](docs/architecture/backend-architecture.md) · [Frontend](docs/architecture/frontend-architecture.md) · [Database](docs/architecture/database-architecture.md) · [Integrations](docs/architecture/integrations.md)
- **Features:** [Inventory](docs/features/feature-inventory.md) · [Auth & RBAC](docs/features/authentication.md) · [AI Assistant](docs/features/ai-assistant.md) · [Opportunities](docs/features/opportunities.md) · [Counselling](docs/features/counselling.md) · [Announcements](docs/features/announcements.md)
- **Integrations:** [Brevo](docs/integrations/brevo.md) · [Gemini](docs/integrations/gemini.md) · [Brabble.ai](docs/integrations/brabble.md) · [API.SH](docs/integrations/apish.md) · [Zoom](docs/integrations/zoom.md)
- **Operations & Troubleshooting:** [Scheduled Jobs](docs/operations/scheduled-jobs.md) · [Troubleshooting](docs/operations/troubleshooting.md) · [Seed Management](docs/database/seed-management.md)
- **Project Management:** [Decisions](docs/project-management/decisions.md) · [Known Issues](docs/project-management/known-issues.md) · [Security Audit](docs/project-management/security-audit.md)
