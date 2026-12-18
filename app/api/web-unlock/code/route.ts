import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { RuntimeEnv } from '@/lib/cloudflare-runtime';
import { verifyDownloadToken } from '@/lib/fulfillment';
import { webUnlockCode } from '@/lib/web-unlock';

// POST /api/web-unlock/code {token}: the app code a full-plan web buyer types in the app. 404 while switched off.
export async function POST(req: Request) {
  let env: RuntimeEnv = {};
  try { env = (await getCloudflareContext({ async: true })).env as unknown as RuntimeEnv; } catch { env = {}; }
  const merged = { ...env, DOWNLOAD_SIGNING_SECRET: process.env.DOWNLOAD_SIGNING_SECRET || env.DOWNLOAD_SIGNING_SECRET };
  try { return await webUnlockCode(req, merged as never, verifyDownloadToken); }
  catch { return Response.json({ error: 'TRY_AGAIN' }, { status: 503, headers: { 'cache-control': 'no-store' } }); }
}
