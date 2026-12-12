# API Worker (`gemigo-api`)

This Worker provides the public `/api/v1/*` endpoints:

- Auth: email / Google / GitHub login, sessions (`/api/v1/auth/*`, `/api/v1/me`, `/api/v1/logout`)
- Projects CRUD in D1 (`/api/v1/projects`)
- Durable static publication in AppGateway alarms and R2 (`/api/v1/deploy`, `/api/v1/deployments/:id/stream`)

For a deeper architecture overview and API details, see:

- `../../docs/architecture/API_WORKER_ARCHITECTURE.md`
- `../../docs/getting-started/AUTH_SETUP.md`
- `../../docs/getting-started/ENVIRONMENT.md` (section “3.3 API Worker”)

---

## Local development

From repo root:

```bash
pnpm dev          # runs frontend + Node backend + this API Worker
```

Or just the Worker:

```bash
cd workers/api
pnpm dev          # wrangler dev
```

Local-only environment variables live in `.dev.vars` in this folder (this file is git-ignored):

```env
AUTH_REDIRECT_BASE = "http://localhost:5173"

GOOGLE_CLIENT_ID = "..."
GOOGLE_CLIENT_SECRET = "..."

GITHUB_CLIENT_ID = "..."
GITHUB_CLIENT_SECRET = "..."

PASSWORD_SALT = "local-dev-only-change-me"
DASHSCOPE_API_KEY = "optional-if-you-want-AI-features"
```

These values are injected into the Worker `env` and read via `configService` (`src/services/config.service.ts`).

---

## Production configuration

The production Worker is defined by `wrangler.toml`:

```toml
name = "gemigo-api"
main = "src/index.ts"
compatibility_date = "2025-01-15"
account_id = "..."

[vars]
APPS_ROOT_DOMAIN = "gemigo.app"
DEPLOY_TARGET = "r2"
PLATFORM_AI_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
PLATFORM_AI_MODEL = "qwen3.8-flash"
AUTH_REDIRECT_BASE = "https://gemigo.io"

[[d1_databases]]
binding = "PROJECTS_DB"
database_name = "gemigo-projects"
database_id = "..."
preview_database_id = "..."
```

There are two groups of variables:

### Non-sensitive (set in `wrangler.toml` [vars] or Dashboard Variables)

- `APPS_ROOT_DOMAIN`  
  Must match the domain used by the R2 gateway (for app URLs), e.g. `gemigo.app`.

- `DEPLOY_TARGET`  
  Typically `r2` in production, so URLs point to the R2 gateway domain.

- `PLATFORM_AI_BASE_URL`, `PLATFORM_AI_MODEL`  
  AI platform configuration (DashScope).

- `AUTH_REDIRECT_BASE`  
  Base URL of the frontend, used to build OAuth callback URLs and default post-login redirect.  
  In production this should be `https://gemigo.io`.

Static publication uses the existing `ASSETS` R2 and `APP_GATEWAY` bindings. No VPS URL or builder token is required. See [production publication](../../docs/deployment/DEPLOY.md).

### Sensitive (set as Secrets in Cloudflare Dashboard)

Configure these via Dashboard → Workers & Queues → `gemigo-api` → Settings → Variables/Secrets, or via CLI:

```bash
cd workers/api
pnpm exec wrangler secret put PASSWORD_SALT
pnpm exec wrangler secret put DASHSCOPE_API_KEY
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put GITHUB_CLIENT_ID
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET
```

- `PASSWORD_SALT`  
  Used to hash email passwords (see `src/utils/auth.ts`).

- `DASHSCOPE_API_KEY`  
  Backend AI key used for metadata generation / analysis.

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`  
  Google OAuth Web client credentials.

- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`  
  GitHub OAuth app credentials.

> Detailed OAuth setup steps are in `../../docs/getting-started/AUTH_SETUP.md`.

---

## Build and deploy

For the D1 scan-budget fix, apply `migrations/0010_d1_scan_budget.sql` to the existing
production database before deploying the Worker:

```bash
cd workers/api
pnpm exec wrangler d1 execute gemigo-projects --remote --file migrations/0010_d1_scan_budget.sql
```

Also apply `migrations/0011_public_explore_aggregates.sql` before the current
Worker release. It adds a bounded cache of public Explore counts/language names
and transaction-local project invalidation triggers. Lists and authorization are
always read fresh; the aggregate rows survive cold starts, expire after five
minutes and are capped at 128. Neither migration deletes business records.

Apply `migrations/0012_hot_read_budget.sql` before the newest release as well.
It adds a live-slug covering index and a bounded, generation-checked snapshot of
the existing recommendation feature universe. Feature mutations invalidate it
inside the same D1 transaction; cold Workers read at most 24 snapshot parts.
No source features, candidate limit, visibility checks or model budget changes.

The index migration can be rerun. Runtime schema bootstrap also
creates the deployment, pending-storage and legacy-timestamp repair indexes.
The two-minute cron retains deployment recovery, points and notifications.
Recommendation indexing, language detection and description translation backfills
run every 30 minutes; recommendation retention and temporary source cleanup run
daily at 03:00 UTC. Manual indexing remains available. Run `pnpm test:d1-budget`
from the repository root to verify SQL results/plans and the full-day schedule.
See [D1 incident and production evidence](../../docs/work/2026-12-10-d1-usage/status.md).

Type-check (optional, but recommended before deploy):

```bash
cd workers/api
pnpm exec tsc -p tsconfig.json
```

Deploy to Cloudflare:

```bash
cd workers/api
pnpm deploy        # wraps `wrangler deploy`
```

After deploy you can sanity-check:

- `GET https://<your-worker-domain>/api/v1/me` → `{ "user": null }` when not logged in
- `GET https://<your-worker-domain>/api/v1/projects` → list of projects (may be empty)


If deployment uploads a version but updating unchanged cron triggers returns
Cloudflare error `10072` (free account trigger quota), inspect the script's
`deployments` and `schedules` APIs before retrying. In the 2026-12-10 incident the
new version was already at 100% and the existing two-minute cron was intact;
production HTTP and a successful cron invocation confirmed rollout. A CLI
nonzero exit alone does not mean the old script is still serving. Do not remove
other Workers' schedules or purchase a plan to repair this verification case.

Free-tier quotas are shared across databases on the account. Query-level savings
cannot restore a quota already consumed by this or another application. Diagnose
usage with Cloudflare analytics first: whole-table `COUNT`, `GROUP BY` and payload
byte totals against a large repository also consume the remaining daily budget.
A successful endpoint immediately after rollout does not prove it will remain
available for the whole UTC day. Quota errors return 503 with `retryAt` and
`Retry-After`; the landing page remains loadable during a catalogue outage.
