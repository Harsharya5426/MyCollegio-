# Authentication, OTP & Role-Based Access Control

## Registration & Email OTP Flow
1. **Student Registration (`POST /api/auth/register/student`):** Creates a temporary record in `pending_registrations` (never a permanent `users` row before verification) and sends a 6-digit OTP via Brevo (`otp_delivery_service.js`).
2. **Mentor Registration (`POST /api/auth/register/mentor`):** Also creates a pending registration and sends an Email OTP.
3. **OTP Verification (`POST /api/auth/verify-registration-otp`):**
   - **Students:** Creates permanent `users` + `student_profiles` rows with `MC-STU-...` ID, issues `mc_session` + `mc_csrf` cookies, and redirects to `/home.html`.
   - **Mentors:** Creates `users` row with `role = 'senior'`, `approval_status = 'pending'`, and `MC-MNT-...` ID, and redirects to `/mentor-pending.html`. Login remains blocked (`403 MENTOR_PENDING_APPROVAL`) until an administrator approves the mentor in `/admin.html`.
4. **Admin Login (`POST /api/auth/admin/login` + `/api/auth/admin/verify-2fa`):** Requires password + 2FA verification.

## Security Controls
- **Passwords:** Node.js `crypto.scrypt` hashing (`auth_service.js`).
- **Sessions:** `mc_session` cookie (`HttpOnly; SameSite=Lax`, plus `; Secure` over HTTPS) backed by `user_sessions`.
- **CSRF:** Double-submit `mc_csrf` cookie + `X-CSRF-Token` header enforced on cookie-authenticated mutations.
- **Account Lockout & Brute-Force Protection:** Enforced in `auth_service.js` and `login_activity_logs`.
