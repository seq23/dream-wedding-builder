import { budgetShape, budgetArticleFields, BudgetEvidence } from '@/components/seo/BudgetEvidence';
import type { Metadata } from 'next';
import type React from 'react';
import { landingBySlug, type PlannerLanding } from '@/data/planner-landings';
import { productById } from '@/lib/products';
import { PARENT_HOST, canonicalUrl, hrefFrom } from '@/lib/site-config';
import { seoMetadata } from '@/lib/seo';
import { dateModifiedFor } from '@/lib/lastmod';
import { plannerHref } from '@/lib/planner-seed';
import { PlannerCta } from '@/components/PlannerCta';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageByline, bylineAuthorFields } from '@/components/seo/PageByline';
import { ORGANIZATION_ID } from '@/lib/site-home';
import { questionHeading } from '@/lib/question-heading';
import { TraditionLinks } from '@/components/TraditionLinks';
import { PromoCodeLinks } from '@/components/PromoCodeLinks';
import { SiteA, SiteLink } from '@/components/SiteLink';
import { AppAsk, AppStoreLinks } from '@/components/AppAsk';

// One renderer, six hand-written records. The records carry genuinely different
// content - different questions, different answers, different tables - so this is
// a shared layout rather than a generated set. The distinction matters: a thin
// programmatic batch is what is currently costing a sister property its index
// coverage, and the defence against that is the content, not the file count.

export function landingMetadata(slug: string): Metadata {
  const landing = landingBySlug(slug);
  if (!landing) return {};
  return seoMetadata({ title: landing.title, description: landing.description, host: landing.host, path: `/${landing.slug}`, type: 'article' });
}

