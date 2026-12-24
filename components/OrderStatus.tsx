'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { products, suite } from '@/lib/products';
import { AppCodeOffer } from './AppCodeOffer';
import { SiteA } from '@/components/SiteLink';

type Status = { status: string; message: string; product_name?: string; email?: string; download_url?: string | null; plan_url?: string | null; handoff_url?: string | null; closeout_token?: string | null; app_code_token?: string | null };
export function OrderStatus({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<Status>({ status: 'CHECKING', message: 'Checking your payment…' });
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    async function check() {
      attempts += 1;
      const response = await fetch(`/api/order-status?session_id=${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({ status: 'ERROR', message: 'We could not check this order just now. Your order email has your links.' }));
      if (cancelled) return;
      setState(payload?.message ? payload : { status: 'ERROR', message: 'We could not check this order just now. Your order email has your links.' });
      if (['PENDING', 'PROCESSING'].includes(payload.status) && attempts < 10) setTimeout(check, 1800);
    }
    check();
    return () => { cancelled = true; };
  }, [sessionId]);

  return <section className="mt-7 rounded-[12px] border border-charcoal/10 bg-white p-6 shadow-soft" aria-live="polite">
    <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Your order</p>
    <h2 className="mt-3 font-serif text-3xl">{state.product_name || 'Getting your purchase ready'}</h2>
    <p className="mt-3 leading-7 text-charcoal/70">{state.message}</p>
    {state.email && <p className="mt-2 text-sm text-midnight-muted">Emailed to: {state.email}</p>}
    {state.plan_url && <div data-testid="order-plan" className="mt-6"><a className="inline-flex min-h-12 items-center rounded-2xl bg-blue px-6 py-4 font-bold text-white" href={state.plan_url}>Open my dated plan ›</a><p className="mt-2 text-sm text-charcoal/65">Every task dated from your wedding day, ready to print.</p></div>}
    {state.handoff_url && <div data-testid="order-handoff" className="mt-6"><a className="inline-flex min-h-12 items-center rounded-2xl bg-blue px-6 py-4 font-bold text-white" href={state.handoff_url}>Build my day-of handoff ›</a><p className="mt-2 text-sm text-charcoal/65">Your run of show, contacts and music lists, shared with one read-only link.</p></div>}
    {state.download_url && <a data-testid="order-download" className={state.plan_url ? 'mt-4 inline-flex min-h-11 items-center font-bold underline underline-offset-4' : 'mt-6 inline-flex rounded-full bg-charcoal px-6 py-4 font-bold text-linen transition hover:-translate-y-0.5'} href={state.download_url}>Download {state.product_name}{state.plan_url ? ' files ↓' : ''}</a>}
    {state.app_code_token && <AppCodeOffer token={state.app_code_token} />}
    {state.closeout_token && <CloseoutOffer token={state.closeout_token} />}
    {state.download_url && <AfterPurchase bought={state.product_name} />}
    {state.status === 'AWAITING_ASSET' && <p className="mt-5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">Your payment went through and you will not be charged again. Your files are not ready to download yet. Email info@weddingplannerfree.com and we will send them to you.</p>}
  </section>;
}

// Thank-you-page upsell (Growth playbook): once the download is ready, the other tools,
// each on its own page with its real price. Nothing for a suite buyer: they have all four.
export function AfterPurchase({ bought }: { bought?: string }) {
  if (!bought || bought === suite.name) return null;
  const others = products.filter((p) => p.name !== bought);
  if (others.length === products.length) return null;
  return <div data-testid="after-purchase" className="mt-7 border-t border-charcoal/10 pt-6">
    <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Planning the rest</p>
    <p className="mt-2 leading-7 text-charcoal/70">The same planning system covers the other parts of the wedding. Each is a one-time purchase.</p>
    <ul className="mt-4 grid gap-3 md:grid-cols-3">{others.map((p) => <li key={p.id}><SiteA className="block rounded-2xl bg-ivory p-4 font-bold" href={p.canonical_url}>{p.name} — ${p.price} →</SiteA></li>)}</ul>
  </div>;
}

// After-the-wedding closeout email (Phase 7). Shown only while CLOSEOUT_EMAIL_ENABLED is 'true' on the Worker.
// The buyer types a date and ticks the box; the address is the one on the order, never typed here.
export function CloseoutOffer({ token }: { token: string }) {
  const [date, setDate] = useState('');
  const [consent, setConsent] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const response = await fetch('/api/closeout-reminder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, wedding_date: date, consent }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => null) : null;
    setAnswer(payload?.message ? payload : { ok: false, message: 'We could not save this just now. Please try again in a few minutes.' });
    setBusy(false);
  }
  if (answer?.ok) return <p data-testid="closeout-done" className="mt-6 rounded-2xl bg-ivory p-4 text-sm">{answer.message}</p>;
  return <form data-testid="closeout-offer" onSubmit={submit} className="mt-7 border-t border-charcoal/10 pt-6">
    <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">After the wedding</p>
    <p className="mt-2 leading-7 text-charcoal/70">Want one email with the after-the-wedding checklist: thank-you notes, returns, photo backup and the name-change steps?</p>
    <label className="mt-4 block text-sm font-bold">Wedding date <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block min-h-11 rounded-xl border border-charcoal/20 px-3" /></label>
    <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" /> <span>Email me one closeout checklist 3 days after my wedding date, at the address on this order.</span></label>
    <button type="submit" disabled={busy || !consent || !date} className="mt-4 inline-flex min-h-11 items-center rounded-2xl bg-charcoal px-5 font-bold text-linen disabled:opacity-50">Send it after the wedding</button>
    {answer && !answer.ok && <p role="alert" className="mt-3 text-sm text-red-700">{answer.message}</p>}
  </form>;
}
