# Dream Wedding Builder — working rules

Repo authority order is in `AGENTS.md`; read that first. This file carries the rules
an agent must not have to discover, and every one of them is read by something that
fails when it is broken.

## Company brain

Read `~/Brains/dream-wedding.md` (this app's facts, priorities, voice and settled decisions) and `~/Brains/spry.md` (what every Spry Labs app shares) before any work. New business facts go to the brain via Boss OS, not into this repo or memory. Repo how-tos stay in `docs/`.
Brand tokens, type, components and do/don't rules live in [`DESIGN.md`](DESIGN.md) — read it before changing any screen, page, pin, email or store asset.

## Cost: nothing paid

**Nothing paid.** Every model call from a script (guide refreshes, checks) goes
through `scripts/llm/plan_reader.mjs`, which reads the model plan (boss-os
`src/shared/models/chains.json`, kind 4 public_bulk) through search-loop's shared
free reader and runs only its $0 lanes; this repo keeps no model list for scripts.
The app's own AI (the Builder's AI draft and the free journey's read, in `lib/`)
goes through the $0 router (`scripts/llm/free_router.mjs`): the Gemini API free tier
behind a daily billing guard, then OpenRouter's free models, under D1 ceilings.
Both have `max_cost_usd: 0` and no paid fallback. When no free model answers, the
run makes a NAMED STOP with a receipt and generates nothing — it never falls back to
a priced model, and it never "just this once" spends.

- The policy, the measurement behind it and the escape hatch are in
  [`docs/cost/zero-paid-llm.md`](docs/cost/zero-paid-llm.md).
- The machine-readable policy is `config/llm_routing.json` (`policy.max_cost_usd: 0`,
  `paid_fallback: false`).
- `npm run validate:zero-paid-llm` (HARD_FAIL in `_repo_validation_registry.json`)
  reads this file, that doc and that config, walks every code file and every
  workflow, and fails if any of them can reach a paid provider. A paid lane exists
  only as a declared `paid_lanes` entry that is unscheduled and gated on
  `confirm_paid`.

Deleting the line above does not relax the rule; it fails the validator.

## Publishing and search

- `data/seo/route_ownership.json` is the one list of hosts and routes. Four canonical
  domains are served by one Worker; a route belongs to exactly one host and the
  middleware redirects it there, so an internal link must be emitted with
  `hrefFrom()` and never left to resolve against the current host.
- Titles are 30–65 characters and meta descriptions 120–160, on every page, for every
  user agent. `npm run validate:rendered-seo` boots the build and asserts it against
  every sitemap URL, together with the structured-data frame (a complete
  `Organization`, a `WebPage`, a `BreadcrumbList` on inner pages) and the rule that
  every FAQ question and Offer price in JSON-LD is in the page's visible text.
- Generated output (`.next`, `.open-next`, `artifacts/`, frozen registry blobs) is
  never edited. Fix the generator, the template or the data file.

## Deploying

- Cloudflare Workers Builds deploys `main` outside GitHub Actions and reports back as
  the `Workers Builds: dream-wedding-builder` check. Never run a bare
  `wrangler deploy`.
- The `deploy`, `preview` and `upload` scripts pass
  `--dangerouslyUseUnsupportedNextVersion`, and it is load-bearing: without it
  OpenNext refuses to build Next 15.5.18, which went out of its two-year support
  window on 21 October 2026 and silently stopped production deploying for five days.
  The reason, the cost and the upgrade that removes it are in
  [`docs/next-version-support.md`](docs/next-version-support.md).
- Every production deploy goes through staging first: `npm run deploy` deploys the build to
  the staging Worker, runs a TEST smoke there, and `scripts/deploy/staging-gate.mjs` refuses
  production unless staging marked this commit green. Branch previews are staging versions.
  How it works and the pattern for other apps: [`docs/STAGING.md`](docs/STAGING.md).
- `.github/workflows/post-deploy-live-check.yml` waits for that check on the pushed
  commit and then runs `node scripts/validate/live-check.mjs` against the live hosts:
  the build can pass while the edge serves the wrong thing.
