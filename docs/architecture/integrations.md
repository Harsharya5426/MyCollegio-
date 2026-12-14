# External Integrations Overview

All external API integrations run strictly on the **server side**. No API keys or service-role tokens are exposed to browser assets.

| Integration | Purpose | Service File | Fallback When Unconfigured |
| --- | --- | --- | --- |
| **Brevo** | Transactional Email OTP (registration, resend, reset) | `src/services/otp_delivery_service.js` | Mock mode in dev; explicit failure in prod |
| **Google Gemini** | Grounded AI Admission Counsellor (`/api/chat`) | `src/services/ai_service.js` | Local DB-grounded synthesizer |
| **Brabble.ai** | Primary opportunity & hackathon feed | `src/services/opportunity_discovery_service.js` | Skipped safely; cached records preserved |
| **API.SH** | Secondary Unstop hackathon/competition feed | `src/services/opportunity_discovery_service.js` | Skipped safely; cached records preserved |
| **Supabase Storage** | Private `documents` & public `avatars` buckets | `src/db/supabase.js` | Local `storage/documents/` & `public/uploads/` in dev |
| **Zoom** | Senior mentorship meeting creation | `zoom_service.js` | Graceful error if OAuth credentials unset |
| **Razorpay** | Payment checkout & webhooks | `src/services/payment_service.js` | **FROZEN** (mock mode only; not active) |

Detailed guides: [Brevo](../integrations/brevo.md) · [Gemini](../integrations/gemini.md) · [Brabble.ai](../integrations/brabble.md) · [API.SH](../integrations/apish.md) · [Zoom](../integrations/zoom.md)
