import { ConsolidatedDecisions } from '@/components/seo/ConsolidatedDecisions';
import seeds from '@/data/authority/editorial_seeds.json';
import { editorialShape, editorialArticleFields, EditorialEvidence } from '@/components/seo/EditorialEvidence';
import { budgetShape, budgetArticleFields, BudgetEvidence, OrderedSteps, type BudgetFaq } from '@/components/seo/BudgetEvidence';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { shippingPages } from '@/lib/authority-registry';
import { dateModifiedFor } from '@/lib/lastmod';
import { productById } from '@/lib/products';
import { canonicalUrl, hostForGuide, hrefFrom, PARENT_HOST } from '@/lib/site-config';
import { ORGANIZATION_ID } from '@/lib/site-home';
import { guideLead, guideMetadata, guideMetaDescription, guideRecommendation, guideStrengthening, strengthening } from '@/lib/seo';
import { plannerHref, plannerLabelForGuide, seedFromGuide } from '@/lib/planner-seed';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { JsonLd } from '@/components/seo/JsonLd';
import { questionHeading } from '@/lib/question-heading';
import { SiteLink } from '@/components/SiteLink';
import { AffiliatePicks } from '@/components/AffiliatePicks';
import { AppAsk, AppStoreLinks } from '@/components/AppAsk';
import partnerConfig from '@/data/affiliates/partners.json';

