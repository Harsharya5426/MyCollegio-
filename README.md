# MyCollegio

MyCollegio is a full-stack web application for Indian college applicants, campus mentors, and admissions administrators. It combines a historical cutoff predictor, official counselling notices, 1-on-1 senior mentorship, hackathon discovery, and an admission guidance assistant.

## Main Features

- **College Predictor (`/predictor.html`):** Evaluates ranks and percentiles against JoSAA, CSAB, UPTAC, JAC Delhi, MCC, and CUET historical cutoffs (`Safe`, `Moderate`, `Ambitious` tiers) with an authenticated college shortlist.
- **Counselling Hub (`/counselling.html`):** Tracks official admission notices, schedules, choice-filling requests, and reporting assistance.
- **Hackathons & Competitions (`/hackathons.html`):** Aggregates listings from Brabble.ai, API.sh, and Unstop into a cached database table with scheduled synchronization and deadline cleanup.
- **Senior Connect & Videos (`/senior-connect.html`, `/senior-videos.html`):** Verified mentor profiles, Zoom session booking, student reviews, and campus experience videos.
- **AI Assistant (`/mycollegio-ai.html`):** Authenticated admission assistant powered by Google Gemini (`GEMINI_API_KEY`) with a local database-grounded fallback synthesizer and persistent conversation threads.
- **Dashboards & Admin (`/dashboard.html`, `/mentor-dashboard.html`, `/admin.html`):** Role-based views, document uploads, notifications, payment history, and provider monitoring.

## Technology Stack

- **Runtime:** Node.js 20+ (CommonJS)
- **Backend:** Express 5 (`express`), `cors`
- **Database:** PostgreSQL (`pg`) via `DATABASE_URL` (Supabase), with SQLite 3 (`sqlite3`) fallback for local development
- **Frontend:** Static HTML5, CSS3, and vanilla JavaScript (`public/`)
- **Integrations:** Brevo (Email OTP), Google Gemini, Brabble.ai, API.sh, Zoom S2S OAuth, Razorpay-compatible HMAC verification

## Repository Structure

```text
.
├── .env.example                 # Environment variable template
├── .github/workflows/           # Scheduled sync workflow
├── database/                    # PostgreSQL/MariaDB schemas, migrations, and seeds
├── docs/                        # Architecture, API, database, security, and deployment docs
├── package.json                 # Dependencies and npm scripts
├── php-app/                     # Isolated PHP 8.2 + MariaDB backend (migration-php branch)
├── public/                      # Static HTML pages, CSS, JS, and media assets
├── scripts/                     # Utility, lint (check-errors.js), and audit scripts
├── server.js                    # Express app entry point and schedulers
├── src/
│   ├── config/env.js            # Environment loader and production checks
│   ├── db/                      # PostgreSQL, SQLite, Supabase helpers, and seeders
│   ├── middleware/              # Auth, CSRF, RBAC, security headers, rate limit, audit
│   ├── routes/                  # 21 Express route modules
│   └── services/                # 16 business logic & external integration services
├── storage/documents/           # Local document storage directory
├── tests/                       # Node.js and PHP automated test suites
└── vercel.json                  # Vercel cron configuration
```

## Prerequisites

- Node.js 20.0.0 or higher
- npm 9+
- Optional: PostgreSQL / Supabase connection string (SQLite is used locally by default)

## Installation & Local Development

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/Harsharya5426/MyCollegio-.git
   cd MyCollegio-
   npm install
   ```
2. Copy `.env.example` to `.env` and adjust values as needed:
   ```bash
   cp .env.example .env
   ```
   For local development, `DATABASE_URL` can be left blank to use SQLite (`./mycollegio.db`), and `EMAIL_PROVIDER=mock` / `PAYMENT_PROVIDER=mock` avoid live external calls.
3. Start the development server:
   ```bash
   npm start
   ```
   The server listens on `http://localhost:3000` (or `PORT`). To create a local admin account for testing `/admin.html`:
   ```bash
   node scripts/create-dev-admin.js
   ```

## Testing & Linting

```bash
npm run lint
npm test
```

Targeted security, auth, and CORS end-to-end tests:

```bash
node tests/auth_redirect_loop.test.js
node tests/shared_otp_csrf.test.js
node tests/predictor_csrf_e2e.test.js
node tests/security_hardening.test.js
node tests/cors_proxy_e2e.test.js
```

## Build & Deployment

Frontend files in `public/` are served directly by Express without a separate build step. For production dependency installation, run `npm ci --omit=dev` and `npm run lint`.

See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for production environment requirements, domain setup, and cron configuration.

## Further Documentation

- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Request lifecycle, modules, and schedulers
- [docs/API.md](./docs/API.md) — Endpoint reference and auth requirements
- [docs/DATABASE.md](./docs/DATABASE.md) — Schema overview, engines, and backups
- [docs/SECURITY.md](./docs/SECURITY.md) — Sessions, CSRF, CORS, and payment verification
- [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) — Production configuration and domain migration
