# MyCollegio — Current Features Inventory

| Feature Area | Frontend Page(s) | Backend Routes | Status |
|---|---|---|---|
| **Authentication & Registration** | `index.html`, `mentor-pending.html` | `/api/auth/*` (`src/routes/auth.js`) | Implemented & tested (`scrypt`, Email OTP via Brevo, `HttpOnly` cookie, CSRF) |
| **Student & Mentor Dashboards** | `dashboard.html`, `mentor-dashboard.html` | `/api/notifications/*`, `/api/documents/*`, `/api/referrals/*` | Implemented |
| **College Predictor & Shortlist** | `predictor.html` | `/api/predictor/advanced`, `/api/colleges/saved` | Implemented & tested (`requireAuth` + CSRF + IDOR protection) |
| **Counselling Hub & Services** | `counselling.html` | `/api/announcements/*`, `/api/counselling/*`, `/api/counselling-services/*`, `/api/choice-filling/*` | Implemented |
| **Hackathons & Competitions** | `hackathons.html` | `/api/opportunities/*`, `/api/competitions/*`, `/api/hackathons/*` | Implemented & tested (Brabble.ai, API.sh, Unstop cache + expiry logs) |
| **Senior Connect & Videos** | `senior-connect.html`, `senior-videos.html` | `/api/seniors/*`, `/api/mentor-reviews/*`, `/api/senior-videos/*` | Implemented |
| **MyCollegio AI Assistant** | `mycollegio-ai.html` + floating widget | `/api/ai/*`, `/api/chat` | Implemented (`requireAuth` + Gemini + local DB synthesizer fallback) |
| **Payments & Coupons** | Checkout modals (`counselling.html`, `platform.js`) | `/api/payments/*`, `/api/coupons/validate` | Sandbox/mock mode active; live Razorpay keys unset |
| **Admin Console** | `admin.html` | `/api/admin/*`, `/api/integration/*` | Implemented (RBAC-protected) |
