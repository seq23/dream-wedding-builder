// FREE SAMPLE -> EMAIL -> PAID (Growth playbook, owner 1 Nov 2026).
//
// A visitor types their own address to get the free checklist sample (app/api/sample).
// That sends the sample at once (step 0), then one email every 3 days, each about ONE
// paid product, and stops for good when the address buys, unsubscribes, or the steps
// run out. Buyers get ONE polite review ask a few days after purchase, never again.
//
// FREE PLANNER -> ONE WELCOME (owner 10 Nov 2026). Someone who opens the free planner with
// their email gets one welcome email (kind `welcome`) from the same hourly run, and nothing
// after it: the product series above is only for people who asked for the sample.
//
// Playbook rules enforced here, not in a document:
// - only addresses people typed themselves (builder_signups, consent text stored)
// - every marketing email: one-click unsubscribe (List-Unsubscribe + link) and the
//   mailing address; an opted-out address is never emailed again
// - at most one email per 3 days per address; the sequence stops on purchase
// - no fake urgency, no invented reviews; the review ask is never incentivised
//
// AFTER THE WEDDING (Phase 7, switched off): a paid buyer who asks on the order page gets one closeout
// email 3 days after the wedding date (lib/closeout-reminder.ts, docs/CLOSEOUT_EMAIL.md).
//
// The Worker cron (worker.ts, hourly) calls runNurture(). Every send is recorded first-
// time-only in email_sends (PRIMARY KEY (email_hash, kind)), so a re-run never resends.

import { BUILDER_SIGNUPS_DDL, MARKETING_OK_SQL, ensureSignupTable } from './builder-signup';
import { bookKitById, kitOnSale } from './book-kits';
import { resendFetch, type ResendGuardEnv } from './resend';
import { CLOSEOUT_KIND, CLOSEOUT_WINDOW_DAYS, closeoutDue, closeoutEnabled, ensureCloseoutTable } from './closeout-reminder';

export const MAILING_ADDRESS = '2055 Lombard St #471024, San Francisco, CA 94147';
export const SITE = 'https://weddingplannerfree.com';
export const MARKETING_FROM = 'Dream Wedding Builder <hello@mail.weddingplannerfree.com>';
export const REPLY_TO = 'info@weddingplannerfree.com';
export const SAMPLE_URL = `${SITE}/samples/wedding-checklist-sample.pdf`;
export const SAMPLE_SOURCE = 'sample:checklist';
// Planner sign-ups are stored as `free-wedding-planner` or `free-wedding-planner:<tool host>`
// (components/BuilderEmailGate.tsx).
export const PLANNER_SOURCE = 'free-wedding-planner';
// The welcome goes out within this long of the sign-up or not at all: a welcome that arrives
// days later (or to sign-ups from before the welcome existed) reads as a mistake.
export const WELCOME_WINDOW_HOURS = 48;
export const DAYS_BETWEEN = 3;
export const REVIEW_ASK_AFTER_DAYS = 5;
// Review asks go only to orders placed after the ask existed, never to past buyers.
export const REVIEW_ASK_SINCE = '2026-11-01 00:00:00';
const DAY = 86_400_000;
const MAX_PER_RUN = 50;
// The global ceiling: at most this many marketing emails (sample, follow-ups, review asks) in
// any rolling 24 hours, whoever asks. The Resend team is shared with The Industry Guides, and a
// flood of typed-in strangers' addresses must never turn this site into a mailer. Over the
// ceiling nothing is sent and nothing is lost: the sign-up stays stored and the hourly run sends
// it when there is room. Paid-order delivery emails (lib/delivery-email.ts) are not counted.
export const NURTURE_DAILY_SEND_CEILING = 60;

