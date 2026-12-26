import { ConsolidatedDecisions } from './ConsolidatedDecisions';
import { editorialShape, editorialArticleFields, EditorialEvidence } from './EditorialEvidence';
import { budgetShape, budgetArticleFields, BudgetEvidence, OrderedSteps, type BudgetFaq } from './BudgetEvidence';
import Image from 'next/image';
import { Breadcrumbs } from './Breadcrumbs';
import { JsonLd } from './JsonLd';
import { RelatedLinks } from './RelatedLinks';
import { canonicalUrl, hrefFrom, isCanonicalHost, PARENT_HOST } from '@/lib/site-config';
import { type HubPage as HubPageData } from '@/lib/seo';
import { productById } from '@/lib/products';
import { companionCtas } from '@/lib/book-kits';
import { dateModifiedFor } from '@/lib/lastmod';
import { homeSchemaNodes, isHomePath, ORGANIZATION_ID } from '@/lib/site-home';
import { SiteDefinition } from './SiteDefinition';
import { questionHeading } from '@/lib/question-heading';
import { PrintButton } from '@/components/PrintButton';
import { CheckoutButton } from '@/components/CheckoutButton';
import { SiteA, SiteLink } from '@/components/SiteLink';
import { AppAsk } from '@/components/AppAsk';

type Preview = { src: string; title: string; caption: string; alt: string };

