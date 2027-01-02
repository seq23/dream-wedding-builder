// The "<rival> promo code", "<rival> alternative" and "is <rival> free" pages (panel 28 Dec 2026:
// ~/Work/tasks/panel-promo-review-dw-1228.md).
//
// A person who types "zola promo code" at a checkout gets the code question answered first, then sees the
// same job done here, side by side, and a way to start.
//
// Rules this file enforces through tests/unit/promo-code-pages.test.tsx:
//  - Every fact about a rival comes from the rival's own page or store listing, linked, with the day we
//    read it (the one exception, the announced sale of Zola, is a trade report and is named as one).
//    Offers change, so a claim says what we saw on that day, never what is true now.
//  - We sell no code and imply no invitation, registry or website sale. A rival's code appears only as
//    quoted from the rival's own page, dated, and marked "not tested by us".
//  - Our side of every table is something the free planner or the app does today. No price of ours beyond
//    $0 for the dated plan is printed, and no page says the paid plan can be bought.
//
// Plain data on purpose: no alias imports, so a script can load it.

export interface Source { label: string; url: string }

export interface RivalFact {
  /** What the rival's own page says, quoted or closely paraphrased. */
  text: string;
  /** The rival page it came from. */
  sourceLabel: string;
  sourceUrl: string;
  /** The day we read it, e.g. "19 Dec 2026". Past RIVAL_FACT_WARN_AGE_DAYS the tests warn; they never fail for age. */
  read: string;
}

/** One line of the side-by-side table: their cell is sourced, ours is something we do today. */
/** `also` is the second page a cell rests on, when one page cannot show all of it. */
export interface CompareRow { what: string; theirs: string; ours: string; source: Source; also?: Source; read?: string }

export interface PromoCodePage {
  slug: string;
  /** 'promo' answers "<rival> promo code", 'alternative' "<rival> alternative", 'free' "is <rival> free". */
  kind?: 'alternative' | 'free';
  /** The brand name as the searcher types it, e.g. "The Knot". */
  rival: string;
  /** The company we say we are not affiliated with, when it is not the brand name itself. */
  owner?: string;
  title: string;
  description: string;
  /** Short link text for the footer directory (an inbound link on its own host). */
  directoryLabel: string;
  /** The words searched, shown above the H1 and in the breadcrumb. */
  search: string;
  headline: string;
  /** The answer to the searched question, directly under the H1. */
  answer: string;
  answerLinks: Source[];
  /** Conditions of the answer, in small type under it. */
  answerNote?: string;
  /** The dated fact behind a rival number in the H1, shown with its source on the first screen. */
  headlineFact?: RivalFact;
  /** The App Store privacy labels a headline compares, linked and dated on the first screen. */
  labelSources?: RivalFact[];
  /** The heading over the table: "Like <rival>? ...". */
  likeHeading: string;
  comparison: { read: string; rows: CompareRow[] };
  /** Who is better served by the rival. */
  stay?: string;
  sections: { heading: string; lead?: string; facts: RivalFact[] }[];
  /** Where we looked for a public code and what each place showed. */
  codeSearch?: { read: string; looked: { label: string; url?: string; saw: string; read?: string }[] };
  /** Which tool to pick for which want. */
  pick?: { want: string; choose: string }[];
  /** How to move a guest list to another tool, each tool's own words linked. */
  guestMove?: { before: string; facts: RivalFact[]; after: string };
  faqs: { question: string; answer: string }[];
  related: { slug: string; label: string }[];
}

export const PROMO_BUTTON = 'Open the free wedding planner ›';
export const COMPARED_SLUG = 'wedding-planning-apps-compared';

/** The one small line, as it must read on the first screen. */
export const disclosureLine = (rival: string, owner: string = rival) => `We don’t sell ${rival} codes. Dream Wedding is not affiliated with ${owner}.`;

/** How many days old a dated rival claim may be before the tests warn somebody to re-read the page. */
export const RIVAL_FACT_WARN_AGE_DAYS = 7;

const READ_24 = '24 Dec 2026';
const READ_25 = '25 Dec 2026';
const READ = '28 Dec 2026';

const src = (label: string, url: string): Source => ({ label, url });
const fact = (text: string, sourceLabel: string, sourceUrl: string, read: string = READ): RivalFact => ({ text, sourceLabel, sourceUrl, read });

const OUR_APP_LISTING = 'https://apps.apple.com/us/app/id6834891267';

// Our cells. Each is something weddingplannerfree.com/free-wedding-planner or the app does today.
const OURS = {
  price: '$0 for the dated plan',
  start: 'No account, no email',
  checklist: 'Core tasks dated back from your day',
  budget: 'Splits your number across the wedding, on the website',
  ownTasks: 'Add your own and tick them off',
  app: 'iPhone and Android',
  calendar: 'Your open tasks as a calendar file, on the website',
  vendorQuestions: 'Questions to ask each vendor, on the website'
};

const zolaIos = src('Zola’s App Store listing', 'https://apps.apple.com/us/app/zola-wedding-planner/id852691916');
const zolaPlanning = src('zola.com/wedding-planning', 'https://www.zola.com/wedding-planning');
const zolaRows: CompareRow[] = [
  { what: 'Price', theirs: 'Free, with paid extras such as a Seating Chart at $14.99', ours: OURS.price, source: zolaIos },
  { what: 'Checklist', theirs: 'Yes, with reminders', ours: OURS.checklist, source: zolaPlanning },
  { what: 'Budget', theirs: 'Tracks expenses, with due-date reminders', ours: OURS.budget, source: zolaPlanning },
  { what: 'Your own tasks', theirs: 'Yes, with “Add Task”', ours: OURS.ownTasks, source: src('Zola help', 'https://www.zola.com/faq/115002148392-how-do-i-add-a-task-to-my-checklist-edit-a-task-delete-a-task-or-complete-') },
  { what: 'App', theirs: 'iPhone app', ours: OURS.app, source: zolaIos },
  { what: 'Plus: your tasks as a calendar file', theirs: 'Checklist prints or downloads on a computer', ours: OURS.calendar, source: src('Zola help', 'https://www.zola.com/faq/115002148552-can-i-download-my-wedding-checklist-') },
  { what: 'Plus: no account', theirs: 'Setup asks for an email, or a Google or Apple sign-in', ours: OURS.start, source: src('Zola’s setup page', 'https://www.zola.com/wedding/onboard/wedding-planning') }
];

