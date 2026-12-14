# Brabble.ai Integration

Brabble.ai is the primary external opportunity feed (`opportunityDiscoveryService.fetchBrabbleOpportunities()`, `hackathonsCacheService`).

## Environment Variables
| Variable | Required? | Default | Purpose |
| --- | --- | --- | --- |
| `BRABBLE_API_KEY` | **Yes** (live sync) | `""` | Sent via `Authorization: Bearer <token>` |
| `BRABBLE_BASE_URL` | Optional | `https://brabble.ai/api/listings` | Paginated listings endpoint (`limit=50`, up to `150` items) |

## Failure & Cache Isolation
- Missing `BRABBLE_API_KEY` skips fetching safely (`status: 'unconfigured'`) without crashing or blocking API.SH.
- Failed requests are logged to `provider_sync_state` and `source_sync_logs` while preserving all previously cached opportunities.
