# Seed Management

Automatic admission seeding is controlled by `shouldRunStartupSeed()` in `src/db/sqlite.js` to prevent Render restarts from repeatedly upserting production/staging tables.

## Behavior by Environment
| `NODE_ENV` | Default Startup Seed | Opt-In / Opt-Out Override |
| --- | --- | --- |
| `production` | **Disabled** (`false`) | Set `RUN_STARTUP_SEED=true` (not recommended for normal boots) |
| `staging` | **Disabled** (`false`) | Set `RUN_STARTUP_SEED=true` |
| `development` | **Enabled** (`true`) | Set `RUN_STARTUP_SEED=false` to skip |
| `test` | **Enabled** (`true`) on isolated `test_*.db` | — |

## Explicit CLI Seeding
To seed a fresh database explicitly without enabling automatic startup seeding:
```bash
npm run seed
```
This executes `src/db/run_seed.js`, which sets `RUN_STARTUP_SEED=true`, runs `initDB()`, and closes the database connection cleanly.
