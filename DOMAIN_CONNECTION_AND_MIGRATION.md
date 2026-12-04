# MyCollegio — Domain-Independent Setup & Later Domain Connection Guide

MyCollegio is designed to be **domain-independent**:
- **Zero hardcoded domains or `localhost` URLs** exist in `public/` frontend files (all browser requests use relative `/api/*` paths).
- All origin, callback, redirect, and CORS settings are controlled via environment variables in `src/config/env.js`.
- Database records, user accounts, sessions, and shortlists are keyed by user ID/email rather than hostname, so changing domains does not break or lose data.

---

## 1. Domain & URL Environment Variables (`src/config/env.js`)

| Variable | Purpose | Local Development Example | Production Domain Example |
|---|---|---|---|
| `FRONTEND_URL` | Primary browser origin | `http://localhost:3000` | `https://yourdomain.com` |
| `BACKEND_URL` | Backend API origin | `http://localhost:3000` | `https://yourdomain.com` |
| `APP_URL` | Canonical application URL | `http://localhost:3000` | `https://yourdomain.com` |
| `API_BASE_URL` | API base path or origin | `/api` | `/api` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed origins (also supports `ALLOWED_ORIGINS` / `CORS_ORIGINS`) | `http://localhost:3000` | `https://yourdomain.com,https://www.yourdomain.com` |
| `EMAIL_REDIRECT_URL` | Post-verification / login redirect target | `http://localhost:3000/index.html` | `https://yourdomain.com/index.html` |
| `AUTH_CALLBACK_URL` | OAuth / auth callback URL | `http://localhost:3000/api/auth/google` | `https://yourdomain.com/api/auth/google` |

---

## 2. Deployment Scenarios

### Scenario A: Deploy First Using a Temporary / Preview URL
1. **Check Hosting Support First:** Do not assume MilesWeb Premium shared hosting provides a working temporary URL for Node.js or isolated add-on roots (`http://server-ip/~user` previews often break root-relative `/api/*` and `/css/*` paths, and `justbineco.com` must never be used).
2. If deploying the Node.js backend to a temporary staging host (e.g., `https://mycollegio-staging.onrender.com`):
   - Set `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, and `CORS_ALLOWED_ORIGINS` to that exact `https://...` origin.
   - Set `EMAIL_REDIRECT_URL=https://mycollegio-staging.onrender.com/index.html` and `AUTH_CALLBACK_URL=https://mycollegio-staging.onrender.com/api/auth/google`.
   - Keep `NODE_ENV=production` so `HttpOnly; Secure; SameSite=Lax` cookies operate over HTTPS.

### Scenario B: Connect Your Purchased Domain Later (Zero Rebuild Required)
When you purchase your final domain (e.g., `mycollegio.in`), follow these steps without changing application source code:

#### Step 1: Add the New Domain in MilesWeb cPanel
1. Log in to **MilesWeb** → **cPanel** (do **not** modify `justbineco.com`).
2. Open **Domains** → **Create A New Domain**.
3. Enter your purchased domain (e.g., `mycollegio.in`).
4. Uncheck *"Share document root with public_html"* and set a dedicated **Document Root** (e.g., `/home/<user>/mycollegio/public`).
5. Click **Submit**.

#### Step 2: Configure DNS Records (Only After Your Approval)
At your domain registrar (or Cloudflare DNS if used):
- **Apex domain (`@`):** Create an `A` record pointing to your MilesWeb server IP (or `ALIAS`/`CNAME` if pointing to an external Node host like Render).
- **`www` subdomain:** Create a `CNAME` record pointing `www` to `@` (or your host target).
- **Do not modify `MX`, `SPF`, `DKIM`, or `TXT` records** belonging to existing email services unless configuring your new domain's email.

#### Step 3: Enable SSL / HTTPS
1. In cPanel, open **SSL/TLS Status** (or **Let's Encrypt SSL**).
2. Select your new domain and its `www.` subdomain, then click **Run AutoSSL**.
3. Verify `https://yourdomain.com` loads with a valid TLS certificate.

#### Step 4: Redirect HTTP to HTTPS (Apache `.htaccess`)
Once the domain and SSL are active, place an `.htaccess` rewrite in your domain's document root to force HTTPS (and optionally canonicalize `www` vs non-`www`):
```apache
RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
```

#### Step 5: Update Environment Variables (No Code Rebuild)
Update your production `.env` or hosting dashboard environment variables:
- `FRONTEND_URL=https://yourdomain.com`
- `BACKEND_URL=https://yourdomain.com`
- `APP_URL=https://yourdomain.com`
- `CORS_ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com`
- `EMAIL_REDIRECT_URL=https://yourdomain.com/index.html`
- `AUTH_CALLBACK_URL=https://yourdomain.com/api/auth/google`

If using Google Sign-In (`GOOGLE_CLIENT_ID`), also add `https://yourdomain.com` to **Authorized JavaScript origins** and `AUTH_CALLBACK_URL` to **Authorized redirect URIs** in Google Cloud Console. Restart the backend process after updating environment variables.

#### Step 6: Update External Cron Targets
If using `.github/workflows/scheduled-sync.yml`, update the `MYCOLLEGIO_APP_URL` GitHub Actions repository secret to `https://yourdomain.com`.

---

## 3. Post-Migration Verification Checklist
1. `GET https://yourdomain.com/api/health` returns `200 OK`.
2. `OPTIONS` preflight from `https://yourdomain.com` returns `204` with `Access-Control-Allow-Origin: https://yourdomain.com`.
3. Register/login sets `mc_session` (`HttpOnly; Secure; SameSite=Lax`) and `mc_csrf` cookies.
4. Test all pages (`/index.html`, `/home.html`, `/dashboard.html`, `/predictor.html`, `/counselling.html`, `/hackathons.html`, `/senior-connect.html`, `/senior-videos.html`, `/mycollegio-ai.html`, `/admin.html`).
5. Confirm existing database rows (users, saved colleges, predictions, opportunities) remain intact.
