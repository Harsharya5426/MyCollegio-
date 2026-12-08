# MyCollegio — Rollback & Recovery Plan

1. **Application Rollback (Zero Impact on WordPress):**
   - Point the MyCollegio domain Document Root / DNS / proxy back to the previous Node.js deployment or place a `503` maintenance `.htaccess` in `/home/<cpanel_user>/mycollegio/public/`.
2. **Database Backup & Restore:**
   - Export `justbine1_mycollegio_db` before any cutover or future migration.
   - Never drop or modify any of the 8 pre-existing MilesWeb databases.
3. **Cron Rollback:**
   - Disable only `sync_opportunities.php` and `sync_announcements.php`; preserve `justbin.info` (`6 * * * *`) and `public_html` (`42 * * * *`).
