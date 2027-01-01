import { plainDate } from '@/lib/dated-plan';
import { sortedRun, type Handoff } from '@/lib/day-of-handoff';

// The read-only handoff as the coordinator, MC and DJ see it, on screen or on paper.
// Everything is plain text: nothing the couple typed becomes a link or markup.
export function HandoffSheet({ handoff }: { handoff: Handoff }) {
  const run = sortedRun(handoff.run);
  const h2 = 'font-serif text-2xl';
  const card = 'print-card rounded-2xl border-2 border-charcoal bg-white p-4';
  return <div className="space-y-5" data-testid="handoff-sheet">
    <header className="border-b-2 border-charcoal pb-3">
      <p className="font-serif text-4xl leading-tight [overflow-wrap:anywhere]" data-testid="handoff-title">{handoff.couple ? `${handoff.couple}: day-of handoff` : 'Day-of handoff'}</p>
      <p className="mt-1 text-lg font-semibold">{[handoff.date ? plainDate(handoff.date) : '', handoff.venue].filter(Boolean).join(' · ')}</p>
    </header>
    {run.length ? <section className={card} data-testid="handoff-run"><h2 className={h2}>Run of show</h2>
      <table className="mt-2 block w-full text-left text-sm [overflow-wrap:anywhere] sm:table sm:[overflow-wrap:normal]"><thead className="hidden sm:table-header-group"><tr><th className="py-1 pr-2">Time</th><th className="py-1 pr-2">What happens</th><th className="py-1 pr-2">Who</th><th className="py-1">Cue</th></tr></thead>
        <tbody className="block sm:table-row-group">{run.map((r, i) => <tr key={i} className="block border-t border-charcoal/15 py-2 align-top sm:table-row sm:py-0" data-testid="handoff-run-row"><td className="block font-semibold sm:table-cell sm:py-1 sm:pr-2">{r.time}</td><td className="block sm:table-cell sm:py-1 sm:pr-2">{r.what}</td><td className="block sm:table-cell sm:py-1 sm:pr-2">{r.who ? <><span className="sm:hidden">Who: </span>{r.who}</> : null}</td><td className="block sm:table-cell sm:py-1">{r.cue ? <><span className="sm:hidden">Cue: </span>{r.cue}</> : null}</td></tr>)}</tbody></table></section> : null}
    {handoff.contacts.length ? <section className={card} data-testid="handoff-contacts"><h2 className={h2}>Who to call</h2>
      <ul className="mt-2 grid gap-1 text-sm">{handoff.contacts.map((c, i) => <li key={i}><span className="font-semibold">{c.role}</span>{c.name ? `: ${c.name}` : ''}{c.phone ? ` · ${c.phone}` : ''}</li>)}</ul></section> : null}
    {handoff.names.length ? <section className={card} data-testid="handoff-names"><h2 className={h2}>How to say each name</h2>
      <ul className="mt-2 grid gap-1 text-sm">{handoff.names.map((n, i) => <li key={i}><span className="font-semibold">{n.name}</span>{n.sayIt ? ` (say it: ${n.sayIt})` : ''}{n.role ? `, ${n.role}` : ''}</li>)}</ul></section> : null}
    {handoff.mustPlay.length || handoff.doNotPlay.length ? <section className={card} data-testid="handoff-music"><h2 className={h2}>For the DJ</h2>
      <div className="mt-2 grid gap-4 text-sm sm:grid-cols-2">
        <div><p className="font-semibold">Must play</p><ul className="mt-1 list-disc pl-5">{handoff.mustPlay.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
        <div><p className="font-semibold">Do not play</p><ul className="mt-1 list-disc pl-5">{handoff.doNotPlay.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
      </div></section> : null}
    {handoff.mcNotes ? <section className={card}><h2 className={h2}>For the MC</h2><p className="mt-2 whitespace-pre-line text-sm">{handoff.mcNotes}</p></section> : null}
    {handoff.notes ? <section className={card}><h2 className={h2}>Notes</h2><p className="mt-2 whitespace-pre-line text-sm">{handoff.notes}</p></section> : null}
  </div>;
}
