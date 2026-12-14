# Scheduled Jobs & Background Services

MyCollegio runs three 12-hour (`SYNC_INTERVAL_HOURS=12`) synchronization services initialized in `server.js`:

| Service | File | Trigger & Recovery | Locking / Stale Recovery | Log Table |
| --- | --- | --- | --- | --- |
| **Opportunity Discovery** | `opportunity_discovery_service.js`, `hackathons_cache_service.js` | `boot_due_check` + `setInterval` (`12h`) + `/api/cron/sync-opportunities` | Atomic DB row lock on `provider_sync_state` (`5m` TTL) | `provider_sync_state`, `source_sync_logs` |
| **Official Announcements** | `announcements_service.js` | `startup_sync` (`2.5s` after boot, due-checked) + `setInterval` (`12h`) + `/api/cron/sync-opportunities` | Single-process `syncRunning` flag + `source_sync_logs` 12h freshness check | `source_sync_logs` |
| **Data Integration Sources** | `data_integration_service.js` | `boot_due_check` (`4s` after boot) + `setInterval` (`12h`) + `/api/cron/sync-opportunities` | Single-process `syncInProgress` Map + `cleanupStaleLocks(10m)` + `source_sync_logs` 12h freshness check | `source_sync_logs`, `external_sources` |

## Render Free-Tier Spin-Down Behavior
- On Render Free, in-process `setInterval` timers pause while the container is asleep after ~15 minutes of inactivity.
- When the container wakes on an HTTP request, `boot_due_check` / `startup_sync` automatically recover missed 12-hour runs for all three services without re-running if a sync already succeeded within the last 12 hours.
- For guaranteed 12-hour execution while idle, either run on a persistent Render plan (Starter+) or ping `GET /api/cron/sync-opportunities` with `X-Cron-Secret: <CRON_SECRET>` every 12 hours.
