// The "<rival> promo code" pages (panel 19 Dec 2026: ~/Work/tasks/panel-dream-wedding-promo-code-2026-12-19.md).
//
// A person who types "zola promo code" is shopping for a discount we do not sell. Each page is the honest
// answer first (we have no code, we are not them), then ONE concrete reason to try our free planner.
//
// Rules this file enforces through tests/unit/promo-code-pages.test.ts:
//  - Every fact about a rival is quoted from the rival's own page, linked, with the day we read it.
//    The Knot's pages answered HTTP 403 when read (19 Dec 2026), so The Knot page says nothing about
//    The Knot beyond its name, and `rivalFacts` stays empty until a dated read exists.
//  - Nothing here is a code, a coupon or an implied invitation, registry or website sale.
//  - Our own prices are never typed here: the PDF price is read from the product catalog at render.
//
// Plain data on purpose: no alias imports, so a script can load it.

export interface RivalFact {
  /** What the rival's own page says, quoted or closely paraphrased. */
  text: string;
  /** The rival page it came from. */
  sourceLabel: string;
  sourceUrl: string;
  /** The day we read it, e.g. "19 Dec 2026". Older than 60 days fails the unit test. */
  read: string;
}

export interface PromoCodePage {
  slug: string;
  /** The brand name as the searcher types it, e.g. "The Knot". */
  rival: string;
  /** The rival's name as it starts a sentence. */
  title: string;
  description: string;
  /** Short link text for the footer directory (an inbound link on its own host). */
  directoryLabel: string;
  /** Dated facts from the rival's own pages. Empty means: nothing was read, so nothing is said. */
  rivalFacts: RivalFact[];
  /** One honest sentence placed before the facts (or instead of them when there are none). */
  discountsLead: string;
  /** Extra line only the Aisle Planner page carries. */
  audienceLine?: string;
  faqs: { question: string; answer: string }[];
}

/** The H1 on every page. The "60 seconds" is pinned by tests/e2e/promo-journey.spec.ts, which fails if a real
 *  walk from landing to a dated plan on screen takes longer. If it ever does, switch to HEADLINE_SLOW. */
export const HEADLINE_FAST = 'Skip the code: a $0 wedding plan in 60 seconds, no account.';
export const HEADLINE_SLOW = 'Skip the code: a $0 wedding plan in a minute, no account.';
export const PROMO_HEADLINE = HEADLINE_FAST;

/** First line under the H1. "No email" is true for seeing the plan; the printable packet asks once (components/BuilderEmailGate.tsx). */
export const PROMO_FIRST_LINE = 'Free with no account, and no email needed to see your plan. Tell it your date, guests and budget and get a dated plan; printing it asks for your email once.';

export const PROMO_BUTTON = 'Open the free wedding planner ›';

/** The one small line, as it must read on the first screen. */
export const disclosureLine = (rival: string) => `We don’t sell ${rival} codes. Dream Wedding is not affiliated with ${rival}.`;

/** How many days old a rival fact may be before the unit test fails and somebody re-reads the page. */
export const RIVAL_FACT_MAX_AGE_DAYS = 60;

const READ = '19 Dec 2026';

