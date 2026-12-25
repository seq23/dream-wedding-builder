// The "<rival> promo code" and "<rival> alternative" pages (panel 19 Dec 2026: ~/Work/tasks/panel-dream-wedding-promo-code-2026-12-19.md).
//
// A person who types "zola promo code" is shopping for a discount we do not sell. Each page is the honest
// answer first (we have no code, we are not them), then ONE concrete reason to try our free planner.
//
// Rules this file enforces through tests/unit/promo-code-pages.test.ts:
//  - Every fact about a rival is quoted from the rival's own page, linked, with the day we read it.
//    Offers change, so a claim says what we saw on that day ("on <date> we saw"), never what is true now.
//  - We sell no code and imply no invitation, registry or website sale. A rival's code appears only as
//    quoted from the rival's own page, dated, and marked "not tested by us".
//  - The PDF price is read from the product catalog at render, never typed here. The app's full-plan price
//    and paywall lines are the one copy (APP_FULL_PLAN): a test reads the app's own files and fails on any drift.
//
// Plain data on purpose: no alias imports, so a script can load it.

/** The app's full plan as apps/mobile sells it (billing/offers.ts dw_full_plan; sharingSwitch.ts, partner
 *  sharing off). A copy because the web build and its tests cannot load the app's TypeScript project. */
export const APP_FULL_PLAN = {
  priceUsd: 9.99,
  adds: ['Every payment with its due date, and the total still owed', 'Your wedding-week sheet: who to call and the payment envelopes', 'A printable hand-over packet, with payments and contacts for whoever helps', 'Every tradition pack', 'A 9:00 reminder the morning each set of tasks begins']
};

export interface RivalFact {
  /** What the rival's own page says, quoted or closely paraphrased. */
  text: string;
  /** The rival page it came from. */
  sourceLabel: string;
  sourceUrl: string;
  /** The day we read it, e.g. "19 Dec 2026". Past RIVAL_FACT_WARN_AGE_DAYS the tests warn; they never fail for age. */
  read: string;
}

/** Another tool a person leaving the rival may pick, in the words of its own page or store listing. */
export interface OtherTool { name: string; price: string; has: string; read: string; sources: { label: string; url: string }[] }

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
  /** The App Store privacy labels a headline compares, linked and dated on the first screen. Each is also a rivalFacts row. */
  labelSources?: RivalFact[];
  /** Extra line only the Aisle Planner page carries. */
  audienceLine?: string;
  faqs: { question: string; answer: string }[];
  /** 'alternative' answers "<rival> alternative"; left out, the page answers "<rival> promo code". */
  kind?: 'alternative';
  /** Where we looked for a public code and what each place showed. Present on the pages that also show
   *  what is free and what $9.99 once adds. A place that blocked us is written as "couldn't check". */
  /** A dated side-by-side table. Their column comes from the one linked source; ours from our own app. */
  comparison?: { read: string; sourceLabel: string; sourceUrl: string; rows: { what: string; theirs: string; ours: string }[] };
  /** Show what is free here and what the paid full plan adds. */
  showPlans?: boolean;
  /** A row read on another day than the rest carries its own date. */
  codeSearch?: { read: string; looked: { label: string; url?: string; saw: string; read?: string }[] };
  /** Where the rival's plan does more than ours, said plainly. */
  planNote?: string;
  /** Alternative pages only: the other tools, which one to pick, and how a guest list moves. */
  others?: OtherTool[];
  pick?: { want: string; choose: string }[];
  guestMove?: { before: string; facts: RivalFact[]; after: string };
  /** One line on the first screen when the rival does something ours does not. */
  firstScreenNote?: string;
  /** Heading of the facts section when the facts are not discounts. */
  factsHeading?: string;
  /** Another of our pages about the same rival, for a different search. */
  related?: { slug: string; label: string };
}

/** The panel's H1s (22 Dec 2026). "60 seconds" is pinned by tests/e2e/promo-journey.spec.ts, which fails if a
 *  real walk from landing to a dated plan on screen takes longer. A headline may name a rival's App Store
 *  privacy label only as the label itself says it: its own words, linked, dated, with ours beside it
 *  (labelSources). Never "sells" or "spies". Re-read both listings before changing the number or the date. */
