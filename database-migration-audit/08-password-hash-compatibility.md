# Password Hash & Authentication Compatibility Audit

> **SECURITY RULE:** Zero real password hashes, salts, OTPs, or tokens are included in this report.

## 1. Password Hash Columns & Formats
- **Table & Column:** `users.password_hash` (`TEXT` in both PostgreSQL and MariaDB), `pending_registrations.password_hash` (`TEXT NOT NULL` in MariaDB).
- **Algorithms Used:**
  1. **Bcrypt (`$2a$`, `$2b$`, `$2y$`, cost 12):** Standard format for Node.js (`bcryptjs`) and PHP 8.2 (`PasswordService::hash()` using `PASSWORD_BCRYPT`). Directly verified by `password_verify()` in PHP 8.2.
  2. **Legacy Node.js Scrypt (`scrypt:<salt>:<hex_hash>`):** Present in legacy Node.js/Supabase accounts created with Node `crypto.scryptSync`.
- **PHP 8.2 Compatibility (`PasswordService.php` & `AuthController.php`):**
  - `bcrypt` hashes verify natively in `AuthController::login()` with zero password reset required.
  - Legacy `scrypt:` hashes are detected safely by `PasswordService::isLegacyScrypt()` and rejected on login with an explicit self-service recovery prompt (`LEGACY_PASSWORD_RESET_REQUIRED`) -> `/api/auth/forgot-password` -> `/api/auth/reset-password`, which re-hashes into `bcrypt` cost 12.
  - **Note:** During any future approved data migration from Supabase, preserve `users.password_hash` byte-for-byte without modification.

## 2. Authentication & Legacy Field Notes
- **Authentication Flow:** Email + Password only (Registration -> Brevo Email OTP -> Password -> Login; Admin Login + 2FA).
- **Google Auth Retired:** `POST /api/auth/google` and `GoogleTokenVerifier.php` are removed. `users.google_id` is preserved as an unused legacy nullable `VARCHAR(255) UNIQUE` column without deleting or modifying user records.
