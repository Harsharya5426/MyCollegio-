# MyCollegio — Rollback & Recovery Plan

1. **Application Rollback (Zero Impact on WordPress):**
   - Point the MyCollegio domain Document Root / DNS / proxy back to the previous Node.js deployment or place a `503` maintenance `.htaccess` in `/home/<cpanel_user>/mycollegio/public/`.
2. **Dedicated Database Backup & Restore:**
   - Export the dedicated MyCollegio database (`<cpanel_user>_mycollegio_db`, once provisioned/approved) before any cutover or future schema migration.
   - Never drop, overwrite, or modify any of the 8 pre-existing MilesWeb databases.
   - Preserve `payments`, `coupon_reservations`, and `payment_reconciliations` rows during any rollback so pending refunds can still be audited and resolved.
3. **Cron Rollback:**
   - Disable only `sync_opportunities.php` and `sync_announcements.php`; preserve `justbin.info` (`6 * * * *`) and `public_html` (`42 * * * *`).
