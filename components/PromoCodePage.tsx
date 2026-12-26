import Link from 'next/link';
import type { Metadata } from 'next';
import { promoCodeBySlug, disclosureLine, APP_FULL_PLAN, PROMO_BUTTON, type PromoCodePage as Promo } from '@/data/promo-code-pages';
import { productById } from '@/lib/products';
import { PARENT_HOST, canonicalUrl, hrefFrom } from '@/lib/site-config';
import { seoMetadata } from '@/lib/seo';
import { dateModifiedFor } from '@/lib/lastmod';
import { PLANNER_ROUTE } from '@/lib/planner-seed';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageByline, bylineAuthorFields } from '@/components/seo/PageByline';
import { ORGANIZATION_ID } from '@/lib/site-home';
import { StoreBadges, storeTrademarkLine } from '@/components/StoreBadges';
import { AppAsk } from '@/components/AppAsk';
import { SiteLink } from '@/components/SiteLink';

// One renderer for the "<rival> promo code" and "<rival> alternative" pages. Order is the panel's (19 Dec 2026): the first screen
// sells our own free planner and carries ONE small line saying we sell no codes and are not affiliated; the
// rival's own dated facts come after; the paid PDF comes last, named for what it is.

const HOST = PARENT_HOST;

export function promoMetadata(slug: string): Metadata {
  const page = promoCodeBySlug(slug);
  if (!page) return {};
  return seoMetadata({ title: page.title, description: page.description, host: HOST, path: `/${page.slug}`, type: 'article' });
}

