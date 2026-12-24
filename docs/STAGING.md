# Staging

Every server change runs on a staging copy before production. Dream Wedding is the first
app built this way; this page is also the pattern for the next apps (end of page).

## What staging is

| | Production | Staging |
|---|---|---|
| Worker | `dream-wedding-builder` (the four wedding domains) | `dream-wedding-builder-staging`, only on `https://dream-wedding-builder-staging.seq-taylor.workers.dev` |
| D1 | `dream-wedding-builder` | `dream-wedding-builder-staging` (its own, starts empty) |
| R2 | `dream-wedding-builder-opennext-cache`, `dream-wedding-builder-products` | `dream-wedding-builder-staging-opennext-cache`, `dream-wedding-builder-staging-products` |
| Stripe | live keys | TEST keys only (`STRIPE_MODE` `test`, TEST price ids in `wrangler.jsonc`) |
| Crons | hourly | none |
| Email | Resend key set | only the owner's test inbox, subject `TEST:` (`lib/resend.ts`); nothing goes out until the keys below are set |
| Search | indexed | `noindex` on every page (workers.dev is a preview host) |

All of it is `env.staging` in `wrangler.jsonc`; the top level of that file is production.
Staging runs on Cloudflare's included usage: $0 more.

**Stripe TEST only, enforced twice.** `worker.ts` asks `lib/staging-guard.ts` before it
serves anything: on staging (`APP_ENV` `staging`) a Stripe mode other than `test`, or a
secret key that is not `sk_test_`/`rk_test_`, answers every request with a 503
`NAMED STOP [STAGING_STRIPE_NOT_TEST]`. And the smoke below fails on a `cs_live_`
checkout session.

## The deploy path

Cloudflare Workers Builds runs `npm run deploy` for every push to `main`:

1. `opennextjs-cloudflare build` (one build, used for both Workers)
2. `scripts/deploy/staging-release.mjs`
   - applies every file in `migrations/` to the **staging** D1 (`wrangler d1 migrations apply`)
   - deploys the build to staging, marked `STAGING_CANDIDATE:<sha>`
   - runs the **TEST smoke** against staging: the home page answers 200 with a title and
     `noindex`; `/api/health/delivery` reads D1 and answers OK; `POST /api/checkout` for
     `DWB-CHECKLIST-001` makes a Stripe **TEST** checkout session (`cs_test_`). An
     unreachable host or any other answer is a failure, never a pass. The smoke refuses
     to run against any host that is not a staging `workers.dev` host.
   - only if every check passed, redeploys that same version marked `STAGING_GREEN:<sha>`
3. `scripts/deploy/staging-gate.mjs` **refuses the production deploy** unless staging holds
   `STAGING_GREEN:<sha>` for exactly this commit. Unreadable staging, an unknown commit or
   a red smoke all stop it (exit 1, a named stop in the build log). There is no bypass flag.
4. `opennextjs-cloudflare deploy` to production, then `scripts/check-live-cron.mjs`.

The order is pinned by `tests/unit/staging-deploy.test.ts` (it reads `package.json`).
Bot commits to `main` (pushed with `GITHUB_TOKEN`, which starts no GitHub workflow) still
go through staging, because the whole path runs inside the Workers Builds deploy.

When the gate stops a deploy, the Workers Builds check on the commit turns red and
`post-deploy-live-check.yml` reports `DEPLOY_NOT_GREEN`. Fix the cause the build log
names, push, and the next build runs the whole path again.

## Previews

- **Branch previews** (Workers Builds, every non-`main` branch) run `npm run upload`, which
  uploads a version of the **staging** Worker (`--env staging`), so a preview link reads
  and writes staging D1 and R2, never production. The same step runs
  `staging-gate.mjs --probe`, so every branch build also proves staging can be read.
- **App previews**: `apps/mobile/src/server.ts` picks the server. The free web preview
  (`EXPO_PUBLIC_DW_PREVIEW=1`, `mobile-preview.yml`) and the EAS `development` and
  `preview` profiles (`EXPO_PUBLIC_DW_SERVER=staging`, `apps/mobile/eas.json`) talk to
  staging; store builds talk to production. `apps/mobile/scripts/release-gate.mjs` stops a
  store build carrying either flag (`PREVIEW_BUILD`, `STAGING_SERVER`).

