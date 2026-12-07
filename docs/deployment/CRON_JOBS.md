# Scheduled Cron Jobs for MilesWeb mPanel

> **PRESERVE EXISTING JOBS:** Do NOT edit or delete the two existing WordPress cron jobs (`justbin.info` at `6 * * * *` and `public_html` at `42 * * * *`).

## 1. Confirm PHP CLI Path First
In mPanel Cron Jobs, `/usr/bin/php` in the UI is only an example. Confirm the exact PHP 8.2 CLI path with MilesWeb support (often `/usr/local/bin/php` or `/opt/alt/php82/usr/bin/php`).

## 2. Planned MyCollegio Cron Schedules
- **Every 6 Hours (`0 */6 * * *`) — Competitions & 48h Expiry Cleanup:**
  `<VERIFIED_PHP82_CLI> -q /home/<cpanel_user>/mycollegio/private/cron/sync_opportunities.php >> /home/<cpanel_user>/mycollegio/private/logs/cron_6h.log 2>&1`
- **Every 12 Hours (`0 */12 * * *`) — Official Announcements:**
  `<VERIFIED_PHP82_CLI> -q /home/<cpanel_user>/mycollegio/private/cron/sync_announcements.php >> /home/<cpanel_user>/mycollegio/private/logs/cron_12h.log 2>&1`

## 3. Fallback If PHP CLI Is Unavailable
If MilesWeb support confirms PHP CLI is unavailable, use **Request URL** in mPanel Cron Jobs pointing to `https://yourdomain.com/api/cron/sync-opportunities` with `X-Cron-Secret: <CRON_SECRET>`.
