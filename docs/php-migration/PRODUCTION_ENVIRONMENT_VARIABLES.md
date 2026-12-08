# MyCollegio — Production Environment Variables Inventory

> Store in `private/.env` **outside** the public document root (`chmod 600`). Never commit real values.

| Variable | Purpose | Required | Consumed In | Private | Validation |
| :--- | :--- | :---: | :--- | :---: | :--- |
| `APP_ENV` / `NODE_ENV` | Environment mode (`production`) | **Yes** | `env.php`, `AuthController.php` | No | `Env::validateProduction()` fails closed if missing/invalid |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` | Dedicated MariaDB connection (`127.0.0.1:3306`) | **Yes** | `Database.php` | **Yes (`DB_PASS`)** | Run `php scripts/test-mariadb-connection.php` |
| `APP_SECRET`, `SESSION_SECRET` | HMAC token/session/CSRF signing (>= 32 chars) | **Yes** | `AuthMiddleware.php`, `env.php` | **Yes** | `>= 32` chars, not dev placeholder |
| `ADMIN_PASSCODE` | Passcode for `role-upgrade` to admin/counsellor | **Yes** | `AuthController.php` | **Yes** | Strong random string |
| `CRON_SECRET` | `X-Cron-Secret` header for web cron fallback | **Yes** | `Router.php`, `OpportunitiesController.php`, `AdminController.php` | **Yes** | Strong random string |
| `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, `CORS_ALLOWED_ORIGINS` | Origin allowlist & links (`https://...`) | **Yes** | `env.php`, `Security.php` | No | Non-empty `CORS_ALLOWED_ORIGINS` in prod |
| `GOOGLE_CLIENT_ID` | Google Identity Services OAuth Client ID (`aud` check) | **Yes (for Google Login)** | `GoogleTokenVerifier.php`, `AuthController.php` | No (Client ID) | Matches Google Cloud Console Web Client ID |
| `EMAIL_PROVIDER`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | Brevo transactional OTP email delivery | **Yes** | `OtpDeliveryService.php` | **Yes (`BREVO_API_KEY`)** | `EMAIL_PROVIDER=brevo`; verified sender email |
| `PAYMENT_PROVIDER`, `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET` | Razorpay orders, checkout & HMAC webhooks | **Yes** | `PaymentsController.php`, `PlatformController.php`, `env.php` | **Yes (Secret & Webhook)** | `PAYMENT_PROVIDER=razorpay` in live prod; webhook secret >= 16 chars |
| `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` | Zoom Server-to-Server OAuth 1-on-1 meetings | Optional (fallback if unset) | `ZoomService.php` | **Yes** | Test meeting creation in sandbox |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google Gemini AI assistant | Optional (DB fallback if unset) | `AiController.php` | **Yes (`GEMINI_API_KEY`)** | Server-side only |
| `BRABBLE_API_KEY`, `APISH_API_KEY` | 6-hour competition/hackathon sync feeds | Optional | `OpportunitySyncService.php` | **Yes** | Test `sync_opportunities.php` CLI |
| `SESSION_IDLE_MINUTES`, `ADMIN_IDLE_MINUTES` | Idle session timeouts (`120` / `30`) | Recommended | `AuthMiddleware.php` | No | Positive integers |
