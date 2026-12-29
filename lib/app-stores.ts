import config from '@/config/app-stores.json';

// The app's store links (config/app-stores.json is the one place they live). Pages
// never link a store directly: they link /go/<store>, which redirects to the URL here,
// so a click is one countable request and a store that is not listed is never shown.

export type StoreId = keyof typeof config.stores;
export interface Store { id: StoreId; label: string; url: string; listingName?: string; badge: string; width: number; height: number }

/** Badge art (public/badges): Apple's black SVG, and Google's PNG with its transparent margin trimmed. */
const BADGES: Record<StoreId, { badge: string; ratio: number }> = {
  'app-store': { badge: '/badges/app-store.svg', ratio: 119.66407 / 40 },
  'google-play': { badge: '/badges/google-play.png', ratio: 564 / 168 }
};
/** Both badges are drawn at the same height: Google asks for its badge to be no smaller than the others, Apple for at least 40px. */
export const BADGE_HEIGHT = 48;
/** Apple: when other platforms' badges appear, the App Store badge goes first. */
const ORDER: StoreId[] = ['app-store', 'google-play'];

type StoreEntry = { label: string; listed: boolean; url: string; listing_name?: string };

/** A store is shown only when listed is exactly true and its URL is an https store page. */
export function isListed(entry: unknown): entry is StoreEntry {
  if (!entry || typeof entry !== 'object') return false;
  const e = entry as Partial<StoreEntry>;
  if (e.listed !== true || typeof e.url !== 'string') return false;
  try { return new URL(e.url).protocol === 'https:'; } catch { return false; }
}

/** The stores whose listing is live, in badge order. */
export function listedStores(stores: Record<string, unknown> = config.stores): Store[] {
  return ORDER.filter((id) => isListed(stores[id])).map((id) => {
    const entry = stores[id] as StoreEntry;
    return { id, label: entry.label, url: entry.url, listingName: entry.listing_name, badge: BADGES[id].badge, height: BADGE_HEIGHT, width: Math.round(BADGE_HEIGHT * BADGES[id].ratio) };
  });
}

/** Where /go/<id> sends the visitor, or null when that store is unknown or not listed. */
export function storeTarget(id: string, stores: Record<string, unknown> = config.stores): string | null {
  return listedStores(stores).find((store) => store.id === id)?.url ?? null;
}

export const goPath = (id: StoreId) => `/go/${id}`;
