// Staging takes Stripe TEST keys only (docs/STAGING.md). The staging Worker
// (wrangler.jsonc env.staging, APP_ENV "staging") answers every request with a 503
// while its Stripe mode is not "test" or its secret key is not a test key, so a live
// key pasted into staging can never create a real charge, refund or order lookup:
// every route, the checkout, the webhook and the order status, runs behind worker.ts.
// Production (no APP_ENV) is untouched.

export type StagingEnv = {
  APP_ENV?: string;
  STRIPE_MODE?: string;
  STRIPE_SECRET_KEY?: string;
};

const TEST_KEY = /^(sk|rk)_test_/;

/** The named stop for this Worker, or null when it may serve. */
export function stagingStop(env: StagingEnv): string | null {
  if (env.APP_ENV !== 'staging') return null;
  if (env.STRIPE_MODE !== 'test') return 'STAGING_STRIPE_NOT_TEST';
  const key = env.STRIPE_SECRET_KEY ?? '';
  // No key is allowed (checkout then answers 503 "not configured"); any key must be a test key.
  if (key && !TEST_KEY.test(key)) return 'STAGING_STRIPE_NOT_TEST';
  return null;
}

export function stagingStopResponse(stop: string): Response {
  return new Response(`NAMED STOP [${stop}] staging takes Stripe TEST keys only; nothing was served.\n`, {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
  });
}
