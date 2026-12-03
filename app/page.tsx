import Image from 'next/image';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductCard } from '@/components/ProductCard';
import { CheckoutButton } from '@/components/CheckoutButton';
import { BinderTabs } from '@/components/BinderTabs';
import { PLANNER_ROUTE } from '@/lib/planner-seed';
import { products, suite, supportEmail } from '@/lib/products';
import { JsonLd } from '@/components/seo/JsonLd';
import { SiteDefinition } from '@/components/seo/SiteDefinition';
import { homeSchemaNodes, ogImages, ogImageUrl, siteHome } from '@/lib/site-home';
import { dateModifiedFor } from '@/lib/lastmod';
import { TrendCatalogue } from '@/components/TrendCatalogue';
import TrendSubmitForm from '@/components/TrendSubmitForm';
import { trends, standoutIdeaCategories } from '@/data/trends';

// weddingplannerfree.com is the one host whose `/` renders this page instead of
// redirecting to a hub, so it shares the hub template's homepage node set through
// lib/site-home.ts rather than keeping its own (it had none until 2026-10-11).
const HOST = 'weddingplannerfree.com' as const;
const home = siteHome(HOST);
// 66 characters until 2026-10-25, which is past the band a desktop result shows
// (Search Readiness item b1). "Planning" was the word carrying no query weight.
const TITLE = 'Wedding Checklist PDF ($9): Printable, Editable Checklist';
const DESCRIPTION = 'The $9 Wedding Checklist PDF: about 100 tasks dated from your wedding date, with final payments, plus an editable spreadsheet and a 13-page printable packet.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: 'https://weddingplannerfree.com/' },
  // Pinterest domain claim (owner-approved 16 Oct 2026); guarded by tests/unit/pinfeed.test.ts and validate:pinterest.
  other: { 'p:domain_verify': '0fcfdee391238788157a7120c048a945' },
  openGraph: { title: 'Wedding Checklist PDF — $9', description: 'Every task dated from your wedding date: about 100 tasks, plus an editable spreadsheet and a 13-page printable packet. One-time $9.', url: 'https://weddingplannerfree.com/', siteName: 'Wedding Checklist PDF', type: 'website', images: ogImages(HOST, 'Wedding Checklist PDF') },
  twitter: { card: 'summary_large_image', title: 'Wedding Checklist PDF — $9', description: 'Every task dated from your wedding date: about 100 tasks, plus an editable spreadsheet and a 13-page printable packet. One-time $9.', images: [ogImageUrl(HOST)] }
};

const checklist = products.find((p) => p.id === 'checklist-pdf')!;
const bundleSeparate = products.reduce((sum, p) => sum + p.price, 0);
const bundleSavings = bundleSeparate - suite.price;

const trust = [
  ['Files right after you pay','Your files open on the page after payment and are emailed to you.'],
  ['Real working files','Every planning tool includes an editable workbook and printable pages—not a decorative one-page PDF.'],
  ['One-time purchase','Pay once. Keep the current release for personal use. No subscription.'],
  ['Help by email',`Order and download help: ${supportEmail}.`]
];

