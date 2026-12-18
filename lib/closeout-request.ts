// The order page's "email me a closeout checklist" request (Phase 7). Switched off unless
// CLOSEOUT_EMAIL_ENABLED is 'true'. The buyer proves the purchase with the same signed link the order
// page already holds (lib/fulfillment.ts); the address comes from our own entitlements table, never
// from the form, so nobody can sign a stranger up.
import { verifyDownloadToken } from './fulfillment';
import { emailHash } from './nurture';
import { closeoutEnabled, parseWeddingDate, saveCloseoutReminder } from './closeout-reminder';

type DB = { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; first(): Promise<any>; all(): Promise<{ results?: any[] }> }; run(): Promise<unknown> } };
export type CloseoutRequestEnv = { DB?: DB; DOWNLOAD_SIGNING_SECRET?: string; CLOSEOUT_EMAIL_ENABLED?: string };
type Answer = { status: number; body: { ok: boolean; message: string } };

export async function handleCloseoutRequest(env: CloseoutRequestEnv, input: unknown, now = Date.now()): Promise<Answer> {
  if (!closeoutEnabled(env)) return { status: 404, body: { ok: false, message: 'This is not available yet.' } };
  if (!env.DB || !env.DOWNLOAD_SIGNING_SECRET) return { status: 503, body: { ok: false, message: 'We could not save this just now. Please try again in a few minutes.' } };
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (body.consent !== true) return { status: 400, body: { ok: false, message: 'Tick the box to ask for the email.' } };
  const date = parseWeddingDate(body.wedding_date, now);
  if (!date) return { status: 400, body: { ok: false, message: 'Pick your wedding date. It can be up to 30 days ago or up to three years ahead.' } };
  const verified = typeof body.token === 'string' ? verifyDownloadToken(body.token, env.DOWNLOAD_SIGNING_SECRET, now) : null;
  if (!verified) return { status: 401, body: { ok: false, message: 'This page has timed out. Open the newest link in your order email and try again.' } };
  const ent = await env.DB.prepare('SELECT customer_email, status FROM entitlements WHERE id = ?').bind(verified.entitlementId).first() as { customer_email?: string; status?: string } | null;
  if (!ent?.customer_email || ent.status !== 'ACTIVE') return { status: 403, body: { ok: false, message: 'This purchase is no longer active. If that looks wrong, email info@weddingplannerfree.com.' } };
  const email = ent.customer_email.trim().toLowerCase();
  await saveCloseoutReminder(env.DB, email, await emailHash(email), date);
  return { status: 200, body: { ok: true, message: 'Done. We will send one closeout checklist 3 days after your wedding. Every email has a one-click unsubscribe.' } };
}
