# Backend Architecture

## Entry Point (`server.js`)
`server.js` exports `{ createApp, initDB }` so tests can mount the Express app on ephemeral ports (`127.0.0.1:0`), while direct execution (`npm start` / `node server.js`) runs:
1. `initDB()` — initializes PostgreSQL (staging/prod) or SQLite (local/test), and runs `seedDatabase()` only when `shouldRunStartupSeed()` is true.
2. `config.validateEnv()` — enforces strong `SESSION_SECRET`, `CORS_ALLOWED_ORIGINS`, and payment mode rules in `NODE_ENV=production`.
3. `opportunityDiscoveryService.refreshDeadlineStatuses()` — refreshes local deadline statuses without external HTTP calls.
4. Starts background schedulers (`dataIntegrationService`, `opportunityDiscoveryService`, `announcementsService`).
5. Listens on `config.port` (`process.env.PORT || 3000`) and registers `SIGTERM` / `SIGINT` graceful shutdown handlers.

## Middleware Pipeline (`src/middleware/`)
- **`security.js`:** Sets CSP and hardened HTTP security headers; provides in-memory rate limiting (`300 req/min` on `/api`).
- **`auth.js`:**
  - `optionalAuth`: Extracts session from `mc_session` (`HttpOnly` cookie) or `Authorization: Bearer <token>`, verifying against `user_sessions`.
  - `requireAuth` / `requireRole(...)`: Enforces authentication and RBAC server-side, including blocking pending mentors (`403 MENTOR_PENDING_APPROVAL`).
  - `csrfProtect`: Enforces double-submit `mc_csrf` cookie + `X-CSRF-Token` header on cookie-authenticated mutations.
  - `protectDashboardPage(...)`: Prevents unauthenticated HTML access to role dashboards before `express.static`.

## Route & Service Layers
- **Routes (`src/routes/`):** 22 Express routers (`auth.js`, `admin.js`, `admissions.js`, `ai.js`, `announcements.js`, `choice_filling.js`, `cms.js`, `counselling.js`, `counselling_services.js`, `data_integration.js`, `documents.js`, `hackathons.js`, `mentor_reviews.js`, `notifications.js`, `opportunities.js`, `payments.js`, `predictor.js`, `recommendations.js`, `search.js`, `seniors.js`, `senior_videos.js`).
- **Services (`src/services/`):** 14 modular services encapsulating auth, OTP delivery, AI grounding/Gemini, opportunity caching, announcements, document storage, and zoom/counselling workflows.