const HEADLINE_ZERO = 'Skip the code: $0 and 60 seconds to your dated wedding plan.';
/** "No email" is true for seeing the plan; the printable packet asks once (said in the why list and at components/BuilderEmailGate.tsx). */
const FIRST_NO_ACCOUNT = 'No account, and no email needed to see it.';

export const PROMO_BUTTON = 'Open the free wedding planner ›';

/** The one small line, as it must read on the first screen. */
export const disclosureLine = (rival: string) => `We don’t sell ${rival} codes. Dream Wedding is not affiliated with ${rival}.`;

/** How many days old a dated rival claim may be before the tests warn somebody to re-read the page. */
export const RIVAL_FACT_WARN_AGE_DAYS = 7;

const READ = '19 Dec 2026';
const READ_TODAY = '22 Dec 2026';
const READ_23 = '23 Dec 2026';
const READ_24 = '24 Dec 2026';
const READ_25 = '25 Dec 2026';

const joyFacts: RivalFact[] = [
  { text: 'On 19 Dec 2026 we saw a banner on Joy’s home page offering “Up to 25% off all Save the Dates and Invitations”. On 23 Dec 2026 we saw no percentage-off banner there.', sourceLabel: 'withjoy.com', sourceUrl: 'https://withjoy.com/', read: READ_23 },
  { text: 'Joy’s registry page offers a “20% Registry Completion Discount” on items left in your registry after the wedding.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ },
  { text: 'Joy says “Joy wedding websites, planning tools, and registry are free”.', sourceLabel: 'withjoy.com/registry', sourceUrl: 'https://withjoy.com/registry/', read: READ },
  { text: 'Joy’s wedding website page says “You can create a Joy account using either your email or Facebook”.', sourceLabel: 'withjoy.com/wedding-website', sourceUrl: 'https://withjoy.com/wedding-website/', read: READ_TODAY }
];

const zolaFacts: RivalFact[] = [
  { text: 'On 23 Dec 2026 we saw a banner on Zola’s site that read “Enjoy 50% off* holiday cards with code TINSEL50”. It is Zola’s code, for holiday cards only, under Zola’s terms, and not tested by us.', sourceLabel: 'zola.com', sourceUrl: 'https://www.zola.com/', read: READ_23 },
  { text: 'Zola’s App Store listing shows a free app with in-app purchases, including “Seating Chart $14.99” and “Premium SMS” at $59.99 and $79.99.', sourceLabel: 'apps.apple.com, Zola', sourceUrl: 'https://apps.apple.com/us/app/zola-wedding-planner/id852691916', read: READ_TODAY },
  { text: 'Zola says “our wedding websites are free to create and publish”; a custom domain from Zola starts at $17.99.', sourceLabel: 'zola.com/wedding-planning/website', sourceUrl: 'https://www.zola.com/wedding-planning/website', read: READ },
  { text: 'Zola says it “charges 0%” on cash gifts.', sourceLabel: 'zola.com/registry', sourceUrl: 'https://www.zola.com/registry', read: READ },
  { text: 'Zola’s help page for cash-fund givers says: “When checking out with a credit card on Zola, there is a small 2.5% handling fee.”', sourceLabel: 'zola.com/faq', sourceUrl: 'https://www.zola.com/faq/115002838152', read: READ_TODAY }
];

const knotFacts: RivalFact[] = [
  { text: 'The Knot’s App Store listing shows a free app and lists no in-app purchases.', sourceLabel: 'apps.apple.com, The Knot', sourceUrl: 'https://apps.apple.com/us/app/id457941553', read: READ_TODAY }
];

/** The two App Store privacy labels behind The Knot's headline, the rival's first. */
const knotLabels: RivalFact[] = [
  { text: 'The Knot’s App Store privacy label lists, under “Data Used to Track You”: “Contact Info”, “Identifiers” and “Usage Data”. The label says: “The following data may be used to track you across apps and websites owned by other companies”.', sourceLabel: 'The Knot’s listing', sourceUrl: 'https://apps.apple.com/us/app/id457941553', read: READ_23 },
  { text: 'Our app’s App Store privacy label has no “Data Used to Track You” section.', sourceLabel: 'ours', sourceUrl: 'https://apps.apple.com/us/app/id6834891267', read: READ_23 }
];

const aisleFacts: RivalFact[] = [
  { text: 'Aisle Planner’s pricing page lists software for wedding professionals from $54.99 to $244.99 a month, with a “free 30-day trial” that needs a credit card and “Save 10% Annually”.', sourceLabel: 'aisleplanner.com/pricing', sourceUrl: 'https://www.aisleplanner.com/pricing', read: READ_TODAY },
  { text: 'Aisle Planner’s home page says it is “Built for Every Event Professional”.', sourceLabel: 'aisleplanner.com', sourceUrl: 'https://www.aisleplanner.com/', read: READ_TODAY }
];

const appyFacts: RivalFact[] = [
  { text: 'Appy Couple’s pricing page lists its “Website + App + Digital Invites Package” at “$99 per year or $12 a month”.', sourceLabel: 'appycouple.com/pricing', sourceUrl: 'https://www.appycouple.com/pricing/', read: READ_24 },
  { text: 'The same page says: “Custom domains are an additional cost. (Most domains cost US19.99/annually.)”', sourceLabel: 'appycouple.com/pricing', sourceUrl: 'https://www.appycouple.com/pricing/', read: READ_24 }
];

const planningWeddingFacts: RivalFact[] = [
  { text: 'planning.wedding’s pricing page lists premium as a “One-time payment $29 per project”, not a subscription.', sourceLabel: 'planning.wedding/pricing', sourceUrl: 'https://planning.wedding/pricing', read: READ_24 },
  { text: 'The same page says the $29 premium adds unlimited tables, chairs and charts, high-resolution PDF export of the seating chart and supplies, advanced wedding website features such as templates and animations, and up to 1000 photos.', sourceLabel: 'planning.wedding/pricing', sourceUrl: 'https://planning.wedding/pricing', read: READ_24 },
  { text: 'Its free Basic plan lists a guest list, RSVPs and invitations, a wedding website, a checklist, a budget and a seating chart (up to 5 tables, 3 rows of chairs).', sourceLabel: 'planning.wedding/pricing', sourceUrl: 'https://planning.wedding/pricing', read: READ_24 },
  { text: 'It offers premium at no cost to couples “in a challenging financial situation” who reach out to them.', sourceLabel: 'planning.wedding/pricing', sourceUrl: 'https://planning.wedding/pricing', read: READ_24 }
];

const weddingWireFacts: RivalFact[] = [
  { text: 'WeddingWire’s App Store listing shows the app as free, with no in-app purchases listed.', sourceLabel: 'App Store listing', sourceUrl: 'https://apps.apple.com/us/app/id316565575', read: READ_24 },
  { text: 'WeddingWire’s home page says “Start planning your wedding with us, it’s free!”', sourceLabel: 'weddingwire.com', sourceUrl: 'https://www.weddingwire.com/', read: READ_24 },
  { text: 'WeddingWire’s “Deals for Weddings” page lists vendor discounts, some of them for WeddingWire couples. We saw no promo code on it.', sourceLabel: 'weddingwire.com/promotions', sourceUrl: 'https://www.weddingwire.com/promotions', read: READ_24 }
];

/** The two App Store privacy labels behind WeddingWire's headline, the rival's first. */
const weddingWireLabels: RivalFact[] = [
  { text: 'WeddingWire’s App Store privacy label lists, under “Data Used to Track You”: “Contact Info”, “User Content”, “Identifiers”, “Usage Data” and “Diagnostics”. The label says: “The following data may be used to track you across apps and websites owned by other companies”.', sourceLabel: 'WeddingWire’s listing', sourceUrl: 'https://apps.apple.com/us/app/id316565575', read: READ_24 },
  { text: 'Our app’s App Store privacy label has no “Data Used to Track You” section.', sourceLabel: 'ours', sourceUrl: 'https://apps.apple.com/us/app/id6834891267', read: READ_24 }
];

const knotAlternativeFacts: RivalFact[] = [
  { text: 'The Knot’s App Store listing shows the app as free, with no in-app purchases listed.', sourceLabel: 'App Store listing', sourceUrl: 'https://apps.apple.com/us/app/id457941553', read: READ_25 },
  { text: 'The same listing describes digital invitations and guest list management in the app, and calls it “100% free”.', sourceLabel: 'App Store listing', sourceUrl: 'https://apps.apple.com/us/app/id457941553', read: READ_25 }
];

export const promoCodePages: PromoCodePage[] = [
  {
    slug: 'the-knot-promo-code',
    rival: 'The Knot',
    title: 'The Knot promo code? $0 plan',
    headline: 'The Knot’s app lists 3 kinds of data used to track you. Ours lists 0.',
    firstLine: `From each app’s App Store privacy label, read ${READ_23}. Your plan is $0, no account.`,
    labelSources: knotLabels,
    description: 'We don’t sell The Knot codes and aren’t affiliated with it. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'The Knot promo code: a free planner instead',
    rivalFacts: [knotLabels[0], ...knotFacts, knotLabels[1]],
    discountsLead: 'For a current discount on The Knot’s invitations or registry, check The Knot’s own site. We haven’t tested any of its codes. What the App Store listings showed:',
    factsHeading: 'What we read in the App Store listings',
    codeSearch: { read: READ_TODAY, looked: [
      { label: 'The Knot’s App Store listing', url: 'https://apps.apple.com/us/app/id457941553', saw: 'no code shown' },
      { label: 'The Knot’s own promo code article', url: 'https://www.theknot.com/content/the-knot-promo-code', saw: 'on 23 Dec 2026 we saw it list codes for partner brands. Its code for The Knot’s own paper, CYBER50, had ended on 1 Dec 2026. These codes are not tested by us', read: READ_23 }
    ] },
    related: { slug: 'the-knot-alternative', label: 'The Knot alternative: our free planner' },
    faqs: [
      { question: 'Is there a The Knot promo code on this page?', answer: 'None of ours. Dream Wedding doesn’t sell or issue The Knot codes, and we are not affiliated with The Knot. On 23 Dec 2026 we saw that The Knot’s own paper code, CYBER50 (not tested by us), had ended on 1 Dec. What we have is a free wedding planner.' },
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
    factsHeading: 'What we read on Zola’s own pages',
    discountsLead: 'What Zola’s own pages and App Store listing said on the day each was read:',
    faqs: [
      { question: 'Is there a Zola promo code on this page?', answer: 'Only one that Zola showed itself: on 23 Dec 2026 we saw code TINSEL50 on Zola’s own banner, for holiday cards only, not tested by us. It may have ended since. Dream Wedding doesn’t sell or issue Zola codes and is not affiliated with Zola.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'joy-wedding-promo-code',
    rival: 'Joy',
    title: 'Joy wedding promo code? $0 plan',
    headline: 'Skip the code: 0 accounts, 60 seconds, one dated wedding plan.',
    firstLine: 'Joy’s planning tools are free too. Ours starts without signing up.',
    description: 'We don’t sell Joy codes and aren’t affiliated with Joy. Dream Wedding is a free planner: no account, a dated plan from your date, guests and budget.',
    directoryLabel: 'Joy wedding promo code: a free planner instead',
    rivalFacts: joyFacts,
    factsHeading: 'What we read on Joy’s own pages',
    discountsLead: 'What Joy’s own pages said on the day each was read:',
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
  },
  {
    slug: 'appy-couple-promo-code',
    rival: 'Appy Couple',
    title: 'Appy Couple promo code? Plan for $0',
    headline: 'Your wedding plan is $0 here. Appy Couple is $99 a year.',
    headlineFact: appyFacts[0],
    firstLine: 'Free, no account, no email. Appy Couple publishes no code we could find.',
    firstScreenNote: 'Their $99 is a website, app and invites package. No Appy Couple code found 24 Dec 2026.',
    description: 'Your dated wedding plan is $0, no account, no email. Appy Couple publishes a $99 a year price and no code we could find (24 Dec 2026).',
    showPlans: true,
    directoryLabel: 'Appy Couple promo code: a free planner instead',
    rivalFacts: appyFacts,
    factsHeading: 'What Appy Couple costs',
    discountsLead: 'From Appy Couple’s own pricing page:',
    codeSearch: { read: READ_24, looked: [
      { label: 'Appy Couple’s pricing page', url: 'https://www.appycouple.com/pricing/', saw: 'no code shown' },
      { label: 'Appy Couple’s home page', url: 'https://www.appycouple.com/', saw: 'no code shown' },
      { label: 'The coupon sites promocodes.com and shopper.com', saw: 'they list offers that Appy Couple’s own pages do not show, so we repeat none' }
    ] },
    faqs: [
      { question: 'Is there an Appy Couple promo code on this page?', answer: 'We found none published by Appy Couple on 24 Dec 2026, and your $0 plan here needs none. Dream Wedding doesn’t sell, issue or list Appy Couple codes and is not affiliated with Appy Couple.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'planning-wedding-promo-code',
    rival: 'planning.wedding',
    title: 'planning.wedding promo code? $9.99 plan',
    headline: 'Full plan $9.99 once. planning.wedding premium: $29.',
    headlineFact: planningWeddingFacts[0],
    firstLine: 'Free, no account, no email. planning.wedding publishes no code we could find.',
    firstScreenNote: 'Their $29, also one-time, adds unlimited seating charts. No planning.wedding code found 24 Dec 2026.',
    description: 'Full wedding plan $9.99 once; planning.wedding premium is $29. Start free, no account. planning.wedding publishes no code we could find (24 Dec 2026).',
    showPlans: true,
    directoryLabel: 'planning.wedding promo code: a free planner instead',
    rivalFacts: planningWeddingFacts,
    factsHeading: 'What planning.wedding costs',
    discountsLead: 'From planning.wedding’s own pricing page:',
    codeSearch: { read: READ_24, looked: [
      { label: 'planning.wedding’s pricing page', url: 'https://planning.wedding/pricing', saw: 'no code shown' },
      { label: 'planning.wedding’s home page', url: 'https://planning.wedding/', saw: 'no code shown' },
      { label: 'The coupon site greenpromocode.com', saw: 'it lists codes that planning.wedding’s own pages do not show, so we repeat none' }
    ] },
    faqs: [
      { question: 'Is there a planning.wedding promo code on this page?', answer: 'We found none published by planning.wedding on 24 Dec 2026, and you can start your plan here free without one. Dream Wedding doesn’t sell, issue or list planning.wedding codes and is not affiliated with planning.wedding.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'weddingwire-promo-code',
    rival: 'WeddingWire',
    title: 'WeddingWire promo code? $0 plan',
    headline: 'WeddingWire’s app lists 5 kinds of data used to track you. Ours lists 0.',
    firstLine: 'Your dated plan is $0: no code, no account, no email.',
    firstScreenNote: `No WeddingWire code on its home or deals page, ${READ_24}.`,
    labelSources: weddingWireLabels,
    description: 'Your dated wedding plan costs $0: no code to hunt for, no account and no email. No current WeddingWire code found on 24 Dec 2026.',
    directoryLabel: 'WeddingWire promo code: a free planner instead',
    rivalFacts: [weddingWireLabels[0], ...weddingWireFacts, weddingWireLabels[1]],
    factsHeading: 'What WeddingWire costs, where its deals are, and the two privacy labels',
    discountsLead: 'From WeddingWire’s own home page, deals page and App Store listing. WeddingWire is free, so there is no plan price for a code to cut:',
    showPlans: true,
    codeSearch: { read: READ_24, looked: [
      { label: 'WeddingWire’s home page', url: 'https://www.weddingwire.com/', saw: 'no code shown' },
      { label: 'WeddingWire’s “Deals for Weddings” page', url: 'https://www.weddingwire.com/promotions', saw: 'vendor discounts, no WeddingWire promo code' },
      { label: 'WeddingWire’s App Store listing', url: 'https://apps.apple.com/us/app/id316565575', saw: 'no code shown' },
      { label: 'WeddingWire’s Black Friday article', url: 'https://www.weddingwire.com/wedding-ideas/black-friday-wedding-deals', saw: 'dated November 2022; its old invitation codes are not repeated here' }
    ] },
    faqs: [
      { question: 'Is there a WeddingWire promo code on this page?', answer: 'We found no current one published by WeddingWire on 24 Dec 2026, and your $0 plan here needs none. Dream Wedding doesn’t sell, issue or list WeddingWire codes and is not affiliated with WeddingWire.' },
      { question: 'What does Dream Wedding do?', answer: 'It turns your wedding date, guest count and budget into a dated plan. It doesn’t sell invitations, a registry or a wedding website.' }
    ]
  },
  {
    slug: 'the-knot-alternative',
    kind: 'alternative',
    rival: 'The Knot',
    title: 'The Knot alternative: free, no account',
    headline: 'The Knot alternative: $0 and 60 seconds to your dated plan.',
    firstLine: `Free here with no account (The Knot’s app is free too); an optional full plan is $${APP_FULL_PLAN.priceUsd} once. Need RSVPs or a website? Pick Joy, Zola or WeddingWire.`,
    description: 'Free The Knot alternatives: Zola, Joy, WeddingWire and our dated plan with no account. Which to pick, read 25 Dec 2026. Not affiliated.',
    directoryLabel: 'The Knot alternative: a free planner with no account',
    rivalFacts: knotAlternativeFacts,
    factsHeading: 'What The Knot costs',
    discountsLead: 'From The Knot’s own App Store listing:',
    planNote: 'The Knot does more with guests and invitations. Pick us for a dated plan with no account.',
    showPlans: true,
    comparison: { read: READ_25, sourceLabel: 'The Knot’s App Store listing', sourceUrl: 'https://apps.apple.com/us/app/id457941553', rows: [
      { what: 'Price', theirs: 'Free; no in-app purchases listed', ours: `Free dated tasks; full plan $${APP_FULL_PLAN.priceUsd} once` },
      { what: 'Digital invitations', theirs: 'Yes', ours: 'No' },
      { what: 'Guest list and RSVPs', theirs: 'Yes, with replies', ours: 'A guest count; no RSVPs' },
      { what: 'Registry', theirs: 'Yes', ours: 'No' },
      { what: 'Wedding website', theirs: 'Yes', ours: 'No' },
      { what: 'Finding vendors', theirs: 'Yes', ours: 'No' },
      { what: 'Seating chart', theirs: 'Yes, interactive', ours: 'Not in the full plan' },
      { what: 'Budget and payments', theirs: 'A budget tool', ours: 'Payment schedule in the full plan' },
      { what: 'Dated plan with no account', theirs: 'We didn’t check', ours: 'Yes' }
    ] },
    related: { slug: 'the-knot-promo-code', label: 'The Knot promo code: what we found' },
    others: [
      { name: 'Zola', price: 'Free app; it lists paid extras, such as a Seating Chart at $14.99.', has: 'Wedding website, invitations, registry, RSVPs, vendors, a budget tool and a checklist with reminders. It says its guest list manager is “100% free to use”.', read: READ_25, sources: [
        { label: 'App Store listing', url: 'https://apps.apple.com/us/app/zola-wedding-planner/id852691916' },
        { label: 'planning tools page', url: 'https://www.zola.com/wedding-planning' },
        { label: 'guest list page', url: 'https://www.zola.com/wedding-planning/guests' }
      ] },
      { name: 'Joy', price: '“Joy is free to use.” Paid upgrades are optional, such as a custom domain.', has: 'Wedding website, online RSVP, digital invites, registry, unlimited guests and more than one editor.', read: READ_25, sources: [
        { label: 'pricing page', url: 'https://withjoy.com/pricing/' }
      ] },
      { name: 'WeddingWire', price: '“Our Wedding Planning Tools are totally free!” It asks you to create a free account.', has: 'A checklist built from your wedding date, budget, guest list and RSVPs, drag-and-drop seating chart, vendor search, website and registry.', read: READ_25, sources: [
        { label: 'planning tools page', url: 'https://www.weddingwire.com/wedding-planning.html' },
        { label: 'App Store listing', url: 'https://apps.apple.com/us/app/id316565575' }
      ] }
    ],
    pick: [
      { want: 'A wedding website with online RSVP', choose: 'Joy or Zola.' },
      { want: 'A checklist from your date, a seating chart and vendors in one free account', choose: 'WeddingWire.' },
      { want: 'You already like The Knot’s guest list', choose: 'Stay. Its app is free, and you can use a dated plan from here beside it.' },
      { want: 'A dated plan and a budget split with no account', choose: 'Dream Wedding. Its planner has no guest list, RSVPs, website or registry.' },
      { want: 'Only a list you control', choose: 'A free spreadsheet. You work out the dates yourself.' }
    ],
    guestMove: {
      before: 'First look for a way to download your list from The Knot as a spreadsheet. We could not open The Knot’s website to check that step, so we don’t promise it. Open the file and count the names before you change or close anything.',
      facts: [
        { text: 'Zola: click Add Guests, then Upload Spreadsheet. It says you can upload it “exactly as it’s currently formatted”.', sourceLabel: 'Zola help', sourceUrl: 'https://www.zola.com/faq/360038289992-How-do-I-add-guests-from-a-spreadsheet-to-my-guest-list-', read: READ_25 },
        { text: 'Joy: go to Guest List, Add Guests, Upload Spreadsheet and add a CSV file. The column headings must match Joy’s template exactly.', sourceLabel: 'Joy help', sourceUrl: 'https://withjoy.com/help/en/articles/8309207-importing-and-exporting-your-guest-list', read: READ_25 }
      ],
      after: 'We did not check how WeddingWire imports a list. Dream Wedding’s planner keeps a guest count only. Our Seating Chart Maker is a paid file with a guest list you fill in yourself; it collects no RSVPs.'
    },
    faqs: [
      { question: 'Which free wedding planner should I pick instead of The Knot?', answer: 'For a wedding website with online RSVP, Joy or Zola. For a checklist, seating chart and vendor search in one free account, WeddingWire. For a dated plan with no account, Dream Wedding, whose planner has no guest list or RSVPs.' },
      { question: 'Can I move my guest list from The Knot?', answer: 'Zola and Joy both take a spreadsheet upload. Check that you can download your list from The Knot first; we could not open its website to confirm that step. Dream Wedding’s planner keeps a guest count only.' },
      { question: 'Is Dream Wedding part of The Knot?', answer: 'No. Dream Wedding is not affiliated with The Knot, and we don’t sell or issue The Knot codes.' },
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
/** Every dated claim a page makes about a rival: its facts, its code search and its side-by-side table.
 *  A code search names places, some of them unlinked on purpose, so it needs a date but no single source. */
function datedRivalClaims(page: PromoCodePage): { what: string; read: string; sourceUrl: string | null }[] {
  return [
    ...page.rivalFacts.map((fact) => ({ what: fact.text.slice(0, 40), read: fact.read, sourceUrl: fact.sourceUrl })),
    ...(page.codeSearch ? [{ what: 'where we looked for a code', read: page.codeSearch.read, sourceUrl: null }] : []),
    ...(page.codeSearch?.looked ?? []).flatMap((place) => place.read ? [{ what: place.label, read: place.read, sourceUrl: place.url ?? null }] : []),
    ...(page.comparison ? [{ what: 'side-by-side table', read: page.comparison.read, sourceUrl: page.comparison.sourceUrl }] : []),
    ...(page.others ?? []).flatMap((tool) => (tool.sources.length ? tool.sources.map((source) => source.url) : ['']).map((url) => ({ what: tool.name, read: tool.read, sourceUrl: url }))),
    ...(page.guestMove?.facts ?? []).map((fact) => ({ what: fact.text.slice(0, 40), read: fact.read, sourceUrl: fact.sourceUrl }))
  ];
}

const ageInDays = (now: number, read: string) => (now - readDateMs(read)) / 86_400_000;

/** Claims that fail the build: no https source link, or a read date that is unreadable or in the future. */
export function brokenRivalClaims(now: number, pages: PromoCodePage[] = promoCodePages): string[] {
  return pages.flatMap((page) => datedRivalClaims(page)
    .filter((claim) => !(ageInDays(now, claim.read) >= 0) || (claim.sourceUrl !== null && !/^https:\/\//.test(claim.sourceUrl)))
    .map((claim) => `${page.slug}: ${claim.what}`));
}

/** Claims due a re-read, one line each naming the page and date. Age never fails a build: the page still
 *  shows the true day each claim was read. */
export function agedRivalClaims(now: number, pages: PromoCodePage[] = promoCodePages): string[] {
  return pages.flatMap((page) => datedRivalClaims(page)
    .filter((claim) => ageInDays(now, claim.read) > RIVAL_FACT_WARN_AGE_DAYS)
    .map((claim) => `${page.slug}: "${claim.what}" was read ${claim.read}, ${Math.floor(ageInDays(now, claim.read))} days ago. Read the source again and update the date.`));
}

/** Prints each aged claim as a GitHub Actions warning. */
export function warnAgedRivalClaims(now: number, warn: (line: string) => void = console.warn, pages: PromoCodePage[] = promoCodePages): void {
  for (const line of agedRivalClaims(now, pages)) warn(`::warning title=Rival fact due a re-read::${line}`);
}
