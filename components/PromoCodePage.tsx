import Link from 'next/link';
import type { Metadata } from 'next';
import { promoCodeBySlug, disclosureLine, PROMO_BUTTON, type PromoCodePage as Promo, type RivalFact } from '@/data/promo-code-pages';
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
import { SiteLink } from '@/components/SiteLink';

// One renderer for the "<rival> promo code", "<rival> alternative" and "is <rival> free" pages. Order is the
// panel's (28 Dec 2026): the code or price answer under the H1 with the way to start, then the side-by-side
// table with the same way to start directly under it, then who is better off with the rival, the rival's own
// dated facts, where we looked, and the questions. The paid PDF is one line at the end.
//
// The rival's source links come after our button: scripts/validators/app_ask_contract.mjs refuses a page
// whose first store link is somebody else's.

const HOST = PARENT_HOST;
const FREE_PLANNER_SOURCE = 'https://weddingplannerfree.com/free-wedding-planner';
const APP_SOURCE = 'https://apps.apple.com/us/app/id6834891267';
const LINK = 'underline underline-offset-4';
const BUTTON = 'flex min-h-12 items-center justify-center rounded-2xl bg-charcoal px-6 py-3 text-center font-bold text-linen max-[359px]:px-2 max-[359px]:text-[15px] md:inline-flex';
const CARD = 'rounded-[12px] bg-white p-4 shadow-soft md:p-8';

export function promoMetadata(slug: string): Metadata {
  const page = promoCodeBySlug(slug);
  if (!page) return {};
  return seoMetadata({ title: page.title, description: page.description, host: HOST, path: `/${page.slug}`, type: 'article' });
}

