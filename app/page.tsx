import Image from 'next/image';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductCard } from '@/components/ProductCard';
import { CheckoutButton } from '@/components/CheckoutButton';
import { BinderTabs } from '@/components/BinderTabs';
import { PLANNER_ROUTE } from '@/lib/planner-seed';
import { bookKitById, kitOnSale } from '@/lib/book-kits';
import { products, suite, suiteCompared, suitePacks, supportEmail } from '@/lib/products';
import { JsonLd } from '@/components/seo/JsonLd';
import { SiteDefinition } from '@/components/seo/SiteDefinition';
import { homeSchemaNodes, ogImages, ogImageUrl, siteHome } from '@/lib/site-home';
import { dateModifiedFor } from '@/lib/lastmod';
import { TrendCatalogue } from '@/components/TrendCatalogue';
import TrendSubmitForm from '@/components/TrendSubmitForm';
import { trends, standoutIdeaCategories } from '@/data/trends';
import { PromoCodeLinks } from '@/components/PromoCodeLinks';
import { SiteA, SiteLink } from '@/components/SiteLink';

// weddingplannerfree.com is the one host whose `/` renders this page instead of
// redirecting to a hub, so it shares the hub template's homepage node set through
// lib/site-home.ts rather than keeping its own (it had none until 2026-10-11).
const HOST = 'weddingplannerfree.com' as const;
// The three kits the hero names. One that is taken off sale drops out of the line.
const HOME_KITS = ['courthouse-wedding-kit', 'maid-of-honor-kit', 'closeout-kit'].map((id) => bookKitById(id)).filter(kitOnSale).map((kit) => kit!);
const home = siteHome(HOST);
// 66 characters until 2026-10-25, which is past the band a desktop result shows
// (Search Readiness item b1). Until 2026-12-18 the title and description sold the
// $9 PDF; the owner approved leading with the free planner (Phase 2 of the
// implementation plan), so the PDF is named as the paper upgrade, not the offer.
// Names the site (Search Readiness b10/f6): the words are the same ones people search, reordered.
const TITLE = 'Wedding Planner Free: A Checklist Dated to Your Day';
const DESCRIPTION = 'Plan your wedding free, with no account and no email: every task, payment and deadline dated from your wedding date. Want it on paper? The printable PDF is $9.';
const SOCIAL_DESCRIPTION = 'A free wedding planner with no account and no email: every task and payment dated from your wedding date. The printable PDF is an optional $9.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: 'https://weddingplannerfree.com/' },
  // Pinterest domain claim (owner-approved 16 Oct 2026); guarded by tests/unit/pinfeed.test.ts and validate:pinterest.
  other: { 'p:domain_verify': '0fcfdee391238788157a7120c048a945' },
  openGraph: { title: 'Free Wedding Planner, dated to your day', description: SOCIAL_DESCRIPTION, url: 'https://weddingplannerfree.com/', siteName: 'Wedding Planner Free', type: 'website', images: ogImages(HOST, 'Free Wedding Planner') },
  twitter: { card: 'summary_large_image', title: 'Free Wedding Planner, dated to your day', description: SOCIAL_DESCRIPTION, images: [ogImageUrl(HOST)] }
};

