# Google Gemini Integration

MyCollegio AI calls the Google Gemini REST API (`generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`) strictly from the backend (`src/services/ai_service.js`).

## Environment Variables
| Variable | Required? | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** (live LLM) | `""` | Server-side API key (`?key=...`) |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Primary model |
| `GEMINI_FALLBACK_MODEL` | Optional | `gemini-3.5-flash` | Automatic fallback model |
| `AI_PROVIDER` | Optional | `gemini` | AI provider identifier |

## Resilience & Fallback
- `14s` timeout (`AbortController`), 1 retry (`350ms` delay) on transient `503`/network errors, and automatic fallback from `GEMINI_MODEL` to `GEMINI_FALLBACK_MODEL`.
- HTTP `429` logs a quota warning cleanly.
- If `GEMINI_API_KEY` is missing or all attempts fail, `ai_service.js` falls back to the local database-grounded synthesizer.
