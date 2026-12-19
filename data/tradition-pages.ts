// The seven tradition pages, in the order the app lists its Tradition Packs
// (apps/mobile/src/traditionPacks.ts), each with the page that explains it. Every page
// links the other six through <TraditionLinks>; the Nigerian page (21 Nov 2026) is one of
// them. tests/unit/tradition-pages.test.ts holds this list equal to the landings, the
// sitemap and the app's pack names.
export interface TraditionPage { packId: string; label: string; slug: string }

export const TRADITION_PAGES: TraditionPage[] = [
  { packId: 'catholic', label: 'Catholic', slug: 'catholic-wedding-planning-checklist' },
  { packId: 'jewish', label: 'Jewish', slug: 'jewish-wedding-planning-checklist' },
  { packId: 'hindu', label: 'Hindu', slug: 'hindu-wedding-timeline-and-checklist' },
  { packId: 'muslim-nikah', label: 'Muslim nikah', slug: 'nikah-wedding-planning-checklist' },
  { packId: 'nigerian', label: 'Nigerian traditional', slug: 'nigerian-traditional-and-white-wedding' },
  { packId: 'mexican', label: 'Mexican', slug: 'mexican-wedding-traditions-checklist' },
  { packId: 'chinese-tea', label: 'Chinese tea ceremony', slug: 'chinese-tea-ceremony-wedding-checklist' }
];

export const traditionPageBySlug = (slug: string) => TRADITION_PAGES.find((page) => page.slug === slug);
