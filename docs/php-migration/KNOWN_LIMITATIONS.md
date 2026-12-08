# MyCollegio — Known Limitations & Pre-Cutover Notes

1. **Local vs. Hosting MariaDB Version:** Local MariaDB integration tests ran against `10.4.32-MariaDB` (XAMPP). MilesWeb uses `11.4.14-MariaDB` (requires smoke-test confirmation upon approved deployment).
2. **Apache `mod_rewrite` & PHP Extensions:** `page_guard.php` and `api_router.php` rewrites in `php-app/public/.htaccess` and MilesWeb PHP 8.2 extensions (`pdo_mysql`, `curl`, `openssl`, `mbstring`, `fileinfo`) are not yet tested on live MilesWeb Apache.
3. **External Provider Sandboxes:** Live HTTP calls to Razorpay, Zoom OAuth, Brevo, Gemini, Brabble.ai, API.sh, and official counselling portals require live API keys in `php-app/private/.env` during staging smoke testing.
4. **Google OAuth Frontend Token:** `public/index.html` sends `{ email }` without a signed Google `idToken`; PHP supports `idToken` verification when supplied.
5. **WordPress Coexistence:** `justbineco.com` (`public_html`), `justbin.info`, the 8 pre-existing databases, and the 2 WordPress cron jobs remain completely untouched.
