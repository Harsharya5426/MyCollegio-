# Supabase Setup

MyCollegio uses **Supabase** for its PostgreSQL database and persistent file storage.

## 1. PostgreSQL Database (`DATABASE_URL`)
- Schema reference: `supabase_schema.sql` (80+ tables covering auth, RBAC, admissions, predictor, mentorship, opportunities, documents, AI, and audit logs).
- Set `DATABASE_URL` in Render's Environment tab (never commit it to Git).
- `src/db/postgres.js` automatically enables SSL (`rejectUnauthorized: false`) for remote PostgreSQL hosts.

## 2. Supabase Storage Buckets
MyCollegio requires two Storage buckets in your Supabase project:

| Bucket Name | Visibility | Purpose | Server Helper |
| --- | --- | --- | --- |
| `documents` | **Private** (`public: false`) | Student/mentor private document uploads; served only via ownership-checked backend streaming | `src/services/document_service.js` |
| `avatars` | **Public** (`public: true`) | User profile pictures (JPEG/PNG/WebP, max 5 MB) | `src/routes/auth.js` |

> [!CAUTION]
> Keep `SUPABASE_SERVICE_ROLE_KEY` strictly on the backend (Render environment variables). Never place it in `public/` or client responses, and never make the `documents` bucket public.

## 3. Initial Data Seeding
Automatic startup seeding is **disabled by default** in `staging` and `production` (`shouldRunStartupSeed()`). To seed a fresh database explicitly, run:
```bash
npm run seed
```
See [Seed Management](../database/seed-management.md) for details.
