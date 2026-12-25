'use client';

// Our product pages live on four domains, and a cookie does not cross them. A visitor who
// came through a partner's link keeps the code when they follow one of our links to a sibling
// domain (app/api/checkout/partner-code.ts). The page's HTML is unchanged.
import { useEffect } from 'react';
import { withPartnerRef } from '@/app/api/checkout/partner-code';

export function PartnerLinkCarry({ hosts }: { hosts: string[] }) {
  useEffect(() => {
    const carry = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      const next = link && withPartnerRef(link.href, window.location.hostname, document.cookie, hosts);
      if (link && next) link.href = next;
    };
    const events = ['click', 'auxclick', 'contextmenu'];
    events.forEach((name) => document.addEventListener(name, carry, true));
    return () => events.forEach((name) => document.removeEventListener(name, carry, true));
  }, [hosts]);
  return null;
}
