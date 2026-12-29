import { goPath, listedStores } from '@/lib/app-stores';

// The official store badges (Apple's and Google's artwork, unaltered), each linking
// /go/<store>. Only listed stores render (config/app-stores.json); with none listed
// the component renders nothing, so a page never shows a dead store link.
// Apple: App Store badge first, at least 40px high, clear space a quarter of its height.
// Google: its badge no smaller than the others. Both are drawn 48px high, 12px apart.

const ALT: Record<string, string> = { 'app-store': 'Download on the App Store', 'google-play': 'Get it on Google Play' };

// `compact`: on a 320px phone both badges sit on one row at Apple's 40px minimum, so they stay on the first screen.
export function StoreBadges({ className = '', testId = 'store-badges', compact = false }: { className?: string; testId?: string; compact?: boolean }) {
  const stores = listedStores();
  if (stores.length === 0) return null;
  return <div data-testid={testId} className={`flex flex-wrap items-center gap-3 ${compact ? 'max-[359px]:gap-2.5 max-[359px]:[&_img]:!h-10 max-[359px]:[&_img]:!w-auto ' : ''}${className}`}>
    {stores.map((store) => <a key={store.id} href={goPath(store.id)} data-store={store.id} className="inline-flex min-h-11 items-center rounded-[8px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={store.badge} alt={ALT[store.id]} width={store.width} height={store.height} className="block" style={{ height: store.height, width: store.width }} />
    </a>)}
  </div>;
}

/** The trademark credit both stores ask for wherever their badges appear, once per page. */
export function storeTrademarkLine(): string | null {
  const ids = listedStores().map((store) => store.id);
  const parts = [
    ids.includes('app-store') ? 'Apple and the Apple logo are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc.' : '',
    ids.includes('google-play') ? 'Google Play and the Google Play logo are trademarks of Google LLC.' : ''
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}
