import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { RuntimeEnv } from '@/lib/cloudflare-runtime';
import { webUnlock, webUnlockStatus } from '@/lib/web-unlock';

// POST /api/web-unlock: the app's "Have a full plan code?" code (lib/web-unlock.ts). No env = closed (404), never open.
export async function POST(req: Request) {
  let env: RuntimeEnv = {};
  try { env = (await getCloudflareContext({ async: true })).env as unknown as RuntimeEnv; } catch { env = {}; }
  try { return await webUnlock(req, env as never); }
  catch { return Response.json({ error: 'TRY_AGAIN' }, { status: 503, headers: { 'cache-control': 'no-store' } }); }
}

// GET /api/web-unlock: whether the app should show its code link (200 open, 404 closed). Reveals nothing else.
export async function GET() {
  let env: RuntimeEnv = {};
  try { env = (await getCloudflareContext({ async: true })).env as unknown as RuntimeEnv; } catch { env = {}; }
  try { return webUnlockStatus(env as never); }
  catch { return Response.json({ error: 'NOT_FOUND' }, { status: 404, headers: { 'cache-control': 'no-store' } }); }
}
