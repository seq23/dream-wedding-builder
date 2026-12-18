import type { Metadata } from 'next';

// A couple's shared handoff: private to whoever holds the link, never indexed.
export const metadata: Metadata = { title: 'Wedding day-of handoff (read-only)', description: 'A read-only wedding day handoff shared by the couple: run of show, contacts, how to say each name and the music lists.', robots: { index: false, follow: false, noarchive: true }, referrer: 'no-referrer' };
export default function HandoffViewLayout({ children }: { children: React.ReactNode }) { return children; }
