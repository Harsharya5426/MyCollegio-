# MyCollegio — Deployment Plan (Pre-Verification)

## 1. Current Stage
**Phase 1 (Audit & Compatibility Assessment)** is complete. No code, database, DNS, or hosting changes have been made.

## 2. Target Separation on MilesWeb
- **Do NOT touch:** `justbineco.com` or any of the 8 existing databases.
- **Target Domain:** Dedicated MyCollegio domain (to be added as an Addon Domain in cPanel with its own isolated document root, e.g., `mycollegio/` outside `public_html/justbineco.com`).
- **Secrets:** Never placed inside the public web root; stored in backend environment configuration outside `public_html/`.

## 3. Phased Rollout (Pending Hosting Verification & User Approval)
1. **Verify MilesWeb cPanel capabilities** (Node.js availability, PHP version, MySQL/MariaDB, SSH/Terminal, Cron Jobs, Addon Domain limit).
2. **Approve target architecture** (Option A Hybrid vs Option B PHP/MySQL vs external Node backend).
3. **Prepare production artifacts** (`.htaccess`, SEO `robots.txt` / `sitemap.xml`, `deployment/` checklists, cron scripts, and database migration scripts).
4. **Configure database, SMTP/Brevo, and environment secrets.**
5. **Deploy, enable SSL, test end-to-end, and verify backups.**
