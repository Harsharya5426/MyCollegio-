# Critical OTP Email Delivery & Database Connectivity Root-Cause Investigation

> **AUDIT & SAFETY NOTICE:** This investigation used repository code inspection, local PHP/MariaDB (`127.0.0.1:3307`, `mycollegio_test`) read-only diagnostics, and a non-sending TLS probe to `https://api.brevo.com/v3/account`. No MilesWeb server, production database, WordPress site, `.env` secret value, or Supabase database was modified or exposed, no real email was sent, and nothing was committed or pushed.

**Date (UTC):** 2026-12-08  
**Branch:** `migration-php` (uncommitted remediation/audit files on top of `be8c6ea`)

---

## 1. Root-Cause Matrix (Phase 7)

| Component | Status | Evidence | Exact Problem |
| :--- | :--- | :--- | :--- |
| **Frontend registration** | `VERIFIED WORKING` | [index.html](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/public/index.html) (`handleRoleRegisterSubmit`, `handleResendSharedOtp`) | Calls `/api/auth/register/student` or `/mentor` via same-origin `authPost()`; blocks false success on non-2xx and displays masked email + synced `60s` countdown on `201`. |
| **PHP registration endpoint** | `VERIFIED WORKING` | [AuthController.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/controllers/AuthController.php) (`L90-200`, `be8c6ea`) | Validates T&C, hashes password & OTP, inserts into `pending_registrations`, calls `OtpDeliveryService::sendEmailOtp()`, and returns `429`/`502`/`503` `EMAIL_DELIVERY_FAILED` on failure. |
| **OTP generation** | `VERIFIED WORKING` | `AuthController::register()` (`L133-136`) | Generates 6-digit `random_int(100000, 999999)`, hashes with `AuthMiddleware::hashToken($otp)`, and sets `10`-minute UTC expiry (`time() + 600`). |
| **OTP database storage** | `VERIFIED WORKING` | `AuthController::register()` (`L144-154`), `mariadb_integration_test.php` | Authoritative table is **`pending_registrations`** (`registration_otp_challenges` and `email_verification_tokens` are unused by this flow). Tested on `10.4.32-MariaDB`. |
| **MariaDB connection** | `VERIFIED WORKING` *(Local)* / `UNVERIFIED` *(MilesWeb)* | [Database.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/core/Database.php), `probe_db_and_brevo.php` | Local isolated MariaDB `10.4.32-MariaDB` (`127.0.0.1:3307`, `mycollegio_test`, `tz=+00:00`) connected cleanly. MilesWeb production MariaDB is `UNVERIFIED` from here. |
| **SQL query execution** | `VERIFIED WORKING` *(Local)* / `UNVERIFIED` *(MilesWeb)* | `probe_db_and_brevo.php`, `mariadb_integration_test.php` (`11/11` PASS) | `SELECT 1`, `COUNT(*)`, read-only transaction rollback, and full registration/OTP/login/payment queries pass locally. |
| **Brevo configuration** | `BLOCKED — OWNER ACTION REQUIRED` | [env.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/config/env.php) (`L19`), `PRIVATE_ENV_EXISTS: False` | `Env::load()` reads **only `php-app/private/.env`** (not repo root `.env`!). Locally `php-app/private/.env` does not exist and `EMAIL_PROVIDER=mock`. MilesWeb `php-app/private/.env` is `UNVERIFIED`. |
| **Brevo API connectivity** | `VERIFIED WORKING` *(Local)* / `UNVERIFIED` *(MilesWeb)* | `probe_db_and_brevo.php`, [HttpClient.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/services/HttpClient.php) | Local PHP `cURL` + `OpenSSL` + `curl-ca-bundle.crt` reached `https://api.brevo.com/v3/account` (`HTTP 401`). MilesWeb outbound `api.brevo.com:443` is `UNVERIFIED`. |
| **Sender authentication** | `BLOCKED — OWNER ACTION REQUIRED` | DNS / Brevo Dashboard | Brevo sender verification (`EMAIL_FROM_ADDRESS`) and domain SPF/DKIM/DMARC authentication are external to the repo (`UNVERIFIED`). |
| **Email delivery** | `BLOCKED — OWNER ACTION REQUIRED` | `app.log` (mocked tests only), no live key locally | Zero real emails sent from local env (`EMAIL_PROVIDER=mock`). Live MilesWeb delivery requires deploying `be8c6ea` + valid `php-app/private/.env` + Brevo sender auth. |
| **OTP verification** | `VERIFIED WORKING` | `AuthController::verifyRegistrationOtp()` (`L305-355`), `run_tests.php` | Enforces max `5` attempts (`429`), UTC expiry (`400`), `hash_equals()` check, atomic `consumed_at` update, and `users` creation. |

