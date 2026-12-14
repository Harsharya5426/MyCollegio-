# Feature Inventory

| Feature Area | Frontend Page(s) | Backend Routes | Status |
| --- | --- | --- | --- |
| **Authentication & Registration** | `index.html`, `mentor-pending.html` | `/api/auth/*` (`src/routes/auth.js`) | Active & tested (`scrypt`, Brevo OTP, `HttpOnly` cookie, CSRF, pending mentor enforcement) |
| **Student & Mentor Dashboards** | `dashboard.html`, `mentor-dashboard.html` | `/api/notifications/*`, `/api/documents/*`, `/api/auth/profile/avatar` | Active & tested (Supabase Storage `documents` + `avatars`, IDOR protection) |
| **College Predictor & Shortlist** | `predictor.html` | `/api/predictor/advanced`, `/api/colleges/saved` | Active & tested (`requireAuth` + CSRF) |
| **Counselling Hub & Services** | `counselling.html` | `/api/announcements/*`, `/api/counselling/*`, `/api/admissions/*`, `/api/choice-filling/*` | Active & tested |
| **Hackathons & Competitions** | `hackathons.html` | `/api/opportunities/*`, `/api/competitions/*`, `/api/hackathons/*` | Active & tested (12h cache + 48h expiry cleanup) |
| **Senior Connect & Videos** | `senior-connect.html`, `senior-videos.html` | `/api/seniors/*`, `/api/mentor-reviews/*`, `/api/senior-videos/*` | Active & tested |
| **MyCollegio AI Assistant** | `mycollegio-ai.html` + floating modal | `/api/ai/*`, `/api/chat` | Active & tested (`requireAuth` + Gemini + local DB fallback) |
| **Admin Console** | `admin.html` | `/api/admin/*`, `/api/integration/*` | Active & tested (RBAC-protected) |
| **Payments & Coupons** | Checkout modals | `/api/payments/*`, `/api/coupons/validate` | **FROZEN** (mock mode only; not under active development) |
