import { storeTarget } from '@/lib/app-stores';
import { apexHost } from '@/lib/site-config';

// /go/<store>: every app store badge on the four sites links here, and this sends the
// visitor on to the store page in config/app-stores.json. The middleware passes /go/
// through on every host, so the click never makes a cross-host hop first. A 302 with
// no-store keeps every tap a request the Worker sees (Workers Logs line store_click),
// so taps can be counted. A store that is unknown or not listed answers 404: never a
// redirect to a dead listing.
export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };

export async function GET(request: Request, { params }: { params: Promise<{ store: string }> }): Promise<Response> {
  const { store } = await params;
  const target = storeTarget(store);
  if (!target) return new Response('Not found', { status: 404, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  const host = apexHost(request.headers.get('x-forwarded-host') ?? request.headers.get('host'));
  console.log(JSON.stringify({ event: 'store_click', store, host }));
  return new Response(null, { status: 302, headers: { ...headers, location: target } });
}