---

## 2. Detailed Investigation Findings (Items 1–13)

1. **Exact OTP Failure Point:**
   - **Locally:** `OtpDeliveryService::sendEmailOtp()` exits early at `if ($provider === 'mock')` because `php-app/private/.env` does not exist and the local dev server uses `EMAIL_PROVIDER=mock`.
   - **On MilesWeb (Pre-`be8c6ea` or Misconfigured `.env`):** Either `be8c6ea` is not yet deployed (prior commits falsely returned `201` even when Brevo failed), or `php-app/private/.env` is missing/misplaced (e.g., placed in root `.env` instead of `php-app/private/.env`), or Brevo/MilesWeb rejects the request (`BREVO_CONFIG_MISSING`, `auth_error`, `invalid_sender`, or `network_or_tls`).
2. **Exact Root Cause (Supported by Evidence):**
   - `Env::load()` (`php-app/private/config/env.php:19`) reads **only** `php-app/private/.env`. Because `php-app/private/.env` is absent locally (`PRIVATE_ENV_EXISTS: False`) and `EMAIL_PROVIDER=mock` is set in the dev server, no real email is sent locally.
   - On MilesWeb, `EMAIL_PROVIDER=brevo`, `NODE_ENV=production`, a valid `BREVO_API_KEY`, a Brevo-verified `EMAIL_FROM_ADDRESS`, DNS SPF/DKIM/DMARC, and outbound HTTPS to `api.brevo.com:443` remain unverified outside the repo.
3. **Does PHP Connect to MariaDB?**
   - **Local Isolated Test DB:** **Yes** (`127.0.0.1:3307`, `10.4.32-MariaDB`, `SELECT 1` = `1`, `@@session.time_zone` = `+00:00`).
   - **MilesWeb Production DB:** **UNVERIFIED** (requires `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` inside `php-app/private/.env`).
4. **Does MariaDB Respond to Actual Application Queries?**
   - **Local Isolated Test DB:** **Yes.** `http://127.0.0.1:8000/api/health` returned `200`, read-only transaction rollback succeeded, and `11/11` MariaDB integration suites passed (`users: 0`, `pending_registrations: 1`, `roles: 7`, `registration_otp_challenges: 0`, `email_verification_tokens: 0`, `student_profiles: 0`, `admin_profiles: 0` during probe).
5. **Which Database Is the Application Using?**
   - Local preview uses isolated MariaDB `mycollegio_test` on `127.0.0.1:3307`. Without `php-app/private/.env` or explicit env vars, `Database::connect()` defaults to `127.0.0.1:3306`, database `mycollegio_db`, user `root`.
6. **Do All Required Tables and Columns Exist?**
   - In repo DDL (`database/schema.sql` & `02-mariadb-schema.sql`) and local `mycollegio_test`: **Yes** (`86` tables, including the `9` remediated columns). Note: MilesWeb MariaDB still needs the `9` new columns applied before any future Supabase data import.
7. **Is Brevo Reachable from Hosting?**
   - **Local Windows PHP:** **Yes** (`curl`, `openssl`, `curl-ca-bundle.crt` enabled; `HttpClient::request('GET', 'https://api.brevo.com/v3/account')` returned HTTP `401` over valid TLS).
   - **MilesWeb Hosting:** **UNVERIFIED**.
8. **Is the Sender Authenticated?**
   - **UNVERIFIED** (requires checking Brevo Sender/Domain verification and SPF/DKIM/DMARC DNS records).
