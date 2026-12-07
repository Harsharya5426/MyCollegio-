# Backup & Rollback Plan

## Pre-Deployment Backup
1. In **mPanel → Backups**, verify the latest daily backup exists before uploading any files.
2. Export a SQL dump of `mycollegio_db` via phpMyAdmin before running any future migration.
3. Keep the `main` Git branch (Node.js + PostgreSQL/SQLite) untouched as a rollback baseline.

## Rollback Procedure
- **PHP App Rollback:** Replace `php-app/private/` and `php-app/public/` with the previous archived release folder and restore `mycollegio_db` from your pre-deployment `.sql` dump.
- **Zero Impact Guarantee:** Neither rollback nor deployment touches `public_html` (`justbineco.com`), `justbin.info`, or the 8 existing databases.
