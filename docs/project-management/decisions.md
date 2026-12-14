# Architecture & Product Decisions

1. **Node.js + Supabase + Render Active Recovery Stack (`recovery/render-supabase`):**
   - Restored the original Node.js (Express 5) + Supabase PostgreSQL & Storage architecture targeting Render hosting.
   - The PHP/MariaDB migration (`migration-php`) is **paused** and preserved separately without deletion.
2. **Payment Gateway Freeze:**
   - Payment gateway development (Razorpay checkout, webhooks, refunds) is **frozen**. Existing payment routes, services, and tables are preserved untouched; payment-specific tests in `supabase_modules.test.js` (`#5`, `#6`) are categorized as **DEFERRED**.
3. **Startup Seeding Gating (`RUN_STARTUP_SEED`):**
   - Automatic admission seeding is disabled by default in `staging` and `production`; explicit seeding uses `npm run seed`.
4. **Login Page Footer Removal (`public/index.html`):**
   - Removed the shared footer from `public/index.html` only while keeping `public/js/footer.js` active across all other pages.
5. **YouTube "Campus Life & Student Stories" (Proposed, Not Yet Implemented):**
   - Planned temporary, admin-managed YouTube embed section (`campus_youtube_videos` table, active-only public selection, single/bulk/clear-all admin removal without deleting from YouTube). Awaiting explicit approval to implement.
