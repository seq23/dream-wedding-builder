// The "<rival> promo code" pages (panel 19 Dec 2026: ~/Work/tasks/panel-dream-wedding-promo-code-2026-12-19.md).
//
// A person who types "zola promo code" is shopping for a discount we do not sell. Each page is the honest
// answer first (we have no code, we are not them), then ONE concrete reason to try our free planner.
//
// Rules this file enforces through tests/unit/promo-code-pages.test.ts:
//  - Every fact about a rival is quoted from the rival's own page, linked, with the day we read it.
//    The Knot's website answered HTTP 403 when read (19 Dec 2026), so The Knot page states only what its
//    App Store listing showed.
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
  /** The H1: one numbered reason to switch from this rival (panel 22 Dec 2026). */
  headline: string;
  /** The line under the H1. */
  firstLine: string;
  /** The dated fact behind a rival number in the H1, shown with its source on the first screen. */
  headlineFact?: RivalFact;
  /** Extra line only the Aisle Planner page carries. */
  audienceLine?: string;
  faqs: { question: string; answer: string }[];
}

/** The panel's H1s (22 Dec 2026). "60 seconds" is pinned by tests/e2e/promo-journey.spec.ts, which fails if a
 *  real walk from landing to a dated plan on screen takes longer. No headline names a rival's App Store
 *  tracking label: that claim waits for the owner's yes. */
const HEADLINE_ZERO = 'Skip the code: $0 and 60 seconds to your dated wedding plan.';
/** "No email" is true for seeing the plan; the printable packet asks once (said in the why list and at components/BuilderEmailGate.tsx). */
const FIRST_NO_ACCOUNT = 'No account, and no email needed to see it.';

export const PROMO_BUTTON = 'Open the free wedding planner ›';

/** The one small line, as it must read on the first screen. */
export const disclosureLine = (rival: string) => `We don’t sell ${rival} codes. Dream Wedding is not affiliated with ${rival}.`;

/** How many days old a rival fact may be before the unit test fails and somebody re-reads the page. */
export const RIVAL_FACT_MAX_AGE_DAYS = 60;

const READ = '19 Dec 2026';
const READ_TODAY = '22 Dec 2026';

const joyFacts: RivalFact[] = [
  { text: 'Joy’s home page banner reads “Up to 25% off all Save the Dates and Invitations”.', sourceLabel: 'withjoy.com', sourceUrl: 'https://withjoy.com/', read: READ },
  { text: 'Joy’s registry page offers a “20% Registry Completion Discount” on items left in your registry after the wedding.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ },
  { text: 'Joy says “Joy wedding websites, planning tools, and registry are free”.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ },
  { text: 'Joy’s wedding website page says “You can create a Joy account using either your email or Facebook”.', sourceLabel: 'withjoy.com/wedding-website', sourceUrl: 'https://withjoy.com/wedding-website/', read: READ_TODAY }
];

const zolaFacts: RivalFact[] = [
  { text: 'Zola’s App Store listing shows a free app with in-app purchases, including “Seating Chart $14.99” and “Premium SMS” at $59.99 and $79.99.', sourceLabel: 'apps.apple.com, Zola', sourceUrl: 'https://apps.apple.com/us/app/zola-wedding-planner/id852691916', read: READ_TODAY },
  { text: 'Zola says “our wedding websites are free to create and publish”; a custom domain from Zola starts at $17.99.', sourceLabel: 'zola.com/wedding-planning/website', sourceUrl: 'https://www.zola.com/wedding-planning/website', read: READ },
  { text: 'Zola says it “charges 0%” on cash gifts.', sourceLabel: 'zola.com/registry', sourceUrl: 'https://www.zola.com/registry', read: READ }
];

const knotFacts: RivalFact[] = [
  { text: 'The Knot’s App Store listing shows a free app and lists no in-app purchases.', sourceLabel: 'apps.apple.com, The Knot', sourceUrl: 'https://apps.apple.com/us/app/id457941553', read: READ_TODAY }
];

const aisleFacts: RivalFact[] = [
  { text: 'Aisle Planner’s pricing page lists software for wedding professionals from $54.99 to $244.99 a month, with a “free 30-day trial” that needs a credit card and “Save 10% Annually”.', sourceLabel: 'aisleplanner.com/pricing', sourceUrl: 'https://www.aisleplanner.com/pricing', read: READ_TODAY },
  { text: 'Aisle Planner’s home page says it is “Built for Every Event Professional”.', sourceLabel: 'aisleplanner.com', sourceUrl: 'https://www.aisleplanner.com/', read: READ_TODAY }
];

export const promoCodePages: PromoCodePage[] = [
  {
    slug: 'the-knot-promo-code',
    rival: 'The Knot',
    title: 'The Knot promo code? $0 plan',
    headline: HEADLINE_ZERO,
    firstLine: FIRST_NO_ACCOUNT,
    description: 'We don’t sell The Knot codes and aren’t affiliated with it. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'The Knot promo code: a free planner instead',
    rivalFacts: knotFacts,
    discountsLead: 'For any discount on The Knot’s invitations or registry, check The Knot’s own site. We haven’t read its current offers, so we won’t describe them. What we did read:',
    faqs: [
      { question: 'Is there a The Knot promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list The Knot codes, and we are not affiliated with The Knot. What we have is a free wedding planner.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'zola-promo-code',
    rival: 'Zola',
    title: 'Zola promo code? $0 plan',
    headline: HEADLINE_ZERO,
    firstLine: FIRST_NO_ACCOUNT,
    description: 'We don’t sell Zola codes and aren’t affiliated with Zola. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'Zola promo code: a free planner instead',
    rivalFacts: zolaFacts,
    discountsLead: 'What Zola’s own pages and App Store listing said on the day each was read:',
    faqs: [
      { question: 'Is there a Zola promo code on this page?', answer: 'No. Dream Wedding doesn’t sell, issue or list Zola codes, and we are not affiliated with Zola. What we have is a free wedding planner.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'joy-wedding-promo-code',
    rival: 'Joy',
    title: 'Joy promo code? $0 plan',
    headline: 'Skip the code: 0 accounts, 60 seconds, one dated wedding plan.',
    firstLine: 'Joy’s planning tools are free too. Ours starts without signing up.',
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
    title: 'Aisle Planner promo code? $0',
    headline: 'Aisle Planner starts at $54.99 a month. For couples, this plan is $0.',
    firstLine: 'It is built for professionals; this is for the two of you.',
    headlineFact: aisleFacts[0],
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
