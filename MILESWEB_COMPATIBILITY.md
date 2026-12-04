# MyCollegio — MilesWeb Premium Compatibility Assessment

## 1. Account Facts Provided
- **Plan:** MilesWeb Premium Shared Hosting (50 GB storage, 50 email accounts, 350 database allowance, 8 existing databases used).
- **Existing Domain:** `justbineco.com` (DO NOT USE, modify, or deploy to this domain).
- **Dashboard Indicator:** Node.js shows an **"Upgrade"** label — indicating Node.js application hosting is **likely NOT included** in the active subscription.

## 2. Compatibility Matrix

| Component | Current MyCollegio Requirement | MilesWeb Premium Shared Hosting Compatibility | Assessment |
|---|---|---|---|
| **Static Frontend (`public/`)** | HTML5, CSS3, Vanilla JS | Fully supported via Apache (`public_html/` or addon domain document root) | **Compatible** |
| **Backend Runtime (`server.js`)** | Persistent Node.js 20+, Express 5, `setInterval` schedulers | **Blocked if Node.js requires plan upgrade**; shared cPanel also restricts long-running background daemons and `sqlite3` native compilation | **Incompatible without Node.js support or external backend** |
| **Database** | PostgreSQL (`pg`) or SQLite 3 (`sqlite3`) | Shared hosting typically provides **MySQL / MariaDB** (not PostgreSQL), though outbound PostgreSQL to Supabase *may* work if port 5432/6543 isn't firewalled | **Needs verification / decision** |
| **Email (SMTP / OTP)** | Currently Brevo HTTP API (`BREVO_API_KEY`) | MilesWeb provides 50 email accounts (SMTP) if needed, and Brevo HTTP API works from any Node/PHP host with outbound HTTPS | **Compatible** |
| **Cron Jobs** | 6h / 12h opportunity & announcement sync | cPanel Cron Jobs supported on most Premium shared plans (via `curl` or PHP CLI) | **Needs cPanel verification** |

## 3. Architectural Options (Awaiting Approval Before Any Migration)
1. **Option A — Hybrid (Recommended if Node.js is unavailable on MilesWeb):**
   - Host static frontend (`public/`) + `.htaccess` on **MilesWeb Premium** under your new domain, OR keep full-stack Node.js on **Render (Free)** / external Node host and proxy/connect cleanly, while keeping **Supabase PostgreSQL** as the database.
   - *Pros:* Zero backend rewrite (preserves all 22 Express routers, 13 services, and existing tests); works even without MilesWeb Node.js.
2. **Option B — Full PHP + MySQL Migration on MilesWeb Only:**
   - Rewrite all 22 Express routes, 13 services, auth/CSRF, AI/Brevo/Brabble/Zoom integrations, and 80+ tables from Node.js/PostgreSQL to PHP + MySQL.
   - *Cons:* Major rewrite with high regression risk; loses Node.js test suite.
3. **Option C — Upgrade MilesWeb / Verify Node.js Availability:**
   - Only if MilesWeb confirms Node.js 20+ is already active (without extra paid upgrade) or you choose to upgrade.
