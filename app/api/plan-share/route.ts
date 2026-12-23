import { runtimeEnv } from '@/lib/cloudflare-runtime';
import { planShare } from '@/lib/plan-share';

async function handle(req: Request) {
  try {
    return await planShare(req, await runtimeEnv());
  } catch { return planShare(req, {}); }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
