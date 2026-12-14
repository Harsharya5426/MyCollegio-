# Known Issues & Pending Operational Items

1. **Unconfigured External Keys on Render Staging (`https://mycollegio-staging.onrender.com`):**
   - `APISH_API_KEY` and `BRABBLE_API_KEY` are currently not set on Render (opportunity sync logs `not_configured`).
   - `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `GEMINI_API_KEY`, and `CRON_SECRET` still require live verification on staging after configuration.
2. **Raw Senior Video File Uploads (`src/services/video_service.js`):**
   - Base64 raw video uploads write to `storage/documents/videos/` on local disk, which is ephemeral on Render. URL-based video links (`video_url`) persist in PostgreSQL cleanly.
3. **Synthetic Test User `id = 7` in Supabase:**
   - Created during earlier local-to-Supabase testing; retained untouched pending explicit owner cleanup approval.
4. **Deferred Payments:**
   - `supabase_modules.test.js` `#5` and `#6` remain deferred while payment development is frozen.