export function PromoCodePage({ page }: { page: Promo }) {
  const path = `/${page.slug}`;
  const canonical = canonicalUrl(HOST, path);
  const pdf = productById('checklist-pdf');
  const plannerUrl = canonicalUrl(HOST, PLANNER_ROUTE);
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: page.headline,
    description: page.description,
    mainEntityOfPage: canonical,
    ...dateModifiedFor(path),
    ...bylineAuthorFields(HOST, path),
    publisher: { '@id': ORGANIZATION_ID }
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: page.faqs.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } }))
  };
  // Offers for our own free planner and our own PDF only. Never a Coupon: we have no code to give.
  const offers = [
    { '@context': 'https://schema.org', '@type': 'Product', name: 'Dream Wedding free wedding planner', url: plannerUrl, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', url: plannerUrl } },
    ...(pdf ? [{ '@context': 'https://schema.org', '@type': 'Product', name: pdf.name, url: canonicalUrl(HOST, pdf.route), offers: { '@type': 'Offer', price: String(pdf.price), priceCurrency: 'USD', url: canonicalUrl(HOST, pdf.route) } }] : [])
  ];
  const trademark = storeTrademarkLine();
  const search = page.kind === 'alternative' ? `${page.rival} alternative` : `${page.rival} promo code`;
  const plannerButton = (testId: string, className: string) => <Link href={hrefFrom(HOST, `${PLANNER_ROUTE}#your-date`)} data-testid={testId} className={className}>{PROMO_BUTTON}</Link>;

  return <article className="mx-auto max-w-3xl space-y-8 md:space-y-10" data-testid="promo-page" data-promo={page.slug}>
    <Breadcrumbs items={[{ name: 'Free wedding planner', href: hrefFrom(HOST, PLANNER_ROUTE), canonical: plannerUrl }, { name: search, href: path, canonical }]} />

    <header className="rounded-[12px] bg-white p-4 shadow-soft md:p-10" data-testid="promo-first-screen">
      <p className="text-xs font-bold uppercase tracking-[.08em] text-midnight-muted md:tracking-[.2em]">{search}?</p>
      <h1 className="mt-2 font-serif text-2xl leading-tight md:text-5xl" data-testid="promo-h1">{page.headline}</h1>
      <p className="mt-3 text-base leading-7 text-charcoal/80 md:text-lg" data-testid="promo-first-line">{page.firstLine}</p>
      {plannerButton('promo-planner-link', 'mt-4 flex min-h-12 items-center justify-center rounded-2xl bg-charcoal px-6 py-3 text-center font-bold text-linen md:inline-flex')}
      <p className="mt-3 text-xs leading-5 text-charcoal/70" data-testid="promo-disclosure">{disclosureLine(page.rival)}</p>
      {page.headlineFact && <p className="mt-3 text-xs leading-5 text-charcoal/70" data-testid="promo-headline-source">Price from <a href={page.headlineFact.sourceUrl} rel="noopener" className="underline underline-offset-4">{page.headlineFact.sourceLabel}</a>, read {page.headlineFact.read}.</p>}
      {page.labelSources && <p className="mt-3 text-xs leading-5 text-charcoal/70" data-testid="promo-headline-source">Privacy labels, read {page.labelSources[0].read}: {page.labelSources.map((label, i) => <span key={label.sourceUrl}>{i > 0 && ' and '}<a href={label.sourceUrl} rel="noopener" className="underline underline-offset-4">{label.sourceLabel}</a></span>)}.</p>}
      {page.firstScreenNote && <p className="mt-2 text-xs leading-5 text-charcoal/70" data-testid="promo-first-note">{page.firstScreenNote}</p>}
      <StoreBadges className="mt-4" testId="promo-store-badges" />
    </header>

    <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-discounts">
      <h2 className="font-serif text-2xl md:text-3xl">{page.factsHeading ?? `Where are ${page.rival}’s own discounts?`}</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.discountsLead}</p>
      {page.rivalFacts.length > 0 && <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">
        {page.rivalFacts.map((fact) => <li key={fact.text}>{fact.text} <span className="text-sm text-charcoal/65">(<a href={fact.sourceUrl} rel="noopener" className="underline underline-offset-4">{fact.sourceLabel}</a>, read {fact.read})</span></li>)}
      </ul>}
      {page.audienceLine && <p className="mt-3 text-base leading-7 text-charcoal/80" data-testid="promo-audience-line">{page.audienceLine}</p>}
      <p className="mt-3 text-base leading-7 text-charcoal/80">Your dated plan here costs nothing. {page.kind === 'alternative' ? 'We don’t do invitations, a registry or a wedding website.' : 'We don’t sell invitations, a registry or a wedding website, so we have no discount on those.'}</p>
    </section>

    {page.comparison && <section className="rounded-[12px] bg-white p-4 md:p-8" data-testid="promo-compare">
      <h2 className="font-serif text-2xl md:text-3xl">How do {page.rival} and Dream Wedding compare?</h2>
      <table className="mt-3 w-full table-fixed border-collapse text-left text-sm leading-6 text-charcoal/80">
        <thead><tr><th scope="col" className="w-1/3 py-2 pr-2 align-bottom"><span className="sr-only">What you need</span></th><th scope="col" className="py-2 pr-2 align-bottom">{page.rival}</th><th scope="col" className="py-2 align-bottom">Dream Wedding</th></tr></thead>
        <tbody>{page.comparison.rows.map((row) => <tr key={row.what} className="border-t border-charcoal/15 align-top"><th scope="row" className="break-words py-2 pr-2 font-bold">{row.what}</th><td className="break-words py-2 pr-2">{row.theirs}</td><td className="break-words py-2">{row.ours}</td></tr>)}</tbody>
      </table>
      <p className="mt-3 text-sm leading-6 text-charcoal/70">The column for {page.rival} is from <a href={page.comparison.sourceUrl} rel="noopener" className="underline underline-offset-4">{page.comparison.sourceLabel}</a>, read {page.comparison.read}. Ours is our own app.</p>
    </section>}

    {page.others && <section className="rounded-[12px] bg-white p-4 md:p-8" data-testid="promo-others">
      <h2 className="font-serif text-2xl md:text-3xl">What do {page.others.map((tool) => tool.name).join(', ')} each have?</h2>
      <table className="mt-3 w-full table-fixed border-collapse text-left text-sm leading-6 text-charcoal/80">
        <thead><tr><th scope="col" className="w-[44%] py-2 pr-2 align-bottom md:w-2/5">Tool and price</th><th scope="col" className="py-2 align-bottom">What it has</th></tr></thead>
        <tbody>{page.others.map((tool) => <tr key={tool.name} className="border-t border-charcoal/15 align-top" data-testid="promo-other-row">
          <th scope="row" className="break-words py-2 pr-2 font-normal"><span className="block font-bold">{tool.name}</span>{tool.price}</th>
          <td className="break-words py-2">{tool.has}<span className="mt-1 block text-xs text-charcoal/65">Read {tool.read}: {tool.sources.map((source, i) => <span key={source.url}>{i > 0 && ', '}<a href={source.url} rel="noopener" className="underline underline-offset-4">{source.label}</a></span>)}</span></td>
        </tr>)}</tbody>
      </table>
    </section>}

    {page.pick && <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-pick">
      <h2 className="font-serif text-2xl md:text-3xl">Which one should you pick?</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">{page.pick.map((line) => <li key={line.want}><b>{line.want}:</b> {line.choose}</li>)}</ul>
      <p className="mt-3 text-sm leading-6 text-charcoal/70">We are not affiliated with any of the companies named on this page.</p>
    </section>}

    {page.guestMove && <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-guest-move">
      <h2 className="font-serif text-2xl md:text-3xl">How do you move your guest list from {page.rival}?</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.guestMove.before}</p>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">{page.guestMove.facts.map((fact) => <li key={fact.text} className="break-words">{fact.text} <span className="text-sm text-charcoal/65">(<a href={fact.sourceUrl} rel="noopener" className="underline underline-offset-4">{fact.sourceLabel}</a>, read {fact.read})</span></li>)}</ul>
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.guestMove.after}</p>
    </section>}

    {page.codeSearch && <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-looked">
      <h2 className="font-serif text-2xl md:text-3xl">Where did we look for a code?</h2>
      <p className="mt-3 text-sm leading-6 text-charcoal/70">Read {page.codeSearch.read}{page.codeSearch.looked.some((place) => place.read) ? ', unless a line names another day' : ''}. A code can appear or end after that day.</p>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">
        {page.codeSearch.looked.map((place) => <li key={place.label} className="break-words">{place.url ? <a href={place.url} rel="noopener" className="underline underline-offset-4">{place.label}</a> : place.label}: {place.saw}.</li>)}
      </ul>
    </section>}

    {page.showPlans && <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-plans">
      <h2 className="font-serif text-2xl md:text-3xl">What is free here, and what does ${APP_FULL_PLAN.priceUsd} once add?</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">Free in our app, with no account: your tasks dated back from your wedding day, ticking them off and adding your own.</p>
      <p className="mt-3 text-base leading-7 text-charcoal/80">The full plan is ${APP_FULL_PLAN.priceUsd} once for one wedding, bought in the app, with no subscription. It adds:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-base leading-7 text-charcoal/80">{APP_FULL_PLAN.adds.map((line) => <li key={line}>{line}</li>)}</ul>
      <p className="mt-3 text-base leading-7 text-charcoal/80">The ${APP_FULL_PLAN.priceUsd} full plan has no seating chart, guest website or RSVPs.</p>
      {page.planNote && <p className="mt-3 text-base leading-7 text-charcoal/80" data-testid="promo-plan-note">{page.planNote}</p>}
      {plannerButton('promo-planner-link-bottom', 'mt-5 flex min-h-12 items-center justify-center rounded-2xl bg-charcoal px-6 py-3 text-center font-bold text-linen md:inline-flex')}
    </section>}

    <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-why">
      <h2 className="font-serif text-2xl md:text-3xl">Why plan with Dream Wedding?</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">
        <li>It costs $0 and needs no account.</li>
        <li>You give it your date, guests and budget, and it dates your tasks back from your wedding day.</li>
        <li>Your plan opens as a printable packet, for whoever is helping you. Printing asks for your email once.</li>
        <li>Prefer an app? The same planner is on the App Store and Google Play, with no account.</li>
      </ul>
    </section>

    {pdf && <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-pdf">
      <h2 className="font-serif text-2xl md:text-3xl">Want it on paper with the {pdf.name}, ${pdf.price}?</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">A checklist, not invitations or a registry: about 100 tasks dated from your wedding date, an editable spreadsheet and a 13-page printable packet. It is a one-time purchase.</p>
      <SiteLink href={pdf.route} data-testid="promo-pdf-link" className="mt-4 inline-flex min-h-11 items-center rounded-2xl border-2 border-charcoal px-5 py-2 font-bold">See the {pdf.name} ›</SiteLink>
    </section>}

    <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-faq">
      <h2 className="font-serif text-2xl md:text-3xl">What else do couples ask?</h2>
      <dl className="mt-3 space-y-4">{page.faqs.map((item) => <div key={item.question}><dt className="font-bold">{item.question}</dt><dd className="mt-1 text-base leading-7 text-charcoal/80">{item.answer}</dd></div>)}</dl>
      <p className="mt-5 text-sm leading-6 text-charcoal/75">More: {page.related && <><SiteLink href={hrefFrom(HOST, `/${page.related.slug}`)} data-testid="promo-related" className="underline underline-offset-4">{page.related.label}</SiteLink> · </>}<Link href="/zola-vs-the-knot" className="underline underline-offset-4">Zola and The Knot, dated facts</Link> · <Link href="/wedding-checklist" className="underline underline-offset-4">The wedding checklist</Link></p>
    </section>

    {!page.showPlans && <AppAsk host={HOST} path={path} place="end" price={false} />}

    <PageByline path={path} />
    {trademark && <p className="text-xs leading-5 text-charcoal/60" data-testid="promo-trademark">{trademark}</p>}
    <JsonLd data={[article, faq, ...offers]} />
  </article>;
}