export function PlannerLandingPage({ landing, children }: { landing: PlannerLanding; children?: React.ReactNode }) {
  const shape = budgetShape(landing.slug);
  if (shape) landing = { ...landing, faqs: shape.faqs };
  const product = productById(landing.productId);
  const canonical = canonicalUrl(landing.host, `/${landing.slug}`);
  // Every link below goes through hrefFrom: the planner, /methodology and three of
  // the four products live on other hosts than some landings do.
  const href = hrefFrom(landing.host, plannerHref(landing.seed));
  const related = landing.relatedSlugs.map(landingBySlug).filter((item): item is PlannerLanding => Boolean(item));

  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: landing.h1,
    description: landing.description,
    mainEntityOfPage: canonical,
    ...dateModifiedFor(`/${landing.slug}`),
    ...(shape ? budgetArticleFields(landing.slug) : bylineAuthorFields(landing.host, `/${landing.slug}`)),
    publisher: { '@id': ORGANIZATION_ID }
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: landing.faqs.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } }))
  };

  return <article className="mx-auto max-w-5xl space-y-10 md:space-y-14">
    <Breadcrumbs items={[{ name: 'Free wedding planner', href: hrefFrom(landing.host, '/free-wedding-planner'), canonical: canonicalUrl(PARENT_HOST, '/free-wedding-planner') }, { name: landing.h1, href: `/${landing.slug}`, canonical }]} />

    <header className="rounded-[12px] bg-white p-7 shadow-soft md:p-12">
      <p className="text-xs font-bold uppercase tracking-[.25em] text-midnight-muted">Constraint-first planning</p>
      <h1 className="mt-4 font-serif text-5xl leading-tight md:text-7xl">{landing.h1}</h1>
      {shape && <p className="definition mt-6 text-lg leading-8">{shape.definition}</p>}
      <p className="mt-6 text-sm font-bold uppercase tracking-[.16em] text-midnight-muted">The question</p>
      <p className="mt-2 max-w-4xl font-serif text-2xl italic leading-9 text-charcoal/70">{landing.question}</p>
    </header>

    {/* The complete answer comes first and is never gated. A page that withholds
        its answer to drive a click cannot be cited, and being citable is the
        entire reason this page exists. */}
    <section className="rounded-[12px] bg-linen p-7 md:p-9" data-testid="landing-direct-answer">
      <h2 className="font-serif text-4xl">{shape ? "Quick answer: what should you know first?" : "What is the short answer?"}</h2>
      {landing.directAnswer.map((part) => typeof part === 'string'
        ? <p key={part} className="mt-4 text-lg leading-8 text-charcoal/75">{part}</p>
        : <div key={part.lead} className="mt-4 text-lg leading-8 text-charcoal/75">
          <p>{part.lead}</p>
          <ul className="mt-2 list-disc space-y-1 pl-6">{part.items.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>)}
    </section>

    <AppAsk host={landing.host} path={`/${landing.slug}`} place="top" seed={landing.seed} />

    {children}

    {landing.steps && <section className="rounded-[12px] bg-white p-7 md:p-9" data-testid="landing-steps">
      <h2 className="font-serif text-4xl">{landing.steps.heading}</h2>
      {landing.steps.intro && <p className="mt-4 text-base leading-7 text-charcoal/70">{landing.steps.intro}</p>}
      <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-7 text-charcoal/80">{landing.steps.items.map((item) => <li key={item}>{item}</li>)}</ol>
    </section>}

    {landing.table && <section className="rounded-[12px] bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl">{landing.table.caption}</h2>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
          <thead><tr>{landing.table.columns.map((column) => <th key={column} scope="col" className="border-b border-charcoal/15 p-3 font-bold">{column}</th>)}</tr></thead>
          <tbody>{landing.table.rows.map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={`${row[0]}-${index}`} className="border-b border-charcoal/10 p-3">{cell}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="mt-4 text-xs leading-6 text-midnight-muted">{landing.table.note}</p>
    </section>}

    {landing.sections.map((section) => <section key={section.heading} className="rounded-[12px] bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl md:text-5xl">{shape ? (landing.slug === 'wedding-cost-per-guest' ? ['Which costs change with the guest count?', 'What does cost per guest tell me?', 'What can I change if the budget does not fit?'] : ['How do I compare wedding budget tradeoffs?', 'Which tradeoffs can reduce the total?', 'Which cuts can create extra costs?'])[landing.sections.indexOf(section)] ?? section.heading : questionHeading(section.heading)}</h2>
      {section.paragraphs.map((paragraph) => <p key={paragraph} className="mt-4 text-base leading-7 text-charcoal/70">{paragraph}</p>)}
      {section.bullets && <ul className="mt-5 grid gap-3">{section.bullets.map((item) => <li key={item} className="rounded-2xl bg-ivory p-4 leading-7">{item}</li>)}</ul>}
    </section>)}

    {landing.sources?.length ? <section className="rounded-[12px] border border-charcoal/10 bg-white p-7" data-testid="landing-sources">
      <h2 className="font-serif text-3xl">Where do these facts come from?</h2>
      <ul className="mt-4 grid gap-2 text-sm leading-6">{landing.sources.map((source) => <li key={source.url}><a href={source.url} rel="noopener" className="underline underline-offset-4 [overflow-wrap:anywhere]">{source.label}</a> <span className="text-charcoal/55">· {source.note ?? `read ${source.read}`}</span></li>)}</ul>
    </section> : null}

    {/* The general answer is above. This is the part only a tool can do, and it is
        stated as three specific things rather than a promise. */}
    <section className="no-print rounded-[12px] border border-charcoal/15 bg-white p-7 md:p-10" data-testid="landing-planner-cta">
      <p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">No account, nothing to install · your plan stays in your browser</p>
      <h2 className="mt-3 font-serif text-4xl md:text-5xl">How do you answer it for your wedding?</h2>
      <p className="mt-4 max-w-3xl leading-7 text-charcoal/70">Everything above is true in general. These three things are only answerable for you:</p>
      <ul className="mt-5 grid gap-3">{landing.plannerAdds.map((item) => <li key={item} className="rounded-2xl bg-linen p-4 leading-7">{item}</li>)}</ul>
      {landing.categoryContrast && <p className="mt-5 border-l-4 border-charcoal/25 pl-4 leading-7 text-charcoal/70" data-testid="landing-category-contrast">{landing.categoryContrast} <SiteLink href={hrefFrom(landing.host, '/methodology')} className="font-bold underline underline-offset-4">How constraint-first planning differs</SiteLink></p>}
      <SiteLink href={shape ? `${href}&page_kind=landing&slug=${landing.slug}` : href} data-testid="landing-planner-link" className="mt-7 inline-flex rounded-2xl bg-charcoal px-6 py-4 font-bold text-linen">{landing.ctaLabel}</SiteLink>
      <AppStoreLinks place="end" className="mt-4" />
      <p className="mt-3 text-xs leading-6 text-midnight-muted">Opens with this page&rsquo;s constraint already entered. If you have used the planner before, your saved answers win — a link can never overwrite work you have already done.</p>
    </section>
    {!shape && <PlannerCta label={landing.ctaLabel} seed={landing.seed} />}

    {landing.slug === 'zola-vs-the-knot' && <PromoCodeLinks />}

    <section id={shape ? "budget-faq" : "landing-faq"}><p className="text-xs font-bold uppercase tracking-[.22em] text-midnight-muted">Questions couples ask</p><h2 className="mt-3 font-serif text-5xl">FAQ: which questions do couples ask most?</h2><div className="mt-6 grid gap-4">{landing.faqs.map((item) => <details open key={item.question} className="rounded-[12px] border border-charcoal/10 bg-white p-6"><summary className="cursor-pointer font-serif text-2xl"><h3 className="inline">{item.question}</h3></summary><p className="mt-3 leading-7 text-charcoal/70">{item.answer}</p></details>)}</div></section>

    <TraditionLinks host={landing.host} slug={landing.slug} />

    {landing.seeAlso?.length ? <section className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7" data-testid="landing-see-also">
      <h2 className="font-serif text-4xl">Also on this site</h2>
      <div className="mt-5 grid gap-3 md:grid-cols-2">{landing.seeAlso.map((item) => <SiteLink key={item.path} href={hrefFrom(landing.host, item.path)} className="rounded-2xl bg-ivory p-4 font-bold transition hover:bg-linen">{item.label} →</SiteLink>)}</div>
    </section> : null}

    {related.length > 0 && <section className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7">
      <h2 className="font-serif text-4xl">Which planning questions come next?</h2>
      <div className="mt-5 grid gap-3 md:grid-cols-2">{related.map((item) => <SiteA key={item.slug} href={canonicalUrl(item.host, `/${item.slug}`)} className="rounded-2xl bg-ivory p-4 font-bold transition hover:bg-linen">{item.question} →</SiteA>)}</div>
    </section>}

    {product && !shape && <section className="no-print rounded-[12px] bg-charcoal p-7 text-linen md:p-10">
      <p className="text-xs font-bold uppercase tracking-[.22em] text-linen/55">If you want the working file</p>
      <h2 className="mt-3 font-serif text-5xl">What does the {product.name} working file add?</h2>
      <p className="mt-4 max-w-3xl text-linen/75">The planner is free and always will be. {product.name} is the working file for the plan it produces — the version you fill in, print, and hand to a vendor.</p>
      <SiteLink className="mt-6 inline-flex rounded-2xl bg-linen px-6 py-4 font-bold text-charcoal" href={hrefFrom(landing.host, product.route)}>Review {product.name} — ${product.price}</SiteLink>
    </section>}

    <footer className="rounded-[12px] border border-charcoal/10 bg-white p-6 text-sm leading-6 text-midnight-muted">{landing.verificationBoundary}</footer>
    {!shape && <PageByline path={`/${landing.slug}`} />}
    {shape && <><p>What this guide is best for: comparing your own wedding scenarios before you book. <SiteLink href={hrefFrom(landing.host, `${product?.route}?page_kind=landing&slug=${landing.slug}`)}>Review {product?.name} — ${product?.price}</SiteLink></p><BudgetEvidence slug={landing.slug} /></>}
    <JsonLd data={[article, faq]} />
  </article>;
}
