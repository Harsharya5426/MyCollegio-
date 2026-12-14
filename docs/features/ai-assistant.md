# MyCollegio AI Assistant

MyCollegio AI (`/mycollegio-ai` and the floating assistant widget) provides admission counselling, college cutoff guidance, and opportunity discovery grounded in the platform's database.

## Endpoints (`src/routes/ai.js`)
- `POST /api/chat` — Authenticated conversational endpoint supporting multi-turn `conversationId` history (up to 6 turns).
- `POST /api/ai/chat` — Grounded domain-aware Q&A endpoint returning `detectedDomain`, `interactionId`, and disclaimer.
- `POST /api/ai/feedback` — Logs student feedback (`helpful` / rating) on AI interactions.

## Grounding & Fallback Behavior (`src/services/ai_service.js`)
1. **Dynamic Context Retrieval:** Queries `cutoff_records`, `colleges`, `official_announcements`, `opportunities`, and (when authenticated) the student's authorized `dreamCollege` profile—isolated per user.
2. **Gemini API Execution:** Calls `GEMINI_MODEL` (`gemini-3.5-flash-lite`) with `14s` timeout, 1 retry on transient `503`/network errors, and automatic fallback to `GEMINI_FALLBACK_MODEL` (`gemini-3.5-flash`).
3. **Offline / Unconfigured Fallback:** If `GEMINI_API_KEY` is unset or both models fail, MyCollegio AI seamlessly uses the local database-grounded synthesizer.
