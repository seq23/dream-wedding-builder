import Link from 'next/link';
import type { Metadata } from 'next';
import { comparedApps, COMPARED_SLUG, PROMO_BUTTON } from '@/data/promo-code-pages';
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

// The one shared "which app" page (panel 28 Dec 2026). Every cell comes from comparedApps, which carries the
// pages each row was read from and the day.

const HOST = PARENT_HOST;
const PATH = `/${COMPARED_SLUG}`;
const HEADLINE = `${comparedApps.length} wedding planning apps compared: what is free and what is not`;
const TITLE = 'Wedding planning apps compared: prices, codes and free plans';
const DESCRIPTION = `Prices, free plans and public codes for ${comparedApps.length} wedding planning apps, read from their own pages and dated. Ours is a $0 dated plan with no account.`;
const LINK = 'underline underline-offset-4';
const BUTTON = 'flex min-h-12 items-center justify-center rounded-2xl bg-charcoal px-6 py-3 text-center font-bold text-linen max-[359px]:px-2 max-[359px]:text-[15px] md:inline-flex';

const PICKS = [
  { want: 'A wedding website with online RSVP', choose: 'Joy or Zola.' },
  { want: 'A seating chart, RSVPs and vendor search in one free account', choose: 'WeddingWire.' },
  { want: 'Software to run weddings as a business', choose: 'Aisle Planner.' },
  { want: 'A dated plan and a budget split with no account', choose: 'Dream Wedding. Start free, right in your browser.' }
];

const FAQS = [
  { question: 'Is WeddingWire free?', answer: 'WeddingWire’s App Store listing showed a free app with no in-app purchases listed on 28 Dec 2026. Its planning tools page called the tools totally free on 25 Dec 2026.' },
  { question: 'Is there a WeddingWire promo code?', answer: 'We saw no WeddingWire promo code on its deals page on 24 Dec 2026, only vendor discounts. weddingwire.com would not open for us on 28 Dec 2026.' },
  { question: 'Which wedding planning apps are free?', answer: 'On 28 Dec 2026, Joy, The Knot, WeddingWire, Zola and planning.wedding each showed a free way in, some with paid extras. Our dated plan costs $0 with no account.' }
];

export function comparedMetadata(): Metadata {
  return seoMetadata({ title: TITLE, description: DESCRIPTION, host: HOST, path: PATH, type: 'article' });
}

