import { NextRequest, NextResponse } from 'next/server';
import { runtimeEnv } from '@/lib/cloudflare-runtime';
import { isExpiredDownloadToken, verifyDownloadToken } from '@/lib/fulfillment';
import { HANDOFF_PRODUCT_IDS } from '@/lib/day-of-handoff';
import { productBySku } from '@/lib/products';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };

// Opens the Day-of Handoff builder for a buyer: the same signed token and entitlement check
// as the file download and /api/full-plan. It returns only yes or no and the download link.
// The handoff itself (names, times, phone numbers) never comes to the server.
export async function GET(_req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const env = await runtimeEnv();
  const secret = process.env.DOWNLOAD_SIGNING_SECRET || env.DOWNLOAD_SIGNING_SECRET;
  if (!env.DB || !secret) return NextResponse.json({ ok: false, error: 'We could not open your handoff just now. Please try again in a few minutes.' }, { status: 503, headers: PRIVATE });
  const verified = verifyDownloadToken(token, secret);
  if (!verified && isExpiredDownloadToken(token, secret)) return NextResponse.json({ ok: false, expired: true, error: 'This link has timed out.' }, { status: 401, headers: PRIVATE });
  if (!verified) return NextResponse.json({ ok: false, error: 'This link does not work. Open the newest link in your order email.' }, { status: 401, headers: PRIVATE });
  const entitlement = await (env.DB.prepare('SELECT id, sku, status FROM entitlements WHERE id=?').bind(verified.entitlementId).first() as Promise<{ id: string; sku: string; status: string } | null>);
  if (!entitlement || entitlement.status !== 'ACTIVE') return NextResponse.json({ ok: false, error: 'This purchase is no longer active. If that looks wrong, email info@weddingplannerfree.com.' }, { status: 403, headers: PRIVATE });
  const product = productBySku(entitlement.sku);
  if (!product || !HANDOFF_PRODUCT_IDS.includes(product.id)) return NextResponse.json({ ok: false, error: 'The handoff builder comes with the Day-of Handoff and Cue Pack and the Operations Suite.' }, { status: 403, headers: PRIVATE });
  return NextResponse.json({ ok: true, download_url: `/api/download/${token}` }, { headers: PRIVATE });
}