const zolaIapFacts: RivalFact[] = [
  fact('Zola’s App Store listing shows a free app with paid extras: Seating Chart $14.99; Premium SMS $59.99 and $79.99; Website Animations $1.99, $3.99, $5.99 and $9.99; Disposable Camera for 150 guests $39.99.', 'apps.apple.com, Zola', zolaIos.url),
  fact('Zola’s help page for cash-fund givers says: “When checking out with a credit card on Zola, there is a small 2.5% handling fee.”', 'zola.com/faq', 'https://www.zola.com/faq/115002838152')
];
const zolaFreeFacts: RivalFact[] = [
  fact('Zola says its wedding websites are free to create; a custom domain from Zola starts at $17.99.', 'zola.com/wedding-planning/website', 'https://www.zola.com/wedding-planning/website'),
  fact('Zola offers up to five free invitation samples. Its save the dates start at $0.99.', 'zola.com/wedding-planning/paper', 'https://www.zola.com/wedding-planning/paper'),
  fact('Zola’s help page says you can try the seating chart free with up to 15 guests.', 'Zola help', 'https://www.zola.com/faq/360038917171-how-do-i-use-the-zola-seating-chart-')
];
const zolaSale = fact('The Knot Worldwide’s agreement to buy Zola was announced on 14 Oct 2026. The report says it is subject to closing conditions, including regulatory approvals, and that Zola is expected to stay a separate brand.', 'PYMNTS', 'https://www.pymnts.com/cpi-posts/the-knot-to-acquire-rival-zola-amid-growing-regulatory-scrutiny/');

const knotIos = src('The Knot’s App Store listing', 'https://apps.apple.com/us/app/id457941553');
const knotRows: CompareRow[] = [
  { what: 'Price', theirs: 'Free; no in-app purchases listed', ours: OURS.price, source: knotIos },
  { what: 'Data used to track you', theirs: 'Contact Info, Identifiers, Usage Data', ours: 'No such section on our label', source: knotIos },
  { what: 'Budget', theirs: 'A budget tool', ours: OURS.budget, source: knotIos },
  { what: 'App', theirs: 'iPhone and Android', ours: OURS.app, source: src('Google Play, The Knot', 'https://play.google.com/store/apps/details?id=com.xogrp.planner') }
];
const knotLabels: RivalFact[] = [
  fact('The Knot’s App Store privacy label lists, under “Data Used to Track You”: “Contact Info”, “Identifiers” and “Usage Data”.', 'The Knot’s listing', knotIos.url),
  fact('Our app’s App Store privacy label has no “Data Used to Track You” section.', 'ours', OUR_APP_LISTING)
];

const joyIos = src('Joy’s App Store listing', 'https://apps.apple.com/us/app/joy-wedding-planner-website/id994411720');
const joyPlay = src('Google Play, Joy', 'https://play.google.com/store/apps/details?id=com.withjoy.joy');
const joyPricing = src('withjoy.com/pricing', 'https://withjoy.com/pricing/');

const aislePricing = src('aisleplanner.com/pricing', 'https://www.aisleplanner.com/pricing');
const aisleHome = src('aisleplanner.com', 'https://www.aisleplanner.com/');

const appyPricing = src('appycouple.com/pricing', 'https://www.appycouple.com/pricing/');

const pwPricing = src('planning.wedding/pricing', 'https://planning.wedding/pricing');
const pwChecklist = src('planning.wedding/checklist', 'https://planning.wedding/checklist');

const wwIos = src('WeddingWire’s App Store listing', 'https://apps.apple.com/us/app/id316565575');
const wwTools = src('weddingwire.com planning tools', 'https://www.weddingwire.com/wedding-planning.html');
const weddingWireLabels: RivalFact[] = [
  fact('WeddingWire’s App Store privacy label lists, under “Data Used to Track You”: “Contact Info”, “User Content”, “Identifiers”, “Usage Data” and “Diagnostics”.', 'WeddingWire’s listing', wwIos.url),
  fact('Our app’s App Store privacy label has no “Data Used to Track You” section.', 'ours', OUR_APP_LISTING)
];

const noPromoOfOurs = { question: 'Is there a Dream Wedding promo code?', answer: 'No. Dream Wedding has no promo codes, and this page does not sell a code for any other company. The dated plan is $0 and needs no account or email to start, so there is nothing to enter. Put in your wedding date and your tasks are dated back from it. The printable copy asks for your email once.' };
const compared = { slug: COMPARED_SLUG, label: 'Wedding planning apps compared' };

