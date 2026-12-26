import { storeTarget } from '@/lib/app-stores';
import { apexHost } from '@/lib/site-config';

// /go/<store>: every app store badge on the four sites links here, and this sends the
// visitor on to the store page in config/app-stores.json. No host owns /go/ in
// route_ownership.json, so the middleware never redirects it: a tap on a tool site
// goes straight to the store, with no hop to the main site first. A 302 with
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
  // Which of the page's asks was tapped. Only our two values are kept: the query is anyone's.
  const at = new URL(request.url).searchParams.get('at');
  const place = at === 'ask-top' || at === 'ask-end' ? at : null;
  console.log(JSON.stringify({ event: 'store_click', store, host, ...(place ? { at: place } : {}) }));
  // Google Play passes `referrer` through to the install; the App Store needs a provider token we do not hold.
  const location = place && store === 'google-play'
    ? `${target}&referrer=${encodeURIComponent(`utm_source=weddingplannerfree&utm_campaign=${place}`)}`
    : target;
  return new Response(null, { status: 302, headers: { ...headers, location } });
}
