# Password Hash & Authentication Compatibility Audit

> **SECURITY RULE:** Zero real password hashes, salts, OTPs, or tokens are included in this report.

## 1. Password Hash Columns & Formats
- **Table & Column:** `users.password_hash` (`TEXT` in both PostgreSQL and MariaDB), `pending_registrations.password_hash` (`TEXT NOT NULL` in MariaDB).
- **Algorithms Used:**
  1. **Bcrypt (`$2a$`, `$2b$`, `$2y$`, cost 12):** Standard format for Node.js (`bcryptjs`) and PHP 8.2 (`PasswordService::hash()` using `PASSWORD_BCRYPT`). Verified natively by PHP 8.2 `password_verify()`.
     - *Audit Correction Applied:* `PasswordService::verify()` previously checked `$2y$`, `$2a$`, and `$argon2` prefixes, omitting `$2b$`. Updated `PasswordService.php` to explicitly accept `$2b$` alongside `$2a$` and `$2y$` and verified with synthetic hashes in `tests/php/run_tests.php`.
  2. **Legacy Node.js Scrypt (`<salt>:<derivedHash>`):** Implemented in `src/services/auth_service.js` (`crypto.randomBytes(16).toString('hex')` 32-hex-char salt + `:` + `crypto.scryptSync(password, salt, 64).toString('hex')` 128-hex-char derived key). There is **no** `scrypt:` prefix in the stored format.
- **PHP 8.2 Compatibility (`PasswordService.php` & `AuthController.php`):**
  - `$2a$`, `$2b$`, and `$2y$` bcrypt hashes verify natively in `AuthController::login()` (`password_needs_rehash(..., PASSWORD_BCRYPT, ['cost' => 12])` rehashes lower-cost or non-`$2y$` hashes seamlessly on login).
  - Legacy `<salt>:<derivedHash>` scrypt hashes are detected safely by `PasswordService::isLegacyScrypt()` (`count($parts) === 2 && strlen($parts[0]) >= 16 && strlen($parts[1]) === 128 && ctype_xdigit($parts[1])`) and rejected on login with an explicit self-service recovery prompt (`LEGACY_PASSWORD_RESET_REQUIRED`) -> `/api/auth/forgot-password` -> `/api/auth/reset-password`, which re-hashes into `bcrypt` cost 12.
  - **Note:** During any future approved data migration from Supabase, preserve `users.password_hash` byte-for-byte without modification.

## 2. Authentication & Legacy Field Notes
- **Authentication Flow:** Email + Password only (Registration -> Brevo Email OTP -> Password -> Login; Admin Login + 2FA).
- **Google Auth Retired:** `POST /api/auth/google` and `GoogleTokenVerifier.php` are removed. `users.google_id` is preserved as an unused legacy nullable `VARCHAR(255) UNIQUE` column without deleting or modifying user records.