9. **Was Any Real Email Delivered?**
   - **No.** Local logs (`php-app/private/logs/app.log`) only show mocked Suite 23 test events.
10. **Frontend / API Problems:**
    - None remaining in `be8c6ea`: `Email: ---` and reload countdown bugs were fixed in `45850ea`, `#verifyExpiryHint` (`10 minutes`) and Brevo error propagation (`EMAIL_DELIVERY_FAILED`) were fixed in `be8c6ea`.
11. **Code Fixes Made in This Investigation:**
    - None needed (`0` new code bugs found in `be8c6ea` OTP/DB code; all `23/23` PHP and `11/11` MariaDB tests already pass).
12. **Exact Test Results:**
    - `probe_db_and_brevo.php`: `select_1 = 1`, `database = mycollegio_test`, `version = 10.4.32-MariaDB`, `tz = +00:00`, `readOnlyTxRollbackOk = true`, `localBrevoHttpsProbe.status = 401`.
    - `C:\xampp\php\php.exe tests\php\mariadb_integration_test.php`: `Completed: 11/11 MariaDB integration test suites passed on 10.4.32-MariaDB.`
    - `C:\xampp\php\php.exe tests\php\run_tests.php`: `Completed: 23/23 PHP 8.2 migration test suites passed.`
13. **Remaining Owner Actions:**
    - See the **Step-by-Step Resolution Guide for Today's Deployment** below.

---

## 3. Independent Verdicts

**OTP EMAIL STATUS:** `CODE FIXED — LIVE TEST PENDING`  
**DATABASE CONNECTIVITY STATUS:** `CONNECTED AND QUERIES VERIFIED` *(for local isolated `mycollegio_test`; MilesWeb hosting DB is `UNVERIFIED` until `php-app/private/.env` is verified on MilesWeb)*

---

## 4. Step-by-Step Guide to Resolve Everything & Deploy Today

1. **Create/Verify `php-app/private/.env` on MilesWeb (Critical Path!):**
   - Place the `.env` file specifically at **`php-app/private/.env`** (outside `public_html`), because `Env::load()` only reads that path.
   - Ensure these exact variable names are set with real production values:
     - `NODE_ENV=production`
     - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` (pointing to your dedicated MyCollegio MariaDB database — never WordPress/the 8 existing DBs)
     - `EMAIL_PROVIDER=brevo`
     - `BREVO_API_KEY=<your live Brevo v3 API key>`
     - `EMAIL_FROM_ADDRESS=<your Brevo-verified sender email>`
     - `EMAIL_FROM_NAME=MyCollegio`
     - `APP_SECRET`, `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `CORS_ALLOWED_ORIGINS` / `APP_BASE_URL`
2. **Verify Brevo & DNS Before Deploying:**
   - In Brevo -> **Senders, Domains & Dedicated IPs**, confirm `EMAIL_FROM_ADDRESS` and its domain show **Verified / Authenticated** (SPF, DKIM, DMARC passing).
3. **Apply Updated Schema (if provisioning fresh or syncing the 9 columns on MilesWeb):**
   - Ensure MilesWeb MyCollegio MariaDB has the updated [database/schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/schema.sql) (including the `9` added columns on `users`, `counselling_services`, `cutoff_records`).
4. **Deploy `migration-php` (`be8c6ea`+) to MilesWeb & Test Connectivity:**
   - Check `https://<yourdomain>/api/health` -> expects `{"success":true,"status":"ok","runtime":"php-8.2..."}`.
   - From MilesWeb SSH/Terminal, test outbound HTTPS to Brevo: `curl -sS -I --max-time 10 https://api.brevo.com/v3/account` -> expects `HTTP/2 401` (proves TLS & firewall allow `api.brevo.com:443`).
5. **Run One Controlled Live OTP Test:**
   - Register one test account with a real inbox you own.
   - Check `php-app/private/logs/app.log` for `"Brevo accepted OTP email for delivery"` (`deliveryState: "accepted"`, `httpStatus: 201`) — or if it fails, inspect `errorCategory` (`config_error`, `auth_error`, `invalid_sender`, `network_or_tls`).
   - Enter the 6-digit OTP to confirm account creation and login.
