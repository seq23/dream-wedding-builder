import { NextRequest, NextResponse } from 'next/server';
import { runtimeEnv } from '@/lib/cloudflare-runtime';
import { handleCloseoutRequest } from '@/lib/closeout-request';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };

// POST { token, wedding_date: 'YYYY-MM-DD', consent: true } from the order page. Switched off (404)
// unless CLOSEOUT_EMAIL_ENABLED is 'true'. See lib/closeout-request.ts.
export async function POST(req: NextRequest) {
  const env = await runtimeEnv();
  const input = await req.json().catch(() => null);
  const answer = await handleCloseoutRequest({
    DB: env.DB,
    DOWNLOAD_SIGNING_SECRET: process.env.DOWNLOAD_SIGNING_SECRET || env.DOWNLOAD_SIGNING_SECRET,
    CLOSEOUT_EMAIL_ENABLED: env.CLOSEOUT_EMAIL_ENABLED // Worker var only, as the hourly cron reads it
  }, input);
  return NextResponse.json(answer.body, { status: answer.status, headers: PRIVATE });
}
