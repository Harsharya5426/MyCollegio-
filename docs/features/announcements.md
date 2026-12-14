# Announcements Sync & Moderation

Official exam and counselling notices are managed by `src/services/announcements_service.js` and exposed via `src/routes/announcements.js`.

- **Public Endpoints:** `GET /api/announcements` (supports `category`, `search`, `authority`, `includeExpired`, `limit`).
- **Automated Sync:** Scrapes configured official portals (`OFFICIAL_ANNOUNCEMENT_SOURCES`) with an `8s` `AbortController` timeout per source, deduplicates by checksum, and logs execution outcomes (`success`, `partial`, `failed`) to `source_sync_logs`.
- **12-Hour Due-Check:** `triggerScheduledSyncIfDue()` checks `source_sync_logs` (`official_announcements_all`) so Render cold starts do not redundantly re-scrape portals within the 12-hour window.