export const NURTURE_DDL = [
  BUILDER_SIGNUPS_DDL,
  `CREATE TABLE IF NOT EXISTS email_sends (
    email_hash TEXT NOT NULL,
    kind TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    provider_message_id TEXT,
    PRIMARY KEY (email_hash, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS email_optouts (
    email_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  // Double opt-in (migration 0014): the hash of an address whose owner clicked the signed link in the sample email.
  `CREATE TABLE IF NOT EXISTS email_confirmations (
    email_hash TEXT PRIMARY KEY,
    confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`
];

export type Step = {
  kind: string; subject: string; heading: string; paragraphs: string[];
  /** A numbered list shown after the paragraphs (one item per line in the text version). */
  list?: string[];
  /** A plain text link shown after the body (paragraphs and list). */
  link?: { label: string; url: string };
  cta?: { label: string; url: string };
  /** Why this person is getting the email (footer line). Defaults to the sample/buyer wording. */
  reason?: string;
};

// Step 0 delivers the sample to anyone who asked for it. Steps 1-3 are the short series (launch
// kit, 21 Nov 2026: help first, sell once), sent only to an address whose owner ticked the
// optional box on the form AND confirmed it by clicking the download link in step 0 (double
// opt-in). Two emails that help with what January brings (the venue, the guest list), then one
// that names one product. Nothing in step 0 or step 1 names a price.
export const SEQUENCE: Step[] = [
  {
    kind: 'seq0', subject: 'Your free wedding checklist sample',
    heading: 'Here is your free checklist sample.',
    paragraphs: [
      'Three pages from the Wedding Checklist PDF: how to use it, the critical-path page, and the 12 to 9 months page.',
      'Start with the critical path. Write down the few bookings everything else waits on (venue, date, budget), and give each one an owner and a date.',
      'If you also ticked the box for three short planning emails, the download button confirms your address for them. If you did not, you will not hear from us again.'
    ],
    cta: { label: 'Download the sample (PDF)', url: SAMPLE_URL }
  },
  {
    kind: 'tip1', subject: 'Questions to ask a wedding venue before you sign',
    heading: 'Eight questions to ask before you sign with a venue',
    paragraphs: [
      'The venue usually decides your date, your guest count and a large share of your budget, so it is worth asking these before any deposit.',
      'Ask for the answers in writing, then compare two or three venues side by side before you choose.'
    ],
    list: [
      'Which dates are open, and is the price different on a Friday, a Sunday or off-season?',
      'What is the most guests the room holds seated, with a dance floor?',
      'What does the quoted price include: tables, chairs, linens, staff, setup and cleanup?',
      'Is there a food and drink minimum, and are tax and service charges added on top?',
      'Must we use your caterer or vendors from a list, and is there a fee for bringing our own?',
      'What time can vendors arrive, and when must everything be out?',
      'What happens if it rains, or if we have to move the date?',
      'When is each payment due, and what is refundable?'
    ],
    link: { label: 'Open the free wedding planner', url: `${SITE}/free-wedding-planner` },
    reason: 'You are getting this because you asked for the free checklist sample, ticked the box for three short planning emails, and confirmed your address.'
  },
  {
    kind: 'tip2', subject: 'Build the guest list before you book anything',
    heading: 'Your guest count sets the venue and the budget',
    paragraphs: [
      'Most budgets are really a cost per guest, so a rough list early saves hard choices later.',
      'Write everyone down first, then sort them into three groups: must invite, would like to invite, and only if there is room. Count the first group: that number is the smallest room you can book.',
      'Agree with both families early on who adds names and how many, and settle plus-ones and children once, in writing, so the list does not grow after the invitations go out.'
    ],
    link: { label: 'Use the free guest list template', url: `${SITE}/wedding-guest-list-template` },
    reason: 'You are getting this because you asked for the free checklist sample, ticked the box for three short planning emails, and confirmed your address.'
  },
  {
    kind: 'offer1', subject: 'The full checklist: every task dated from your wedding date',
    heading: 'The full Wedding Checklist PDF, $9',
    paragraphs: [
      'The sample has 3 of the 13 pages. The full checklist opens as a dated plan: about 100 written tasks, each dated from your wedding date, from 12+ months out through wedding week, with final payments.',
      'It also comes as the 13-page printable PDF and an editable spreadsheet for adding your own tasks; each row has fields for owner, dependency, priority and status, so tasks are assigned instead of assumed.',
      'This is the last email in this short series. The free planner stays free either way.'
    ],
    cta: { label: 'See the full checklist, $9', url: `${SITE}/products/checklist-pdf` },
    reason: 'You are getting this because you asked for the free checklist sample, ticked the box for three short planning emails, and confirmed your address.'
  }
];
/** Kinds of the series before 21 Nov 2026 (one product per email). Anyone who got one of them is finished: never re-mailed a new series. */
export const OLD_SERIES_KINDS = ['seq1', 'seq2', 'seq3', 'seq4'];
const SERIES_KINDS = new Set([...SEQUENCE.map((s) => s.kind), ...OLD_SERIES_KINDS]);

// The one email a free-planner sign-up gets. Facts and the price are the same as seq1 above.
export const WELCOME: Step = {
  kind: 'welcome', subject: 'Your free wedding planner is ready when you are',
  heading: 'Thanks for opening the free wedding planner.',
  paragraphs: [
    'Your plan is saved in the browser you used, not on our servers. Open the planner at weddingplannerfree.com on that same phone or computer to pick up where you left off.',
    'If you would like every task, the Wedding Checklist PDF is $9: about 100 tasks dated from your wedding date, with final payments, ready to print, plus a 13-page printable PDF and an editable spreadsheet.'
  ],
  link: { label: 'Open the free wedding planner', url: `${SITE}/free-wedding-planner` },
  cta: { label: 'Get the Wedding Checklist PDF, $9', url: `${SITE}/products/checklist-pdf` },
  reason: 'You are getting this because you opened the free wedding planner and agreed to emails from Dream Wedding.'
};

export const REVIEW_ASK: Step = {
  kind: 'review_ask', subject: 'A quick question about your wedding planning files',
  heading: 'How is the planning going?',
  paragraphs: [
    'If the files you bought helped, would you reply with a sentence or two about how? We would only ever show it with your first name, and only if you say yes in your reply.',
    'If you would rather not, just ignore this. It is the only time we will ask.'
  ]
};

// After the wedding (Phase 7): only to a buyer who asked for it on the order page (lib/closeout-reminder.ts),
// and only while CLOSEOUT_EMAIL_ENABLED is 'true'. The kit button appears only once the kit is on sale.
export function closeoutStep(): Step {
  const kit = bookKitById('closeout-kit');
  return {
    kind: CLOSEOUT_KIND, subject: 'Your after-the-wedding checklist',
    heading: 'Congratulations. Here is what is left to close out.',
    paragraphs: [
      'You asked us for this on your order page. Here are the jobs most couples do in the first few weeks after the wedding, in the order that usually works.',
      'None of it is urgent today. One small thing a day is plenty.'
    ],
    list: [
      'Return rentals and attire, and note each deposit due back',
      'Back up every photo and video in two places this week',
      'Check each final bill against the contract before you pay it',
      'Order certified copies of the marriage certificate',
      'Write thank-you notes, ten a night at most',
      'If one of you is changing a name, start with the documents and the order on our free guide'
    ],
    link: { label: 'How to change your name after marriage (free guide)', url: `${SITE}/name-change-after-marriage` },
    cta: kit && kitOnSale(kit) ? { label: `Get the printable Closeout Kit, $${kit.price}`, url: `${SITE}${kit.route}` } : undefined,
    reason: 'You are getting this one email because you asked for it on your Dream Wedding order page.'
  };
}

export async function emailHash(email: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret: string, value: string, purpose: 'unsubscribe' | 'confirm' = 'unsubscribe'): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${purpose}:${value}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** The unsubscribe link carries a hash of the address and a signature, never the address itself. */
export async function unsubscribeUrl(secret: string, hash: string): Promise<string> {
  return `${SITE}/api/unsubscribe?id=${hash}&t=${await hmac(secret, hash)}`;
}

export async function verifyUnsubscribe(secret: string, hash: string, token: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(hash) || !/^[0-9a-f]{32}$/.test(token)) return false;
  return (await hmac(secret, hash)) === token;
}

/** The sample's download link: it confirms the address (double opt-in), then sends her to the PDF. Hash and signature only, never the address. */
export async function confirmUrl(secret: string, hash: string): Promise<string> {
  return `${SITE}/api/sample/confirm?id=${hash}&t=${await hmac(secret, hash, 'confirm')}`;
}

export async function verifyConfirm(secret: string, hash: string, token: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(hash) || !/^[0-9a-f]{32}$/.test(token)) return false;
  return (await hmac(secret, hash, 'confirm')) === token;
}

/** Records the confirmation. Idempotent: the first click's time is kept. */
export async function confirmAddress(db: NurtureDB, hash: string) {
  await ensureTables(db);
  await db.prepare('INSERT OR IGNORE INTO email_confirmations (email_hash) VALUES (?)').bind(hash).run();
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** One marketing email, html + text, with the unsubscribe link and the mailing address in both. */
export function renderEmail(step: Step, unsubscribe: string) {
  const footer = step.reason ?? `You are getting this because you asked for a free sample or bought from Dream Wedding.`;
  const [first, ...rest] = step.paragraphs;
  const para = (p: string) => `<p>${esc(p)}</p>`;
  // A list sits after the opening paragraph; the link after the whole body.
  const listHtml = step.list ? `<ol style="padding-left:22px">${step.list.map((q) => `<li style="margin:0 0 8px">${esc(q)}</li>`).join('')}</ol>` : '';
  const listText = step.list ? `\n\n${step.list.map((q, i) => `${i + 1}. ${q}`).join('\n')}` : '';
  const linkHtml = step.link ? `<p><a href="${esc(step.link.url)}" style="color:#2747D9;font-weight:700">${esc(step.link.label)} &rsaquo;</a></p>` : '';
  const linkText = step.link ? `\n\n${step.link.label}: ${step.link.url}` : '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#1B1F3B;line-height:1.55"><h1 style="font-size:22px">${esc(step.heading)}</h1>${para(first)}${listHtml}${rest.map(para).join('')}${linkHtml}${step.cta ? `<p><a href="${esc(step.cta.url)}" style="display:inline-block;background:#2747D9;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700">${esc(step.cta.label)}</a></p>` : ''}<hr style="border:none;border-top:1px solid #ddd;margin:28px 0 12px"><p style="font-size:12px;color:#777">${esc(footer)} <a href="${esc(unsubscribe)}">Unsubscribe</a> (one click).<br>Dream Wedding Builder, ${esc(MAILING_ADDRESS)}</p></div>`;
  const text = `${step.heading}\n\n${first}${listText}${rest.length ? `\n\n${rest.join('\n\n')}` : ''}${linkText}${step.cta ? `\n\n${step.cta.label}: ${step.cta.url}` : ''}\n\n--\n${footer}\nUnsubscribe (one click): ${unsubscribe}\nDream Wedding Builder, ${MAILING_ADDRESS}\n`;
  return { html, text };
}

type Row = Record<string, unknown>;
export type NurtureDB = {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; all(): Promise<{ results?: Row[] }>; first(): Promise<Row | null> }; run(): Promise<unknown> };
};
export type NurtureEnv = ResendGuardEnv & { DB?: NurtureDB; RESEND_API_KEY?: string; DOWNLOAD_SIGNING_SECRET?: string; MARKETING_FROM_EMAIL?: string; CLOSEOUT_EMAIL_ENABLED?: string };

