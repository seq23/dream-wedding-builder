'use client';
import Link from 'next/link';
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { siteRel } from '@/components/site-rel';

// Which of the four domains this page is being served on, set once in app/layout.tsx.
const Host = createContext('weddingplannerfree.com');

export function SiteHostProvider({ host, children }: { host: string; children: ReactNode }) {
  return <Host.Provider value={host}>{children}</Host.Provider>;
}

/** An <a> that says nofollow when it points at another of the owner's domains. */
export function SiteA({ href, rel, ...rest }: ComponentProps<'a'> & { href: string }) {
  return <a {...rest} href={href} rel={siteRel(href, useContext(Host), rel)} />;
}

/** The same for next/link. */
export function SiteLink({ href, rel, ...rest }: ComponentProps<typeof Link>) {
  return <Link {...rest} href={href} rel={siteRel(String(href), useContext(Host), rel)} />;
}
