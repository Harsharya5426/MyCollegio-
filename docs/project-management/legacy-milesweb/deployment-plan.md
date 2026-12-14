> [!NOTE]
> **Historical / Paused Document:** Preserved from root `DEPLOYMENT_PLAN.md`. The MilesWeb/PHP migration is **paused**; the active deployment target on `recovery/render-supabase` is **Render + Supabase**.

# MyCollegio — Deployment Plan (Legacy MilesWeb Pre-Verification)

## 1. Target Separation on MilesWeb
- **Do NOT touch:** `justbineco.com` or any of the 8 existing MilesWeb databases.
- **Target Domain:** Dedicated MyCollegio domain (Addon Domain in cPanel with isolated document root).
- **Secrets:** Never placed inside `public_html/`.

## 2. Historical Phased Rollout Notes
1. Verify MilesWeb cPanel capabilities (Node.js availability, PHP version, MariaDB, Cron Jobs, Addon Domain limit).
2. Approve target architecture (Hybrid vs PHP/MariaDB vs external Node backend).
3. Configure database, SMTP/Brevo, SSL, and cron jobs.