export function ComparedApps() {
  const canonical = canonicalUrl(HOST, PATH);
  const plannerUrl = canonicalUrl(HOST, PLANNER_ROUTE);
  const article = { '@context': 'https://schema.org', '@type': 'Article', headline: HEADLINE, description: DESCRIPTION, mainEntityOfPage: canonical, ...dateModifiedFor(PATH), ...bylineAuthorFields(HOST, PATH), publisher: { '@id': ORGANIZATION_ID } };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQS.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) };
  const offer = { '@context': 'https://schema.org', '@type': 'Product', name: 'Dream Wedding free wedding planner', url: plannerUrl, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', url: plannerUrl } };
  const trademark = storeTrademarkLine();
  const plannerButton = (testId: string, className: string) => <Link href={hrefFrom(HOST, `${PLANNER_ROUTE}#your-date`)} data-testid={testId} className={`${BUTTON} ${className}`}>{PROMO_BUTTON}</Link>;

  return <article className="mx-auto max-w-5xl space-y-8 md:space-y-10" data-testid="promo-page" data-promo={COMPARED_SLUG}>
    <Breadcrumbs items={[{ name: 'Free wedding planner', href: hrefFrom(HOST, PLANNER_ROUTE), canonical: plannerUrl }, { name: 'Wedding planning apps compared', href: PATH, canonical }]} />

    <header className="rounded-[12px] bg-white p-4 shadow-soft max-[359px]:p-2.5 md:p-10" data-testid="promo-first-screen">
      <h1 className="font-serif text-2xl leading-tight md:text-5xl" data-testid="promo-h1">{HEADLINE}</h1>
      <p className="mt-3 text-base leading-7 text-charcoal md:text-lg" data-testid="promo-first-line">Our dated plan is free, no account. Each app’s price and offer is below.</p>
      {plannerButton('promo-planner-link', 'mt-3')}
      <p className="mt-2 text-xs leading-5 text-charcoal/70" data-testid="promo-disclosure">We don’t sell other companies’ codes. Dream Wedding is not affiliated with any company named here.</p>
      <StoreBadges compact className="mt-3" testId="promo-store-badges" />
    </header>

    <section className="rounded-[12px] bg-white p-4 shadow-soft md:p-8" data-testid="promo-compare">
      <h2 className="font-serif text-2xl md:text-3xl">Like Zola, Joy or The Knot? Free wedding planning, plus a dated plan with no account.</h2>
      <table className="mt-3 block w-full border-collapse text-left text-sm leading-6 text-charcoal/80 md:table md:table-fixed">
        <thead className="hidden md:table-header-group"><tr>{['App', 'Price', 'Public code or offer we saw', 'Known for', 'Read on'].map((label) => <th key={label} scope="col" className="py-2 pr-3 align-bottom">{label}</th>)}</tr></thead>
        <tbody className="block md:table-row-group">{comparedApps.map((app) => <tr key={app.app} className="block border-t border-charcoal/15 py-3 align-top md:table-row md:py-0" data-testid="compared-row">
          <th scope="row" className="block break-words text-base font-bold text-charcoal md:table-cell md:py-3 md:pr-3 md:align-top md:text-sm">{app.page ? <SiteLink href={hrefFrom(HOST, `/${app.page}`)} className={`inline-flex min-h-11 items-center ${LINK}`}>{app.app}</SiteLink> : app.app}</th>
          <td className="block break-words md:table-cell md:py-3 md:pr-3 md:align-top"><span className="font-bold md:hidden">Price: </span>{app.price}</td>
          <td className="block break-words md:table-cell md:py-3 md:pr-3 md:align-top"><span className="font-bold md:hidden">Code or offer we saw: </span>{app.offer}</td>
          <td className="block break-words md:table-cell md:py-3 md:pr-3 md:align-top"><span className="font-bold md:hidden">Known for: </span>{app.known}</td>
          <td className="block break-words text-xs text-charcoal/65 md:table-cell md:py-3 md:align-top">{app.sources.map((source) => <span key={source.url + source.read} className="block"><span className="md:hidden">Read on </span>{source.read}: <a href={source.url} rel={source.url.startsWith('https://weddingplannerfree.com/') ? undefined : 'noopener nofollow'} className={LINK}>{source.label}</a></span>)}</td>
        </tr>)}</tbody>
      </table>
      <div className="mt-4 rounded-2xl bg-linen p-4" data-testid="promo-card">
        {plannerButton('promo-planner-link-bottom', '')}
        <StoreBadges className="mt-3" testId="promo-store-badges-under" />
        <p className="mt-3 text-sm leading-6 text-charcoal/80">Your plan is saved in this browser. The printable copy asks for your email once.</p>
      </div>
      <p className="mt-3 text-xs leading-5 text-charcoal/70">Each row was read from the pages in its last column. Another company’s code or offer is theirs, not tested by us, and can change or end after that day.</p>
    </section>

    <section className="rounded-[12px] bg-linen p-6 md:p-8" data-testid="promo-pick">
      <h2 className="font-serif text-2xl md:text-3xl">Which one should you pick?</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-charcoal/80">{PICKS.map((line) => <li key={line.want}><b>{line.want}:</b> {line.choose}</li>)}</ul>
    </section>

    <section className="rounded-[12px] bg-white p-6 md:p-8" data-testid="promo-faq">
      <h2 className="font-serif text-2xl md:text-3xl">What else do couples ask?</h2>
      <dl className="mt-3 space-y-4">{FAQS.map((item) => <div key={item.question}><dt className="font-bold">{item.question}</dt><dd className="mt-1 text-base leading-7 text-charcoal/80">{item.answer}</dd></div>)}</dl>
      <p className="mt-4 text-sm leading-6 text-charcoal/75"><Link href="/wedding-checklist" className={`inline-flex min-h-11 items-center ${LINK}`}>The wedding checklist</Link></p>
    </section>

    <PageByline path={PATH} />
    {trademark && <p className="text-xs leading-5 text-charcoal/60" data-testid="promo-trademark">{trademark}</p>}
    <JsonLd data={[article, faq, offer]} />
  </article>;
}
