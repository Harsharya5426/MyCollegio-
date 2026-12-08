# MyCollegio — MilesWeb Deployment Guide (PHP 8.2 + MariaDB) — PREPARATION ONLY

> **CRITICAL:** Do NOT deploy without explicit approval. Never modify `justbineco.com` (`public_html`), `justbin.info`, any of the 8 existing databases, or the 2 existing WordPress cron jobs.

## 1. Directory Structure on MilesWeb
```text
/home/<cpanel_user>/mycollegio/
├── private/                  <- Upload contents of php-app/private/ (OUTSIDE web root)
│   ├── .env                  <- Production secrets (chmod 600, NEVER in public/)
│   ├── config/
│   ├── controllers/
│   ├── core/
│   ├── cron/
│   ├── logs/                 <- Writable by PHP (chmod 750)
│   ├── middleware/
│   ├── services/
│   └── storage/documents/    <- Writable by PHP (chmod 750)
└── public/                   <- Dedicated Website Document Root
    ├── .htaccess             <- From php-app/public/.htaccess
    ├── api_router.php        <- From php-app/public/api_router.php
    ├── page_guard.php        <- From php-app/public/page_guard.php
    └── (all files from public/)
```

## 2. Database Setup (New Dedicated Database)
1. Use MilesWeb mPanel to create a **dedicated** MariaDB database and user (separate from all 8 existing databases).
2. Import `database/schema.sql` (`utf8mb4`), then `database/seed/001_baseline_seed.sql`.

## 3. Environment Configuration (`private/.env`)
Use generic placeholders from `.env.example`:
- `NODE_ENV=production`
- `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=<your_db>`, `DB_USER=<your_user>`, `DB_PASS=<your_password>`
- `APP_SECRET=<64-hex>`, `SESSION_SECRET=<64-hex>`, `ADMIN_PASSCODE=<strong-passcode>`, `CRON_SECRET=<strong-secret>`
- `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, `CORS_ALLOWED_ORIGINS` set to your `https://` domain
- `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`
- `PAYMENT_PROVIDER`, `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`
- `GEMINI_API_KEY`, `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `BRABBLE_API_KEY`, `APISH_API_KEY`

## 4. Required PHP 8.2 Extensions (Verify on MilesWeb mPanel)
- `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo` *(unverified on live hosting until deployment)*

## 5. Cron Schedules (MyCollegio Only — Preserve Existing WordPress Crons)
- **Competition Sync (Every 6 hours):** `0 */6 * * * /usr/local/bin/php /home/<cpanel_user>/mycollegio/private/cron/sync_opportunities.php` *(verify exact PHP 8.2 CLI path with MilesWeb)*
- **Announcements Sync (Every 12 hours):** `0 */12 * * * /usr/local/bin/php /home/<cpanel_user>/mycollegio/private/cron/sync_announcements.php`
