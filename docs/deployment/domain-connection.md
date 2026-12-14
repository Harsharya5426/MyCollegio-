# Domain-Independent Setup & Later Domain Connection

MyCollegio is **domain-independent**:
- Zero hardcoded domains or `localhost` URLs exist in `public/` frontend files (all browser requests use relative `/api/*` paths).
- All origin, callback, redirect, and CORS settings are controlled via environment variables in `src/config/env.js`.

## 1. Domain & URL Environment Variables
| Variable | Purpose | Staging Example | Custom Domain Example |
| --- | --- | --- | --- |
| `FRONTEND_URL` | Primary browser origin | `https://mycollegio-staging.onrender.com` | `https://yourdomain.com` |
| `BACKEND_URL` | Backend API origin | `https://mycollegio-staging.onrender.com` | `https://yourdomain.com` |
| `APP_URL` | Canonical application URL | `https://mycollegio-staging.onrender.com` | `https://yourdomain.com` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed origins | `https://mycollegio-staging.onrender.com` | `https://yourdomain.com,https://www.yourdomain.com` |
| `EMAIL_REDIRECT_URL` | Post-verification redirect | `https://mycollegio-staging.onrender.com/index.html` | `https://yourdomain.com/index.html` |
| `AUTH_CALLBACK_URL` | OAuth callback URL | `https://mycollegio-staging.onrender.com/api/auth/google` | `https://yourdomain.com/api/auth/google` |

## 2. Connecting a Custom Domain Later (Zero Code Rebuild)
1. Add the custom domain in your Render Web Service **Settings → Custom Domains** (or DNS `A`/`CNAME` records as instructed by Render) and wait for TLS certificate provisioning.
2. Update `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, `CORS_ALLOWED_ORIGINS`, `EMAIL_REDIRECT_URL`, and `AUTH_CALLBACK_URL` in Render's Environment tab.
3. If using external cron (e.g., GitHub Actions), update `MYCOLLEGIO_APP_URL` to your custom domain.
4. Verify `GET https://yourdomain.com/api/health` returns `200 OK` and `mc_session` cookies carry `HttpOnly; Secure; SameSite=Lax`.
