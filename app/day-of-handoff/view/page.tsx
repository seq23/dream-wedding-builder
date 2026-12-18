'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { HandoffSheet } from '@/components/HandoffSheet';
import { PrintButton } from '@/components/PrintButton';
import { decodeHandoff, type Handoff } from '@/lib/day-of-handoff';

// The read-only page a coordinator, MC or DJ opens from the couple's link. The whole
// handoff is in the URL fragment, read here in the browser; the server never sees it.
export default function HandoffViewPage() {
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'broken'>('loading');
  useEffect(() => {
    const read = () => decodeHandoff(window.location.hash).then(h => { setHandoff(h); setState(h ? 'ready' : 'broken'); });
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (state === 'loading') return <p className="mx-auto max-w-3xl text-charcoal/70">Opening the handoff…</p>;
  if (state === 'broken' || !handoff) return <div className="mx-auto max-w-3xl" data-testid="handoff-view-broken"><h1 className="font-serif text-4xl">This handoff link is incomplete</h1><p className="mt-3 leading-7 text-charcoal/70">The link may have been cut off when it was copied. Ask the couple to send it again.</p></div>;
  return <div className="mx-auto max-w-3xl space-y-4" data-testid="handoff-view">
    <p className="no-print text-sm text-charcoal/70">Read-only. The couple wrote this with Wedding Planner Free; we have not checked it. Confirm times with them and the venue.</p>
    <div className="no-print"><PrintButton /></div>
    <HandoffSheet handoff={handoff} />
    <p className="no-print pt-4 text-sm"><Link href="/day-of-coordinator" className="font-bold text-blue underline underline-offset-4">Planning your own wedding? Start free ›</Link></p>
  </div>;
}
