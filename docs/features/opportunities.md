# Opportunities & Hackathons Discovery

MyCollegio aggregates student hackathons and coding/case competitions into `/hackathons.html` via `/api/opportunities/*`, `/api/competitions/*`, and `/api/hackathons/*`.

## Key Features
- **Multi-Provider Sync (`hackathons_cache_service.js` + `opportunity_discovery_service.js`):** Fetches from **Brabble.ai** and **API.SH (Unstop)**, normalizes records, deduplicates across sources, and dual-writes into `opportunities`, `hackathons_competitions_cache`, and `hackathons`.
- **12-Hour Persistent Cache:** Prevents redundant external API calls on page reloads or concurrent visitor traffic using `provider_sync_state` (`next_eligible_sync_at`).
- **48-Hour Expiry Cleanup:** Permanently removes opportunities strictly more than 48 hours past their UTC registration deadline, logging removals in `opportunity_expiry_audit_logs` and flagging missing/malformed deadlines (`data_quality_flag`).
- **Student Bookmarks & Recommendations:** Authenticated students can save/unsave opportunities (`/api/opportunities/:id/save`) and view personalized recommendations (`/api/opportunities/recommended`).