function Facts({ facts }: { facts: RivalFact[] }) {
  return <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">
    {facts.map((fact) => <li key={fact.text} className="break-words">{fact.text} <span className="text-sm text-charcoal/65">(<a href={fact.sourceUrl} rel="noopener nofollow" className={LINK}>{fact.sourceLabel}</a>, read {fact.read})</span></li>)}
  </ul>;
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
  const plannerButton = (testId: string, className: string) => <Link href={hrefFrom(HOST, `${PLANNER_ROUTE}#your-date`)} data-testid={testId} className={`${BUTTON} ${className}`}>{PROMO_BUTTON}</Link>;

  return <article className="mx-auto max-w-3xl space-y-8 md:space-y-10" data-testid="promo-page" data-promo={page.slug}>
    <Breadcrumbs items={[{ name: 'Free wedding planner', href: hrefFrom(HOST, PLANNER_ROUTE), canonical: plannerUrl }, { name: page.search, href: path, canonical }]} />

    <header className="rounded-[12px] bg-white p-4 shadow-soft max-[359px]:p-2.5 md:p-10" data-testid="promo-first-screen">
      {!page.headline.toLowerCase().startsWith(page.search.toLowerCase()) && <p className="mb-2 text-xs font-bold uppercase tracking-[.08em] text-midnight-muted md:tracking-[.2em]">{page.search}?</p>}
      <h1 className="font-serif text-2xl leading-tight md:text-5xl" data-testid="promo-h1">{page.headline}</h1>
      <p className="mt-3 text-base leading-7 text-charcoal md:text-lg" data-testid="promo-first-line">{page.answer}</p>
      {plannerButton('promo-planner-link', 'mt-3')}
      <p className="mt-2 text-xs leading-5 text-charcoal/70" data-testid="promo-disclosure">{disclosureLine(page.rival, page.owner)}</p>
      <StoreBadges compact className="mt-3" testId="promo-store-badges" />
      <div className="mt-3 space-y-1 text-xs leading-5 text-charcoal/70">
        {page.answerNote && <p data-testid="promo-first-note">{page.answerNote}</p>}
        {page.answerLinks.length > 0 && <p data-testid="promo-answer-source">Source: {page.answerLinks.map((source, i) => <span key={source.url}>{i > 0 && ', '}<a href={source.url} rel="noopener nofollow" className={LINK}>{source.label}</a></span>)}.</p>}
        {page.headlineFact && <p data-testid="promo-headline-source">Price from <a href={page.headlineFact.sourceUrl} rel="noopener nofollow" className={LINK}>{page.headlineFact.sourceLabel}</a>, read {page.headlineFact.read}.</p>}
        {page.labelSources && <p data-testid="promo-headline-source">Privacy labels, read {page.labelSources[0].read}: {page.labelSources.map((label, i) => <span key={label.sourceUrl}>{i > 0 && ' and '}<a href={label.sourceUrl} rel="noopener nofollow" className={LINK}>{label.sourceLabel}</a></span>)}.</p>}
      </div>
    </header>

    <section className={CARD} data-testid="promo-compare">
      <h2 className="font-serif text-2xl md:text-3xl">{page.likeHeading}</h2>
      {/* On a phone each row is its own block, so no column is squeezed and nothing scrolls sideways. */}
      <table className="mt-3 block w-full border-collapse text-left text-sm leading-6 text-charcoal/80 md:table md:table-fixed">
        <thead className="hidden md:table-header-group"><tr><th scope="col" className="w-1/4 py-2 pr-3 align-bottom"><span className="sr-only">What you need</span></th><th scope="col" className="py-2 pr-3 align-bottom">{page.rival}</th><th scope="col" className="py-2 align-bottom">Dream Wedding</th></tr></thead>
        <tbody className="block md:table-row-group">{page.comparison.rows.map((row) => <tr key={row.what} className="block border-t border-charcoal/15 py-3 align-top md:table-row md:py-0">
          <th scope="row" className="block break-words font-bold text-charcoal md:table-cell md:py-3 md:pr-3 md:align-top">{row.what}</th>
          <td className="block break-words md:table-cell md:py-3 md:pr-3 md:align-top"><span className="font-bold md:hidden">{page.rival}: </span>{row.theirs}<span className="block text-xs text-charcoal/65"><a href={row.source.url} rel="noopener nofollow" className={LINK}>{row.source.label}</a>{row.also && <>, <a href={row.also.url} rel="noopener nofollow" className={LINK}>{row.also.label}</a></>}{row.read && `, read ${row.read}`}</span></td>
          <td className="block break-words md:table-cell md:py-3 md:align-top"><span className="font-bold md:hidden">Dream Wedding: </span>{row.ours}</td>
        </tr>)}</tbody>
      </table>
      <div className="mt-4 rounded-2xl bg-linen p-4" data-testid="promo-card">
        {plannerButton('promo-planner-link-bottom', '')}
        <StoreBadges className="mt-3" testId="promo-store-badges-under" />
        <p className="mt-3 text-sm leading-6 text-charcoal/80">Your plan is saved in this browser. The printable copy asks for your email once.</p>
      </div>
      <p className="mt-3 text-xs leading-5 text-charcoal/70" data-testid="promo-compare-source">{page.rival} cells were read {page.comparison.read}, unless a cell names another day, and each links its source. Dream Wedding cells are our own <a href={FREE_PLANNER_SOURCE} className={LINK}>free planner</a> and <a href={APP_SOURCE} rel="noopener" className={LINK}>app</a>.</p>
    </section>

    {page.stay && <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-stay">
      <h2 className="font-serif text-2xl md:text-3xl">Who should stay with {page.rival}?</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.stay}</p>
    </section>}

    {page.sections.map((section) => <section key={section.heading} className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-discounts">
      <h2 className="font-serif text-2xl md:text-3xl">{section.heading}</h2>
      {section.lead && <p className="mt-3 text-base leading-7 text-charcoal/80">{section.lead}</p>}
      {section.facts.length > 0 && <Facts facts={section.facts} />}
    </section>)}

    {page.pick && <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-pick">
      <h2 className="font-serif text-2xl md:text-3xl">Which one should you pick?</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">{page.pick.map((line) => <li key={line.want}><b>{line.want}:</b> {line.choose}</li>)}</ul>
      <p className="mt-3 text-sm leading-6 text-charcoal/70">We are not affiliated with any of the companies named on this page.</p>
    </section>}

    {page.guestMove && <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-guest-move">
      <h2 className="font-serif text-2xl md:text-3xl">How do you move your guest list from {page.rival}?</h2>
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.guestMove.before}</p>
      <Facts facts={page.guestMove.facts} />
      <p className="mt-3 text-base leading-7 text-charcoal/80">{page.guestMove.after}</p>
    </section>}

    {page.codeSearch && <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-looked">
      <h2 className="font-serif text-2xl md:text-3xl">Where did we look for a {page.rival} code?</h2>
      <p className="mt-3 text-sm leading-6 text-charcoal/70">Read {page.codeSearch.read}{page.codeSearch.looked.some((place) => place.read) ? ', unless a line names another day' : ''}. A code can appear or end after that day.</p>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">
        {page.codeSearch.looked.map((place) => <li key={place.label} className="break-words">{place.url ? <a href={place.url} rel="noopener nofollow" className={LINK}>{place.label}</a> : place.label}: {place.saw}.</li>)}
      </ul>
    </section>}

    <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-faq">
      <h2 className="font-serif text-2xl md:text-3xl">{page.rival} FAQ: what else do couples ask?</h2>
      <div className="mt-3 space-y-4">{page.faqs.map((item) => <div key={item.question}><h3 className="font-bold">{item.question}</h3><p className="mt-1 text-base leading-7 text-charcoal/80">{item.answer}</p></div>)}</div>
      <ul className="mt-5 text-sm leading-6 text-charcoal/75">
        {page.related.map((link) => <li key={link.slug}><SiteLink href={hrefFrom(HOST, `/${link.slug}`)} data-testid="promo-related" className={`inline-flex min-h-11 items-center ${LINK}`}>{link.label}</SiteLink></li>)}
        <li><Link href="/wedding-checklist" className={`inline-flex min-h-11 items-center ${LINK}`}>The wedding checklist</Link></li>
      </ul>
    </section>

    {pdf && <p className="text-sm leading-6 text-charcoal/80" data-testid="promo-pdf">Want it on paper instead? <SiteLink href={pdf.route} data-testid="promo-pdf-link" className={`inline-flex min-h-11 items-center font-bold ${LINK}`}>The {pdf.name}, ${pdf.price} once</SiteLink></p>}

    <PageByline path={path} />
    {trademark && <p className="text-xs leading-5 text-charcoal/60" data-testid="promo-trademark">{trademark}</p>}
    <JsonLd data={[article, faq, ...offers]} />
  </article>;
}
