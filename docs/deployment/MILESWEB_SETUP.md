# MilesWeb Premium Shared Hosting — Beginner Deployment Guide (PHP 8.2 + MariaDB 11.4)

> **CRITICAL PROTECTION:** Never modify `justbineco.com` (`public_html`), `justbin.info`, any of the 8 existing databases, or the 2 existing WordPress cron jobs.

## 1. Create a Separate Website & Document Root
1. Log in to **MilesWeb mPanel** → **Websites** → **Add Website**.
2. Enter your new MyCollegio domain (do **not** use `justbineco.com` or `justbin.info`).
3. Set a dedicated **Document Root** outside `public_html`, e.g. `/home/<cpanel_user>/mycollegio/public`.
4. Open **mPanel → PHP** for this website and confirm **PHP 8.2** is selected with `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo`.

## 2. Create Dedicated MariaDB 11.4 Database & User
1. Open **mPanel → Databases → Add Database** → create `mycollegio_db`.
2. Open **Add User** → create `mycollegio_user` with a strong password.
3. Under **Manage Access**, grant privileges to `mycollegio_user` on `mycollegio_db` **only**.
4. Open **phpMyAdmin**, select `mycollegio_db`, click **Import**, upload `database/schema.sql` (`utf8mb4`), then import `database/seed/001_baseline_seed.sql`.

## 3. Upload Files Safely (Works Even Without Server-Side ZIP Extract)
1. In **mPanel → File Manager**, navigate to `/home/<cpanel_user>/mycollegio/`.
2. Upload `php-app/private/` into `/home/<cpanel_user>/mycollegio/private/` (outside the public document root).
3. Inside `/home/<cpanel_user>/mycollegio/public/` (your website's document root):
   - Upload all files from `public/` (HTML, CSS, JS, images, videos) **unchanged**.
   - Upload `php-app/public/api_router.php` and `php-app/public/.htaccess`.
4. If ZIP extraction is unavailable in File Manager, upload via SFTP (FileZilla) or uncompressed folder upload.

## 4. Configure Production Secrets Outside Web Root
Create `/home/<cpanel_user>/mycollegio/private/.env` (never inside `public/`) with:
- `NODE_ENV=production`
- `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=mycollegio_db`, `DB_USER=mycollegio_user`, `DB_PASS=<your-db-password>`
- `APP_SECRET=<64-char-random-hex>`, `SESSION_SECRET=<64-char-random-hex>`, `ADMIN_PASSCODE=<strong-passcode>`
- `FRONTEND_URL=https://yourdomain.com`, `BACKEND_URL=https://yourdomain.com`, `APP_URL=https://yourdomain.com`, `CORS_ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com`
- `PAYMENT_PROVIDER=mock` + `ALLOW_MOCK_PAYMENT_IN_PROD=true` (until you approve live Razorpay)
- `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `GEMINI_API_KEY`, `BRABBLE_API_KEY`, `APISH_API_KEY`, `CRON_SECRET`

## 5. Enable SSL & Verify
1. In mPanel, enable **AutoSSL / Let's Encrypt** for your new domain.
2. Uncomment the HTTPS redirect lines in `.htaccess`.
3. Visit `https://yourdomain.com/api/health` → expect `{"success":true,"status":"ok","runtime":"php-8.2..."}`.
