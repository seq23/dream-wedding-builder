'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FreshLinkForm } from '@/components/FreshLinkForm';
import { HandoffSheet } from '@/components/HandoffSheet';
import { PrintButton } from '@/components/PrintButton';
import { HANDOFF_LINK_MAX, HANDOFF_STORAGE_KEY, LIMITS, emptyHandoff, encodeHandoff, parseHandoff, sampleHandoff, type Handoff } from '@/lib/day-of-handoff';

// The Day-of Handoff builder. It opens from a buyer's signed order link (?t=), like
// /full-plan, and then remembers in this browser that it was opened, so she can come
// back without the link. What she types stays in this browser; the share link carries
// it in the URL fragment, which is never sent to our server.
const OPEN_KEY = 'dwb-day-of-handoff-open';
const input = 'min-h-11 w-full rounded-xl border border-charcoal/20 px-3 text-base';
const small = 'inline-flex min-h-11 items-center font-bold text-blue underline underline-offset-4';

type Field<T> = { key: keyof T & string; label: string; width?: string; type?: string };
function Rows<T extends Record<string, string>>({ title, rows, fields, max, blank, onChange, testid }: { title: string; rows: T[]; fields: Field<T>[]; max: number; blank: T; onChange: (rows: T[]) => void; testid: string }) {
  return <fieldset className="rounded-2xl border-2 border-charcoal bg-white p-4" data-testid={testid}>
    <legend className="px-1 font-serif text-2xl">{title}</legend>
    <div className="grid gap-3">{rows.map((row, i) => <div key={i} className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))_auto]">
      {fields.map(f => <label key={f.key} className="grid gap-1 text-xs font-semibold">{f.label}<input className={input} type={f.type ?? 'text'} value={row[f.key]} maxLength={f.key === 'phone' ? 30 : LIMITS.text} onChange={e => onChange(rows.map((r, j) => (j === i ? { ...r, [f.key]: e.target.value } : r)))} /></label>)}
      <button type="button" className="min-h-11 self-end text-sm font-bold underline" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove row ${i + 1} from ${title}`}>Remove</button>
    </div>)}</div>
    {rows.length < max ? <button type="button" className={`${small} mt-2`} onClick={() => onChange([...rows, { ...blank }])} data-testid={`${testid}-add`}>Add a row +</button> : <p className="mt-2 text-sm">That is the most this list holds ({max}).</p>}
  </fieldset>;
}

function Lines({ label, value, onChange, testid }: { label: string; value: string[]; onChange: (v: string[]) => void; testid: string }) {
  return <label className="grid gap-1 text-sm font-semibold">{label} (one per line)
    <textarea data-testid={testid} className="min-h-28 rounded-xl border border-charcoal/20 p-3 text-base font-normal" value={value.join('\n')} onChange={e => onChange(e.target.value.split('\n').slice(0, LIMITS.songs))} /></label>;
}

export default function DayOfHandoffPage() {
  const [state, setState] = useState<'loading' | 'ready' | 'no-link' | 'stopped' | 'expired'>('loading');
  const [message, setMessage] = useState('');
  const [download, setDownload] = useState('');
  const [handoff, setHandoff] = useState<Handoff>(emptyHandoff());
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    try { const saved = localStorage.getItem(HANDOFF_STORAGE_KEY); if (saved) setHandoff(parseHandoff(JSON.parse(saved))); } catch { /* starts empty */ }
    const opened = (() => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } })();
    const token = new URLSearchParams(window.location.search).get('t') ?? '';
    if (!token) { setState(opened ? 'ready' : 'no-link'); return; }
    fetch(`/api/day-of-handoff/${encodeURIComponent(token)}`, { cache: 'no-store' }).then(async res => {
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; expired?: boolean; error?: string; download_url?: string };
      if (data.download_url) setDownload(data.download_url);
      if (res.ok && data.ok) { try { localStorage.setItem(OPEN_KEY, '1'); } catch { /* open for this visit */ } setState('ready'); return; }
      if (opened) { setState('ready'); return; }
      if (data.expired) { setState('expired'); return; }
      setMessage(data.error ?? 'We could not open your handoff just now.'); setState('stopped');
    }).catch(() => { if (opened) setState('ready'); else { setMessage('We could not reach the server. Check your connection and open the link again.'); setState('stopped'); } });
  }, []);

  const update = (patch: Partial<Handoff>) => { setLink(''); setCopied(''); setHandoff(current => { const next = { ...current, ...patch }; try { localStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(next)); } catch { /* kept for this visit */ } return next; }); };
  const makeLink = async () => {
    const url = `${window.location.origin}/day-of-handoff/view#h=${await encodeHandoff(handoff)}`;
    if (url.length > HANDOFF_LINK_MAX) { setLink(''); setCopied('This handoff is too long for one link. Shorten the notes or remove a few rows, then try again. Printing still works.'); return; }
    setLink(url);
    try { await navigator.clipboard.writeText(url); setCopied('Copied. Paste it into a text or email to your coordinator, MC and DJ.'); } catch { setCopied('Select the link below and copy it.'); }
  };

  const title = <h1 className="font-serif text-4xl leading-tight md:text-5xl">Your day-of handoff</h1>;
  if (state === 'loading') return <p className="mx-auto max-w-3xl text-charcoal/70" data-testid="handoff-loading">Opening your handoff…</p>;
  if (state === 'no-link') return <div className="mx-auto max-w-3xl" data-testid="handoff-no-link">{title}<p className="mt-3 leading-7 text-charcoal/70">This page opens from the link in your order email for the Day-of Handoff and Cue Pack or the Operations Suite. Here is what your coordinator, MC and DJ would see:</p><div className="mt-5"><HandoffSheet handoff={sampleHandoff()} /></div><p className="mt-5"><Link href="/order/link" className={small}>Already bought? Get your link again. ›</Link></p><p><Link href="/day-of-coordinator" className={small}>What a day-of coordinator needs from you ›</Link></p></div>;
  if (state === 'expired') return <div className="mx-auto max-w-3xl" data-testid="handoff-expired"><h1 className="font-serif text-4xl">This link has timed out</h1><p className="mt-3 leading-7 text-charcoal/70">Links in the order email work for 7 days. Type the email you bought with and we will send you a fresh one.</p><FreshLinkForm /></div>;
  if (state === 'stopped') return <div className="mx-auto max-w-3xl" data-testid="handoff-stopped">{title}<p role="alert" className="mt-3 leading-7">{message}</p>{download ? <a href={download} className="mt-5 inline-flex min-h-12 items-center rounded-2xl bg-charcoal px-6 py-3 font-bold text-linen">Download your files ↓</a> : null}<p className="mt-5"><Link href="/order/link" className={small}>Already bought? Get your link again. ›</Link></p></div>;

  return <div className="mx-auto max-w-3xl space-y-6" data-testid="handoff-page">
    <section className="no-print space-y-4">
      {title}
      <p className="leading-7 text-charcoal/70">Fill in what your coordinator, MC and DJ need. It is saved in this browser. Then print it, or send one read-only link. They need no account.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">Your names<input data-testid="handoff-couple" className={input} value={handoff.couple} maxLength={80} onChange={e => update({ couple: e.target.value })} placeholder="e.g. Ana and Sam" /></label>
        <label className="grid gap-1 text-sm font-semibold">Wedding date<input data-testid="handoff-date" className={input} type="date" value={handoff.date} onChange={e => update({ date: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-semibold">Venue<input className={input} value={handoff.venue} maxLength={LIMITS.text} onChange={e => update({ venue: e.target.value })} /></label>
      </div>
      {!handoff.run.length && !handoff.contacts.length ? <button type="button" data-testid="handoff-use-sample" className={small} onClick={() => update({ ...sampleHandoff(), couple: handoff.couple || sampleHandoff().couple, date: handoff.date || sampleHandoff().date })}>Start from the sample and edit it ›</button> : null}
      <Rows title="Run of show" testid="handoff-run-edit" rows={handoff.run} max={LIMITS.run} blank={{ time: '', what: '', who: '', cue: '' }} onChange={run => update({ run })} fields={[{ key: 'time', label: 'Time', type: 'time' }, { key: 'what', label: 'What happens' }, { key: 'who', label: 'Who' }, { key: 'cue', label: 'Cue (song, signal)' }]} />
      <Rows title="Who to call" testid="handoff-contacts-edit" rows={handoff.contacts} max={LIMITS.contacts} blank={{ role: '', name: '', phone: '' }} onChange={contacts => update({ contacts })} fields={[{ key: 'role', label: 'Role' }, { key: 'name', label: 'Name' }, { key: 'phone', label: 'Phone', type: 'tel' }]} />
      <Rows title="How to say each name" testid="handoff-names-edit" rows={handoff.names} max={LIMITS.names} blank={{ name: '', sayIt: '', role: '' }} onChange={names => update({ names })} fields={[{ key: 'name', label: 'Name' }, { key: 'sayIt', label: 'Say it like' }, { key: 'role', label: 'Role' }]} />
      <fieldset className="grid gap-4 rounded-2xl border-2 border-charcoal bg-white p-4 sm:grid-cols-2"><legend className="px-1 font-serif text-2xl">For the DJ</legend>
        <Lines label="Must play" testid="handoff-must-play" value={handoff.mustPlay} onChange={mustPlay => update({ mustPlay })} />
        <Lines label="Do not play" testid="handoff-do-not-play" value={handoff.doNotPlay} onChange={doNotPlay => update({ doNotPlay })} />
      </fieldset>
      <label className="grid gap-1 text-sm font-semibold">For the MC<textarea className="min-h-24 rounded-xl border border-charcoal/20 p-3 text-base font-normal" maxLength={LIMITS.note} value={handoff.mcNotes} onChange={e => update({ mcNotes: e.target.value })} /></label>
      <label className="grid gap-1 text-sm font-semibold">Other notes (rain plan, who makes the call)<textarea className="min-h-24 rounded-xl border border-charcoal/20 p-3 text-base font-normal" maxLength={LIMITS.note} value={handoff.notes} onChange={e => update({ notes: e.target.value })} /></label>
      <div className="rounded-2xl border-2 border-charcoal bg-white p-4" data-testid="handoff-share">
        <p className="font-semibold">Share a read-only link</p>
        <p className="mt-1 text-sm text-charcoal/70">Anyone who has the link can read everything above, including phone numbers. Send it only to the people working your day. Change anything later and send a new link.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" data-testid="handoff-make-link" onClick={makeLink} className="inline-flex min-h-12 items-center rounded-2xl bg-charcoal px-6 py-3 font-bold text-linen">Copy the read-only link</button><PrintButton />{download ? <a href={download} className={small}>Download the printable pack ↓</a> : null}</div>
        {copied ? <p className="mt-2 text-sm" role="status" data-testid="handoff-link-status">{copied}</p> : null}
        {link ? <input readOnly data-testid="handoff-link" className={`${input} mt-2 text-sm`} value={link} onFocus={e => e.currentTarget.select()} /> : null}
      </div>
    </section>
    <HandoffSheet handoff={parseHandoff(handoff)} />
  </div>;
}