export const promoCodePages: PromoCodePage[] = [
  {
    slug: 'the-knot-promo-code',
    rival: 'The Knot',
    owner: 'The Knot Worldwide',
    title: 'The Knot promo code? $0 plan',
    description: 'The last code we saw for The Knot’s own paper, CYBER50, ended 1 Dec 2026. See what is free on The Knot, and a $0 dated plan with no account.',
    directoryLabel: 'The Knot promo code: a free planner instead',
    search: 'The Knot promo code',
    headline: 'The Knot’s app lists 3 kinds of data used to track you. Ours lists 0.',
    answer: 'The last Knot paper code we saw, CYBER50, ended 1 Dec 2026.',
    answerLinks: [src('The Knot’s code article', 'https://www.theknot.com/content/the-knot-promo-code')],
    answerNote: `Read ${READ} on theknot.com.`,
    labelSources: knotLabels,
    likeHeading: 'Like The Knot? A budget and a free app, with 0 kinds of data used to track you.',
    comparison: { read: READ, rows: knotRows },
    stay: 'You want a registry, invitations and vendor search in one account, or an interactive seating chart.',
    sections: [
      { heading: 'What does The Knot cost?', facts: [
        fact('The Knot’s App Store listing shows a free app and lists no in-app purchases.', 'apps.apple.com, The Knot', knotIos.url)
      ] },
      { heading: 'What is free on The Knot?', facts: [
        fact('The listing describes digital invitations and guest list management in the app, and calls it “100% free”.', 'apps.apple.com, The Knot', knotIos.url)
      ] },
      { heading: 'Is there anything to cancel with The Knot?', lead: 'The app lists nothing to subscribe to. For an invitation or registry order, check The Knot’s own terms for that order.', facts: [] },
      { heading: 'Who owns The Knot, and is WeddingWire the same company?', facts: [
        fact('A trade report of 14 Oct 2026 lists The Knot and WeddingWire in the same company, The Knot Worldwide.', 'PYMNTS', zolaSale.sourceUrl)
      ] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'The Knot’s App Store listing', url: knotIos.url, saw: 'no code shown' },
      { label: 'The Knot’s own promo code article', url: 'https://www.theknot.com/content/the-knot-promo-code', saw: `it lists codes for partner brands. Its code for The Knot’s own paper, CYBER50, ended on 1 Dec 2026. We have not tested any of them`, read: READ }
    ] },
    faqs: [
      { question: 'Is there a The Knot discount code?', answer: `We saw no current one for The Knot’s own orders. Its code for its own paper, CYBER50, had ended on 1 Dec 2026 when we read The Knot’s promo code article on ${READ}. That article also listed partner-brand codes, which we have not tested, so check the dates shown there.` },
      { question: 'Does The Knot have a referral code?', answer: `We saw no referral code on The Knot’s App Store listing or its promo code article on ${READ}. The listing shows a free app with no in-app purchases listed, and the article lists codes for partner brands. Offers change, so read both pages again before you order anything.` },
      { question: 'Is there a The Knot student discount?', answer: `We saw no student discount on The Knot’s App Store listing or its promo code article on ${READ}. We checked those two places only. The app itself is listed as free, so a code would matter for paper or other orders, where The Knot’s own terms for that order apply.` },
      noPromoOfOurs
    ],
    related: [{ slug: 'the-knot-alternative', label: 'The Knot alternative: which to pick' }, { slug: 'weddingwire-promo-code', label: 'WeddingWire promo code: what we found' }, compared]
  },
  {
    slug: 'zola-promo-code',
    rival: 'Zola',
    title: 'Zola promo code? $0 plan',
    description: 'Zola shows TINSEL50 for holiday cards (read 28 Dec 2026). Zola and our free planner side by side: a dated plan in 60 seconds, no account.',
    directoryLabel: 'Zola promo code: a free planner instead',
    search: 'Zola promo code',
    headline: 'Zola promo code? Your dated wedding plan in 60 seconds, no account.',
    answer: 'Zola’s code TINSEL50: 50% off holiday card orders of $10 or more.',
    answerLinks: [src('Zola’s page', 'https://www.zola.com/wedding-planning/paper')],
    answerNote: `Zola’s code, seen on a computer ${READ}, not tested by us. One use, through 15 Jan 2027. Zola also shows 20% off its registry after the wedding.`,
    likeHeading: 'Like Zola? A free wedding checklist and budget, plus more, with no account.',
    comparison: { read: READ, rows: zolaRows },
    stay: 'You want a registry, a wedding website and RSVPs in one place, or printed invitations with samples first.',
    sections: [
      { heading: 'What does Zola cost?', lead: 'Zola is free to start. These are the charges we read on its own pages:', facts: zolaIapFacts },
      { heading: 'What is free on Zola?', facts: zolaFreeFacts },
      { heading: 'Is there anything to cancel with Zola?', lead: 'Each paid app extra we read is listed with one price and no monthly or yearly period. For a paper or registry order, check Zola’s terms for that order.', facts: [zolaSale] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'Zola’s paper page, on a computer', url: 'https://www.zola.com/wedding-planning/paper', saw: 'a TINSEL50 banner for holiday cards' },
      { label: 'Zola’s home page', url: 'https://www.zola.com/', saw: '“20% off post-wedding” on the registry, and the TINSEL50 banner on a computer' },
      { label: 'Zola’s App Store listing', url: zolaIos.url, saw: 'no code shown' }
    ] },
    faqs: [
      { question: 'Is there a Zola discount code?', answer: `On ${READ} Zola showed TINSEL50 for 50% off holiday card orders of $10 or more, one use, through 15 Jan 2027. It is for cards and paper, not for gifts or cash funds. Zola also showed 20% off its registry after the wedding. We have not tested the code.` },
      { question: 'Does Zola have a referral code?', answer: `We saw no referral code on Zola’s home, planning and help pages on ${READ}. What we did see was the TINSEL50 banner for holiday cards and a 20% post-wedding discount on the registry. Offers change, so read Zola’s own pages again on the day you order.` },
      { question: 'Is there a Zola student discount?', answer: `We saw no student discount on Zola’s home, planning and help pages on ${READ}. Zola’s planning tools, checklist and budget are free to use without one. Paper orders and the app’s paid extras, such as the $14.99 Seating Chart, are where a discount would matter, so check their terms first.` },
      noPromoOfOurs
    ],
    related: [{ slug: 'is-zola-free', label: 'Is Zola free? Each paid extra' }, { slug: 'zola-alternative', label: 'Zola alternative' }, { slug: 'zola-vs-the-knot', label: 'Zola vs The Knot' }, compared]
  },
  {
    slug: 'joy-wedding-promo-code',
    rival: 'Joy',
    title: 'Joy wedding promo code? $0 plan',
    description: 'On 28 Dec 2026 we saw no promo code on Joy’s home page. See Joy’s newlywed discount and giveaway, and a $0 dated plan with no account.',
    directoryLabel: 'Joy wedding promo code: a free planner instead',
    search: 'Joy wedding promo code',
    headline: 'Joy wedding promo code? Skip it: 0 accounts, 1 dated plan.',
    answer: `We saw no Joy promo code on ${READ}. Joy lists a 20% newlywed discount.`,
    answerLinks: [src('Joy’s registry page', 'https://withjoy.com/registry/'), src('Joy’s giveaway rules', 'https://withjoy.com/sweepstakes/')],
    likeHeading: 'Like Joy? Free planning and a budget, plus more, with no sign-up.',
    comparison: { read: READ, rows: [
      { what: 'Price', theirs: '“Joy is free to use”; upgrades are optional', ours: OURS.price, source: joyPricing },
      { what: 'To start', theirs: 'An account by email or Facebook', ours: OURS.start, source: src('withjoy.com/wedding-website', 'https://withjoy.com/wedding-website/') },
      { what: 'Budget', theirs: 'A free budget tracker: budgeted and actual', ours: OURS.budget, source: src('Joy’s budget article', 'https://withjoy.com/blog/wedding-budget-tracker/') },
      { what: 'Checklist', theirs: 'A month-by-month planning checklist guide', ours: OURS.checklist, source: src('Joy’s planning timeline article', 'https://withjoy.com/blog/wedding-planning-timeline/') },
      { what: 'App', theirs: 'iPhone and Android', ours: OURS.app, source: joyIos, also: joyPlay },
      { what: 'Plus: your tasks as a calendar file', theirs: '“Add to Calendar” buttons for wedding events', ours: OURS.calendar, source: src('Joy help', 'https://withjoy.com/help/en/?q=calendar') }
    ] },
    stay: 'You want a free wedding website with RSVPs and unlimited guests, or several people editing together.',
    sections: [
      { heading: 'What does Joy cost?', facts: [
        fact('Joy’s pricing page says “Joy is free to use.” It says Joy earns money when guests buy registry items it sells, and from optional upgrades such as custom domain names and text messaging.', 'withjoy.com/pricing', joyPricing.url)
      ] },
      { heading: 'What is free on Joy?', facts: [
        fact('The same page lists unlimited guests, multiple editor accounts and a planning dashboard.', 'withjoy.com/pricing', joyPricing.url),
        fact('Joy’s registry page lists “20% Off Newlywed Discounts” on eligible items.', 'withjoy.com/registry', 'https://withjoy.com/registry/')
      ] },
      { heading: 'Is there anything to cancel with Joy?', lead: 'Joy’s pricing page says Joy is free to use, and we saw no subscription on it. For an upgrade or a paper order, check Joy’s terms for that order.', facts: [
        fact('Joy’s Season for Sharing Joy giveaway is Joy’s own, not ours. Its rules list prizes up to $50K and an end of 31 Dec 2026 at 11:59 PM PT, for ages 18 and over in the US (not New York or Florida) and Canada (not Quebec).', 'withjoy.com/sweepstakes', 'https://withjoy.com/sweepstakes/')
      ] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'Joy’s home page', url: 'https://withjoy.com/', saw: 'no code, and the giveaway' },
      { label: 'Joy’s registry page', url: 'https://withjoy.com/registry/', saw: 'the newlywed discount, no code to type' },
      { label: 'Joy’s pricing page', url: joyPricing.url, saw: 'no code shown' }
    ] },
    faqs: [
      { question: 'Is there a Joy discount code?', answer: `We saw no code to type on Joy’s home, registry or pricing page on ${READ}. Joy’s registry page lists a 20% newlywed discount on eligible items. Joy’s pricing page says Joy is free to use, with optional upgrades such as custom domain names and text messaging, so check what an upgrade costs before ordering.` },
      { question: 'Does Joy have a referral code?', answer: `We saw no referral code on Joy’s home, registry, pricing and website pages on ${READ}. Joy was running its own Season for Sharing Joy giveaway, which is not a referral code and is not ours. Its rules list an end of 31 Dec 2026 and limits on who can enter, so read them first.` },
      { question: 'Is there a Joy student discount?', answer: `We saw no student discount on Joy’s home, registry, pricing and website pages on ${READ}. Joy’s pricing page says Joy is free to use, and it lists unlimited guests and multiple editor accounts. The discount we did see is the 20% newlywed discount on eligible registry items, which is not a student offer.` },
      noPromoOfOurs
    ],
    related: [compared, { slug: 'zola-promo-code', label: 'Zola promo code: what we found' }]
  },
  {
    slug: 'aisle-planner-promo-code',
    rival: 'Aisle Planner',
    title: 'Aisle Planner promo code? $0',
    description: 'Aisle Planner is software for wedding professionals, from $54.99 a month (read 28 Dec 2026). Planning your own wedding? This dated plan is $0.',
    directoryLabel: 'Aisle Planner promo code: a free planner instead',
    search: 'Aisle Planner promo code',
    headline: 'Aisle Planner starts at $54.99 a month. This plan is $0.',
    answer: `We saw no promo code on ${READ}. There is a 30-day trial, card required.`,
    answerLinks: [aislePricing],
    headlineFact: fact('Aisle Planner’s pricing page starts at $54.99 a month.', 'aisleplanner.com/pricing', aislePricing.url),
    likeHeading: 'Like Aisle Planner? A checklist and a budget, plus more, for $0.',
    comparison: { read: READ, rows: [
      { what: 'Price', theirs: 'From $54.99 a month', ours: '$0, for one couple', source: aislePricing },
      { what: 'Checklist', theirs: 'From the $74.99 a month plan', ours: OURS.checklist, source: aislePricing },
      { what: 'Budget', theirs: 'From the $74.99 a month plan', ours: OURS.budget, source: aislePricing },
      { what: 'Calendar', theirs: 'Syncs with outside calendars', ours: OURS.calendar, source: aislePricing },
      { what: 'Plus: no card, no account', theirs: '30-day trial, credit card required', ours: OURS.start, source: aislePricing },
      { what: 'Plus: made for couples', theirs: 'Built for event professionals', ours: 'One wedding: yours', source: aisleHome },
      { what: 'Vendor questions', theirs: 'Questionnaires to send clients', ours: OURS.vendorQuestions, source: aislePricing }
    ] },
    stay: 'You plan weddings for clients, or your planner invited you to their Aisle Planner account.',
    sections: [
      { heading: 'What does Aisle Planner cost?', lead: 'These are business plans, priced by how many weddings you run:', facts: [
        fact('From $54.99 a month (sales tools only, no project tools), with project tools from $74.99 a month and larger plans up to $244.99 a month. “Save 10% Annually.”', 'aisleplanner.com/pricing', aislePricing.url)
      ] },
      { heading: 'What is free on Aisle Planner?', facts: [
        fact('“All plans come with a free 30-day trial — just add a credit card to get started.” We saw no free plan.', 'aisleplanner.com/pricing', aislePricing.url)
      ] },
      { heading: 'Is there anything to cancel with Aisle Planner?', facts: [
        fact('The pricing page says you can “upgrade, downgrade, or cancel anytime.” Cancel before the trial ends if you do not want to pay.', 'aisleplanner.com/pricing', aislePricing.url),
        fact('Its home page says it is “Built for Every Event Professional”.', 'aisleplanner.com', aisleHome.url)
      ] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'Aisle Planner’s pricing page', url: aislePricing.url, saw: 'no code shown' },
      { label: 'Aisle Planner’s home page', url: aisleHome.url, saw: 'no code shown' }
    ] },
    faqs: [
      { question: 'Is there an Aisle Planner discount code?', answer: `We saw no code on its home or pricing page on ${READ}. The discount its pricing page shows is 10% for paying yearly. Plans start at $54.99 a month and it is software for event professionals, with a 30-day trial that asks for a credit card, so cancel before the trial ends.` },
      { question: 'Does Aisle Planner have a referral code?', answer: `We saw no referral code on its home or pricing page on ${READ}. The pricing page offers a free 30-day trial with a credit card and a 10% saving for paying yearly, and it says you can upgrade, downgrade or cancel anytime. Read that page again before you sign up.` },
      { question: 'Is there an Aisle Planner student discount?', answer: `We saw no student discount on its home or pricing page on ${READ}. Its home page says it is built for event professionals, so its prices are business plans, priced by how many weddings you run. A couple planning their own wedding can use a $0 dated plan instead, with no card.` },
      noPromoOfOurs
    ],
    related: [compared, { slug: 'planning-wedding-promo-code', label: 'planning.wedding promo code: what we found' }]
  },
  {
    slug: 'appy-couple-promo-code',
    rival: 'Appy Couple',
    title: 'Appy Couple promo code? Plan for $0',
    description: 'We found no code on Appy Couple’s own pages on 28 Dec 2026. Its package is $99 a year or $12 a month. A dated wedding plan here is $0.',
    directoryLabel: 'Appy Couple promo code: a free planner instead',
    search: 'Appy Couple promo code',
    headline: 'Your wedding plan is $0 here. Appy Couple is $99 a year.',
    answer: `We found no code on Appy Couple’s pages on ${READ}.`,
    answerLinks: [appyPricing],
    headlineFact: fact('Appy Couple’s $99 a year is its “Website + App + Digital Invites Package”: a website, a guest app and invites.', 'appycouple.com/pricing', appyPricing.url),
    likeHeading: 'Like Appy Couple? Timeline and budget help, for $0.',
    comparison: { read: READ, rows: [
      { what: 'Price', theirs: '$99 a year or $12 a month', ours: OURS.price, source: appyPricing },
      { what: 'Paying', theirs: 'Every year or every month', ours: 'Nothing to renew', source: appyPricing },
      { what: 'Timeline', theirs: 'A timeline and checklist guide, by months', ours: OURS.checklist, source: src('appycouple.com/timeline', 'https://www.appycouple.com/timeline/') },
      { what: 'Budget', theirs: 'A budget spreadsheet in Google Sheets, with average benchmarks', ours: OURS.budget, source: src('appycouple.com/budget', 'https://www.appycouple.com/budget/') },
      { what: 'App', theirs: 'iPhone and Android', ours: OURS.app, source: src('Google Play, Appy Couple', 'https://play.google.com/store/apps/details?id=com.appycouple.android') }
    ] },
    stay: 'You want a designed wedding website and a guest app, with matching digital invites and RSVPs.',
    sections: [
      { heading: 'What does Appy Couple cost?', facts: [
        fact('“$99 per year or $12 a month.” Twelve months at $12 is $144, so paying yearly saves $45 over a full year.', 'appycouple.com/pricing', appyPricing.url),
        fact('“Custom domains are an additional cost. (Most domains cost US19.99/annually.)” Matching print invitations are sold separately.', 'appycouple.com/pricing', appyPricing.url)
      ] },
      { heading: 'What is free on Appy Couple?', facts: [
        fact('Its timeline guide and its budget spreadsheet are pages you can read without the paid package.', 'appycouple.com/timeline', 'https://www.appycouple.com/timeline/')
      ] },
      { heading: 'Is there anything to cancel with Appy Couple?', facts: [
        fact('The pricing page says you can “Cancel at anytime.” If you pay monthly, cancel after your wedding.', 'appycouple.com/pricing', appyPricing.url),
        fact('Its home page offers referral discounts to professionals who sign up as an “Appy Pro”.', 'appycouple.com', 'https://www.appycouple.com/')
      ] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'Appy Couple’s pricing page', url: appyPricing.url, saw: 'no code shown' },
      { label: 'Appy Couple’s home page', url: 'https://www.appycouple.com/', saw: 'no code for couples; referral discounts for professionals' },
      { label: 'Appy Couple’s features page', url: 'https://www.appycouple.com/features/', saw: 'no Appy Couple code' }
    ] },
    faqs: [
      { question: 'Is there an Appy Couple discount code?', answer: `We saw no code on its pricing, home or features page on ${READ}. The price its pricing page shows is $99 a year or $12 a month, so paying yearly saves $45 over twelve months. Custom domains and matching print invitations cost extra, so add those before you compare totals.` },
      { question: 'Does Appy Couple have a referral code?', answer: `Its home page offers referral discounts to professionals who join as an Appy Pro (read ${READ}). We saw no referral code for couples on its pricing, home or features page. Offers change, so look at the home page again, and check the $99 a year or $12 a month price before paying.` },
      { question: 'Is there an Appy Couple student discount?', answer: `We saw no student discount on its pricing, home or features page on ${READ}. Its timeline guide and budget spreadsheet are pages you can read without the paid package. The paid package is $99 a year or $12 a month, and the pricing page says you can cancel at anytime.` },
      noPromoOfOurs
    ],
    related: [compared, { slug: 'joy-wedding-promo-code', label: 'Joy wedding promo code: what we found' }]
  },
  {
    slug: 'planning-wedding-promo-code',
    rival: 'planning.wedding',
    title: 'planning.wedding promo code? Plan free, no email',
    description: 'We found no code on planning.wedding’s pricing page on 28 Dec 2026. Basic is free, Premium $29 once. A $0 dated plan with no email here.',
    directoryLabel: 'planning.wedding promo code: a free planner instead',
    search: 'planning.wedding promo code',
    headline: 'planning.wedding promo code? Plan free here, $0 and no email.',
    answer: `We found no code on ${READ}. Basic is free; Premium is $29 once.`,
    answerLinks: [pwPricing],
    likeHeading: 'Like planning.wedding? A dated checklist and a budget with no account, for $0.',
    comparison: { read: READ, rows: [
      { what: 'Price to start', theirs: 'Free (Basic)', ours: OURS.price, source: pwPricing },
      { what: 'Account', theirs: 'No sign-up to start', ours: OURS.start, source: pwChecklist },
      { what: 'Checklist', theirs: 'Yes, in stages from your date, with sub-tasks', ours: OURS.checklist, source: pwChecklist },
      { what: 'Budget', theirs: 'Yes, estimates and actual costs', ours: OURS.budget, source: pwPricing },
      { what: 'Taking tasks with you', theirs: 'Downloads as PDF or Excel', ours: OURS.calendar, source: pwChecklist }
    ] },
    stay: 'You want a guest list, RSVPs, a wedding website and a seating chart free in one place, or several people editing.',
    sections: [
      { heading: 'What does planning.wedding cost?', facts: [
        fact('Premium is a “single, one-time payment” of $29 per wedding project, not a subscription. Once you have bought two, each further one is $9.', 'planning.wedding/pricing', pwPricing.url),
        fact('It says couples “in a challenging financial situation” may reach out about Premium at no cost.', 'planning.wedding/pricing', pwPricing.url)
      ] },
      { heading: 'What is free on planning.wedding?', facts: [
        fact('The Basic plan lists a guest list, RSVPs, a wedding website, a checklist, a budget, a seating chart up to 5 tables, and 30 photos after the wedding.', 'planning.wedding/pricing', pwPricing.url),
        fact('Its checklist downloads as a PDF or an Excel file for free.', 'planning.wedding/checklist', pwChecklist.url)
      ] },
      { heading: 'Is there anything to cancel with planning.wedding?', lead: 'For couples, Premium is one payment, so there is no renewal to cancel.', facts: [
        fact('The page says the Premium upgrade applies only to the wedding project you choose.', 'planning.wedding/pricing', pwPricing.url)
      ] }
    ],
    codeSearch: { read: READ, looked: [
      { label: 'planning.wedding’s pricing page', url: pwPricing.url, saw: 'no code shown' },
      { label: 'planning.wedding’s home page', url: 'https://planning.wedding/', saw: 'no code shown' },
      { label: 'planning.wedding’s checklist page', url: pwChecklist.url, saw: 'no code shown' }
    ] },
    faqs: [
      { question: 'Is there a planning.wedding discount code?', answer: `We saw no code on its pricing page on ${READ}. The Basic plan is free and Premium is a one-time $29 for each wedding project. The lower price shown is $9 for each Premium project after your second, which most couples planning one wedding will not reach.` },
      { question: 'Does planning.wedding have a referral code?', answer: `We saw no referral code on its home, pricing or checklist page on ${READ}. Its Basic plan is free, including a checklist that downloads as a PDF or Excel file, so you can try it before paying. Premium is a single payment of $29 per wedding project, not a subscription.` },
      { question: 'Is there a planning.wedding student discount?', answer: `We saw no student discount on its home, pricing or checklist page on ${READ}. Its pricing page does say couples in a challenging financial situation may reach out about Premium at no cost. The Basic plan is free for everyone and includes a guest list, RSVPs, a checklist and a budget.` },
      noPromoOfOurs
    ],
    related: [compared, { slug: 'aisle-planner-promo-code', label: 'Aisle Planner promo code: what we found' }]
  },
  {
    slug: 'weddingwire-promo-code',
    rival: 'WeddingWire',
    owner: 'WeddingWire or The Knot Worldwide',
    title: 'WeddingWire promo code? $0 plan',
    description: 'Your dated wedding plan costs $0: no code to hunt for, no account and no email. No current WeddingWire code found on 24 Dec 2026.',
    directoryLabel: 'WeddingWire promo code: a free planner instead',
    search: 'WeddingWire promo code',
    headline: 'WeddingWire’s app lists 5 kinds of data used to track you. Ours lists 0.',
    answer: `We saw no WeddingWire code on ${READ_24}.`,
    answerLinks: [src('WeddingWire’s deals page', 'https://www.weddingwire.com/promotions')],
    answerNote: `weddingwire.com would not open for us on ${READ}.`,
    labelSources: weddingWireLabels,
    likeHeading: 'Like WeddingWire? A dated checklist and a budget for $0, with no account.',
    comparison: { read: READ, rows: [
      { what: 'Price', theirs: 'Free; no in-app purchases listed', ours: OURS.price, source: wwIos },
      { what: 'Data used to track you', theirs: 'Contact Info, User Content, Identifiers, Usage Data, Diagnostics', ours: 'No such section on our label', source: wwIos },
      { what: 'To start', theirs: 'Asks you to create a free account', ours: OURS.start, source: wwTools, read: READ_25 },
      { what: 'Checklist', theirs: 'Built from your wedding date', ours: OURS.checklist, source: wwTools, read: READ_25 },
      { what: 'Budget', theirs: 'A budget tool', ours: OURS.budget, source: wwTools, read: READ_25 }
    ] },
    stay: 'You want a seating chart, RSVPs and vendor search together in one free account.',
    sections: [
      { heading: 'What does WeddingWire cost?', facts: [
        fact('WeddingWire’s App Store listing shows the app as free, with no in-app purchases listed.', 'App Store listing', wwIos.url)
      ] },
      { heading: 'What is free on WeddingWire?', facts: [
        fact('WeddingWire’s home page says “Start planning your wedding with us, it’s free!”', 'weddingwire.com', 'https://www.weddingwire.com/', READ_24),
        fact('Its planning tools page says “Our Wedding Planning Tools are totally free!” and lists a checklist built from your wedding date, a budget, a guest list with RSVPs, a drag-and-drop seating chart, vendor search, a website and a registry.', wwTools.label, wwTools.url, READ_25),
        fact('Its “Deals for Weddings” page lists vendor discounts, some of them for WeddingWire couples.', 'weddingwire.com/promotions', 'https://www.weddingwire.com/promotions', READ_24)
      ] },
      { heading: 'Is there anything to cancel with WeddingWire?', lead: 'The app lists nothing to subscribe to. A vendor deal is between you and that vendor, so read its terms.', facts: [] }
    ],
    codeSearch: { read: READ_24, looked: [
      { label: 'WeddingWire’s home page', url: 'https://www.weddingwire.com/', saw: 'no code shown' },
      { label: 'WeddingWire’s “Deals for Weddings” page', url: 'https://www.weddingwire.com/promotions', saw: 'vendor discounts, no WeddingWire promo code' },
      { label: 'WeddingWire’s App Store listing', url: wwIos.url, saw: 'no code shown' },
      { label: 'WeddingWire’s Black Friday article', url: 'https://www.weddingwire.com/wedding-ideas/black-friday-wedding-deals', saw: 'dated November 2022; its old invitation codes are not repeated here' }
    ] },
    faqs: [
      { question: 'Is there a WeddingWire discount code?', answer: `We found no current one published by WeddingWire on ${READ_24}. Its “Deals for Weddings” page lists vendor discounts instead, some of them for WeddingWire couples. A vendor deal is between you and that vendor, so read the vendor’s terms and check its dates before you book on the strength of it.` },
      { question: 'Does WeddingWire have a referral code?', answer: `We saw no referral code on its home page, deals page or App Store listing on ${READ_24}. The listing shows a free app with no in-app purchases listed, and the deals page lists vendor discounts. Offers change, so check those pages again on the day you plan to use one.` },
      { question: 'Is there a WeddingWire student discount?', answer: `We saw no student discount on WeddingWire’s home page, deals page or App Store listing on ${READ_24}. Its planning tools page says the tools are free, including a checklist, budget, guest list and seating chart, so a student pays nothing to use them and no code is needed.` },
      noPromoOfOurs
    ],
    related: [compared, { slug: 'the-knot-promo-code', label: 'The Knot promo code: what we found' }]
  },
  {
    slug: 'the-knot-alternative',
    kind: 'alternative',
    rival: 'The Knot',
    owner: 'The Knot Worldwide',
    title: 'The Knot alternative: free, no account',
    description: 'Free The Knot alternatives: Zola, Joy, WeddingWire and our dated plan with no account. Which to pick, read 28 Dec 2026. Not affiliated.',
    directoryLabel: 'The Knot alternative: a free planner with no account',
    search: 'The Knot alternative',
    headline: 'The Knot alternative: $0 and 60 seconds to your dated plan.',
    answer: 'For a dated plan with no account, start here. For a wedding website with RSVPs, look at Joy or Zola.',
    answerLinks: [],
    likeHeading: 'Like The Knot? A budget and a free app, with 0 kinds of data used to track you.',
    comparison: { read: READ, rows: knotRows },
    sections: [],
    pick: [
      { want: 'A wedding website with online RSVP', choose: 'Joy or Zola.' },
      { want: 'A checklist from your date, a seating chart and vendors in one free account', choose: 'WeddingWire.' },
      { want: 'You already like The Knot’s guest list', choose: 'Keep it for the list, and use a free dated plan from here beside it.' },
      { want: 'A dated plan and a budget split with no account', choose: 'Dream Wedding. Start free, right in your browser.' },
      { want: 'Only a list you control', choose: 'A free spreadsheet. You work out the dates yourself.' }
    ],
    guestMove: {
      before: 'First look in your Knot account, or ask The Knot, for a way to download your list as a spreadsheet. Open the file and count the names before you change or close anything.',
      facts: [
        fact('Zola: click Add Guests, then Upload Spreadsheet. It says you can upload it “exactly as it’s currently formatted”.', 'Zola help', 'https://www.zola.com/faq/360038289992-How-do-I-add-guests-from-a-spreadsheet-to-my-guest-list-', READ_25),
        fact('Joy: go to Guest List, Add Guests, Upload Spreadsheet and add a CSV file. The column headings must match Joy’s template exactly.', 'Joy help', 'https://withjoy.com/help/en/articles/8309207-importing-and-exporting-your-guest-list', READ_25)
      ],
      after: 'For WeddingWire, look in its guest list tool. Dream Wedding’s planner keeps a guest count only. Our Seating Chart Maker is a paid file with a guest list you fill in yourself; it collects no RSVPs.'
    },
    faqs: [
      { question: 'Which free wedding planner should I pick instead of The Knot?', answer: 'It depends on the job. For a wedding website with online RSVP, pick Joy or Zola. For a checklist, seating chart and vendor search in one free account, pick WeddingWire. For a dated plan and budget split with no account, pick Dream Wedding. If you only want a list you control, use a spreadsheet.' },
      { question: 'Can I move my guest list from The Knot?', answer: 'Zola and Joy both take a spreadsheet upload, and Joy’s help says the column headings must match its template. First check that you can download your list from The Knot, then count the names before changing anything. Dream Wedding’s planner keeps a guest count only, not a list.' },
      { question: 'Is Dream Wedding part of The Knot?', answer: 'No. Dream Wedding is not affiliated with The Knot Worldwide, and we don’t sell or issue The Knot codes. We name The Knot to compare the two side by side, using its own listing for its side. Dream Wedding is a dated plan with no account, not a registry or invitation service.' },
      noPromoOfOurs
    ],
    related: [{ slug: 'the-knot-promo-code', label: 'The Knot promo code: what we found' }, compared]
  },
  {
    slug: 'zola-alternative',
    kind: 'alternative',
    rival: 'Zola',
    title: 'Zola alternative: a $0 dated plan, no account',
    description: 'A Zola alternative for the planning part: a dated checklist and budget for $0, no account and no email. Zola side by side, read 28 Dec 2026.',
    directoryLabel: 'Zola alternative: a dated plan with no account',
    search: 'Zola alternative',
    headline: 'Zola alternative: a dated wedding plan for $0, no account.',
    answer: 'For the dated checklist and budget, start here with no sign-up. Keep Zola if you want its registry, website or paper.',
    answerLinks: [],
    likeHeading: 'Like Zola? A free wedding checklist and budget, plus more, with no account.',
    comparison: { read: READ, rows: zolaRows },
    stay: 'Your guests need a registry or an RSVP page, or you are ordering printed invitations.',
    sections: [
      { heading: 'Is The Knot buying Zola?', facts: [zolaSale] },
      { heading: 'Can you keep your Zola registry or website?', lead: 'Yes. A dated plan here is separate: it asks for your date, guest count and budget, and takes nothing from a Zola account.', facts: [zolaFreeFacts[0]] }
    ],
    pick: [
      { want: 'A registry, a wedding website and RSVPs in one account', choose: 'Zola.' },
      { want: 'A free wedding website with several editors', choose: 'Joy.' },
      { want: 'A dated plan and a budget split with no account', choose: 'Dream Wedding. Start free, right in your browser.' }
    ],
    faqs: [
      { question: 'What is a free Zola alternative for planning?', answer: 'Dream Wedding gives a dated checklist and a budget split for $0 with no account or email. It dates your tasks back from your wedding day and lets you add your own. It does not sell invitations, a registry or a wedding website, so keep Zola or use Joy for those.' },
      { question: 'Do I have to close my Zola account?', answer: 'No. You can keep Zola for your registry, wedding website or paper and use a dated plan from here beside it. The plan asks for your date, guest count and budget, and takes nothing from a Zola account. Nothing on this page needs you to move or delete anything.' },
      { question: 'Is there a Zola discount code?', answer: `On ${READ} Zola showed TINSEL50 for 50% off holiday card orders of $10 or more, one use, through 15 Jan 2027. It applies to cards and paper, not to gifts or cash funds, and we have not tested it. Check Zola’s own page for the terms before ordering.` },
      noPromoOfOurs
    ],
    related: [{ slug: 'zola-promo-code', label: 'Zola promo code: what we found' }, { slug: 'is-zola-free', label: 'Is Zola free?' }, { slug: 'zola-vs-the-knot', label: 'Zola vs The Knot' }, compared]
  },
  {
    slug: 'is-zola-free',
    kind: 'free',
    rival: 'Zola',
    title: 'Is Zola free? Paid app extras from $1.99',
    description: 'Zola is free to plan with. Its app lists paid extras from $1.99, and card gifts carry a 2.5% fee. Each charge, read 28 Dec 2026.',
    directoryLabel: 'Is Zola free? Each paid extra, dated',
    search: 'is Zola free',
    headline: 'Is Zola free? Yes to plan, with paid app extras from $1.99',
    answer: 'Zola’s website, checklist and budget are free to use. Its app lists paid extras, and paper orders cost money.',
    answerLinks: [zolaIos],
    answerNote: `Read ${READ}.`,
    likeHeading: 'Like Zola? A free wedding checklist and budget, plus more, with no account.',
    comparison: { read: READ, rows: zolaRows },
    stay: 'You want a registry, a wedding website or printed invitations, which we do not sell.',
    sections: [
      { heading: 'What is free on Zola?', facts: zolaFreeFacts },
      { heading: 'Which Zola extras cost money?', facts: [zolaIapFacts[0]] },
      { heading: 'Do cash gifts on Zola carry a fee?', facts: [zolaIapFacts[1]] },
      { heading: 'Is there anything to cancel with Zola?', lead: 'Each paid app extra we read is listed with one price and no monthly or yearly period. Check what your app store receipt says for anything you bought.', facts: [] }
    ],
    faqs: [
      { question: 'Is the Zola app free to download?', answer: `Yes. On ${READ} its App Store listing showed a free app with paid extras inside, including a Seating Chart at $14.99, Premium SMS at $59.99 and $79.99, website animations and a disposable camera. Zola’s wedding website, checklist and budget are free to use, and paper orders cost money.` },
      { question: 'How much is Zola’s seating chart?', answer: `The App Store listing showed Seating Chart at $14.99 on ${READ}. Zola’s help page says you can try the seating chart free with up to 15 guests. It is listed with one price and no monthly or yearly period, so check your app store receipt for what you actually bought.` },
      { question: 'Is there a Zola discount code?', answer: `On ${READ} Zola showed TINSEL50 for 50% off holiday card orders of $10 or more, one use, through 15 Jan 2027. It is for cards and paper only, so it does not reduce the app’s paid extras or the 2.5% card fee on cash funds. We have not tested it.` },
      noPromoOfOurs
    ],
    related: [{ slug: 'zola-promo-code', label: 'Zola promo code: what we found' }, { slug: 'zola-alternative', label: 'Zola alternative' }, compared]
  }
];

