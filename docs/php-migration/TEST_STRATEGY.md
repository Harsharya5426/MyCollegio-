# MyCollegio — PHP 8.2 Migration Test Strategy

> **Rule:** Never run destructive or write tests against the MilesWeb database or live external APIs. Use an isolated MariaDB 11.4 test database (or SQLite `:memory:` whose DDL strictly mirrors `database/schema.sql`) and mocked HTTP clients.

## 1. Test Harness Architecture
- **Schema Parity Fixture:** `tests/php/run_tests.php` DDL has been updated in Phase 1 to mirror `database/schema.sql` column names (`token_jti`, `last_activity_at`, `verification_token_hash`, `terms_accepted`, `stored_filename`, `size_bytes`, `record_id`, `source_table`, `grace_period_expired_at`, etc.). Live MariaDB 11.4 execution is still required before production cutover.
- **HTTP Mock Layer:** Inject a test double into `HttpClient` for Brevo, Google Gemini, Google OAuth, Razorpay, Zoom OAuth, Brabble.ai, API.sh, Unstop, and official announcement feeds—recording outbound calls and simulating 200/429/500/timeout responses.
- **Contract Parity Tests:** Run equivalent request payloads against Node.js (`tests/*.test.js`) and PHP (`tests/php/*.php`) to assert matching HTTP status codes, JSON keys, error codes, and side effects.

---

## 2. Required Test Suites by Domain

| Suite | Required Test Cases |
| :--- | :--- |
| **1. Auth, OTP & Sessions** | **Covered in Phase 2 (`tests/php/run_tests.php` Suites 2–4, 9–10, 12–15):** Student/mentor T&C enforcement; `pending_registrations` isolation & concurrent replay block; OTP expiry, 5-attempt lockout, 60s resend cooldown; `mc_session` HttpOnly + `mc_csrf` cookies; logout & idle-timeout revocation; `forgot-password` / `reset-password` + legacy `scrypt` upgrade to `bcrypt`; Admin login + 2FA (`two_factor_challenges`); profile update anti-escalation & soft-delete; RBAC & server-side dashboard HTML guard. Live MariaDB 11.4 execution pending. |
| **2. CSRF & Security** | Mutating requests (`POST/PUT/PATCH/DELETE`) with cookie session fail (`403`) when `X-CSRF-Token` is missing or mismatched; `/api/payments/webhook` bypasses CSRF and enforces `x-razorpay-signature`; CORS origin allowlist; rate limiter `429` + `Retry-After`. |
| **3. Payments & Razorpay** | Server-side order amount calculation; coupon validation; idempotent `create-order`; HMAC-SHA256 `verify` & `counselling-services/purchase/verify`; idempotent webhook replay; refund authorization (`admin` only). |
| **4. Zoom OAuth & Bookings** | Server-to-Server OAuth token fetch & reuse; booking creation with concurrent double-booking lock test; availability conflict rejection; ownership checks on student/senior bookings. |
| **5. Predictor & Admissions** | Rank/percentile conversion; `exam_code`, `authority_code`, `category`, `quota`, `gender`, `home_state` filtering; `predictor_history` logging; `colleges/compare`; shortlist CRUD ownership; all 13 `/api/admissions/*` endpoints. |
| **6. Documents & Videos** | Authenticated upload size/MIME validation; `GET /api/documents/:id/download` ownership check and `../` path traversal rejection; video Range streaming (`206 Partial Content`), thumbnail serving, mentor approval gate. |
| **7. Background Jobs & Expiry** | `OpportunitySyncService::syncAll()` idempotency (no duplicates on repeat runs); provider 500/timeout preserves existing cached rows; strict `UTC > deadline_utc + 48h` deletion boundary (`+47h59m` kept, `+48h01m` deleted & logged in `opportunity_expiry_audit_logs`); invalid/missing deadline never deleted; deadline extension prevents deletion; expired items not re-imported; `sync_announcements.php` real fetch + idempotent upsert; `GET_LOCK` concurrent cron skip; zero sync triggered by `GET /api/opportunities` or page loads. |
| **8. Admin & Integration** | Admin analytics, user status/role changes, cutoff upload/dedupe, hackathon/video moderation, CMS CRUD, audit logs, `/api/integration/*` verification queue approve/reject. |
