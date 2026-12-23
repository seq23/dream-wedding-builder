# The device gate (iOS Simulator)

Dream Wedding's real iPhone app, built in Release for the iOS Simulator from `main`, walked by AXe through every journey in `tap-through.json` and `apps/mobile/store/review-notes.md`. It runs free on GitHub's macOS runners via the shared harness [`seq23/device-gate`](https://github.com/seq23/device-gate) (`v1.0.0`).

## When it runs

`.github/workflows/device-gate.yml` runs when the app changes (once on a finished pull request, started by `land`, which will not merge without a green result on that exact commit (by hand: `gh workflow run device-gate.yml --ref <branch>`), and on a merge to main, when the change touches the workflow's `paths`: the build paths, the gate's own folder and the workflow file; a push to a pull request starts no test and only cancels the older commit's unfinished one), by hand before each store build, or a push to a `device-gate/mutate*` branch; never on a timer (her ruling 10 Dec 2026: no daily rerun of unchanged code):

- **On change:** `pull_request` and `push` to `main`, filtered by `paths`. The build paths hold every file the app's build reads (its imports and the release config app.config.ts loads); `apps/mobile/test/deviceGatePaths.unit.ts` walks the imports and fails when one is outside them or a trigger misses one.
- **By hand before a store build:** `workflow_dispatch` with optional `group` (`all` or group names `A`, `B`, `C`) and `mutate` (`none`, `all`, or patch names).
- **Mutation proof:** `push` to any `device-gate/mutate**` branch (runs `mutate=all`).

## What is built (and secrets)

- **Build:** one Release iOS Simulator build (`apps/app/DreamWedding.app`) created by `npx expo prebuild --platform ios` + `xcodebuild -configuration Release -sdk iphonesimulator`.
- **Secrets:** **none.** `EXPO_PUBLIC_DW_PREVIEW` is unset (store build) and `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` is unset (no store key reaches the gate).
- **Build cache key:** hashes `apps/mobile/{app,src,assets,app.config.ts,package.json,package-lock.json,metro.config.js,tsconfig.json}` and the shared website `lib/` directory. Changes under `apps/mobile/scripts/device-gate/` do not trigger a rebuild.

## The checks (`apps/mobile/scripts/device-gate/checks.ts`)

Every check starts from a clean install and imports its expected labels, tabs, products, and copy from the app's own modules (`src/screens.ts`, `src/billing/offers.ts`, `src/firstScreen.ts`, `src/build.ts`, `src/journey.ts`, `src/sharingSwitch.ts`, `src/reportAnswer.ts`, `src/traditionPacks.ts`, `@core/dated-plan`).

| Group | Check | Source journey / review note | What it proves |
| --- | --- | --- | --- |
| A | `first-open` | `tap-through.json` `first-open`; review notes 3–4 | Fresh launch lands on Feel step 1 with `NO_ACCOUNT_LINE`, no preview text and no account/sign-in; "I already know what I want. Just give me my plan ›" reaches Plan (`Free plan · 0 of N tasks done`). |
| A | `main-task` | `tap-through.json` `main-task`; review notes 2 & 4 | AI consent checkbox ("Yes, send my answers to the free AI model") starts off; leaving it off uses fixed lists (`readLabel('fixed', 'no_consent')`) on "Your wedding, described" and completes to Plan. |
| B | `paid-screens-locked` | `tap-through.json` `paid-screens` | Payments, Wedding week, Traditions, Printable copy, and Reminders all show their full-plan lock notice and never open paid controls unpaid. |
| B | `paywall` | `tap-through.json` `paywall` (`/more/full-plan`) | "What the full plan adds", `PRICE_PROMISE`, all `fullPlanLines()`, unpaid offers (`Full plan`, `Planner + printables`), store-unavailable notice (never preview text), Terms and Privacy links. |
| C | `ai-draft-report` | review notes 2 (Guideline 1.2) | "Fill it in from a sentence (free AI)" consent starts off; consented draft returns marked as AI/rules; "Report this answer" opens Mail or displays the fallback `REPORT_ADDRESS`. |
| C | `settings-and-delete` | `tap-through.json` `settings-and-delete` | More → "Delete my plan from this phone" → "Yes, delete from this phone" really deletes the saved date; cold relaunch returns to Feel step 1 and More shows "You have not chosen a wedding date yet." |
| C | `owner-extras` | `.maestro/iap/owner-extras.yaml` & `new-event.yaml` | Seeded Full plan owner storage (`RCTAsyncLocalStorage_V1/manifest.json`) shows `Printables`, `Day-of kit`, and `Full plan for a new event`, and never re-offers `Planner + printables`. |

## Mutation proof

`apps/mobile/scripts/device-gate/mutations/*.patch` holds one break-patch per check (7 patches total). A mutation run builds one deliberately broken app per patch and passes only when every check named in `# check:` fails with no passing try (`MUTATION CAUGHT`).

## What the gate does not prove

- **Real purchases, live App Store prices, and Restore purchases:** no RevenueCat key is present on the Simulator build, so `purchases.available` is `false` (StoreKit prices show as unavailable and the Restore button is hidden by `full-plan.tsx`). Apple's reviewer performs the real sandbox purchase and restore; IAP review screenshots with live sandbox prices are captured separately by `.github/workflows/ios-iap-shots.yml`.
- **Apple's purchase sheet and server-side `/api/app-unlock` delivery** after a real StoreKit receipt.
- **iCloud backup/sync, local notification delivery, and share-sheet PDF export.**

## Store builds

`ios-store-build.yml` first runs `scripts/store-gate.sh` on Linux. It refuses, naming the files, when any file in the gate's
`paths` differs from the last commit on main whose `gate / merge` was green, and when it cannot read that answer. To clear a
refusal: `gh workflow run device-gate.yml --ref main`, wait for green, start the store build again. It covers iOS only.
