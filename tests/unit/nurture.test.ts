import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { NO_MARKETING_TEXT, storeBuilderSignup } from '@/lib/builder-signup';
import { MAILING_ADDRESS, REVIEW_ASK_SINCE, SEQUENCE, WELCOME, confirmAddress, confirmUrl, emailHash, optOut, renderEmail, runNurture, sendSample, signupCounts, unsubscribeUrl, verifyConfirm, verifyUnsubscribe, type NurtureDB } from '@/lib/nurture';

// A D1-shaped wrapper over an in-memory SQLite, so the real SQL in lib/nurture.ts runs.
function fakeD1(): NurtureDB & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`CREATE TABLE orders (id TEXT, customer_email TEXT, status TEXT, amount_total INTEGER, created_at TEXT)`);
  const stmt = (sql: string, args: unknown[] = []) => ({
    async run() { const r = raw.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
    async all() { return { results: raw.prepare(sql).all(...(args as never[])) as Record<string, unknown>[] }; },
    async first() { return (raw.prepare(sql).get(...(args as never[])) as Record<string, unknown>) ?? null; }
  });
  return { raw, prepare: (sql: string) => ({ ...stmt(sql), bind: (...v: unknown[]) => stmt(sql, v) }) } as never;
}

const DAY = 86_400_000;
function resend() {
  const sent: Array<{ to: string; from: string; subject: string; text: string; headers: Record<string, string> }> = [];
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    const b = JSON.parse(init.body); sent.push({ to: b.to[0], from: b.from, subject: b.subject, text: b.text, headers: b.headers });
    return new Response(JSON.stringify({ id: `m${sent.length}` }), { status: 200 });
  }) as unknown as typeof fetch;
  return { sent, fetchImpl };
}
const envFor = (DB: NurtureDB) => ({ DB, RESEND_API_KEY: 'k', DOWNLOAD_SIGNING_SECRET: 's' });
const signup = (db: ReturnType<typeof fakeD1>, email: string, created: string) =>
  db.raw.prepare(`INSERT INTO builder_signups (email, consent_text, source, created_at) VALUES (?, 'c', 'sample:checklist', ?)`).run(email, created);

