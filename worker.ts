// Worker entry point. OpenNext's generated worker serves every request; this file
// adds the cron trigger (wrangler.jsonc "triggers") that retries undelivered
// paid-order emails. See lib/delivery-retry.ts and docs/PAID_ORDER_FULFILLMENT_RUNBOOK.md.
// .open-next/worker.js exists only after `opennextjs-cloudflare build`.
// @ts-ignore -- generated at build time
import handler from './.open-next/worker.js';
import { runDeliveryRetry, type RetryEnv } from './lib/delivery-retry';
import { sendPartnerReports, type PartnerEnv } from './app/api/stripe-webhook/partner-outbox';
import { recordPinterestVisit } from './lib/pinterest-visits';
import { alertOwnerIfFailed, type AlertEnv } from './lib/delivery-alert';
import { runNurture, type NurtureEnv } from './lib/nurture';
import { purgeExpiredShares } from './lib/plan-share';
import { serveWithEdgeCache } from './lib/edge-cache';
import { purgeReviewRows } from './lib/review-unlock';
import { purgeWebUnlockRows } from './lib/web-unlock';
import { purgeCloseoutRows } from './lib/closeout-reminder';
import { purgeExpiredReadCache } from './lib/wedding-read';
import { stagingStop, stagingStopResponse, type StagingEnv } from './lib/staging-guard';
import { isStagingJobsRequest, jobResult, runStagingJobs, type StagingJobsEnv } from './lib/staging-jobs';

