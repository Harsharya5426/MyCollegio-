# Regression Testing Inventory

All **19** Node.js test suites in `tests/` are categorized below:

## Passing Non-Payment Suites (18 Suites)
- `ai_assistant_gemini.test.js` *(uses deterministic Gemini HTTP mocks in isolated mode)*
- `announcements_cutoffs_predictor.test.js`
- `api.test.js`
- `auth_redirect_loop.test.js` *(6 internal auth E2E groups)*
- `brabble_integration.test.js`
- `cors_proxy_e2e.test.js`
- `data_integration.test.js`
- `enhancements_e2e.test.js`
- `hackathons_6h_expiry.test.js`
- `hackathons_cache_12h.test.js`
- `national_counselling_expansion.test.js`
- `opportunity_discovery.test.js`
- `predictor_csrf_e2e.test.js`
- `production_readiness.test.js`
- `rbac_auth.test.js`
- `security_hardening.test.js`
- `senior_videos.test.js`
- `shared_otp_csrf.test.js`

## Deferred Payment-Related Tests (1 Suite — 2 Deferred Tests)
- `supabase_modules.test.js`: 12 non-payment tests pass; tests **#5** (*Counselling Services Purchase*) and **#6** (*GET student purchase orders history*) remain **DEFERRED** while payment gateway development is frozen.
