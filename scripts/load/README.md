# App target-day check

`scripts/load/app-day.mjs` replays 3,000 shared-plan opens and 1,000 ciphertext writes
against `/api/plan-share` on staging. It checks every status, content and revision.

Run the **App target-day preview load** workflow on the branch being checked, once its
**Staging release** run is green, with the staging Worker's `https://…workers.dev` address.
A real create needs a paid buyer, so the run seeds test shares straight into the staging
database (`dream-wedding-builder-staging`, never production) with random secrets that are
never printed; the create path itself is covered by `tests/unit/share-proof.test.ts`.
Eight jobs run side by side (one connection is stopped at 600 requests a day, one share at
300), each with two shares: join, a second join refused, 250 requests from two phones, then
the owner's Stop. A last job checks that refused requests do not move the daily counter,
that a share at its ceiling answers 429 and can still be stopped, and prints row counts
and the database's `rows_written_24h` (also printed before the replay).

The replay takes about five minutes of pacing per job (550 ms between requests keeps one
connection below 120 a minute). Failed requests, corrupt responses, failed cleanup and
missing configuration exit nonzero with `NAMED STOP [APP_DAY_LOAD_FAILED]`. An
interrupted run can leave synthetic test shares that end after one day.

`tests/unit/app-day-load.test.ts` runs one job's replay and the limit check against the
real handler and SQLite with a virtual clock, and proves a corrupted read and a leaking
counter fail. A passing local run does not count as a passing staging run.
The existing `npm run load:ai-draft` checks 3,000 drafts with model providers mocked and
verifies the $0 ceilings separately.