/** One row of the shared comparison page. Ours is first; the rest run A to Z. */
export interface ComparedApp {
  app: string;
  price: string;
  offer: string;
  known: string;
  /** Our own page about it, when we have one. */
  page?: string;
  /** Every page this row was read from, each with the day. */
  sources: (Source & { read: string })[];
}

const on = (source: Source, read: string = READ) => ({ ...source, read });

export const comparedApps: ComparedApp[] = [
  { app: 'Dream Wedding (ours)', price: '$0 for the dated plan', offer: 'No code needed', known: 'A dated checklist and budget with no account', sources: [on(src('our free planner', 'https://weddingplannerfree.com/free-wedding-planner'))] },
  { app: 'Aisle Planner', price: '$54.99 to $244.99 a month', offer: '30-day trial with a card; 10% off yearly', known: 'Software for event professionals', page: 'aisle-planner-promo-code', sources: [on(aislePricing)] },
  { app: 'Appy Couple', price: '$99 a year or $12 a month', offer: 'None seen', known: 'Wedding website, guest app and digital invites', page: 'appy-couple-promo-code', sources: [on(appyPricing)] },
  { app: 'Joy', price: 'Free to use; upgrades optional', offer: '20% newlywed registry discount', known: 'Wedding website with RSVPs and registry', page: 'joy-wedding-promo-code', sources: [on(joyPricing), on(src('Joy’s registry page', 'https://withjoy.com/registry/'))] },
  { app: 'planning.wedding', price: 'Free; Premium $29 once', offer: '$9 per project after two', known: 'Guest list, seating, website and checklist', page: 'planning-wedding-promo-code', sources: [on(pwPricing)] },
  { app: 'The Knot', price: 'Free app', offer: 'CYBER50 ended 1 Dec 2026', known: 'Vendors, registry, invitations and website', page: 'the-knot-promo-code', sources: [on(knotIos), on(src('The Knot’s promo code article', 'https://www.theknot.com/content/the-knot-promo-code'))] },
  { app: 'WeddingWire', price: 'Free app', offer: 'A vendor deals page', known: 'Vendor search, checklist and seating chart', page: 'weddingwire-promo-code', sources: [on(wwIos), on(src('WeddingWire’s deals page', 'https://www.weddingwire.com/promotions'), READ_24), on(wwTools, READ_25)] },
  { app: 'Zola', price: 'Free; paid app extras', offer: 'TINSEL50 for holiday cards; 20% off registry after the wedding', known: 'Registry, website, invitations and checklist', page: 'zola-promo-code', sources: [on(zolaIos), on(src('zola.com', 'https://www.zola.com/'))] }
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
/** Every dated claim a page makes about a rival: its facts, its code search, its side-by-side table and guest-move steps.
 *  A code search names places, some of them unlinked on purpose, so it needs a date but no single source. */
function datedRivalClaims(page: PromoCodePage): { what: string; read: string; sourceUrl: string | null }[] {
  return [
    ...page.sections.flatMap((section) => section.facts),
    ...(page.labelSources ?? []),
    ...(page.headlineFact ? [page.headlineFact] : [])
  ].map((fact) => ({ what: fact.text.slice(0, 40), read: fact.read, sourceUrl: fact.sourceUrl as string | null })).concat(
    page.codeSearch ? [{ what: 'where we looked for a code', read: page.codeSearch.read, sourceUrl: null }] : [],
    (page.codeSearch?.looked ?? []).flatMap((place) => place.read ? [{ what: place.label, read: place.read, sourceUrl: place.url ?? null }] : []),
    page.comparison.rows.flatMap((row) => [row.source, ...(row.also ? [row.also] : [])].map((source) => ({ what: row.what, read: row.read ?? page.comparison.read, sourceUrl: source.url as string | null }))),
    (page.guestMove?.facts ?? []).map((fact) => ({ what: fact.text.slice(0, 40), read: fact.read, sourceUrl: fact.sourceUrl as string | null }))
  );
}

const ageInDays = (now: number, read: string) => (now - readDateMs(read)) / 86_400_000;

/** Claims that fail the build: no https source link, or a read date that is unreadable or in the future. */
export function brokenRivalClaims(now: number, pages: PromoCodePage[] = promoCodePages, apps: ComparedApp[] = comparedApps): string[] {
  const broken = (claim: { read: string; sourceUrl: string | null }) => !(ageInDays(now, claim.read) >= 0) || (claim.sourceUrl !== null && !/^https:\/\//.test(claim.sourceUrl));
  return [
    ...pages.flatMap((page) => datedRivalClaims(page).filter(broken).map((claim) => `${page.slug}: ${claim.what}`)),
    ...apps.filter((app) => app.sources.length === 0 || app.sources.some((source) => broken({ read: source.read, sourceUrl: source.url }))).map((app) => `${COMPARED_SLUG}: ${app.app}`)
  ];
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
