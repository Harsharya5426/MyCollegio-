# MyCollegio — Pending Tasks & Action Plan

## Phase 1 — Audit & Verification (Current)
- [x] Complete codebase, dependency, database, and security audit
- [x] Generate `PROJECT_AUDIT.md`, `PROJECT_ARCHITECTURE.md`, `CURRENT_FEATURES.md`, `MILESWEB_COMPATIBILITY.md`, `DEPLOYMENT_PLAN.md`, `SECURITY_AUDIT.md`, `DATABASE_PLAN.md`, `PENDING_TASKS.md`
- [ ] **User Action Needed:** Verify actual MilesWeb cPanel capabilities (see questions in report) and approve target architecture

## Phase 2 — Production Preparation (After Architecture Approval)
- [ ] Prepare `deployment/` directory and checklists (`MILESWEB_SETUP.md`, `CRON_JOBS.md`, `SECURITY_CHECKLIST.md`, `ROLLBACK_PLAN.md`, `BACKUP_PLAN.md`, etc.)
- [ ] Prepare `DEPENDENCIES.md`
- [ ] Prepare frontend production assets (`robots.txt`, `sitemap.xml`, custom error pages, `.htaccess` if using Apache on MilesWeb)
- [ ] Prepare `database/schema.sql`, `database/migrations/`, `database/seed/`, `database/README.md` matching the approved database engine

## Phase 3 — Verification & Deployment (After User Approval)
- [ ] Configure dedicated domain (never `justbineco.com`), SSL/HTTPS, and environment secrets
- [ ] Configure cPanel Cron Jobs or external cron for 6h/12h sync
- [ ] Run pre-launch security, auth, email OTP, and end-to-end verification tests