export async function ensureTables(db: NurtureDB) {
  for (const ddl of NURTURE_DDL) await db.prepare(ddl).run();
}

/** Which sequence step, if any, is due for this address now. Pure. */
export function dueStep(sentKinds: Set<string>, lastSentAt: number | null, now: number): Step | null {
  if (OLD_SERIES_KINDS.some((k) => sentKinds.has(k))) return null; // finished the old series: never a second one
  const next = SEQUENCE.find((s) => !sentKinds.has(s.kind));
  if (!next) return null;
  if (next.kind !== 'seq0' && lastSentAt != null && now - lastSentAt < DAYS_BETWEEN * DAY) return null;
  return next;
}

const sqlTime = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const parseSql = (v: unknown) => Date.parse(`${String(v).replace(' ', 'T')}Z`);

// Rule 0 (7 Nov 2026): a refused send is a named stop with Resend's own words, never a quiet
// FAILED. Each run records itself in nurture_runs; /api/health/email answers 503 on a stop and
// .github/workflows/email-health.yml goes red on it, so someone sees it.
let lastSendFailure: string | null = null;
export const sendFailureStop = (n: number) => `NAMED STOP [RESEND_SEND_FAILED] ${n} email(s) not sent (${lastSendFailure ?? 'unknown error'}); check RESEND_API_KEY and MARKETING_FROM_EMAIL on the dream-wedding-builder Worker`;
export const NURTURE_RUNS_DDL = `CREATE TABLE IF NOT EXISTS nurture_runs (ran_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, sent INTEGER NOT NULL, failed INTEGER NOT NULL, stop TEXT)`;
export async function recordRun(db: NurtureDB, sent: number, failed: number, stop: string | null) {
  await db.prepare(NURTURE_RUNS_DDL).run();
  await db.prepare('INSERT INTO nurture_runs (sent, failed, stop) VALUES (?, ?, ?)').bind(sent, failed, stop).run();
}

