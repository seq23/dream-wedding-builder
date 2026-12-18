import type { Metadata } from 'next';

// A buyer's own handoff, built in her browser: never indexed.
export const metadata: Metadata = { title: 'Your day-of handoff', description: 'Build the run of show, contacts, name guide and music lists your coordinator, MC and DJ need, then share one read-only link.', robots: { index: false, follow: false, noarchive: true } };
export default function DayOfHandoffLayout({ children }: { children: React.ReactNode }) { return children; }
