# MYCOLLEGIO — Student Admission Guidance & Opportunity Discovery Platform

MYCOLLEGIO is a full-stack web platform combining real-time student competition discovery, historical college cutoff prediction, verified official counselling portals, senior 1-on-1 mentorship, and a persistent multi-page grounded AI assistant.

## Key Capabilities
- **Multi-Platform Competition Discovery (`/hackathons.html`, `/api/opportunities`)**: Aggregates active hackathons, coding contests, case competitions, and student challenges from Unstop Public Search API, Brabble, and API.SH with 12-hour scheduled sync, duplicate reconciliation, automatic deadline expiration, autocomplete search suggestions, multi-filters, and pagination.
- **Historical College Predictor (`/predictor.html`, `/api/predictor/advanced`)**: Evaluates JoSAA, CSAB, and UPTAC historical closing rank archives into `Safe`, `Moderate`, and `Ambitious` tiers with year-over-year rank deltas, confidence indicators, and official source links.
- **National & State Counselling Hub (`/counselling.html`, `/api/integration/counselling/*`)**: Displays verified schedules, revised timeline alerts, official notices, seat matrices, and multi-year cutoff isolation across national & state authorities.
- **Persistent Multi-Page AI Assistant (`/api/ai/chat`, `/api/ai/conversations`)**: Docked floating chat widget preserving Open/Minimize/Close states and database-persisted conversation history across navigation.
- **Production Auth, RBAC & Admin Console (`/index.html`, `/admin.html`)**: Salted `scrypt` password registration/login, OTP & Google sign-in, stateful `user_sessions` + `HttpOnly` cookies, strict RBAC/IDOR protection, system health monitoring, and live URL reachability verification.

## Quick Start (Local Development)
```bash
cp .env.example .env
npm install
npm run lint
npm test
npm start
```
Server runs on `http://localhost:3000`. See [DEPLOYMENT.md](./DEPLOYMENT.md) for production deployment and 12-hour scheduled sync instructions.
