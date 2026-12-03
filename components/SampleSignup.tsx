'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { UNSUBSCRIBE_NOTE } from '@/lib/builder-signup';
import { ConversionAnalytics } from '@/components/ConversionAnalytics';
import { TURNSTILE_SITE_KEY } from '@/lib/turnstile';

type TurnstileApi = { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id?: string): void };
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// Loads the Cloudflare person-check once per page and resolves with its API.
function loadTurnstile(): Promise<TurnstileApi> {
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  return new Promise((resolve, reject) => {
    let tag = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
    if (!tag) { tag = document.createElement('script'); tag.src = TURNSTILE_SRC; tag.async = true; document.head.appendChild(tag); }
    tag.addEventListener('load', () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('turnstile missing'))));
    tag.addEventListener('error', () => reject(new Error('turnstile blocked')));
  });
}

const SAMPLE_PDF = '/samples/wedding-checklist-sample.pdf';
// Optional, unticked and separate from the sample itself (Dream Wedding consent rule, 10 Nov 2026).
export const SAMPLE_CONSENT = 'Also send me 3 short planning emails, a few days apart: questions to ask a venue, the guest list, and one about the $9 full checklist. I can unsubscribe at any time.';

// Free sample -> email -> paid (lib/nurture.ts). Three real pages of the Wedding
// Checklist PDF for a typed-in address. The page also shows the PDF link once the
// address is in, so nobody is left waiting on an email.
// privacyHref comes from hrefFrom() on pages served on a product host, so the link never hops hosts.
// The heading is an H2, so it is the question the block answers (Search Readiness b3).
export function SampleSignup({ heading = 'Can I try 3 pages of the checklist free?', privacyHref = '/privacy' }: { heading?: string; privacyHref?: string }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'' | 'sent' | 'unsent'>('');
  const [token, setToken] = useState('');
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const api = useRef<TurnstileApi | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile().then((t) => {
      if (cancelled || !widget.current || widgetId.current) return;
      api.current = t;
      widgetId.current = t.render(widget.current, { sitekey: TURNSTILE_SITE_KEY, callback: (v: string) => setToken(v), 'expired-callback': () => setToken(''), 'error-callback': () => setToken('') });
    }).catch(() => { if (!cancelled) setError('The security check could not load. Please allow challenges.cloudflare.com or try another browser.'); });
    return () => { cancelled = true; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!token) { setError('Please complete the check above the button.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/sample', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, consent, turnstileToken: token, company: ((event.currentTarget as HTMLFormElement).elements.namedItem('company') as HTMLInputElement | null)?.value ?? '' }) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; emailed?: boolean };
      if (!res.ok || !data.ok) { setError(data.error ?? 'Something went wrong. Please try again.'); setToken(''); api.current?.reset(widgetId.current); return; }
      setDone(data.emailed === true ? 'sent' : 'unsent');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <section data-testid="sample-signup" className="no-print rounded-[12px] border border-charcoal/10 bg-ivory p-7 md:p-10">
    <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Free sample</p>
    <h2 className="mt-3 font-serif text-4xl leading-tight">{heading}</h2>
    <p className="mt-3 max-w-2xl leading-7 text-charcoal/70">How to use it, the critical-path page and the 12 to 9 months page, as a printable PDF.</p>
    {done === 'sent' ? <p className="mt-6 rounded-2xl bg-white p-5 font-semibold">Sent. You can also <a className="underline" href={SAMPLE_PDF}>open the sample now</a>.{consent ? ' To get the 3 planning emails, tap the download button in the email: that confirms your address.' : ''}</p> :
    done === 'unsent' ? <p role="alert" data-testid="sample-unsent" className="mt-6 rounded-2xl border border-red-pen bg-white p-5 font-semibold">The email did not send, so it is not in your inbox. <a className="underline" href={SAMPLE_PDF}>Open the sample now</a>; we have been told and will fix it.</p> :
    <form onSubmit={submit} className="mt-6 grid max-w-xl gap-4" data-session-recording>
      <ConversionAnalytics />
      <label className="grid gap-2 text-sm font-bold">Email address
        <input data-testid="sample-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-2xl border border-charcoal/20 bg-white px-4 py-3 text-base font-normal" placeholder="you@example.com" />
      </label>
      <input type="text" name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <label className="flex items-start gap-3 text-sm leading-6 text-charcoal/75">
        <input data-testid="sample-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4" />
        <span>{SAMPLE_CONSENT}</span>
      </label>
      <div ref={widget} data-testid="sample-turnstile" className="min-h-[65px]" />
      {error ? <p role="alert" className="text-sm font-semibold text-red-700">{error}</p> : null}
      <button data-testid="sample-submit" disabled={busy} className="min-h-12 rounded-2xl bg-charcoal px-6 py-3 font-bold text-linen disabled:opacity-60" type="submit">{busy ? 'Sending…' : 'Email me the free sample →'}</button>
      <p className="text-xs leading-5 text-midnight-muted">{UNSUBSCRIBE_NOTE} See the <Link className="underline" href={privacyHref}>privacy page</Link>.</p>
    </form>}
  </section>;
}