const worker = {
  // Pinterest-referred page views (utm_source=pinterest) are counted per pin variant
  // in D1 off the response path (lib/pinterest-visits.ts).
  fetch(request: Request, env: RetryEnv, ctx: { waitUntil(p: Promise<unknown>): void }) {
    // Staging serves nothing unless its Stripe keys are TEST keys (lib/staging-guard.ts).
    const stop = stagingStop(env as unknown as StagingEnv);
    if (stop) return stagingStopResponse(stop);
    // Staging has no cron: this is how its timed jobs are run and proven (lib/staging-jobs.ts).
    if (isStagingJobsRequest(request, env as unknown as StagingJobsEnv)) {
      return runStagingJobs(request, env as unknown as StagingJobsEnv, waitUntil => worker.scheduled(null, env as RetryEnv & AlertEnv, { waitUntil }));
    }
    if (request.url.includes('utm_source=')) ctx.waitUntil(recordPinterestVisit(env.DB as never, request));
    // Public pages are answered from Cloudflare's cache when a copy exists (lib/edge-cache.ts).
    // The deploy's version id is part of the key, so a new deploy starts with fresh pages.
    const version = (env as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id ?? '';
    const cache = version ? (globalThis as unknown as { caches?: { default?: Parameters<typeof serveWithEdgeCache>[2] } }).caches?.default : undefined;
    // A shared copy in R2 answers data centres that have no copy yet, without starting Next.
    const shared = (env as { NEXT_INC_CACHE_R2_BUCKET?: Parameters<typeof serveWithEdgeCache>[5] }).NEXT_INC_CACHE_R2_BUCKET;
    return serveWithEdgeCache(request, version, cache, ctx, () => handler.fetch(request, env, ctx), shared);
  },
  // Each job resolves to a jobResult saying whether it ran, so the staging run can report it.
  async scheduled(_controller: unknown, env: RetryEnv & AlertEnv, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(purgeExpiredShares(env.DB).then(
      run => { console.log(JSON.stringify({ event: 'APP_SHARE_PURGE', ...run })); return jobResult('share-purge'); },
      () => { console.error(JSON.stringify({ event: 'APP_SHARE_PURGE_FAILED', stop: 'NAMED STOP [APP_SHARE_RETENTION_FAILED]' })); return jobResult('share-purge', 'NAMED STOP [APP_SHARE_RETENTION_FAILED]'); }
    ));
    // Play review code rows 7 days past expiry and old review try counters (lib/review-unlock.ts).
    ctx.waitUntil(purgeReviewRows(env.DB as never).then(
      () => jobResult('review-purge'),
      () => { console.error(JSON.stringify({ event: 'REVIEW_PURGE_FAILED', stop: 'NAMED STOP [REVIEW_RETENTION_FAILED]' })); return jobResult('review-purge', 'NAMED STOP [REVIEW_RETENTION_FAILED]'); }
    ));
    // Web-to-app unlock: device slots abandoned mid-grant and old try counters (lib/web-unlock.ts). Before migration
    // 0018 there is no table and it skips quietly.
    ctx.waitUntil(purgeWebUnlockRows(env.DB as never).then(
      () => jobResult('web-unlock-purge'),
      () => { console.error(JSON.stringify({ event: 'WEB_UNLOCK_PURGE_FAILED', stop: 'NAMED STOP [WEB_UNLOCK_RETENTION_FAILED]' })); return jobResult('web-unlock-purge', 'NAMED STOP [WEB_UNLOCK_RETENTION_FAILED]'); }
    ));
    // Closeout email requests whose sending window has passed, sent or not (lib/closeout-reminder.ts).
    ctx.waitUntil(purgeCloseoutRows(env.DB as never).then(
      () => jobResult('closeout-purge'),
      () => { console.error(JSON.stringify({ event: 'CLOSEOUT_PURGE_FAILED', stop: 'NAMED STOP [CLOSEOUT_RETENTION_FAILED]' })); return jobResult('closeout-purge', 'NAMED STOP [CLOSEOUT_RETENTION_FAILED]'); }
    ));
    // Cached journey answers older than 7 days (the privacy page's promise; lib/wedding-read.ts).
    ctx.waitUntil(purgeExpiredReadCache(env.DB as never).then(
      run => { console.log(JSON.stringify({ event: 'READ_CACHE_PURGE', ...run, census: `OUTPUT ${run.deleted} answer-cache rows deleted` })); return jobResult('answer-cache-purge'); },
      () => { console.error(JSON.stringify({ event: 'READ_CACHE_PURGE_FAILED', stop: 'NAMED STOP [READ_CACHE_RETENTION_FAILED]' })); return jobResult('answer-cache-purge', 'NAMED STOP [READ_CACHE_RETENTION_FAILED]'); }
    ));
    // Free-sample follow-ups, the one planner welcome and the one review ask (lib/nurture.ts); due emails only.
    ctx.waitUntil(runNurture(env as unknown as NurtureEnv).then(
      (run) => { console.log(JSON.stringify({ event: 'NURTURE_RUN', ...run })); return jobResult('nurture-email', run.stop); },
      (error) => { console.error(JSON.stringify({ event: 'NURTURE_RUN_FAILED', error: error instanceof Error ? error.message : String(error) })); return jobResult('nurture-email', 'NAMED STOP [NURTURE_RUN_FAILED]'); }
    ));
    ctx.waitUntil(
      runDeliveryRetry(env).then(
        async (run) => {
          console.log(JSON.stringify({ event: 'DELIVERY_RETRY_RUN', ...run, results: run.results.map((r) => ({ order_id: r.order_id, outcome: r.outcome, message_id: r.message_id })) }));
          await alertOwnerIfFailed(env, run, null);
          return jobResult('delivery-retry', run.failed ? `${run.failed} delivery email(s) failed` : null);
        },
        async (error) => {
          const message = error instanceof Error ? error.message : String(error);
          console.error(JSON.stringify({ event: 'DELIVERY_RETRY_RUN_FAILED', error: message }));
          await alertOwnerIfFailed(env, null, message);
          return jobResult('delivery-retry', 'NAMED STOP [DELIVERY_RETRY_RUN_FAILED]');
        }
      )
      // The other thing a paid order can still owe: a partner's sale not yet told to Boss OS.
      .then(async (result) => {
        const stop = await sendPartnerReports(env as unknown as PartnerEnv);
        return result.ok && stop ? jobResult('delivery-retry', stop) : result;
      })
    );
  }
};

export default worker;