describe('free sample -> email -> paid', () => {
  it('sends marketing mail from the verified mail.weddingplannerfree.com sender; MARKETING_FROM_EMAIL overrides it', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend();
    await sendSample(envFor(db), 'a@example.com', fetchImpl);
    expect(sent[0].from).toBe('Dream Wedding Builder <hello@mail.weddingplannerfree.com>');
    await sendSample({ ...envFor(db), MARKETING_FROM_EMAIL: 'X <x@mail.weddingplannerfree.com>' }, 'b@example.com', fetchImpl);
    expect(sent[1].from).toBe('X <x@mail.weddingplannerfree.com>');
  });

  it('sends the sample once, then (ticked and confirmed) one email per 3 days: help, help, one sale, then stops', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    const t0 = Date.parse('2026-11-02T12:00:00Z');
    await sendSample(env, 'a@example.com', fetchImpl); // creates tables
    await sendSample(env, 'a@example.com', fetchImpl); // double submit
    signup(db, 'a@example.com', '2026-11-02 12:00:00');
    await confirmAddress(db, await emailHash('a@example.com'));
    expect(sent.map((s) => s.subject)).toEqual([SEQUENCE[0].subject]);
    expect((await runNurture(env, t0 + DAY, fetchImpl)).sent).toBe(0); // too soon after the sample
    for (let d = 1; d <= 30; d++) await runNurture(env, Date.now() + d * DAY, fetchImpl);
    expect(sent.map((s) => s.subject)).toEqual(SEQUENCE.map((s) => s.subject));
    // Help first, sell once: only the last email names a price.
    expect(sent.map((m) => /\$\d/.test(m.text.split('\n--\n')[0]))).toEqual([false, false, false, true]);
  });

  it('stops on purchase and on unsubscribe', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    await sendSample(env, 'buyer@example.com', fetchImpl); signup(db, 'buyer@example.com', '2026-10-01 00:00:00');
    await sendSample(env, 'gone@example.com', fetchImpl); signup(db, 'gone@example.com', '2026-10-01 00:00:00');
    db.raw.prepare(`INSERT INTO orders VALUES ('o1', 'BUYER@example.com', 'PAID', 900, '2026-10-01 00:00:00')`).run();
    await optOut(db, await emailHash('gone@example.com'));
    sent.length = 0;
    await runNurture(env, Date.now() + 10 * DAY, fetchImpl);
    expect(sent).toEqual([]);
    expect(await sendSample(env, 'gone@example.com', fetchImpl)).toEqual({ status: 'OPTED_OUT' });
  });

  it('asks a buyer for a review exactly once, only for orders after the ask existed', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    db.raw.prepare(`INSERT INTO orders VALUES ('old', 'old@example.com', 'PAID', 900, '2026-07-11 00:00:00')`).run();
    db.raw.prepare(`INSERT INTO orders VALUES ('new', 'new@example.com', 'PAID', 900, ?)`).run(REVIEW_ASK_SINCE.replace('00:00:00', '09:00:00'));
    const later = Date.parse('2026-11-20T00:00:00Z');
    await runNurture(env, later, fetchImpl); await runNurture(env, later + 10 * DAY, fetchImpl);
    expect(sent.map((s) => s.to)).toEqual(['new@example.com']);
  });

  it('every email carries a working one-click unsubscribe and the mailing address', async () => {
    const hash = await emailHash('a@example.com');
    const url = await unsubscribeUrl('s', hash);
    expect(url).not.toContain('example.com');
    const u = new URL(url);
    expect(await verifyUnsubscribe('s', u.searchParams.get('id')!, u.searchParams.get('t')!)).toBe(true);
    expect(await verifyUnsubscribe('s', u.searchParams.get('id')!, '0'.repeat(32))).toBe(false);
    for (const step of SEQUENCE) {
      const { html, text } = renderEmail(step, url);
      for (const body of [html, text]) { expect(body).toContain(MAILING_ADDRESS); expect(body).toContain(url.replace(/&/g, body === html ? '&amp;' : '&')); }
    }
  });

  it('an email given without the marketing tick gets no marketing email at all; a ticked one and a pre-change one do', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    const now = Date.parse('2026-11-10T12:00:00Z');
    await optOut(db, await emailHash('nobody@example.com')); // creates tables
    // Stored through the real writer, exactly as the sign-up route does.
    await storeBuilderSignup(db as never, { email: 'unticked@example.com', source: 'free-wedding-planner', host: 'h', marketing: false });
    await storeBuilderSignup(db as never, { email: 'ticked@example.com', source: 'free-wedding-planner', host: 'h', marketing: true });
    await storeBuilderSignup(db as never, { email: 'unticked-sample@example.com', source: 'sample:checklist', host: 'h', marketing: false });
    // A row from before the change: the column is NULL, and its compulsory tick still counts.
    db.raw.prepare(`INSERT INTO builder_signups (email, consent_text, source) VALUES ('legacy@example.com', 'c', 'free-wedding-planner')`).run();
    db.raw.prepare(`UPDATE builder_signups SET created_at = '2026-11-10 11:30:00'`).run();
    expect((db.raw.prepare(`SELECT marketing_consent AS m FROM builder_signups WHERE email = 'legacy@example.com'`).get() as { m: unknown }).m).toBeNull();

    for (let day = 0; day < 20; day++) await runNurture(env, now + day * DAY, fetchImpl);
    const to = new Set(sent.map((s) => s.to));
    expect(to.has('unticked@example.com')).toBe(false);
    // An unticked sample request gets the sample it asked for, and nothing after it.
    const sampleKinds = (db.raw.prepare('SELECT kind FROM email_sends WHERE email_hash = ?').all(await emailHash('unticked-sample@example.com')) as Array<{ kind: string }>).map((r) => r.kind);
    expect(sampleKinds).toEqual(['seq0']);
    expect(to.has('ticked@example.com')).toBe(true);
    expect(to.has('legacy@example.com')).toBe(true);

    // Ticking later turns marketing on; coming back without the tick never turns it off.
    await storeBuilderSignup(db as never, { email: 'unticked@example.com', source: 'free-wedding-planner', host: 'h', marketing: true });
    await storeBuilderSignup(db as never, { email: 'ticked@example.com', source: 'free-wedding-planner', host: 'h', marketing: false });
    const flag = (email: string) => (db.raw.prepare('SELECT marketing_consent AS m FROM builder_signups WHERE email = ?').get(email) as { m: unknown }).m;
    expect(flag('unticked@example.com')).toBe(1);
    expect(flag('ticked@example.com')).toBe(1);
  });

  it('a database from before the change gets the column added, without touching its rows', async () => {
    const db = fakeD1();
    db.raw.exec(`CREATE TABLE builder_signups (email TEXT PRIMARY KEY, consent_text TEXT NOT NULL, source TEXT, host TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, unsubscribed_at TEXT)`);
    db.raw.prepare(`INSERT INTO builder_signups (email, consent_text, source) VALUES ('old@example.com', 'old wording', 'free-wedding-planner')`).run();
    await storeBuilderSignup(db as never, { email: 'new@example.com', source: 'free-wedding-planner', host: 'h', marketing: false });
    const rows = db.raw.prepare('SELECT email, consent_text, marketing_consent AS m FROM builder_signups ORDER BY email').all() as Array<{ email: string; consent_text: string; m: unknown }>;
    expect(rows).toEqual([{ email: 'new@example.com', consent_text: NO_MARKETING_TEXT, m: 0 }, { email: 'old@example.com', consent_text: 'old wording', m: null }]);
  });

  it('a free-planner sign-up gets exactly one welcome and never a product series', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    const now = Date.parse('2026-11-10T12:00:00Z');
    await optOut(db, await emailHash('gone@example.com')); // creates tables
    const planner = (email: string, created: string, source = 'free-wedding-planner') =>
      db.raw.prepare(`INSERT INTO builder_signups (email, consent_text, source, created_at) VALUES (?, 'c', ?, ?)`).run(email, source, created);
    planner('new@example.com', '2026-11-10 11:30:00');
    planner('tool@example.com', '2026-11-09 13:00:00', 'free-wedding-planner:weddingseatingchartmaker.com');
    planner('old@example.com', '2026-11-06 09:00:00'); // signed up before the 48-hour window
    planner('gone@example.com', '2026-11-10 11:00:00'); // opted out
    planner('buyer@example.com', '2026-11-10 11:00:00');
    db.raw.prepare(`INSERT INTO orders VALUES ('o1', 'buyer@example.com', 'PAID', 900, '2026-11-10 11:10:00')`).run();
    planner('sampled@example.com', '2026-11-10 11:00:00'); // asked for the sample too: the series owns them
    await sendSample(env, 'sampled@example.com', fetchImpl); sent.length = 0;
    await confirmAddress(db, await emailHash('sampled@example.com'));

    const first = await runNurture(env, now, fetchImpl);
    expect(first.sent).toBe(2); // the welcome is counted in the run's result
    expect(sent.map((s) => s.to).sort()).toEqual(['new@example.com', 'tool@example.com']);
    for (const mail of sent) {
      expect(mail.text).toContain('https://weddingplannerfree.com/free-wedding-planner');
      expect(mail.text).toContain(MAILING_ADDRESS);
      expect(mail.headers['List-Unsubscribe']).toMatch(/^<https:\/\/weddingplannerfree\.com\/api\/unsubscribe\?id=[0-9a-f]{64}&t=[0-9a-f]{32}>$/);
      expect(mail.text).toContain(mail.headers['List-Unsubscribe'].slice(1, -1));
    }
    // Hourly re-runs and a month of later runs: no second welcome, and no seq step, ever.
    await runNurture(env, now + 3_600_000, fetchImpl);
    // sendSample stamps its send with the real clock (CURRENT_TIMESTAMP), so the runs must reach 30 days past today, not
    // past the test's fixed date (5 Dec 2026: offer1 stopped arriving once the real date passed 10 Nov + 30 days - 3).
    const span = Math.max(30, Math.ceil((Date.now() - now) / DAY) + 30);
    for (let d = 1; d <= span; d++) await runNurture(env, now + d * DAY, fetchImpl);
    const kinds = async (email: string) => (db.raw.prepare('SELECT kind FROM email_sends WHERE email_hash = ? ORDER BY kind').all(await emailHash(email)) as Array<{ kind: string }>).map((r) => r.kind);
    expect(await kinds('new@example.com')).toEqual(['welcome']);
    expect(await kinds('tool@example.com')).toEqual(['welcome']);
    for (const email of ['old@example.com', 'gone@example.com', 'buyer@example.com']) expect((await kinds(email)).filter((k) => k !== 'review_ask')).toEqual([]);
    expect(await kinds('sampled@example.com')).toEqual(SEQUENCE.map((s) => s.kind).sort()); // the series, without a welcome on top
  });

  it('refuses with a named stop instead of sending nothing silently', async () => {
    const run = await runNurture({ DB: fakeD1() }, Date.now(), resend().fetchImpl);
    expect(run.stop).toMatch(/^NAMED STOP \[NO_RESEND_KEY\]/);
  });

  it('double opt-in: a ticked address gets nothing past the sample until it clicks the signed download link', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    await storeBuilderSignup(db as never, { email: 't@example.com', source: 'sample:checklist', host: 'h', marketing: true });
    await sendSample(env, 't@example.com', fetchImpl);
    const hash = await emailHash('t@example.com');
    // The sample's download button is the confirm link: hash and signature only, never the address.
    const link = sent[0].text.match(/https:\/\/weddingplannerfree\.com\/api\/sample\/confirm\?id=[0-9a-f]{64}&t=[0-9a-f]{32}/)?.[0];
    expect(link).toBe(await confirmUrl('s', hash));
    for (let d = 1; d <= 15; d++) await runNurture(env, Date.now() + d * DAY, fetchImpl);
    expect(sent.length).toBe(1);
    const u = new URL(link!);
    expect(await verifyConfirm('s', u.searchParams.get('id')!, '0'.repeat(32))).toBe(false); // a forged link confirms nothing
    expect(await verifyConfirm('s', u.searchParams.get('id')!, u.searchParams.get('t')!)).toBe(true);
    expect(await verifyUnsubscribe('s', u.searchParams.get('id')!, u.searchParams.get('t')!)).toBe(false); // a confirm token is not an unsubscribe token
    await confirmAddress(db, hash); await confirmAddress(db, hash); // idempotent
    for (let d = 16; d <= 40; d++) await runNurture(env, Date.now() + d * DAY, fetchImpl);
    expect(sent.map((m) => m.subject)).toEqual(SEQUENCE.map((s) => s.subject));
  });

  it('data loss: an unsubscribe mid-series is honoured before the next send, and never re-mailed', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    await storeBuilderSignup(db as never, { email: 'u@example.com', source: 'sample:checklist', host: 'h', marketing: true });
    await sendSample(env, 'u@example.com', fetchImpl);
    const hash = await emailHash('u@example.com');
    await confirmAddress(db, hash);
    const t0 = Date.now();
    await runNurture(env, t0 + 4 * DAY, fetchImpl);
    expect(sent.length).toBe(2);
    await optOut(db, hash);
    for (let d = 5; d <= 40; d++) await runNurture(env, t0 + d * DAY, fetchImpl);
    expect(sent.length).toBe(2);
    expect(await sendSample(env, 'u@example.com', fetchImpl)).toEqual({ status: 'OPTED_OUT' });
    expect((await signupCounts(db)).confirmed).toBe(0); // an unsubscribed confirmation is not counted
  });

  it('outage: the sender is down at sign-up, the request is kept and sent once by a later run, never twice', async () => {
    const db = fakeD1(); const env = envFor(db);
    const down = (async () => new Response(JSON.stringify({ message: 'service unavailable' }), { status: 503 })) as unknown as typeof fetch;
    await storeBuilderSignup(db as never, { email: 'o@example.com', source: 'sample:checklist', host: 'h', marketing: false });
    expect((await sendSample(env, 'o@example.com', down)).status).toBe('FAILED');
    const failed = await runNurture(env, Date.now(), down);
    expect(failed.stop).toMatch(/^NAMED STOP \[RESEND_SEND_FAILED\]/);
    const { sent, fetchImpl } = resend();
    await runNurture(env, Date.now() + 3_600_000, fetchImpl);
    await runNurture(env, Date.now() + 7_200_000, fetchImpl);
    expect(sent.map((m) => [m.to, m.subject])).toEqual([['o@example.com', SEQUENCE[0].subject]]);
    expect((await signupCounts(db)).sample).toBe(1);
  });

  it('an address that got the old product series is never started on the new one', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend(); const env = envFor(db);
    await storeBuilderSignup(db as never, { email: 'old@example.com', source: 'sample:checklist', host: 'h', marketing: true });
    await sendSample(env, 'old@example.com', fetchImpl);
    const hash = await emailHash('old@example.com');
    await confirmAddress(db, hash);
    db.raw.prepare(`INSERT INTO email_sends (email_hash, kind, sent_at) VALUES (?, 'seq1', '2026-11-01 00:00:00')`).run(hash);
    sent.length = 0;
    for (let d = 1; d <= 30; d++) await runNurture(env, Date.now() + d * DAY, fetchImpl);
    expect(sent).toEqual([]);
  });

  it('outage: a send that throws (network error or timeout) is released and sent exactly once later, with an idempotency key', async () => {
    const db = fakeD1(); const env = envFor(db);
    const throws = (async () => { throw new Error('connect ETIMEDOUT'); }) as unknown as typeof fetch;
    await storeBuilderSignup(db as never, { email: 'net@example.com', source: 'sample:checklist', host: 'h', marketing: false });
    expect((await sendSample(env, 'net@example.com', throws)).status).toBe('FAILED');
    const run = await runNurture(env, Date.now(), throws); // the hourly run survives the throw
    expect(run.stop).toMatch(/Resend unreachable/);
    const keys: string[] = [];
    const ok = (async (_u: string, init: { headers: Record<string, string> }) => { keys.push(init.headers['Idempotency-Key']); return new Response(JSON.stringify({ id: 'm1' }), { status: 200 }); }) as unknown as typeof fetch;
    await runNurture(env, Date.now() + 3_600_000, ok);
    await runNurture(env, Date.now() + 7_200_000, ok);
    expect(keys).toEqual([`${await emailHash('net@example.com')}:seq0`]);
  });

  it('the venue email reads as a numbered list, one question per line', () => {
    const tip = SEQUENCE.find((s) => s.kind === 'tip1')!;
    const { html, text } = renderEmail(tip, 'https://weddingplannerfree.com/api/unsubscribe?id=x&t=y');
    expect((html.match(/<li /g) ?? []).length).toBe(tip.list!.length);
    expect(text).toContain(`\n1. ${tip.list![0]}\n2. ${tip.list![1]}`);
    expect(text.indexOf('Open the free wedding planner')).toBeGreaterThan(text.indexOf(tip.list!.at(-1)!)); // the link after the body
  });
});

// The main site moved to weddingplannerfree.com on 28 Nov 2026. A plan lives in the
// browser on the domain it was made on, so the welcome email names the domain to go
// back to and every link in it points there, never at the old weddingchecklistpdf.com.
describe('welcome email after the domain move', () => {
  it('names weddingplannerfree.com as where the saved plan is, and links only there', () => {
    const { text, html } = renderEmail(WELCOME, 'https://weddingplannerfree.com/api/unsubscribe?x=1');
    expect(text).toContain('Open the planner at weddingplannerfree.com on that same phone or computer');
    for (const body of [text, html]) expect(body).not.toMatch(/weddingchecklistpdf\.com\/(?!api)/);
    expect(WELCOME.link!.url).toBe('https://weddingplannerfree.com/free-wedding-planner');
  });
});
