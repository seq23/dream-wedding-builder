import { getCloudflareContext } from '@opennextjs/cloudflare';

export type RuntimeEnv = {
  DB?: any;
  APP_SHARING_ENABLED?: string;
  APP_SHARING_SANDBOX?: string;
  APP_PURCHASES_ENABLED?: string;
  APP_SANDBOX_PURCHASES?: string;
  APP_METRICS_ENABLED?: string;
  REVENUECAT_SECRET?: string;
  PRODUCT_RELEASES?: any;
  RESEND_API_KEY?: string;
  APP_FROM_EMAIL?: string;
  APP_REPLY_TO_EMAIL?: string;
  APP_BASE_URL?: string;
  DOWNLOAD_SIGNING_SECRET?: string;
  ENTITLEMENT_HASH_SECRET?: string;
  REVIEW_CODE?: string;
  REVIEW_CODE_VERSION?: string;
  REVIEW_UNTIL?: string;
  REVIEW_MAX_DEVICES?: string;
  REVIEW_HASH_SECRET?: string;
  BOSS_OPEN_LOOPS_TOKEN?: string;
  CLOSEOUT_EMAIL_ENABLED?: string;
  WEB_TO_APP_UNLOCK_ENABLED?: string;
  WEB_UNLOCK_SECRET?: string;
  WEB_UNLOCK_MAX_DEVICES?: string;
  WEB_UNLOCK_GRANT_DAYS?: string;
};

export async function runtimeEnv(): Promise<RuntimeEnv> {
  const context = await getCloudflareContext({ async: true });
  return context.env as unknown as RuntimeEnv;
}