export default function HomePage(){return <div className="space-y-16 md:space-y-24">
  <section className="overflow-hidden rounded-[12px] border border-charcoal/10 bg-white shadow-soft">
    <div className="grid min-[900px]:grid-cols-[1.05fr_.95fr]">
      <div className="flex flex-col p-5 md:p-8 xl:p-12">
        <p className="inline-flex w-fit rounded-full bg-rose/20 px-4 py-2 text-xs font-bold uppercase tracking-[.2em] text-charcoal/70">Free planner · no email</p>
        <h1 className="mt-3 font-serif text-[40px] leading-[42px] sm:text-[52px] sm:leading-[1.02] min-[900px]:text-[48px] xl:text-[60px] xl:leading-[1.0]">The wedding checklist<br/>built around<br/><em className="font-normal">your actual date.</em></h1>
        <SiteDefinition host={HOST} className="mt-4 max-w-xl text-[15px] leading-[23px] sm:text-base sm:leading-7 text-charcoal/80" />
        {/* The free journey leads (owner, 13 Nov 2026: "the free journey leads; the $9 PDF moves below it"). Step 1's fork is here, on a phone's first screen; each card opens the planner on that fork. The H1 stays (Brand note). */}
        <div data-testid="home-journey" className="mt-5 grid max-w-md gap-3 rounded-[12px] border border-rule bg-ivory p-4">
          <p className="font-serif text-[1.65rem] leading-tight">What should your wedding feel like?</p>
          <p className="text-sm text-charcoal/75">Free, with no account and no email. An AI planner describes your wedding, then what you keep becomes your dated plan.</p>
          <div className="grid grid-cols-2 gap-2.5">
            <a data-testid="home-fork-idea" href={`${PLANNER_ROUTE}#feel-idea`} className="flex min-w-0 flex-col gap-1 rounded-xl border-[1.5px] border-blue bg-white p-3.5 text-left"><b className="font-semibold">I have an idea</b><span className="text-sm text-midnight-muted">Say it in your own words ›</span></a>
            <a data-testid="home-fork-dk" href={`${PLANNER_ROUTE}#feel-dk`} className="flex min-w-0 flex-col gap-1 rounded-xl border-[1.5px] border-blue bg-white p-3.5 text-left"><b className="font-semibold">I don’t know yet</b><span className="text-sm text-midnight-muted">Tap a few things you like ›</span></a>
          </div>
          <a data-testid="home-planner-cta" href={`${PLANNER_ROUTE}#your-date`} className="min-h-11 content-center text-sm font-semibold underline underline-offset-4">I already know what I want. Just give me my plan ›</a>
        </div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[.2em] text-midnight-muted">Or get every task on paper</p>
        <div className="mt-2 max-w-md" data-testid="home-primary-cta"><CheckoutButton tone="secondary" sku={checklist.sku} price={checklist.price} label={`Get the Wedding Checklist PDF — $${checklist.price}`} productName={checklist.name}/></div>
        <p className="mt-3 text-sm text-midnight-muted">{checklist.value_note}. Secure checkout by Stripe.</p>
        <p className="mt-6 max-w-xl text-[15px] leading-[23px] text-charcoal/70 sm:text-base sm:leading-7 md:text-lg md:leading-8">{checklist.promise}</p>
        <ul className="mt-5 grid gap-2 text-sm font-semibold text-charcoal/75">{checklist.features.slice(0, 4).map((f) => <li key={f}>✓ {f}</li>)}</ul>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold"><Link href={checklist.route} className="underline underline-offset-4">Look inside the checklist first →</Link><Link href="/shop" className="underline underline-offset-4">{suite.name}: all four tools — ${suite.price}</Link></div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[.2em] text-midnight-muted">Or pick the tool you need</p>
        <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <a href="https://weddingseatingchartmaker.com/products/seating-chart-maker" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Seating Chart Maker — $19</a>
          <a href="https://weddingbudgetspreadsheet.com/products/budget-spreadsheet" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Budget Spreadsheet — $12</a>
          <a href="https://weddingtimelinetemplate.com/products/timeline-template" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Timeline Template — $12</a>
          <Link href="/products/operations-suite" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">{suite.name} — ${suite.price}</Link>
        </div>
      </div>
      {/* Right column from 900px: the real look-inside page of the paid file and the
          planner's own planning windows, at the top of the column so the first laptop screen is
          never an empty column (her laptop review, 6 Nov 2026). The cover image carries
          invented couple names, which the brand rules out as a hero. */}
      <div className="grid content-start gap-6 bg-linen p-5 md:p-8 min-[900px]:self-start">
        <Image src="/product-previews/checklist-pdf/checklist-pdf-preview-1.png" alt="Wedding Checklist PDF: the printable planning packet and editable spreadsheet" width={1600} height={1080} priority sizes="(max-width:900px) 100vw, 45vw" className="h-auto w-full rounded-[10px] shadow-soft"/>
        <BinderTabs plannerHref={PLANNER_ROUTE} />
      </div>
    </div>
  </section>

  <section className="rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-10">
    <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Planning guides</p>
    <h2 className="mt-3 font-serif text-4xl md:text-6xl">Read the method, then put it to work.</h2>
    <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {[
        ['Complete Wedding Checklist','/wedding-checklist'],
        ['Step-by-Step Planning Checklist','/wedding-planning-checklist'],
        ['Wedding Checklist PDF Guide','/wedding-checklist-pdf'],
        ['Printable Wedding Checklist','/printable-wedding-checklist']
      ].map(([label,href])=><Link key={href} href={href} className="rounded-[12px] bg-ivory p-5 font-serif text-2xl transition hover:bg-linen">{label} →</Link>)}
    </div>
    {/* Checklists by wedding type: the guides Search Console ranks around position 7
        (data/seo/guide_strengthening.json), linked from the homepage so they carry
        the site's strongest internal link. */}
    <div className="mt-5 grid gap-3 md:grid-cols-3" data-testid="home-niche-checklists">
      {[
        ['Elopement Planning Checklist','/guides/elopement-planning-checklist'],
        ['Courthouse Wedding Checklist','/guides/courthouse-wedding-checklist'],
        ['Destination Wedding Checklist','/guides/destination-wedding-checklist']
      ].map(([label,href])=><Link key={href} href={href} className="rounded-2xl border border-charcoal/10 bg-white p-4 font-bold">{label} →</Link>)}
    </div>
    <div className="mt-5 grid gap-3 md:grid-cols-3" data-testid="home-planner-free-guides">
      <Link href="/guides/day-of-coordinator-checklist" className="rounded-2xl border border-charcoal/10 bg-white p-4 font-bold">Day-of Coordinator Checklist →</Link>
    </div>
    <div className="mt-5 grid gap-3 md:grid-cols-3">
      <a href="https://weddingbudgetspreadsheet.com/wedding-budget-spreadsheet" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Budget Spreadsheet Guide →</a>
      <a href="https://weddingtimelinetemplate.com/wedding-timeline-template" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Timeline Template Guide →</a>
      <a href="https://weddingseatingchartmaker.com/wedding-seating-chart" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Seating Chart Guide →</a>
    </div>
  </section>

  <section>
    <div className="mx-auto max-w-4xl text-center"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Choose the wedding tool you need most</p><h2 className="mt-3 font-serif text-4xl leading-tight md:text-6xl">Four high-stress wedding jobs. One tool for each.</h2><p className="mx-auto mt-4 max-w-3xl text-base leading-7 text-charcoal/65 md:text-lg">Every product card shows the full product name and price before you click. Every product page explains the files, outcome, delivery process, and limitations before checkout.</p></div>
    <div className="mt-9 grid gap-6 md:grid-cols-2 xl:grid-cols-4">{products.map(p=><ProductCard key={p.id} product={p}/>)}</div>
  </section>

  <section data-testid="bundle" className="overflow-hidden rounded-[12px] bg-charcoal text-linen shadow-soft"><div className="grid lg:grid-cols-[.9fr_1.1fr]"><div className="p-7 md:p-10 lg:p-12"><p className="inline-flex rounded-full bg-coral px-4 py-2 text-xs font-bold uppercase tracking-[.18em] text-midnight">Bundle — save ${bundleSavings}</p><h2 className="mt-5 font-serif text-5xl md:text-6xl">{suite.name}: all four tools for ${suite.price}</h2>
    <table className="mt-6 w-full max-w-md text-sm"><tbody>{products.map((p) => <tr key={p.id} className="border-b border-linen/15"><td className="py-2 text-linen/85">{p.name}</td><td className="py-2 text-right text-linen/85">${p.price}</td></tr>)}
      <tr className="border-b border-linen/15"><td className="py-2 text-linen/60">Bought separately</td><td className="py-2 text-right text-linen/60 line-through">${bundleSeparate}</td></tr>
      <tr><td className="py-2 font-bold">Bundle price</td><td className="py-2 text-right text-xl font-bold">${suite.price}</td></tr></tbody></table>
    <p className="mt-3 font-bold text-coral">You save ${bundleSavings} ({Math.round((bundleSavings / bundleSeparate) * 100)}%) against buying the four tools one at a time.</p>
    <div className="mt-8 max-w-md"><CheckoutButton sku={suite.sku} price={suite.price} label={`Get the ${suite.name} — $${suite.price}`} productName={suite.name}/></div><p className="mt-3 text-sm text-linen/55">One-time payment • Files right after you pay • No subscription</p></div><div className="relative min-h-[420px] lg:min-h-full"><Image src="/product-images/operations-suite.png" alt="All four planning tools included in the $39 Dream Wedding Operations Suite" fill sizes="(max-width:1024px) 100vw, 55vw" className="bg-ivory object-contain"/></div></div></section>

  <section className="grid gap-8 lg:grid-cols-[1.35fr_.65fr]">
    <div><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Why couples pay for these tools</p><h2 className="mt-3 font-serif text-4xl md:text-6xl">Free inspiration is easy. Getting the details done is not.</h2><p className="mt-4 max-w-3xl text-lg leading-8 text-charcoal/65">These products are built around the handoffs and mistakes that create expensive wedding-week stress: unassigned guests, hidden balances, missing owners, impossible timing, and generic task lists.</p><div className="mt-8 grid gap-4 sm:grid-cols-2">{trust.map(([h,b])=><article className="rounded-[12px] border border-charcoal/8 bg-white p-6 shadow-soft" key={h}><h3 className="font-serif text-2xl">{h}</h3><p className="mt-3 text-sm leading-6 text-charcoal/65">{b}</p></article>)}</div></div>
    <aside className="rounded-[12px] bg-linen p-7 md:p-9"><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">How it works</p><h2 className="mt-3 font-serif text-4xl">From purchase to usable handoff in four steps.</h2><ol className="mt-7 space-y-5 text-charcoal/70">{[['1','Choose your tool',`Buy one tool, or all four as the ${suite.name}.`],['2','Pay securely','Stripe handles checkout and payment verification.'],['3','Receive access','After a verified purchase, your files open on screen and arrive by email.'],['4','Customize and hand off','Use the editable files with your partner, venue, vendors, or coordinator.']].map(([n,h,b])=><li key={n} className="grid grid-cols-[2rem_1fr] gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-charcoal text-sm font-bold text-linen">{n}</span><div><strong className="block text-charcoal">{h}</strong><span className="text-sm leading-6">{b}</span></div></li>)}</ol></aside>
  </section>

  <section className="rounded-[12px] bg-rose/20 p-7 text-center md:p-12"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Not sure where your plan is weakest?</p><h2 className="mx-auto mt-3 max-w-4xl font-serif text-4xl leading-tight md:text-6xl">Start with the free wedding planner, then pick the tool that fixes the gap.</h2><div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><Link href="/free-wedding-planner" className="rounded-2xl bg-charcoal px-7 py-4 font-bold text-linen shadow-lg">Open the free wedding planner →</Link><Link href="/shop" className="rounded-2xl border border-charcoal/20 bg-white px-7 py-4 font-bold">Compare All Wedding Tools & Prices →</Link></div>
    {/* The free planner's real dated plan, captured at 390px (scripts/brand/generate_product_mockups.py). */}
    <Image src="/product-images/free-planner-dated-plan.png" alt="The free wedding planner: a dated plan worked back from your wedding date" width={1600} height={1000} sizes="(max-width:1024px) 100vw, 900px" className="mx-auto mt-8 h-auto w-full max-w-3xl rounded-[10px] shadow-soft"/></section>

  {/* The standout ideas catalogue, folded in from /trends on 25 Nov 2026 (Search Readiness f4:
      no Google impressions in 90 days; /trends now 301s here, data/search-loop/consolidation-ledger.json).
      Every idea, its filters, "Add" to the free planner and the idea form moved with it. */}
  <section id="standout-ideas" aria-labelledby="standout-ideas-heading" className="scroll-mt-24 rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-10" data-testid="home-standout-ideas">
    <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Standout ideas catalogue</p>
    <h2 id="standout-ideas-heading" className="mt-3 font-serif text-4xl md:text-5xl">Which wedding ideas make guests say, “I have never seen that before”?</h2>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">{trends.length} concrete experiences you can add to your plan: arrival moments, seating experiences, ceremony moments, cocktail-hour surprises, dinner design, entertainment reveals, sensory stations, photo moments, food spectacle, weekend ideas and design motifs. Each one lists who it suits, when to avoid it, its budget pressure and what to verify with the venue. These are guest-facing ideas, not vendor roles or logistics jobs.</p>
    <p className="mt-3 max-w-3xl text-sm leading-6 text-charcoal/70">Each idea becomes a cost, a vendor, a delivery window and a place on the day-of schedule. The four editable tools are where those land: budget lines, vendor payments, the master timeline and the seating plan. <Link href="/shop" className="font-bold underline underline-offset-4">See the four wedding planning tools and prices →</Link></p>
    <ul className="mt-5 flex flex-wrap gap-2">{standoutIdeaCategories.map((c) => <li key={c} className="rounded-full bg-ivory px-4 py-2 text-sm font-bold">{c}</li>)}</ul>
    <details className="mt-6 rounded-[12px] border border-charcoal/10 bg-ivory/50 p-4 md:p-6">
      <summary className="cursor-pointer font-serif text-2xl">Browse all {trends.length} standout ideas</summary>
      <div className="mt-5"><TrendCatalogue /></div>
    </details>
    <details className="mt-4 rounded-[12px] border border-charcoal/10 bg-white p-4 md:p-6">
      <summary className="cursor-pointer font-serif text-2xl">Have a standout idea we should add?</summary>
      <p className="mt-3 text-sm text-charcoal/70">Submit concrete wedding ideas only: guest moments, design motifs, food experiences, reveal ideas, sensory stations or wildcards. Vendor roles and logistics jobs belong in planner metadata, not this catalogue.</p>
      <TrendSubmitForm />
    </details>
  </section>

  {/* Four planner landings folded in on 3 Dec 2026 (Search Readiness f4: no Google impressions in
      90 days): /wedding-planning-reality-check, /what-to-do-6-months-before-the-wedding,
      /backyard-wedding-planning and /micro-wedding-planning now 301 here (data/seo/page_rescue.json,
      data/search-loop/consolidation-ledger.json). Their answers moved with them. */}
  <section id="planning-starting-points" aria-labelledby="starting-points-heading" className="scroll-mt-24 rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-10" data-testid="home-starting-points">
    <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Starting points</p>
    <h2 id="starting-points-heading" className="mt-3 font-serif text-4xl md:text-5xl">Where do we start if we have no idea what a wedding costs?</h2>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">Do not pick a budget number first. Settle five things, in this order; they decide the cost, and the cost does not decide them. A published national average is the worst starting point: it mixes a 200-guest city hotel with a 40-guest restaurant lunch, rarely says what it includes, and becomes the number you judge every quote against.</p>
    <ul className="mt-4 grid gap-2 leading-7 text-charcoal/75 md:grid-cols-2">
      <li className="rounded-2xl bg-ivory p-4"><strong>Guest count, roughly.</strong> The largest cost driver: 30, 80, 150 or 250.</li>
      <li className="rounded-2xl bg-ivory p-4"><strong>Region.</strong> Cost varies more between markets than between most vendor choices within one.</li>
      <li className="rounded-2xl bg-ivory p-4"><strong>Season and day.</strong> Off-peak and non-Saturday move pricing more than any negotiation.</li>
      <li className="rounded-2xl bg-ivory p-4"><strong>Format.</strong> A seated dinner, a lunch, a cocktail reception and a restaurant buyout are four different cost structures.</li>
      <li className="rounded-2xl bg-ivory p-4 md:col-span-2"><strong>What is protected.</strong> The two or three things you would keep if the budget halved; it makes every later tradeoff decidable.</li>
    </ul>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">A first venue quote is not a total. Tax and service charge together often add 25% or more, and ceremony fee, cake cutting, corkage, security, valet, overtime, vendor meals and setup and strike labour are commonly separate lines. Ask for the all-in figure in writing, with every add-on named.</p>

    <h3 className="mt-9 font-serif text-3xl">What should we do six months before the wedding?</h3>
    <p className="mt-3 max-w-3xl leading-7 text-charcoal/70">Six months out the work is turning shortlists into signed contracts, and it is the last comfortable moment to change anything structural. Work the list by dependency, not by ease: if you are behind, start from the earliest unfinished item.</p>
    <ul className="mt-4 grid gap-2 leading-7 text-charcoal/75">
      <li><strong>12 months:</strong> budget position, guest list draft, venue and date, and the vendors that book out furthest: photographer and band or DJ.</li>
      <li><strong>9 months:</strong> save-the-dates, attire ordered, catering tasting scheduled, hotel block opened, officiant confirmed.</li>
      <li><strong>6 months:</strong> invitations designed, catering and bar contracted, hair and makeup booked, florist contracted, a written timeline sent to every booked vendor.</li>
      <li><strong>3 months:</strong> invitations mailed, menu and bar final, alterations begun, rain plan confirmed in writing, transport booked.</li>
      <li><strong>1 month:</strong> RSVPs closed, final headcount to the caterer, seating chart, final payments scheduled, day-of timeline distributed, marriage licence.</li>
    </ul>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">Genuinely late at six months: anything with a lead time you do not control, such as attire (ordering plus alterations often runs four to six months), printed stationery and vendors whose calendars fill a year ahead. Not late: favours, signage, playlists and welcome bags.</p>

    <h3 className="mt-9 font-serif text-3xl">Is a backyard or a micro wedding actually cheaper?</h3>
    <p className="mt-3 max-w-3xl leading-7 text-charcoal/70">A backyard removes the site fee and adds everything it was paying for: power (usually a generator), a tent as the rain plan, restroom trailers, caterer prep space, level ground, parking and a delivery route, permits and noise rules, event insurance, and waste removal and lawn repair. Under about 50 guests on a property with parking, a level lawn and an indoor fallback, it is usually cheaper. From 50 to 75 it turns on whether you need a tent. Above about 75, the infrastructure usually costs more than a venue that already owns it.</p>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">Below about 50 guests a wedding is a different event, not a smaller one. Shuttles, escort-card displays, multiple bars and a full planning team stop mattering. Food quality, the proportions and light of the room, timeline pacing and the guest list start mattering more. Per guest it costs more, because photography, officiant and licence cost the same at 20 as at 200; the best small venues are often restaurants, private dining rooms and homes. For a courthouse wedding the ceremony is fixed and brief, so plan the hours either side of it: a short photography booking and somewhere booked straight afterwards, even one restaurant table.</p>
    <p className="mt-6 text-sm leading-6 text-midnight-muted">Figures here are published planning benchmarks, not quotes. Permits, licence rules and venue terms vary by place; confirm each in writing. <Link href="/free-wedding-planner" className="font-bold underline underline-offset-4">Put your own five numbers into the free planner →</Link></p>
  </section>

  <section aria-labelledby="home-faq"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Questions couples ask</p><h2 id="home-faq" className="mt-3 font-serif text-4xl md:text-5xl">Wedding Checklist PDF questions</h2><div className="mt-6 grid gap-4">{(home.faqs ?? []).map((item) => <details key={item.question} className="rounded-[12px] border border-charcoal/10 bg-white p-6"><summary className="cursor-pointer font-serif text-2xl">{item.question}</summary><p className="mt-4 leading-7 text-charcoal/70">{item.answer}</p></details>)}</div></section>
  <JsonLd data={homeSchemaNodes({ host: HOST, path: '/', headline: TITLE, description: DESCRIPTION, faqs: home.faqs ?? [], steps: home.steps ?? [], breadcrumbs: [{ name: 'Dream Wedding Builder', canonical: 'https://weddingplannerfree.com/' }], ...dateModifiedFor('/') })} />
</div>}
