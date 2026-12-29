import type { Metadata } from 'next';
import { seoMetadata } from '@/lib/seo';
import { canonicalUrl, PARENT_HOST } from '@/lib/site-config';
import { ORGANIZATION, ORGANIZATION_ID } from '@/lib/site-home';
import { JsonLd } from '@/components/seo/JsonLd';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { StoreBadges, storeTrademarkLine } from '@/components/StoreBadges';
import { listedStores } from '@/lib/app-stores';
import { PLANNER_ABSOLUTE } from '@/lib/planner-seed';
import { FULL_PLAN_PRICE_USD } from '@/lib/app-price';
import { SiteA } from '@/components/SiteLink';

// weddingplannerfree.com/app: what the Dream Wedding app does, and the store badges.
// Every claim here is a claim the live store listing already makes
// (apps/mobile/store/google-play.json, held equal to the App Store text by
// apps/mobile/test/storeFiles.unit.ts). Partner sharing on a second phone is left out:
// it is not switched on in the app (dream-wedding brain, 21 Nov 2026). No price is
// typed here: the full plan's US price is the one the app's price table reads (lib/app-price.ts).

const PATH = '/app';
const CANONICAL = canonicalUrl(PARENT_HOST, PATH);
const TITLE = 'The Dream Wedding app: your plan, dated to your day';
const DESCRIPTION = 'Give the Dream Wedding app your date and it dates your whole wedding plan back from it. Free to download, no account, and your plan stays on your phone.';

export const metadata: Metadata = seoMetadata({ title: TITLE, description: DESCRIPTION, host: PARENT_HOST, path: PATH });

const FREE = [
  'Your wedding on one page: the look and feel, your colors, the kinds of venues that carry it, and what to ask.',
  'Your plan, dated to your day: what to do now, what comes next, and what to catch up on if your date is close.',
  'Tick tasks off and add your own.',
  'A copy of your dated tasks to print or send.'
];
const FULL = [
  'Every task from the Wedding Checklist PDF, dated to your day, with reminders.',
  'Your payments, one by one: what is agreed, paid and still owed, and what is due in the next 30 days.',
  'Your wedding-week sheet, with who to call.',
  'The printable hand-over packet with payments and contacts.',
  'The common steps for your traditions: Catholic, Jewish, Hindu, Muslim nikah, Nigerian traditional, Mexican and Chinese tea ceremony.'
];
const PRIVATE = [
  'No account and no password. Your plan stays on your phone.',
  'Your photos never leave your phone; only their colors are used.',
  'Nothing goes to the AI unless you tick yes.',
  'No vendor ads, and we never sell your plan.'
];

export default function AppPage() {
  const stores = listedStores();
  const listingNames = stores.filter((store) => store.listingName);
  const app = {
    '@context': 'https://schema.org', '@type': 'MobileApplication', '@id': `${CANONICAL}#app`,
    name: 'Dream Wedding Builder', url: CANONICAL, description: DESCRIPTION,
    applicationCategory: 'LifestyleApplication',
    operatingSystem: stores.map((store) => (store.id === 'app-store' ? 'iOS' : 'Android')).join(', '),
    installUrl: stores.map((store) => store.url),
    // The app and the publisher are different entities. Store listing aliases
    // come from the same live-store config as the badges; hidden stores stay out.
    alternateName: ['Dream Wedding', ...stores.flatMap((store) => store.listingName ? [store.listingName] : [])],
    sameAs: stores.map((store) => store.url),
    publisher: { '@id': ORGANIZATION_ID }
  };
  return <article className="mx-auto max-w-4xl space-y-10 md:space-y-14">
    <Breadcrumbs items={[{ name: ORGANIZATION.name, href: '/', canonical: canonicalUrl(PARENT_HOST, '/') }, { name: 'The app', href: PATH, canonical: CANONICAL }]} />

    <header className="rounded-[12px] bg-white p-7 shadow-soft md:p-12">
      <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">The Dream Wedding app</p>
      <h1 className="mt-4 font-serif text-5xl leading-tight md:text-7xl">Your wedding plan, dated to your day</h1>
      <p className="mt-6 max-w-3xl text-xl leading-9 text-charcoal/70">Give the app your wedding date and it works the whole plan back from it, so you always know what to do this week. Free to download, with no account and no email.</p>
      {stores.length
        ? <>
          <StoreBadges testId="app-store-badges" className="mt-8" />
          {listingNames.length ? <p className="mt-3 text-sm leading-6 text-charcoal/70">Find it as {listingNames.map((store) => `${store.listingName} on ${store.label}`).join('; ')}.</p> : null}
        </>
        : <p data-testid="app-no-store" className="mt-8 text-base leading-7">The app is not in a store right now. <SiteA href={PLANNER_ABSOLUTE} className="font-bold text-blue underline underline-offset-4">Open the free wedding planner ›</SiteA></p>}
    </header>

    <section className="rounded-[12px] bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl">Free in the app</h2>
      <ul className="mt-5 grid gap-3 text-lg leading-8 text-charcoal/80">{FREE.map((line) => <li key={line} className="flex gap-3"><span aria-hidden className="mt-3 h-2 w-2 shrink-0 rounded-full bg-done" />{line}</li>)}</ul>
    </section>

    <section className="rounded-[12px] bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl">The full plan: one payment, never a subscription</h2>
      <p className="mt-3 text-lg leading-8 text-charcoal/70" data-testid="app-price">One in-app payment of ${FULL_PLAN_PRICE_USD.toFixed(2)} per wedding (US price; other countries see their own in the store) adds:</p>
      <ul className="mt-5 grid gap-3 text-lg leading-8 text-charcoal/80">{FULL.map((line) => <li key={line} className="flex gap-3"><span aria-hidden className="mt-3 h-2 w-2 shrink-0 rounded-full bg-blue" />{line}</li>)}</ul>
    </section>

    <section className="rounded-[12px] bg-linen p-7 md:p-9">
      <h2 className="font-serif text-4xl">Your plan stays yours</h2>
      <ul className="mt-5 grid gap-3 text-lg leading-8 text-charcoal/80">{PRIVATE.map((line) => <li key={line}>{line}</li>)}</ul>
    </section>

    <section className="rounded-[12px] border border-charcoal/15 bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl">Rather not install anything?</h2>
      <p className="mt-4 text-lg leading-8 text-charcoal/70">The free wedding planner on this site dates your core tasks in your browser, with nothing to download. The app keeps the whole plan on your phone, with reminders.</p>
      <p className="mt-5"><SiteA href={PLANNER_ABSOLUTE} className="inline-flex rounded-2xl bg-blue px-6 py-4 font-bold text-white">Open the free wedding planner ›</SiteA></p>
      <p className="mt-6 text-sm leading-6 text-charcoal/60">Dream Wedding is software, not a person. It gives general planning steps, not a human planner, vendor bookings or prices; the AI wedding page never names businesses, prices or availability. Check details with your vendors, officiant and county.</p>
    </section>
    {storeTrademarkLine() ? <p data-testid="app-trademarks" className="text-xs leading-5 text-charcoal/55">{storeTrademarkLine()}</p> : null}
    <JsonLd data={app} />
  </article>;
}
