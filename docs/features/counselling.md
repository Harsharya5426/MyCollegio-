# Counselling Hub, Admissions & Announcements

## National & State Counselling (`/counselling.html`)
- **APIs (`src/routes/admissions.js`, `src/routes/counselling.js`):**
  - `GET /api/admissions/overview` — Stats across 5 national exams (`JEE_MAIN`, `JEE_ADVANCED`, `NEET_UG`, `CUET_UG`, `CUET_PG`), 3 national bodies (`JoSAA`, `CSAB`, `MCC`), 16 state engineering authorities, and 14 state medical authorities.
  - `GET /api/admissions/authorities`, `/exams`, `/universities`, `/schedules`, `/documents`, `/guidance`, `/cutoffs`.
- **Strict Data Isolation:** Separates **MCC (15% All India Quota)** from **85% State Medical Domicile Quotas** and decentralized **CUET** portals (DU CSAS, BHU Samarth).

## Official Announcements (`src/services/announcements_service.js`)
- `GET /api/announcements` returns verified notices from NTA, JoSAA, CSAB, MCC, and state portals.
- Automatically marks expired notices and tracks source health (`online` vs `temporarily_unavailable`) without deleting previously verified announcements when an upstream government portal is temporarily unreachable.