## Proving a deploy-path change before it merges

`.github/workflows/staging.yml` runs `npm run deploy:staging` on a pull request that touches
`wrangler.jsonc`, `worker.ts`, `migrations/`, `scripts/deploy/` or the packages, and then the
production gate for that commit. A new migration therefore lands on staging D1 before
production. `workflow_dispatch` reruns it on any branch. It never touches production.

## Secrets

Staging secrets are set only from the vault, never typed or echoed:

```sh
cd ~/GitHub/boss-os && npm run -s vault:run -- sh -c \
  'cd ~/GitHub/dream-wedding-builder && printf %s "$STRIPE_DWB_TEST_SECRET" | npx wrangler secret put STRIPE_SECRET_KEY --env staging'
```

Set today: `STRIPE_SECRET_KEY` (vault `STRIPE_DWB_TEST_SECRET`), `DOWNLOAD_SIGNING_SECRET`
(vault `DW_STAGING_DOWNLOAD_SIGNING_SECRET`), `ADMIN_SESSION_SECRET` (vault
`DW_STAGING_ADMIN_SESSION_SECRET`). Never copy a production secret to staging, with one
named exception: `REVENUECAT_SECRET` (vault `REVENUECAT_DW_V2_SECRET_KEY`). The app has one
RevenueCat project, so the purchase check of plan sharing can only be proven against it. The
check only reads (customers, purchases, products). Branch previews are staging versions, so they
hold it too.

**To do after the sharing proof (required):** the production RevenueCat key must be removed
from staging, which also covers new branch previews: `npx wrangler secret delete
REVENUECAT_SECRET --env staging`. It stays until the proof on staging is finished; this is
not done yet. A preview version uploaded while it was set keeps its copy.

## Proving payments, emails and timed jobs

```sh
cd ~/GitHub/boss-os && npm run -s vault:run -- sh -c \
  'cd ~/GitHub/dream-wedding-builder && npm run -s prove:staging'
```

Each line is `PROVEN`, `NEEDS KEY` (which one) or `FAILED`; exit 0 means all proven, 2 means
what is left waits on a key, 1 means something is broken. The script refuses any host that is
not the staging workers.dev host.

- **Timed jobs.** Staging has no cron. `POST /__staging/run-jobs` (staging only, bearer token
  derived from `ADMIN_SESSION_SECRET`) runs every job `worker.ts` schedules and reports each.
- **Test emails.** Every send goes through `lib/resend.ts`. On staging it refuses any recipient
  other than the `STAGING_TEST_INBOX` secret, and refuses everything while that secret is unset.
- **Test payment.** The script posts a signed TEST `checkout.session.completed` and then marks
  its order `TEST`, so no job retries it or asks it for a review.

Still needed from the owner, all TEST values, never production ones:

| Secret on the staging Worker | Same value here | What it is |
|---|---|---|
| `STRIPE_WEBHOOK_SECRET` | `DW_STAGING_STRIPE_WEBHOOK_SECRET` | signing secret of a Stripe TEST-mode webhook endpoint |
| `RESEND_API_KEY` | (not needed) | a Resend key that may send from the orders domain |
| `STAGING_TEST_INBOX` | `DW_STAGING_TEST_INBOX` | the one address TEST emails may reach |

## The pattern for the next apps

1. A second Worker in the app's wrangler config (`env.staging`) with its own name, D1, KV
   and R2, no routes, no crons, email to a test inbox only, payment keys in TEST mode.
2. A guard in the Worker entry that refuses to serve on staging with a live payment key.
3. The production deploy command runs: build, staging release (migrate staging, deploy,
   TEST smoke, mark green), the gate, then production.
4. Branch previews and app preview builds point at staging; the store release gate stops
   a build that points anywhere else than production.

Next in line: Peace Be Still (`worker/wrangler.jsonc`, `site/wrangler.jsonc`), ApprovalPrep
(`wrangler.toml` already has an `env` block to check), KeepMyProof (its only server is the
Pages Functions reviewer unlock in `site/functions/api/review/`; Pages already gives every
branch its own preview deployment, so the work there is giving that preview its own
bindings).