/** Sends one email and records it. A row already present means it was sent: nothing is sent twice. */
async function sendOnce(env: NurtureEnv, email: string, hash: string, step: Step, fetchImpl: typeof fetch): Promise<'SENT' | 'ALREADY' | 'FAILED' | 'CEILING'> {
  const db = env.DB!;
  // One statement claims the step AND checks the daily ceiling, so two requests cannot both pass it.
  const claim = await db.prepare(
    `INSERT OR IGNORE INTO email_sends (email_hash, kind) SELECT ?, ?
     WHERE (SELECT COUNT(*) FROM email_sends WHERE sent_at > datetime('now', '-1 day')) < ?`
  ).bind(hash, step.kind, NURTURE_DAILY_SEND_CEILING).run() as { meta?: { changes?: number } };
  if (claim?.meta?.changes === 0) {
    const already = await db.prepare('SELECT 1 FROM email_sends WHERE email_hash = ? AND kind = ?').bind(hash, step.kind).first();
    if (already) return 'ALREADY';
    console.error(JSON.stringify({ event: 'NURTURE_DAILY_CEILING', ceiling: NURTURE_DAILY_SEND_CEILING }));
    return 'CEILING';
  }
  const unsubscribe = await unsubscribeUrl(env.DOWNLOAD_SIGNING_SECRET!, hash);
  // The sample's download button is the double opt-in link for this address.
  const sendStep = step.kind === 'seq0' && step.cta ? { ...step, cta: { ...step.cta, url: await confirmUrl(env.DOWNLOAD_SIGNING_SECRET!, hash) } } : step;
  const { html, text } = renderEmail(sendStep, unsubscribe);
  let res: Response;
  try {
    res = await resendFetch(env, {
    method: 'POST',
    // Resend keeps an idempotency key for 24 hours: a retry after a timeout that did deliver is not sent twice.
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${hash}:${step.kind}` },
    body: JSON.stringify({
      from: env.MARKETING_FROM_EMAIL || MARKETING_FROM, to: [email], reply_to: REPLY_TO, subject: step.subject, html, text,
      headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    })
    }, fetchImpl);
  } catch (e) {
    // Network error or timeout: release the claim so the next run retries (never lost), and say so.
    lastSendFailure = `Resend unreachable: ${String(e).slice(0, 160)}`;
    await db.prepare('DELETE FROM email_sends WHERE email_hash = ? AND kind = ?').bind(hash, step.kind).run();
    console.error(JSON.stringify({ event: 'NURTURE_SEND_FAILED', kind: step.kind, status: null, message: lastSendFailure }));
    return 'FAILED';
  }
  const body = await res.json().catch(() => ({})) as { id?: string; message?: string };
  if (!res.ok) {
    lastSendFailure = `Resend HTTP ${res.status}${body?.message ? `: ${String(body.message).slice(0, 160)}` : ''}`;
    // Release the claim so the next run retries this step.
    await db.prepare('DELETE FROM email_sends WHERE email_hash = ? AND kind = ?').bind(hash, step.kind).run();
    console.error(JSON.stringify({ event: 'NURTURE_SEND_FAILED', kind: step.kind, status: res.status, message: body?.message ?? null }));
    return 'FAILED';
  }
  await db.prepare('UPDATE email_sends SET provider_message_id = ? WHERE email_hash = ? AND kind = ?').bind(body.id ?? null, hash, step.kind).run();
  return 'SENT';
}

/** NAMED STOP when sending cannot work; null when it can. */
export function nurtureStop(env: NurtureEnv): string | null {
  if (!env.DB) return 'NAMED STOP [NO_DB] the D1 binding is missing';
  if (!env.RESEND_API_KEY) return 'NAMED STOP [NO_RESEND_KEY] RESEND_API_KEY is not set on the Worker';
  if (!env.DOWNLOAD_SIGNING_SECRET) return 'NAMED STOP [NO_SIGNING_SECRET] DOWNLOAD_SIGNING_SECRET is not set, so no unsubscribe link can be signed';
  return null;
}

/** Sends the sample right after sign-up (step 0). */
export async function sendSample(env: NurtureEnv, email: string, fetchImpl: typeof fetch = fetch) {
  const stop = nurtureStop(env);
  if (stop) return { status: 'STOPPED' as const, stop };
  await ensureTables(env.DB!);
  const hash = await emailHash(email);
  const opted = await env.DB!.prepare('SELECT 1 FROM email_optouts WHERE email_hash = ?').bind(hash).first();
  if (opted) return { status: 'OPTED_OUT' as const };
  return { status: await sendOnce(env, email, hash, SEQUENCE[0], fetchImpl) };
}

/** The one welcome for a free-planner sign-up, if it is due now. Pure. Never a sequence step. */
export function dueWelcome(source: string, sentKinds: Set<string>, lastSentAt: number | null, createdAt: number, now: number): Step | null {
  if (!source.startsWith(PLANNER_SOURCE) || sentKinds.has(WELCOME.kind)) return null;
  if (!(now - createdAt <= WELCOME_WINDOW_HOURS * 3_600_000)) return null; // also refuses an unreadable date
  if (lastSentAt != null && now - lastSentAt < DAYS_BETWEEN * DAY) return null; // one email per 3 days
  return WELCOME;
}

/** The hourly run: due sequence steps and planner welcomes, then due review asks. */
export async function runNurture(env: NurtureEnv, now = Date.now(), fetchImpl: typeof fetch = fetch) {
  const stop = nurtureStop(env);
  if (stop) { console.error(JSON.stringify({ event: 'NURTURE_STOPPED', stop })); if (env.DB) await recordRun(env.DB, 0, 0, stop); return { stop, sent: 0, review_asks: 0, closeouts: 0, ceiling: false, failed: 0 }; }
  const db = env.DB!;
  await ensureTables(db);
  // Marketing email goes only to addresses whose owner ticked the box (or signed up when
  // the box was compulsory). An email given just to print a plan is never written to.
  await ensureSignupTable(db as never);
  const optouts = new Set(((await db.prepare('SELECT email_hash FROM email_optouts').bind().all()).results ?? []).map((r) => String(r.email_hash)));
  const sends = (await db.prepare('SELECT email_hash, kind, sent_at FROM email_sends').bind().all()).results ?? [];
  const byHash = new Map<string, { kinds: Set<string>; last: number | null }>();
  for (const s of sends) {
    const h = String(s.email_hash); const at = parseSql(s.sent_at);
    const e = byHash.get(h) ?? { kinds: new Set<string>(), last: null };
    e.kinds.add(String(s.kind));
    if (SERIES_KINDS.has(String(s.kind)) || s.kind === 'review_ask' || s.kind === WELCOME.kind || s.kind === CLOSEOUT_KIND) e.last = Math.max(e.last ?? 0, at);
    byHash.set(h, e);
  }
  const buyers = new Set<string>();
  for (const r of (await db.prepare("SELECT DISTINCT lower(customer_email) AS email FROM orders WHERE status = 'PAID'").bind().all()).results ?? []) buyers.add(await emailHash(String(r.email)));

  let sent = 0; let failed = 0;
  // The series is for people who asked for the sample: signed up from the sample form, or
  // already signed up elsewhere and then got the sample (step 0 recorded). A planner sign-up
  // outside the series gets the one welcome instead, which never starts the series.
  // Every sample request (ticked or not) is read, so a sample the sender failed to deliver is
  // retried; the series and the planner welcome go only to rows that pass MARKETING_OK_SQL.
  const signups = (await db.prepare(`SELECT email, source, created_at, ${MARKETING_OK_SQL} AS marketing_ok FROM builder_signups WHERE unsubscribed_at IS NULL AND (${MARKETING_OK_SQL} OR source = ?) ORDER BY created_at`).bind(SAMPLE_SOURCE).all()).results ?? [];
  const confirmed = new Set(((await db.prepare('SELECT email_hash FROM email_confirmations').bind().all()).results ?? []).map((r) => String(r.email_hash)));
  for (const r of signups) {
    if (sent >= MAX_PER_RUN) break;
    const email = String(r.email); const hash = await emailHash(email);
    if (optouts.has(hash) || buyers.has(hash)) continue; // stop on unsubscribe or purchase
    const e = byHash.get(hash) ?? { kinds: new Set<string>(), last: null };
    const inSeries = r.source === SAMPLE_SOURCE || e.kinds.has('seq0');
    const marketing = Number(r.marketing_ok) === 1;
    let step: Step | null;
    if (inSeries) {
      step = dueStep(e.kinds, e.last, now);
      // Past the sample itself: only a ticked AND confirmed address (double opt-in).
      if (step && step.kind !== 'seq0' && !(marketing && confirmed.has(hash))) step = null;
    } else step = marketing ? dueWelcome(String(r.source ?? ''), e.kinds, e.last, parseSql(r.created_at), now) : null;
    if (!step) continue;
    const outcome = await sendOnce(env, email, hash, step, fetchImpl);
    if (outcome === 'CEILING') return finish(sent, 0, 0, true);
    if (outcome === 'SENT') { sent++; e.kinds.add(step.kind); e.last = now; byHash.set(hash, e); }
    else if (outcome === 'FAILED') failed++;
  }

  let reviewAsks = 0;
  const orders = (await db.prepare("SELECT lower(customer_email) AS email, MIN(created_at) AS first_paid FROM orders WHERE status = 'PAID' AND created_at >= ? AND created_at <= ? GROUP BY lower(customer_email)").bind(REVIEW_ASK_SINCE, sqlTime(now - REVIEW_ASK_AFTER_DAYS * DAY)).all()).results ?? [];
  for (const o of orders) {
    if (sent + reviewAsks >= MAX_PER_RUN) break;
    const email = String(o.email); const hash = await emailHash(email);
    const e = byHash.get(hash);
    if (optouts.has(hash) || e?.kinds.has('review_ask')) continue;
    if (e?.last != null && now - e.last < DAYS_BETWEEN * DAY) continue; // one email per 3 days, review ask included
    const outcome = await sendOnce(env, email, hash, REVIEW_ASK, fetchImpl);
    if (outcome === 'CEILING') return finish(sent, reviewAsks, 0, true);
    if (outcome === 'SENT') { reviewAsks++; const r = byHash.get(hash) ?? { kinds: new Set<string>(), last: null }; r.kinds.add('review_ask'); r.last = now; byHash.set(hash, r); }
    else if (outcome === 'FAILED') failed++;
  }

  // After-the-wedding closeout (switched off unless CLOSEOUT_EMAIL_ENABLED is 'true'): only rows a buyer
  // asked for, only while the address still has a live entitlement on a paid order, once per address, inside the 3-day spacing.
  let closeouts = 0;
  if (closeoutEnabled(env)) {
    await ensureCloseoutTable(db as never);
    const step = closeoutStep();
    // A refund leaves orders.status alone: it revokes the entitlement and marks payment_status
    // 'refunded'. So the closeout goes only to an address with a live entitlement on a paid order.
    const liveBuyers = new Set<string>();
    for (const b of (await db.prepare("SELECT DISTINCT lower(e.customer_email) AS email FROM entitlements e JOIN orders o ON o.id = e.order_id WHERE e.status = 'ACTIVE' AND o.payment_status = 'paid'").bind().all()).results ?? []) liveBuyers.add(await emailHash(String(b.email)));
    const rows = (await db.prepare('SELECT email, email_hash, wedding_date FROM closeout_reminders WHERE wedding_date >= ? ORDER BY wedding_date').bind(new Date(now - CLOSEOUT_WINDOW_DAYS * DAY).toISOString().slice(0, 10)).all()).results ?? [];
    for (const r of rows) {
      if (sent + reviewAsks + closeouts >= MAX_PER_RUN) break;
      const email = String(r.email); const hash = await emailHash(email);
      if (hash !== String(r.email_hash) || !liveBuyers.has(hash) || optouts.has(hash)) continue;
      if (!closeoutDue(String(r.wedding_date), now)) continue;
      const e = byHash.get(hash);
      if (e?.kinds.has(CLOSEOUT_KIND)) continue;
      if (e?.last != null && now - e.last < DAYS_BETWEEN * DAY) continue; // the next run sends it once the 3 days pass
      const outcome = await sendOnce(env, email, hash, step, fetchImpl);
      if (outcome === 'CEILING') return finish(sent, reviewAsks, closeouts, true);
      if (outcome === 'SENT') closeouts++;
      else if (outcome === 'FAILED') failed++;
    }
  }
  return finish(sent, reviewAsks, closeouts, false);

  // One exit: a run where any due email was refused is a named stop, recorded for the health check.
  async function finish(s: number, r: number, c: number, ceiling: boolean) {
    const runStop = failed ? sendFailureStop(failed) : null;
    if (runStop) console.error(JSON.stringify({ event: 'NURTURE_STOPPED', stop: runStop }));
    await recordRun(db, s + r + c, failed, runStop);
    return { stop: runStop, sent: s, review_asks: r, closeouts: c, ceiling, failed };
  }
}

/** Unsubscribe: record the opt-out by hash and mark any matching sign-up. */
export async function optOut(db: NurtureDB, hash: string) {
  await ensureTables(db);
  await db.prepare('INSERT OR IGNORE INTO email_optouts (email_hash) VALUES (?)').bind(hash).run();
}

/**
 * Sign-up counts, shown by /api/health/email to the signed-in owner only: every address that asked for the
 * sample or opened the planner with an email, the ones who ticked marketing, and the ones who
 * also confirmed (the only addresses the series may reach). Unsubscribed addresses are not counted.
 */
export async function signupCounts(db: NurtureDB) {
  await ensureTables(db);
  await ensureSignupTable(db as never);
  const row = await db.prepare(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN ${MARKETING_OK_SQL} THEN 1 ELSE 0 END) AS marketing,
       SUM(CASE WHEN source = ? THEN 1 ELSE 0 END) AS sample
     FROM builder_signups WHERE unsubscribed_at IS NULL`
  ).bind(SAMPLE_SOURCE).first();
  const confirmed = await db.prepare('SELECT COUNT(*) AS n FROM email_confirmations c WHERE NOT EXISTS (SELECT 1 FROM email_optouts o WHERE o.email_hash = c.email_hash)').bind().first();
  return { total: Number(row?.total ?? 0), marketing: Number(row?.marketing ?? 0), sample: Number(row?.sample ?? 0), confirmed: Number(confirmed?.n ?? 0) };
}
