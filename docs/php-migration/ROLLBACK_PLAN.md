# MyCollegio — Rollback Plan

1. **Application Rollback (Zero Impact on WordPress/Other DBs):**
   - Switch the dedicated MyCollegio domain's Document Root or disable `php-app/public/.htaccess` / `api_router.php` to return a `503 Maintenance` page or point DNS/reverse-proxy back to the Node.js `server.js` deployment.
2. **Database Rollback:**
   - Before any schema migration or cutover, export `justbine1_mycollegio_db` via phpMyAdmin/mysqldump to a secure offline location.
   - Never drop or alter any of the 8 pre-existing databases.
3. **Cron Rollback:**
   - Remove only the two MyCollegio cron entries (`sync_opportunities.php` and `sync_announcements.php`); never touch the two WordPress cron jobs (`justbin.info`, `public_html`).
