# Schedule

Every scheduled GitHub Actions job in this repo. Times are Central (America/Chicago): each
`schedule:` entry carries `timezone: America/Chicago`, which GitHub Actions honours, so the clock
change in March and November no longer moves a job. Rebalanced 1 Nov 2026 (owner-approved weekly
schedule); see the notes below for what moved.

| Job | Workflow | When | Cron |
|---|---|---|---|
| CI - Build and Validate | `ci.yml` | every day 07:40 CT | `40 7 * * *` |
| Entity Backlink Watch | `entity-backlink-watch.yml` | Thu 07:40 CT | `40 7 * * 4` |
| Full Safe Autonomy | `full-safe-autonomy.yml` | every day 05:17 CT | `17 5 * * *` |
| Pinterest drip (daily questions + refill; metrics on Saturdays) | `pinterest-drip.yml` | daily 07:20 CT | `20 7 * * *` |
| Search Loop (shared engine, /questions/ pages) | `search-loop.yml` | Mon and Thu 06:11 CT may publish; the other days 06:11 CT only check | `11 6 * * 1,4` and `11 6 * * 0,2,3,5,6` |
| Search Intelligence - Observe Diagnose Repair Retest | `search-intelligence.yml` | every day 06:41 CT | `41 6 * * *` |
| Bounded Self-Healing | `self-heal.yml` | Wed 10:10 CT | `10 10 * * 3` |
| Spry Labs weekly summary | `spry-weekly-summary.yml` | Wed 07:53 CT | `53 7 * * 3` |

## Weekly windows

- **Saturday 04:00–08:00 CT is the weekly-upkeep window for every Spry Labs side business**
  (owner ruling, 1 Nov 2026): weekly maintenance, refresh and metrics jobs run there, staggered
  at least 15 minutes apart, never two in the same slot. Publishing, link checks and
  self-healing are not upkeep and keep their own days.

## Moved on 1 Nov 2026
- Pinterest drip (weekly refill + metrics): Monday → Saturday 06:40 CT (upkeep window); since 1 Nov 2026 it runs daily at 07:20 CT, after the search loop. Pins of a generation she has not approved wait in `queue.json` `pending`; after her yes one command releases them: `gh workflow run pinterest-drip.yml -R seq23/dream-wedding-builder -f approve=<generation>`.
- Pinterest pause (owner, 23 Dec 2026): `config.paused_from` in `data/pinterest/queue.json` stops every pin dated that day or later from reaching the main feed or a board feed, and `pin_queue.mjs` dates and pins nothing while it is there. Pins already released stay. To resume, delete that line (nothing releases: the held pins carry no date), then enable and run `pinterest-drip.yml`, which dates them from the next day at `pins_per_day`. The days in between stay empty (nothing is backfilled). `config.pause_history` keeps the start day of every pause: when pausing, add that day to it, and never remove one. `tests/unit/pinqueue.test.ts` allows a gap in the schedule only when it starts on a listed day, so the drip can save its first run after a resume.
- Entity Backlink Watch: Monday → Thursday 07:40 CT (four backlink watches on Thursday, 20 minutes apart).
- The Worker's hourly delivery retry (`wrangler.jsonc`, `0 * * * *` UTC) is unchanged.
- The same hourly Worker cron (`worker.ts` `scheduled`) also purges expired partner shares, Play review-code rows and, since 27 Nov 2026, journey answer-cache rows older than 7 days (`purgeExpiredReadCache`, log event `READ_CACHE_PURGE` with `OUTPUT <n> answer-cache rows deleted`; floor 0, a failure logs `NAMED STOP [READ_CACHE_RETENTION_FAILED]`).
- Bounded Self-Healing joins the Wednesday 10:00–10:30 CT self-healing sweep (p-n-p 10:00, Dream Wedding 10:10, backlink network 10:20, WPP 10:30).
- Spry Labs weekly summary joined Wednesday 07:53 CT (after the other side businesses, 07:03–07:48): it hands
  Dream Wedding's week to the 08:15 "Spry Labs weekly" email from Boss OS. No email from this repo.
- Search Loop joined every day 06:11 CT (1 Nov 2026): the shared engine seq23/search-loop finds, publishes and checks
  /questions/ pages on weddingplannerfree.com, between Full Safe Autonomy (05:17) and Search Intelligence (06:41).
- Search Loop slowed (owner ruling, 23 Dec 2026): at most 3 new pages a week across the four wedding domains. The search loop may publish on Monday and Thursday (1 page a day) and only checks on the other days; a hand start or re-run turns into a check once the week (Monday to Sunday, Central) has 2 search pages (`scripts/seo/search_loop_week_cap.mjs`). The third page is the authority lane's.
