# API.SH (Unstop) Integration

API.SH provides secondary Unstop hackathon and competition discovery (`opportunityDiscoveryService.fetchApishOpportunities()`, `hackathonsCacheService`).

## Environment Variables
| Variable | Required? | Default | Purpose |
| --- | --- | --- | --- |
| `APISH_API_KEY` | **Yes** (live sync) | `""` | Sent via `x-api-key` header |
| `APISH_BASE_URL` | Optional | `https://api.api.sh/unstop/v1` | Base URL (`/search?type=hackathons|competitions`) |

## Failure & Cache Isolation
- Missing `APISH_API_KEY` logs a warning, records `unconfigured` in `provider_sync_state`, and preserves cached records.
- Deduplication reconciles overlapping listings across Brabble.ai and API.SH automatically.