const checklist = products.find((p) => p.id === 'checklist-pdf')!;
const seating = products.find((p) => p.id === 'seating-chart-maker')!;
const bundleSeparate = suite.standalone_value;
const bundleSavings = suite.savings;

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
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold"><SiteLink href={checklist.route} className="underline underline-offset-4">Look inside the checklist first →</SiteLink><Link href="/shop" className="underline underline-offset-4">{suite.name}: all four tools — ${suite.price}</Link></div>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 text-sm font-bold" data-testid="home-kits"><span>Printable kits:</span>{HOME_KITS.map((kit) => <Link key={kit.id} href={kit.route} className="inline-flex min-h-11 items-center underline underline-offset-4">{kit.name.replace(/^The /, '')}</Link>)}</div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[.2em] text-midnight-muted">Or pick the tool you need</p>
        <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <SiteA href="https://weddingseatingchartmaker.com/products/seating-chart-maker" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Seating Chart Maker — ${seating.price}</SiteA>
          <SiteA href="https://weddingbudgetspreadsheet.com/products/budget-spreadsheet" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Budget Spreadsheet — $12</SiteA>
          <SiteA href="https://weddingtimelinetemplate.com/products/timeline-template" className="rounded-xl border border-charcoal/10 bg-linen/70 px-4 py-3 font-bold transition hover:border-charcoal/25 hover:bg-linen">Wedding Timeline Template — $12</SiteA>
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
      ].map(([label,href])=><SiteLink key={href} href={href} className="rounded-[12px] bg-ivory p-5 font-serif text-2xl transition hover:bg-linen">{label} →</SiteLink>)}
    </div>
    {/* Checklists by wedding type: the guides Search Console ranks around position 7
        (data/seo/guide_strengthening.json), linked from the homepage so they carry
        the site's strongest internal link. */}
    <div className="mt-5 grid gap-3 md:grid-cols-3" data-testid="home-niche-checklists">
      {[
        ['Elopement Planning Checklist','/guides/elopement-planning-checklist'],
        ['Courthouse Wedding Checklist','/guides/courthouse-wedding-checklist'],
        ['Destination Wedding Checklist','/guides/destination-wedding-checklist']
      ].map(([label,href])=><SiteLink key={href} href={href} className="rounded-2xl border border-charcoal/10 bg-white p-4 font-bold">{label} →</SiteLink>)}
    </div>
    <div className="mt-5 grid gap-3 md:grid-cols-3" data-testid="home-planner-free-guides">
      <Link href="/guides/day-of-coordinator-checklist" className="rounded-2xl border border-charcoal/10 bg-white p-4 font-bold">Day-of Coordinator Checklist →</Link>
    </div>
    <div className="mt-5 grid gap-3 md:grid-cols-3">
      <SiteA href="https://weddingbudgetspreadsheet.com/wedding-budget-spreadsheet" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Budget Spreadsheet Guide →</SiteA>
      <SiteA href="https://weddingtimelinetemplate.com/wedding-timeline-template" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Timeline Template Guide →</SiteA>
      <SiteA href="https://weddingseatingchartmaker.com/wedding-seating-chart" className="rounded-2xl border border-charcoal/10 p-4 font-bold">Wedding Seating Chart Guide →</SiteA>
    </div>
  </section>

  <section>
    <div className="mx-auto max-w-4xl text-center"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Choose the wedding tool you need most</p><h2 className="mt-3 font-serif text-4xl leading-tight md:text-6xl">Four high-stress wedding jobs. One tool for each.</h2><p className="mx-auto mt-4 max-w-3xl text-base leading-7 text-charcoal/65 md:text-lg">Every product card shows the full product name and price before you click. Every product page explains the files, outcome, delivery process, and limitations before checkout.</p></div>
    <div className="mt-9 grid gap-6 md:grid-cols-2 xl:grid-cols-4">{products.map(p=><ProductCard key={p.id} product={p}/>)}</div>
  </section>

  <section data-testid="bundle" className="overflow-hidden rounded-[12px] bg-charcoal text-linen shadow-soft"><div className="grid lg:grid-cols-[.9fr_1.1fr]"><div className="p-7 md:p-10 lg:p-12"><p className="inline-flex rounded-full bg-coral px-4 py-2 text-xs font-bold uppercase tracking-[.18em] text-midnight">Bundle — save ${bundleSavings}</p><h2 className="mt-5 font-serif text-5xl md:text-6xl">{suite.name}: all four tools for ${suite.price}</h2>
    <table className="mt-6 w-full max-w-md text-sm"><tbody>{[...products, ...suitePacks].map((p) => <tr key={p.id} className="border-b border-linen/15"><td className="py-2 text-linen/85">{p.name}</td><td className="py-2 text-right text-linen/85">${p.price}</td></tr>)}
      <tr className="border-b border-linen/15"><td className="py-2 text-linen/60">Bought separately</td><td className="py-2 text-right text-linen/60 line-through">${bundleSeparate}</td></tr>
      <tr><td className="py-2 font-bold">Bundle price</td><td className="py-2 text-right text-xl font-bold">${suite.price}</td></tr></tbody></table>
    <p className="mt-3 font-bold text-coral">You save ${bundleSavings} ({Math.round((bundleSavings / bundleSeparate) * 100)}%) against buying {suiteCompared} one at a time.</p>
    <div className="mt-8 max-w-md"><CheckoutButton sku={suite.sku} price={suite.price} label={`Get the ${suite.name} — $${suite.price}`} productName={suite.name}/></div><p className="mt-3 text-sm text-linen/55">One-time payment • Files right after you pay • No subscription</p></div><div className="relative min-h-[420px] lg:min-h-full"><Image src="/product-images/operations-suite.png" alt="All four planning tools included in the $39 Dream Wedding Operations Suite" fill sizes="(max-width:1024px) 100vw, 55vw" className="bg-ivory object-contain"/></div></div></section>

  <section className="grid gap-8 lg:grid-cols-[1.35fr_.65fr]">
    <div><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Why couples pay for these tools</p><h2 className="mt-3 font-serif text-4xl md:text-6xl">Free inspiration is easy. Getting the details done is not.</h2><p className="mt-4 max-w-3xl text-lg leading-8 text-charcoal/65">These products are built around the handoffs and mistakes that create expensive wedding-week stress: unassigned guests, hidden balances, missing owners, impossible timing, and generic task lists.</p><div className="mt-8 grid gap-4 sm:grid-cols-2">{trust.map(([h,b])=><article className="rounded-[12px] border border-charcoal/8 bg-white p-6 shadow-soft" key={h}><h3 className="font-serif text-2xl">{h}</h3><p className="mt-3 text-sm leading-6 text-charcoal/65">{b}</p></article>)}</div></div>
    <aside className="rounded-[12px] bg-linen p-7 md:p-9"><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">How it works</p><h2 className="mt-3 font-serif text-4xl">From purchase to usable handoff in four steps.</h2><ol className="mt-7 space-y-5 text-charcoal/70">{[['1','Choose your tool',`Buy one tool, or all four as the ${suite.name}.`],['2','Pay securely','Stripe handles checkout and payment verification.'],['3','Receive access','After a verified purchase, your files open on screen and arrive by email.'],['4','Customize and hand off','Use the editable files with your partner, venue, vendors, or coordinator.']].map(([n,h,b])=><li key={n} className="grid grid-cols-[2rem_1fr] gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-charcoal text-sm font-bold text-linen">{n}</span><div><strong className="block text-charcoal">{h}</strong><span className="text-sm leading-6">{b}</span></div></li>)}</ol></aside>
  </section>

  <PromoCodeLinks />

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

  {/* Folded from /backyard-wedding-planning and /what-to-do-6-months-before-the-wedding
      on 13 Dec 2026. Their old addresses now 301 to the page that answers each search,
      not here (data/seo/page_rescue.json, data/search-loop/consolidation-ledger.json). */}
  <section id="planning-scenarios" aria-labelledby="planning-scenarios-heading" className="scroll-mt-24 rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-10" data-testid="home-planning-scenarios">
    <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Common planning scenarios</p>
    <h2 id="planning-scenarios-heading" className="mt-3 font-serif text-4xl md:text-5xl">How do backyard weddings and 6-month timelines change the checklist?</h2>
    <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">Two situations reshape a standard checklist immediately: turning a private property into a working venue, and planning on a compressed six-month clock. The full checklists and infrastructure breakdowns live below.</p>
    <details id="backyard-wedding-planning" className="mt-6 rounded-[12px] border border-charcoal/10 bg-ivory/50 p-5 md:p-6">
      <summary className="cursor-pointer font-serif text-2xl">Backyard wedding planning: what a free venue actually adds back</summary>
      <div className="mt-4 space-y-5 text-base leading-7 text-charcoal/75">
        <p>A backyard wedding removes the site fee and adds everything the site fee paid for: power, water, level ground, shelter, restrooms, catering staging, parking, waste removal, insurance, and setup/strike labor. Under roughly 50 guests at a house with parking, a flat lawn, and an indoor fallback, a backyard is usually cheaper. Above roughly 75 guests, tenting, flooring, generators, and restroom trailers typically push the total past a mid-tier venue that already owns those items.</p>
        <h3 className="font-serif text-2xl text-charcoal">What order should I check a backyard property in?</h3>
        <ol className="list-decimal space-y-2 pl-6">
          <li>Confirm municipal permits, noise ordinances, amplified-music curfews, tent permits, and street-parking rules with the local authority.</li>
          <li>Walk the property to verify level dry ground, septic or irrigation zones, electrical capacity, catering staging space, and delivery truck access.</li>
          <li>Check whether the house holds every guest indoors; if not, budget a tent, sidewalls, and flooring as a certainty rather than a last-minute rain backup.</li>
          <li>Confirm homeowner policy limits, event liability insurance, and neighbor notice before signing vendor deposits.</li>
          <li>Price the full infrastructure stack (tent, flooring, quiet generator, restroom trailer, lighting, kitchen staging, waste haul-away, and labor) side by side against a mid-tier venue quote.</li>
        </ol>
        <h3 className="font-serif text-2xl text-charcoal">How does backyard wedding infrastructure compare by guest count?</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <thead><tr><th scope="col" className="border-b border-charcoal/15 p-3 font-bold">Guest count</th><th scope="col" className="border-b border-charcoal/15 p-3 font-bold">Tent &amp; flooring</th><th scope="col" className="border-b border-charcoal/15 p-3 font-bold">Restrooms &amp; power</th><th scope="col" className="border-b border-charcoal/15 p-3 font-bold">Cost vs. mid-tier venue</th></tr></thead>
            <tbody>
              <tr><td className="border-b border-charcoal/10 p-3">Under 50 guests</td><td className="border-b border-charcoal/10 p-3">Optional only if the house holds everyone indoors</td><td className="border-b border-charcoal/10 p-3">Household plumbing and circuits may suffice if verified</td><td className="border-b border-charcoal/10 p-3">Usually cheaper on a suitable property</td></tr>
              <tr><td className="border-b border-charcoal/10 p-3">50 to 75 guests</td><td className="border-b border-charcoal/10 p-3">Tent, sidewalls, lighting, and flooring decide the budget</td><td className="border-b border-charcoal/10 p-3">Restroom trailer and dedicated generator become standard</td><td className="border-b border-charcoal/10 p-3">Close call; turns on whether a tent is required</td></tr>
              <tr><td className="border-b border-charcoal/10 p-3">Above 75 guests</td><td className="border-b border-charcoal/10 p-3">Full tent, subflooring, and lighting package required</td><td className="border-b border-charcoal/10 p-3">Luxury restroom trailer, quiet generator, and cable ramps</td><td className="border-b border-charcoal/10 p-3">Usually more expensive than a venue that owns these items</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          <li className="rounded-xl bg-white p-3">What the house must supply: electrical capacity, level ground away from septic or irrigation lines, caterer prep space, delivery truck width, neighbor notice, and waste haul-away.</li>
          <li className="rounded-xl bg-white p-3">What a backyard buys that venues rarely sell: flexible hours, no forced vendor list, no food-and-beverage minimum, and family meaning.</li>
        </ul>
      </div>
    </details>
    <details id="six-months-before-wedding" className="mt-4 rounded-[12px] border border-charcoal/10 bg-ivory/50 p-5 md:p-6">
      <summary className="cursor-pointer font-serif text-2xl">What to do 6 months before the wedding (and the dependency chain)</summary>
      <div className="mt-4 space-y-5 text-base leading-7 text-charcoal/75">
        <p>At six months out, the job is converting shortlists into signed contracts. Six months is the last comfortable window to change venue, date, or guest count before changes become recovery work. Urgent items are anything with a lead time you do not control: attire ordering plus alterations (often four to six months), printed stationery, and scarce vendor calendars. Favors, signage, and playlists can wait until two months out.</p>
        <h3 className="font-serif text-2xl text-charcoal">What is the full wedding planning sequence by months remaining?</h3>
        <ol className="list-decimal space-y-2 pl-6">
          <li><strong>12 months out:</strong> Lock budget ceiling, draft guest list, venue and date, coordinator if used, photographer, and band or DJ.</li>
          <li><strong>9 months out:</strong> Send save-the-dates, order attire, schedule catering tasting, open hotel blocks, and confirm the officiant.</li>
          <li><strong>6 months out:</strong> Design invitations, sign catering, bar, florist, hair/makeup, and rentals, and circulate a written timeline to every booked vendor.</li>
          <li><strong>3 months out:</strong> Mail invitations, finalize menu and bar, start alterations, confirm ceremony details and written rain plan, and book guest transport.</li>
          <li><strong>1 month out:</strong> Close RSVPs, send final headcount to catering, freeze the seating chart, schedule final payments, obtain the marriage license, and hand a named contact the master vendor list.</li>
        </ol>
        <h3 className="font-serif text-2xl text-charcoal">Which four dependencies control a wedding timeline?</h3>
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          <li className="rounded-xl bg-white p-3">Ceremony time depends on sunset, which fixes photography, which fixes hair and makeup call times.</li>
          <li className="rounded-xl bg-white p-3">Final headcount depends on RSVP close, which controls catering counts, rentals, and the seating chart.</li>
          <li className="rounded-xl bg-white p-3">Venue load-in and strike windows quietly govern what florals and lighting are physically possible.</li>
          <li className="rounded-xl bg-white p-3">Alterations depend on attire arrival; deferring either cannot be recovered in the final month.</li>
        </ul>
      </div>
    </details>
  </section>

  <section aria-labelledby="home-faq"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Questions couples ask</p><h2 id="home-faq" className="mt-3 font-serif text-4xl md:text-5xl">Wedding Checklist PDF questions</h2><div className="mt-6 grid gap-4">{(home.faqs ?? []).map((item) => <details key={item.question} className="rounded-[12px] border border-charcoal/10 bg-white p-6"><summary className="cursor-pointer font-serif text-2xl">{item.question}</summary><p className="mt-4 leading-7 text-charcoal/70">{item.answer}</p></details>)}</div></section>
  <JsonLd data={homeSchemaNodes({ host: HOST, path: '/', headline: TITLE, description: DESCRIPTION, faqs: home.faqs ?? [], steps: home.steps ?? [], breadcrumbs: [{ name: 'Dream Wedding Builder', canonical: 'https://weddingplannerfree.com/' }], ...dateModifiedFor('/') })} />
</div>}
