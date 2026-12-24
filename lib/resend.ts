// The one door to Resend: every email the Worker sends goes through resendFetch.
//
// On the staging copy (APP_ENV "staging", docs/STAGING.md) an email may reach only the
// owner's test inbox, the STAGING_TEST_INBOX secret, and its subject starts "TEST:".
// Any other recipient, or no inbox set, is refused before Resend is called, so a key
// added to staging can never email a buyer or a subscriber. The refusal is an ordinary
// 403 answer, so each sender records it the same way as any other refused send.
// Production (no APP_ENV) sends exactly what it was given.

export type ResendGuardEnv = { APP_ENV?: string; STAGING_TEST_INBOX?: string };

export const RESEND_URL = 'https://api.resend.com/emails';

const refuse = (stop: string) =>
  new Response(JSON.stringify({ message: stop }), { status: 403, headers: { 'Content-Type': 'application/json' } });

export async function resendFetch(env: ResendGuardEnv, init: RequestInit, fetchImpl: typeof fetch = fetch): Promise<Response> {
  if ((env.APP_ENV ?? process.env.APP_ENV) !== 'staging') return fetchImpl(RESEND_URL, init);
  const inbox = (env.STAGING_TEST_INBOX ?? '').trim().toLowerCase();
  if (!inbox) return refuse('NAMED STOP [STAGING_TEST_INBOX_MISSING] staging sends nothing until the test inbox secret is set');
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(String(init.body)) as Record<string, unknown>;
  } catch {
    return refuse('NAMED STOP [STAGING_RECIPIENT_REFUSED] staging could not read who this email is for');
  }
  const recipients = ['to', 'cc', 'bcc'].flatMap((field) => [message[field] ?? []].flat());
  if (!recipients.length || recipients.some((r) => String(r).trim().toLowerCase() !== inbox)) {
    return refuse('NAMED STOP [STAGING_RECIPIENT_REFUSED] staging emails only the test inbox');
  }
  return fetchImpl(RESEND_URL, { ...init, body: JSON.stringify({ ...message, subject: `TEST: ${String(message.subject ?? '')}` }) });
}