export function HubPage({ slug, page }: { slug: string; page: HubPageData & { steps?: string[] } }) {
  const shape = budgetShape(slug);
  const editorial = editorialShape(slug);
  if (shape) page = { ...page, faqs: shape.faqs };
  const faqs: BudgetFaq[] = page.faqs;
  const canonical = canonicalUrl(page.host, `/${slug}`);
  const product = productById(page.product_id);
  // A Kindle companion's buttons: the book's own kit first once it is on sale, the existing product second.
  const ctas = companionCtas(page);
  const ctaLink = (pos: string) => ctas.map((cta, i) => <SiteLink key={cta.href} data-book-cta={i === 0 ? pos : `${pos}-second`} href={hrefFrom(page.host, `${cta.href}?page_kind=hub&slug=${slug}&cta=${pos}`)} className={i === 0 ? 'rounded-2xl bg-charcoal px-6 py-4 font-bold text-linen' : 'rounded-2xl border-[1.5px] border-midnight bg-white px-6 py-4 font-bold'}>{cta.label}</SiteLink>);
  // A page may carry a bundle offer when its own topic has no matching SKU. The
  // offer replaces the generic closing product panel rather than sitting beside
  // it, so the reader is given one thing to buy, not a choice between a product
  // this page is not about and a bundle. It renders only when the declared
  // product resolves to a real catalog entry with a SKU and a price - an offer
  // that cannot name what it is selling does not render at all.
  const offer = page.bundle_offer;
  const bundle = offer ? productById(offer.product_id) : undefined;
  const bundleOffer = offer && bundle && bundle.sku && bundle.price ? { offer, bundle } : null;
  const previews = product && 'gallery' in product && Array.isArray(product.gallery) ? product.gallery as Preview[] : [];
  const howTo = page.schema === 'HowTo' ? { '@context': 'https://schema.org', '@type': 'HowTo', name: page.title, description: page.description, step: page.sections.flatMap((section) => section.bullets ?? []).map((text, index) => ({ '@type': 'HowToStep', position: index + 1, text })) } : null;
  // dateModified was hardcoded, so every hub told crawlers it was last touched on
  // the same day regardless of what had actually changed. It now comes from the
  // ledger the sitemap uses, and is omitted rather than guessed when unknown.
  // The publisher is referenced by @id, never restated: a second {name, url} stub is
  // a second entity to an engine, and it is the one it reads first. lib/site-home.ts
  // owns the node that has the logo and the sameAs profiles.
  const article = { '@context': 'https://schema.org', '@type': 'Article', headline: page.title, description: page.description, mainEntityOfPage: canonical, publisher: { '@id': ORGANIZATION_ID }, ...dateModifiedFor(`/${slug}`), ...editorialArticleFields(slug), ...budgetArticleFields(slug) };
  // The hub a host's `/` redirects to is that host's homepage. It carries the same
  // node set as weddingplannerfree.com's own homepage (lib/site-home.ts).
  const isHome = isHomePath(page.host, `/${slug}`);
  // The planner line and the free planner button on the three tool sites' home hubs
  // (her yes, 7 Nov 2026: "3 yes"). The headline and everything under it stay.
  const toolHome = isHome && isCanonicalHost(page.host) && page.host !== PARENT_HOST;
  const crumbs = [{ name: 'Dream Wedding Builder', href: 'https://weddingplannerfree.com/', canonical: 'https://weddingplannerfree.com/' }, { name: page.h1, href: `/${slug}`, canonical }];
  const homeNodes = isCanonicalHost(page.host) && isHome ? homeSchemaNodes({ host: page.host, path: `/${slug}`, headline: page.title, description: page.description, faqs: page.faqs, steps: page.sections.flatMap((section) => section.bullets ?? []), breadcrumbs: crumbs, ...dateModifiedFor(`/${slug}`), ...editorialArticleFields(slug), ...budgetArticleFields(slug) }) : null;
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: page.faqs.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) };
  return <article className={`mx-auto max-w-5xl space-y-10 md:space-y-14${page.printable ? ' print-list-only' : ''}`}>
    <Breadcrumbs items={crumbs} jsonLd={!isHome} />
    <header className="rounded-[12px] bg-white p-7 shadow-soft md:p-12"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">{page.eyebrow}</p>{toolHome && <p data-testid="planner-line" className="mt-4 font-serif text-2xl italic leading-snug">Planning it yourselves? The planner&apos;s whole system, without the planner&apos;s fee.</p>}<h1 className="mt-4 font-serif text-5xl leading-[1.02] md:text-7xl">{page.h1}</h1>{isHome && <SiteDefinition host={page.host} />}{!isHome && <p className="definition mt-6 text-lg leading-8">{shape?.definition ?? editorial?.definition}</p>}{page.printable && product && <p data-testid="print-free-line" className="no-print mt-6 text-lg font-semibold leading-8">Print this list free. The dated 13-page PDF is ${product.price}.</p>}<div className="no-print mt-7 flex flex-wrap gap-3">{toolHome && <SiteA data-testid="planner-button" href={`https://weddingplannerfree.com/free-wedding-planner?from=${page.host}`} className="rounded-2xl bg-blue px-6 py-4 font-bold text-white">Open the free wedding planner ›</SiteA>}{product && !shape && isHome && <SiteLink href={hrefFrom(page.host, `${product.route}#look-inside`)} className="rounded-2xl bg-charcoal px-6 py-4 font-bold text-linen">Look inside {product.name} →</SiteLink>}{page.printable && <PrintButton label="Print this list free" />}{ctaLink('top')}</div></header>
    <section><h2 className="font-serif text-4xl">Quick answer: what should you know first?</h2>{shape?.quick_answer_blocks ? shape.quick_answer_blocks.map((block) => <div key={block.lead} className="mt-4"><p>{block.lead}</p><ul className="mt-2 list-disc pl-6 leading-8">{block.items.map((item) => <li key={item}>{item}</li>)}</ul></div>) : <p>{page.direct_answer}</p>}</section>
    {ctas.length === 0 && <AppAsk host={page.host} path={`/${slug}`} place="top" />}
    {page.steps?.length ? <section className="rounded-[12px] bg-white p-7 md:p-9" data-testid="hub-steps"><h2 className="font-serif text-4xl">What are the steps in order?</h2><ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-7 text-charcoal/80">{page.steps.map((step) => <li key={step}>{step}</li>)}</ol></section> : null}
    <nav aria-label="On this page" className="no-print rounded-[12px] border border-charcoal/10 bg-linen p-6"><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">On this page</p><ol className="mt-3 grid gap-2 md:grid-cols-2">{page.sections.map((section, index) => <li key={section.heading}><a className="font-semibold underline decoration-charcoal/20 underline-offset-4" href={`#section-${index + 1}`}>{section.heading}</a></li>)}</ol></nav>
    {page.sections.map((section, index) => <section id={`section-${index + 1}`} data-print-list key={section.heading} className="scroll-mt-28 rounded-[12px] bg-white p-7 md:p-9"><h2 className="font-serif text-4xl md:text-5xl">{questionHeading(section.heading)}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph} className="mt-4 text-base leading-7 text-charcoal/70">{paragraph}</p>)}{section.bullets && <ul className="mt-5 grid gap-3 md:grid-cols-2">{section.bullets.map((item) => <li key={item} className="rounded-2xl bg-ivory p-4">{page.printable ? <><span aria-hidden className="print:hidden">✓ </span><span aria-hidden className="hidden print:inline">☐ </span></> : '✓ '}{item}</li>)}</ul>}</section>)}
    <section className="overflow-x-auto rounded-[12px] bg-white p-7 md:p-9"><h2 className="font-serif text-4xl">{shape ? "Which fields should my spreadsheet contain?" : "What fields belong in the working view?"}</h2><table className="mt-6 min-w-full border-collapse text-left text-sm"><thead><tr>{page.table.headers.map((header) => <th key={header} className="border-b border-charcoal/20 bg-linen p-3">{header}</th>)}</tr></thead><tbody>{page.table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex} className="border-b border-charcoal/10 p-3 align-top">{cell || ' '}</td>)}</tr>)}</tbody></table></section>
    {product && !shape && isHome && previews.length > 0 && <section className="no-print rounded-[12px] bg-charcoal p-7 text-linen md:p-10"><p className="text-xs font-bold uppercase tracking-[.22em] text-linen/55">Look inside the paid files</p><div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between"><div><h2 className="font-serif text-5xl">What do the paid {product.name} files look like?</h2><p className="mt-4 max-w-3xl text-linen/75">These are watermarked pictures of the real paid files. They show the real structure without exposing an editable template.</p></div><SiteLink href={hrefFrom(page.host, `${product.route}#look-inside`)} className="inline-flex shrink-0 rounded-2xl bg-linen px-6 py-4 font-bold text-charcoal">See every preview — ${product.price}</SiteLink></div><div className="mt-7 grid gap-4 md:grid-cols-3">{previews.slice(0,3).map(preview=><figure key={preview.src} className="overflow-hidden rounded-2xl bg-white text-charcoal"><div className="relative aspect-[40/27]"><Image src={preview.src} alt={preview.alt} fill sizes="(max-width:768px) 100vw, 33vw" className="object-contain"/></div><figcaption className="p-4"><strong>{preview.title}</strong><p className="mt-2 text-xs leading-5 text-midnight-muted">{preview.caption}</p></figcaption></figure>)}</div></section>}
    <ConsolidatedDecisions path={`/${slug}`} />
    <section id={shape ? "budget-faq" : "guide-faq"}><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Questions couples ask</p><h2 className="mt-3 font-serif text-5xl">Which questions do couples ask most?</h2><div className="mt-6 grid gap-4">{faqs.map((item) => <details open key={item.question} className="rounded-[12px] border border-charcoal/10 bg-white p-6"><summary className="cursor-pointer font-serif text-2xl">{item.question}</summary>{item.steps ? <div className="text-charcoal/70"><OrderedSteps steps={item.steps} /></div> : <p className="mt-3 leading-7 text-charcoal/70">{item.answer}</p>}</details>)}</div></section>
    {bundleOffer && <section id="bundle-offer" data-content-block="cta_callout" className="no-print scroll-mt-28 rounded-[12px] bg-charcoal p-7 text-linen md:p-10">
      <p className="text-xs font-bold uppercase tracking-[.22em] text-linen/55">{bundleOffer.offer.eyebrow}</p>
      <h2 className="mt-3 font-serif text-5xl">{bundleOffer.offer.heading}</h2>
      {bundleOffer.offer.paragraphs.map((paragraph) => <p key={paragraph} className="mt-4 max-w-3xl text-lg leading-8 text-linen/75">{paragraph}</p>)}
      <ul className="mt-7 grid gap-3 sm:grid-cols-2">{bundleOffer.offer.includes.map((item) => <li key={item} className="rounded-2xl border border-linen/15 bg-linen/5 p-4 text-sm font-semibold">✓ {item}</li>)}</ul>
      <p className="mt-6 max-w-3xl rounded-2xl border border-linen/25 bg-linen/10 p-5 text-base leading-7 text-linen/85"><strong>What it does not include:</strong> {bundleOffer.offer.excludes}</p>
      <div className="mt-7 max-w-md"><CheckoutButton sku={bundleOffer.bundle.sku} price={bundleOffer.bundle.price} label={bundleOffer.offer.cta} productName={bundleOffer.bundle.name} /></div>
      <p className="mt-4 text-sm text-linen/65">One-time purchase. <SiteLink href={hrefFrom(page.host, bundleOffer.offer.href)} className="font-bold underline underline-offset-4">See everything in {bundleOffer.bundle.name}</SiteLink> before you decide.</p>
    </section>}
    {!bundleOffer && product && <section className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-10"><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Continue with the working system</p><h2 className="mt-3 font-serif text-5xl">What is included in {product.name}?</h2><p className="mt-4 max-w-3xl text-charcoal/70">This educational guide explains the method. The product page shows the actual paid-file previews, exact file inventory, and checkout path.</p><SiteLink href={hrefFrom(page.host, `${product.route}?page_kind=hub&slug=${slug}`)} className="mt-6 inline-flex rounded-2xl bg-charcoal px-6 py-4 font-bold text-linen">Review {product.name} — ${product.price}</SiteLink></section>}

    {ctas.length > 0 && <p className="no-print flex flex-wrap gap-3">{ctaLink('end')}</p>}
    {ctas.length === 0 && <AppAsk host={page.host} path={`/${slug}`} place="end" />}
    <RelatedLinks links={page.related} fromHost={page.host} />
    <footer className="rounded-[12px] border border-charcoal/10 bg-white p-6 text-sm leading-6 text-midnight-muted">Educational planning guidance only. Verify venue rules, contracts, prices, timing, capacities, accessibility and dietary information, legal requirements, and vendor instructions with the appropriate source.</footer>
    {shape ? <BudgetEvidence slug={slug} /> : <EditorialEvidence slug={slug} />}
    <JsonLd data={homeNodes?.map((node) => node['@type'] === 'Article' ? { ...node, ...editorialArticleFields(slug), ...budgetArticleFields(slug) } : node) ?? [article, faq, ...(howTo ? [howTo] : [])]} />
  </article>;
}
