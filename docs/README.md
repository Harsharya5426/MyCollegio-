# MyCollegio Documentation Index

Welcome to the official MyCollegio documentation. This directory is organized by topic so new developers, operators, and reviewers can quickly find what they need.

> [!NOTE]
> **Active Architecture (`recovery/render-supabase`):** Node.js (Express 5) + Supabase PostgreSQL & Storage + Render hosting.  
> **Paused / Frozen Items:** Payment gateway development is currently **frozen** (existing payment code/tables preserved). The PHP/MariaDB migration (`migration-php`) is **paused**.

---

## Quick Navigation

| Section | Purpose | Key Documents |
| --- | --- | --- |
| **Getting Started** | Prerequisites, install steps, local dev setup | [Prerequisites](getting-started/prerequisites.md) · [Installation](getting-started/installation.md) · [Local Development](getting-started/local-development.md) |
| **Architecture** | System flow, backend, frontend, DB, external APIs | [System Architecture](architecture/system-architecture.md) · [Backend](architecture/backend-architecture.md) · [Frontend](architecture/frontend-architecture.md) · [Database](architecture/database-architecture.md) · [Integrations](architecture/integrations.md) |
| **Deployment** | Render staging, Supabase setup, env vars, domains | [Render Deployment](deployment/render-deployment.md) · [Supabase Setup](deployment/supabase-setup.md) · [Environment Variables](deployment/environment-variables.md) · [Staging Workflow](deployment/staging-workflow.md) · [Domain Connection](deployment/domain-connection.md) |
| **Features** | Auth, AI assistant, opportunities, counselling, notices | [Feature Inventory](features/feature-inventory.md) · [Authentication](features/authentication.md) · [AI Assistant](features/ai-assistant.md) · [Opportunities](features/opportunities.md) · [Counselling](features/counselling.md) · [Announcements](features/announcements.md) |
| **Integrations** | External API configuration & fallback behavior | [Brevo](integrations/brevo.md) · [Google Gemini](integrations/gemini.md) · [Brabble.ai](integrations/brabble.md) · [API.SH](integrations/apish.md) · [Zoom](integrations/zoom.md) |
| **Database** | Schema overview and startup seed controls | [Schema Overview](database/schema-overview.md) · [Seed Management](database/seed-management.md) |
| **Testing** | Running unit, integration, security, and regression suites | [Testing Guide](testing/testing-guide.md) · [Regression Testing](testing/regression-testing.md) |
| **Operations** | Scheduled jobs, locking, Render spin-down, troubleshooting | [Scheduled Jobs](operations/scheduled-jobs.md) · [Troubleshooting](operations/troubleshooting.md) |
| **Project Management** | Decisions, known issues, audits, paused MilesWeb notes | [Decisions](project-management/decisions.md) · [Known Issues](project-management/known-issues.md) · [Security Audit](project-management/security-audit.md) · [Historical Audit](project-management/historical-project-audit.md) |

---

## Historical / Paused Documentation
- [MilesWeb Deployment Plan (Paused)](project-management/legacy-milesweb/deployment-plan.md)
- [MilesWeb Compatibility Assessment (Paused)](project-management/legacy-milesweb/milesweb-compatibility.md)
- [MilesWeb Pending Tasks (Paused)](project-management/legacy-milesweb/pending-tasks.md)
