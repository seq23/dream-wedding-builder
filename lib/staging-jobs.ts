// Staging only: run every timed job now and report each one. Staging has no cron
// (docs/STAGING.md), so without this its jobs could never be proven before production.
// Production has no APP_ENV, so this path does not exist there: the app answers it 404.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type StagingJobsEnv = { APP_ENV?: string; ADMIN_SESSION_SECRET?: string };
export type JobResult = { job: string; ok: boolean; detail: string };

export const RUN_JOBS_PATH = '/__staging/run-jobs';

/** Every job worker.ts scheduled() starts. A run that does not report all of them is not a pass. */
export const JOB_NAMES = ['share-purge', 'review-purge', 'web-unlock-purge', 'closeout-purge', 'answer-cache-purge', 'nurture-email', 'delivery-retry'] as const;

export const jobResult = (job: (typeof JOB_NAMES)[number], stop?: string | null): JobResult =>
  ({ job, ok: !stop, detail: stop || 'ran' });

/** The caller proves it holds the staging admin secret, without sending the secret. */
export const jobsToken = (secret: string) => createHmac('sha256', secret).update('staging-run-jobs').digest('hex');

export const isStagingJobsRequest = (request: Request, env: StagingJobsEnv) =>
  env.APP_ENV === 'staging' && new URL(request.url).pathname === RUN_JOBS_PATH;

const answer = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });

export async function runStagingJobs(
  request: Request,
  env: StagingJobsEnv,
  run: (waitUntil: (p: Promise<unknown>) => void) => Promise<unknown>
): Promise<Response> {
  if (request.method !== 'POST') return answer(405, { reason: 'POST only' });
  if (!env.ADMIN_SESSION_SECRET) return answer(503, { reason: 'NAMED STOP [STAGING_JOBS_NO_SECRET] ADMIN_SESSION_SECRET is not set on staging' });
  const want = Buffer.from(`Bearer ${jobsToken(env.ADMIN_SESSION_SECRET)}`);
  const got = Buffer.from(request.headers.get('authorization') ?? '');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return answer(401, { reason: 'wrong or missing token' });

  const started: Promise<unknown>[] = [];
  try {
    await run(p => { started.push(p); });
  } catch {
    return answer(500, { reason: 'NAMED STOP [STAGING_JOBS_DID_NOT_START]' });
  }
  const settled = (await Promise.allSettled(started)).map(s => (s.status === 'fulfilled' ? s.value : null) as Partial<JobResult> | null);
  const jobs: JobResult[] = JOB_NAMES.map(name => {
    const found = settled.find(r => r?.job === name);
    return { job: name, ok: found?.ok === true, detail: String(found?.detail ?? 'NAMED STOP [JOB_DID_NOT_REPORT] it did not say whether it ran') };
  });
  const ok = jobs.every(j => j.ok);
  return answer(ok ? 200 : 500, { status: ok ? 'OK' : 'FAIL', jobs });
}