const joyFacts: RivalFact[] = [
  { text: 'Joy’s home page banner reads “Up to 25% off all Save the Dates and Invitations”.', sourceLabel: 'withjoy.com', sourceUrl: 'https://withjoy.com/', read: READ },
  { text: 'Joy’s registry page offers a “20% Registry Completion Discount” on items left in your registry after the wedding.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ },
  { text: 'Joy says “Joy wedding websites, planning tools, and registry are free”.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ }
];

const zolaFacts: RivalFact[] = [
  { text: 'Zola says “our wedding websites are free to create and publish”; a custom domain from Zola starts at $17.99.', sourceLabel: 'zola.com/wedding-planning/website', sourceUrl: 'https://www.zola.com/wedding-planning/website', read: READ },
  { text: 'Zola says it “charges 0%” on cash gifts.', sourceLabel: 'zola.com/registry', sourceUrl: 'https://www.zola.com/registry', read: READ }
];

const aisleFacts: RivalFact[] = [
  { text: 'Aisle Planner’s pricing page lists software for wedding professionals from $54.99 to $244.99 a month, with a “free 30-day trial” that needs a credit card and “Save 10% Annually”.', sourceLabel: 'aisleplanner.com/pricing', sourceUrl: 'https://www.aisleplanner.com/pricing', read: READ }
];

export const promoCodePages: PromoCodePage[] = [
  {
    slug: 'the-knot-promo-code',
    rival: 'The Knot',
    title: 'The Knot promo code? Try a free wedding planner',
    description: 'We don’t sell The Knot codes and aren’t affiliated with it. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'The Knot promo code: a free planner instead',
    rivalFacts: [],
    discountsLead: 'For any discount on The Knot’s invitations or registry, check The Knot’s own site. We haven’t read its current offers for this page, so we won’t describe them.',
    faqs: [
      { question: 'Is there a The Knot promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list The Knot codes, and we are not affiliated with The Knot. What we have is a free wedding planner.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'zola-promo-code',
    rival: 'Zola',
    title: 'Zola promo code? Try a free wedding planner instead',
    description: 'We don’t sell Zola codes and aren’t affiliated with Zola. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'Zola promo code: a free planner instead',
    rivalFacts: zolaFacts,
    discountsLead: 'Where Zola’s own offers are, as Zola’s pages said on the day we read them:',
    faqs: [
      { question: 'Is there a Zola promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list Zola codes, and we are not affiliated with Zola. What we have is a free wedding planner.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'joy-wedding-promo-code',
    rival: 'Joy',
    title: 'Joy wedding promo code? Try a free wedding planner',
    description: 'We don’t sell Joy codes and aren’t affiliated with Joy. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'Joy wedding promo code: a free planner instead',
    rivalFacts: joyFacts,
    discountsLead: 'Where Joy’s own discounts are, as Joy’s pages said on the day we read them:',
    faqs: [
      { question: 'Is there a Joy wedding promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list Joy codes, and we are not affiliated with Joy. What we have is a free wedding planner.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'aisle-planner-promo-code',
    rival: 'Aisle Planner',
    title: 'Aisle Planner promo code? A free wedding planner',
    description: 'We don’t sell Aisle Planner codes and aren’t affiliated with it. Dream Wedding is a free planner for couples: no account, a dated plan from your date.',
    directoryLabel: 'Aisle Planner promo code: a free planner instead',
    rivalFacts: aisleFacts,
    discountsLead: 'What Aisle Planner’s own pricing page says, on the day we read it:',
    audienceLine: 'Aisle Planner’s paid plans are for wedding pros; if you’re a couple, this is the free one.',
    faqs: [
      { question: 'Is there an Aisle Planner promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list Aisle Planner codes, and we are not affiliated with Aisle Planner. What we have is a free wedding planner for couples.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  }
];

export const promoCodeBySlug = (slug: string) => promoCodePages.find((page) => page.slug === slug);
export const promoCodeSlugs = promoCodePages.map((page) => page.slug);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Parses "19 Dec 2026"; NaN when it is not a date (an unreadable date counts as stale, never as fresh). */
export function readDateMs(read: string): number {
  const match = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(read.trim());
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) : -1;
  return match && month >= 0 ? Date.UTC(Number(match[3]), month, Number(match[1])) : Number.NaN;
}
/** Rival facts older than RIVAL_FACT_MAX_AGE_DAYS, or with an unreadable date or no source link. */
export function staleRivalFacts(now: number, pages: PromoCodePage[] = promoCodePages): string[] {
  const stale: string[] = [];
  for (const page of pages) for (const fact of page.rivalFacts) {
    const age = (now - readDateMs(fact.read)) / 86_400_000;
    if (!(age >= 0 && age <= RIVAL_FACT_MAX_AGE_DAYS) || !/^https:\/\//.test(fact.sourceUrl)) stale.push(`${page.slug}: ${fact.text.slice(0, 40)}`);
  }
  return stale;
}
