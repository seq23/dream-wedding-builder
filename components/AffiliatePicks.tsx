'use client';

// The only renderer of partner links. It shows them only when this site's own
// /api/posting-switch says "on" (the owner's stop switch, read while the page is
// open). Held, unreadable, no answer or not answered yet: no partner links.
import { useEffect, useState } from 'react';
import { affiliateDisclosure, linksFor, type Placement } from '@/lib/affiliates';
import { SiteA } from '@/components/SiteLink';

export function AffiliatePicks({ placement, heading = 'Registry and invitations, when you get there' }: { placement: Placement; heading?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    fetch('/api/posting-switch', { cache: 'no-store' })
      .then((res) => setOn(res.ok && res.headers.get('x-posting-switch') === 'on'))
      .catch(() => setOn(false));
  }, []);
  if (!on) return null;
  const links = linksFor(placement);
  const disclosure = affiliateDisclosure(links);
  return <section data-testid="affiliate-picks" data-placement={placement} className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-9">
    <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Outside services couples use</p>
    <h2 className="mt-3 font-serif text-3xl md:text-4xl">{heading}</h2>
    {disclosure ? <p data-testid="affiliate-disclosure" className="mt-4 text-sm leading-6 text-midnight-muted">{disclosure}</p> : null}
    <div className={`mt-4 grid gap-3 ${links.length > 1 ? 'md:grid-cols-3' : ''}`}>
      {links.map((link) => <SiteA key={link.id} data-affiliate={link.id} data-tracked={link.tracked ? 'true' : 'false'} href={link.href} rel={link.tracked ? 'sponsored nofollow noopener' : link.rel} target="_blank" className="rounded-2xl border border-charcoal/10 bg-linen/60 p-5 transition hover:border-charcoal/25 hover:bg-linen">
        <span className="block font-bold">{link.label} →</span>
        <span className="mt-2 block text-sm leading-6 text-charcoal/65">{link.blurb}</span>
      </SiteA>)}
    </div>
  </section>;
}
