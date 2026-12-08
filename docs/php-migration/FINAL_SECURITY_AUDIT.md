# MyCollegio — Final Security Audit (PHP 8.2 + MariaDB)

## Verified Security Controls
1. **Password Hashing & Legacy Recovery:** `PASSWORD_BCRYPT` (cost 12) for PHP accounts; legacy Node.js `scrypt` (`salt:128hex`) safely flagged (`LEGACY_SCRYPT_RESET_REQUIRED`) with Brevo OTP password recovery (`password_reset_tokens`, 30m TTL, single-use atomic `used_at IS NULL`, all-session revocation).
2. **Sessions, Idle Timeout & CSRF:** `mc_session` (`HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS), `ADMIN_IDLE_MINUTES=30` & `SESSION_IDLE_MINUTES=120` idle revocation, double-submit `mc_csrf` + `X-CSRF-Token` verified against `csrf_token_hash`.
3. **Server-Side Dashboard HTML Guard:** `php-app/public/.htaccess` + `php-app/public/page_guard.php` + `AuthMiddleware::checkDashboardAccess()` protect `dashboard.html`, `mentor-dashboard.html`, `admin.html`, and all clean URLs server-side.
4. **SQL Injection & File Security:** PDO prepared statements (`PDO::ATTR_EMULATE_PREPARES => false`); `documents` and `senior-videos` enforce ownership/role checks, MIME/extension allowlists, `basename()` + `realpath()` containment inside `private/storage/`, and `X-Content-Type-Options: nosniff`.
5. **Payment & Webhook Security:** Raw-body HMAC-SHA256 `x-razorpay-signature` (`hash_equals`), transactional state transitions (`payments`, `service_purchases`), duplicate replay idempotency, and out-of-order `payment.failed` rejection.
6. **Outbound HTTP / Secrets:** `HttpClient` enforces TLS (`CURLOPT_SSL_VERIFYPEER => true`, `CURLOPT_SSL_VERIFYHOST => 2`), host allowlists (`api.brevo.com`, `generativelanguage.googleapis.com`, `api.razorpay.com`, `zoom.us`, `api.zoom.us`, `oauth2.googleapis.com`), and `.env` lives outside public web root.
7. **Secret Scan:** Automated scan of all tracked/modified migration files returned **0 exposed secrets** and **0 unsafe files**.

## Remaining Security Considerations
- **Google OAuth `idToken`:** Both Node.js and PHP preserve `{ email }` compatibility for `public/index.html`; enforcing signed Google Identity Services JWTs requires a coordinated frontend update.
- **Apache `mod_rewrite` Verification:** Confirm `.htaccess` rewrite rules and `<FilesMatch>` blocks are active on MilesWeb before exposing the domain publicly.
