# Frontend Architecture

MyCollegio serves static HTML, CSS, and vanilla JavaScript from `public/`.

## Pages (`public/*.html`)
| Page | Purpose | Shared Footer? |
| --- | --- | --- |
| `index.html` | Login & Registration portal (password login, registration, OTP verification, 2FA) | **No** (intentionally omitted from login page) |
| `home.html` | Main student landing portal | Yes (`footer.js`) |
| `dashboard.html` | Student dashboard (shortlist, documents, avatar, notifications) | Yes (`footer.js`) |
| `mentor-dashboard.html` | Approved mentor workspace | Yes (`footer.js`) |
| `mentor-pending.html` | Pending mentor approval holding screen | Yes (`footer.js`) |
| `admin.html` | Admin console (cutoffs, seniors, videos, hackathons, integration, users) | Yes (`footer.js`) |
| `predictor.html` | Advanced college cutoff predictor | Yes (`footer.js`) |
| `counselling.html` | National & state counselling hub and announcements | Yes (`footer.js`) |
| `hackathons.html` | Hackathons & competitions discovery | Yes (`footer.js`) |
| `senior-connect.html` | Mentor discovery & booking | Yes (`footer.js`) |
| `senior-videos.html` | Senior campus experience videos | Yes (`footer.js`) |
| `mycollegio-ai.html` | Dedicated AI Admission Counsellor workspace | Yes (`footer.js`) |

## Shared Client Scripts (`public/js/`)
- `platform.js`: Centralized auth state (`MyCollegioAuth`), `authFetch()` (attaches `credentials: 'include'` and `X-CSRF-Token`), `MyCollegioSecurity` (`escapeHtml`, `safeUrl`, `sanitizeHtml`), i18n, theme, and AI modal helpers.
- `avatar.js`: Profile avatar upload, preview, replacement, and deletion UI (JPEG/PNG/WebP up to 5 MB).
- `footer.js`: Injects the responsive shared sticky footer (`#mcSharedFooter`) on all non-login pages.
- `prd-panels.js` & `main.js`: Dashboard panels and shared UI helpers.
