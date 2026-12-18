import { NextResponse } from 'next/server';
import { checkoutHealth } from '@/lib/checkout-contract';
import { governedProducts } from '@/lib/products';

export const dynamic = 'force-dynamic';

// Health check for checkout: 200 only while every product on sale can open a Stripe Checkout session with the
// Worker's settings (mode, key matching the mode, a price id per product). 503 names the products that cannot,
// with the missing setting's name, never a value. No Stripe call is made. scripts/validate/live-check.mjs reads
// it after every deploy, so a deploy that drops a setting turns the live check red the same hour.
export async function GET() {
  const health = checkoutHealth(governedProducts, process.env as Record<string, string | undefined>);
  return NextResponse.json({ status: health.ok ? 'OK' : 'FAIL', checked: health.checked, broken: health.broken },
    { status: health.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