export function generateStaticParams(){ return shippingPages.map((page) => ({ slug: page.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const { slug } = await params; return guideMetadata(slug); }

export default async function Guide({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = shippingPages.find((item) => item.slug === slug);
  if (!page) notFound();
  const product = productById(page.product_id);
  const host = hostForGuide(page.slug);
  const canonical = canonicalUrl(host, `/guides/${page.slug}`);
  const related = (page.related_slugs ?? []).map((slug) => ({ slug, title: shippingPages.find(item => item.slug === slug)?.title ?? seeds.seeds.find(item => item.slug === slug)?.title ?? slug.replaceAll('-', ' ') }));
  const shape = budgetShape(page.slug);
  const editorial = editorialShape(page.slug);
  const sections = editorial?.sections.length ? editorial.sections : page.sections;
  // A section that already carries the whole verification sentence is not followed by a footer saying it again.
  const boundaryInBody = (sections ?? []).some((section) => section.paragraphs.some((paragraph) => paragraph.includes(page.verification_boundary)));
  const boost = guideStrengthening(page.slug);
  const faqs: BudgetFaq[] = shape?.faqs ??(editorial?.sections.length ? editorial.sections.map((section) => ({ question: section.heading, answer: section.paragraphs[0] })) : page.faqs);
  // Every checklist guide links the money page; a strengthened guide also gets the
  // direct path to the $9 PDF and the $39 bundle.
  const linksMoneyPage = Boolean(boost) || page.product_id === 'checklist-pdf';
  const moneyHref = hrefFrom(host, strengthening.money_page.path);
  const bundle = productById(strengthening.product_path.bundle.product_id);
  // publisher by @id: lib/site-home.ts owns the one Organization node, the one with
  // the logo and the sameAs profiles, and app/layout.tsx emits it on every page.
  const article = { '@context': 'https://schema.org', '@type': 'Article', headline: guideStrengthening(page.slug)?.title ?? page.title, description: guideMetaDescription(page), mainEntityOfPage: canonical, ...dateModifiedFor(`/guides/${page.slug}`), publisher: { '@id': ORGANIZATION_ID }, ...editorialArticleFields(page.slug), ...budgetArticleFields(page.slug) };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) };
  return <article data-testid="guide-definition" className="mx-auto max-w-5xl space-y-10 md:space-y-14">
    <Breadcrumbs items={[{ name: 'Guides', href: hrefFrom(host, '/guides'), canonical: canonicalUrl(PARENT_HOST, '/guides') }, { name: page.title, href: `/guides/${page.slug}`, canonical }]} />
    <header className="rounded-[12px] bg-white p-7 shadow-soft md:p-12"><p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">{page.cluster}</p><h1 className="mt-4 font-serif text-5xl leading-tight md:text-7xl">{boost?.h1 ?? page.title}</h1><p className="definition mt-6 max-w-4xl text-xl leading-9 text-charcoal/70">{shape?.definition ?? editorial?.definition ?? guideLead(page)}</p><SiteLink href={hrefFrom(host, page.hub_route ?? "/guides")} className="no-print mt-7 inline-flex rounded-2xl border border-charcoal/20 bg-linen px-5 py-3 font-bold">Start with the complete {page.cluster.toLowerCase()} hub →</SiteLink></header>
    <section><h2 className="font-serif text-4xl">Quick answer: what should you know first?</h2>{shape?.quick_answer_steps ? <ol className="mt-4 list-decimal pl-6 leading-8">{shape.quick_answer_steps.map((step) => <li key={step} className="mt-2">{step}</li>)}</ol> : <p className="mt-4 leading-8">{shape?.quick_answer ?? guideRecommendation(page)}</p>}</section>
    <AppAsk host={host} path={`/guides/${page.slug}`} place="top" seed={seedFromGuide(page)} />
    {editorial?.fields.length ? <section><h2 className="font-serif text-4xl">What should the working record contain?</h2><ul className="mt-5 list-disc pl-6">{editorial.fields.map((field) => <li key={field} className="mt-2">{field}</li>)}</ul></section> : <section><h2 className="font-serif text-4xl">How should I work through this plan?</h2><ol className="list-decimal pl-6">{page.steps.filter((step) => !/Record the controlling|Test the plan against|Review the working version|Freeze and date/.test(step)).map((step) => <li key={step} className="mt-3">{step}</li>)}</ol></section>}
    {shape?.table && <section className="overflow-x-auto rounded-[12px] bg-white p-7 md:p-9" data-testid="guide-table"><h2 className="font-serif text-4xl">{shape.table.heading}</h2><table className="mt-6 min-w-full border-collapse text-left text-sm"><thead><tr>{shape.table.headers.map((header) => <th key={header} scope="col" className="border-b border-charcoal/20 bg-linen p-3 font-bold">{header}</th>)}</tr></thead><tbody>{shape.table.rows.map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={`${row[0]}-${index}`} className="border-b border-charcoal/10 p-3 align-top">{cell}</td>)}</tr>)}</tbody></table>{shape.table.note && <p className="mt-4 text-xs leading-6 text-midnight-muted">{shape.table.note}</p>}</section>}
    {(sections ?? []).map((section) => <section key={section.heading} className="rounded-[12px] bg-white p-7 md:p-9"><h2 className="font-serif text-4xl md:text-5xl">{shape?.section_headings?.[section.heading] ?? editorial?.section_headings?.[section.heading] ?? questionHeading(section.heading)}</h2>{'list' in section && Array.isArray(section.list) && <ul className="mt-5 list-disc pl-6 leading-7 text-charcoal/70">{section.list.map((item) => <li key={item} className="mt-2">{item}</li>)}</ul>}{section.paragraphs.map((paragraph) => <p key={paragraph} className="mt-4 text-base leading-7 text-charcoal/70">{paragraph}</p>)}{'bullets' in section && Array.isArray(section.bullets) && <ul className="mt-5 grid gap-3 md:grid-cols-2">{section.bullets.map((item) => <li key={item} className="rounded-2xl bg-ivory p-4">✓ {item}</li>)}</ul>}</section>)}
    {/* The five things the About page promises every guide carries: the answer (Quick answer), the
        method (steps or fields), a worked example and the mistakes (both here, on every layout),
        and the verification boundary (footer). lib/authority-complete.mjs refuses a guide without them. */}
    <section data-testid="guide-example" className="grid gap-4 md:grid-cols-2">{page.examples.filter((example) => example.title !== 'Control check').map((example) => <article key={example.title}><h2 className="font-serif text-3xl">How would this work in practice?</h2>{shape?.example_steps ? <OrderedSteps steps={shape.example_steps} /> : <p>{example.body}</p>}</article>)}</section>
    <section data-testid="guide-mistakes" className="rounded-[12px] bg-white p-7 md:p-9"><h2 className="font-serif text-4xl">Where do couples go wrong?</h2><ul className="mt-4 grid list-disc gap-2 pl-6 leading-7 text-charcoal/70">{page.mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}</ul></section>
    <ConsolidatedDecisions path={`/guides/${page.slug}`} />
    <section id={shape ? "budget-faq" : "guide-faq"}><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Questions couples ask</p><h2 className="mt-3 font-serif text-5xl">Which questions do couples ask most?</h2><div className="mt-6 grid gap-4">{faqs.map((item) => <details open key={item.question} className="rounded-[12px] border border-charcoal/10 bg-white p-6"><summary className="cursor-pointer font-serif text-2xl">{item.question}</summary>{item.steps ? <div className="text-charcoal/70"><OrderedSteps steps={item.steps} /></div> : <p className="mt-3 leading-7 text-charcoal/70">{item.answer}</p>}</details>)}</div></section>
    <section className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7"><h2 className="font-serif text-4xl">Which related wedding guides should I read next?</h2>{linksMoneyPage && !boost && <SiteLink href={moneyHref} className="mt-4 inline-flex font-bold underline underline-offset-4" data-testid="guide-money-link">{strengthening.money_page.link_label} →</SiteLink>}<div className="mt-5 grid gap-3 md:grid-cols-2">{related.map((item) => item && <SiteLink key={item.slug} href={hrefFrom(host, `/guides/${item.slug}`)} className="rounded-2xl bg-ivory p-4 font-bold transition hover:bg-linen">{item.title} →</SiteLink>)}</div></section>
    <aside data-testid="guide-planner-entry" className="rounded-2xl bg-white p-7"><h2 className="font-serif text-4xl">What is my next step?</h2>
      <SiteLink href={hrefFrom(host, `${plannerHref(seedFromGuide(page))}&page_kind=guide&slug=${page.slug}`)} data-testid="guide-planner-link">{plannerLabelForGuide(page)}</SiteLink>
      <AppStoreLinks place="end" className="my-4" />
      {product && <p><SiteLink href={hrefFrom(host, `${product.route}?page_kind=guide&slug=${page.slug}`)} data-testid="guide-pdf-link">Review {product.name} — ${product.price}</SiteLink></p>}
      {boost && <div data-testid="guide-product-path"><SiteLink href={hrefFrom(host, strengthening.product_path.bundle.route)} data-testid="guide-bundle-link">All four tools — ${bundle?.price}</SiteLink><p><SiteLink href={moneyHref} data-testid="guide-money-link">{strengthening.money_page.link_label}</SiteLink></p></div>}
    </aside>
    {partnerConfig.guide_links_on && <AffiliatePicks placement="guide-pages" heading="Your registry, when you get there" />}
    {!boundaryInBody && <footer data-testid="guide-boundary" className="text-sm leading-7">{page.verification_boundary}</footer>}
    {shape ? <BudgetEvidence slug={page.slug} /> : <EditorialEvidence slug={page.slug} />}
    <JsonLd data={[article, faq]} />
  </article>;
}
