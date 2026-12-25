import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PlannerPage from '@/app/free-wedding-planner/page';
import { FREE_PLANNER_FAQS } from '@/components/FreePlannerFacts';
import { FULL_PLAN_PRICE_USD } from '@/lib/app-price';
import { productById } from '@/lib/products';

const markup = renderToStaticMarkup(<PlannerPage />);
// What a reader sees: the schema blocks are cut out first, so a test can never find the words only in them.
const withoutScripts = (html: string) => html.split('<script').map((part, i) => (i === 0 ? part : part.slice(part.indexOf('</script>') + '</script>'.length))).join(' ');
const withoutTags = (html: string) => html.split('<').map((part, i) => (i === 0 ? part : part.slice(part.indexOf('>') + 1))).join('');
const text = (html: string) => withoutTags(withoutScripts(html)).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const block = (id: string) => markup.slice(markup.indexOf(`data-testid="${id}"`));

describe('free wedding planner: what is free and what costs money', () => {
  it('says on the first screen that the planner is free and the extras are paid, at the real price', () => {
    const line = text(markup.match(/<p[^>]*data-testid="journey-cost-line"[\s\S]*?<\/p>/)![0]);
    expect(line).toContain('The planner is free.');
    expect(line).toContain(`$${FULL_PLAN_PRICE_USD} once`);
    expect(markup.indexOf('journey-cost-line')).toBeLessThan(markup.indexOf('data-testid="fork-idea"'));
  });

  it('lists what is free, what asks for an email and what costs money, under the planner', () => {
    const facts = text(block('free-planner-facts'));
    for (const words of ['no account, no email', 'asks for your email once', `$${FULL_PLAN_PRICE_USD} once`, 'free AI model']) expect(facts).toContain(words);
    for (const id of ['checklist-pdf', 'budget-spreadsheet', 'seating-chart-maker', 'operations-suite']) {
      const file = productById(id)!;
      expect(facts).toContain(`${file.name}: $${file.price} once.`);
    }
  });

  it('marks every link to another of our own sites nofollow', () => {
    const elsewhere = [...block('free-planner-facts').matchAll(/<a\b[^>]*href="https:\/\/(?:www\.)?(wedding[a-z]+\.com)[^"]*"[^>]*>/g)]
      .filter((m) => m[1] !== 'weddingplannerfree.com');
    expect(elsewhere.length).toBeGreaterThan(0);
    for (const [tag] of elsewhere) expect(tag).toContain('nofollow');
  });

  it('puts every FAQ question and answer on the page word for word as the schema says it', () => {
    const faq = [...markup.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .flatMap((m) => [JSON.parse(m[1])].flat()).find((node) => node['@type'] === 'FAQPage')!;
    expect(faq.mainEntity).toHaveLength(FREE_PLANNER_FAQS.length);
    const visible = text(block('free-planner-faq'));
    for (const item of faq.mainEntity) {
      expect(visible).toContain(item.name);
      expect(visible).toContain(item.acceptedAnswer.text);
    }
  });

  // The planner's own list of paid files only draws once a plan exists, so its source is read.
  it('builds the plan\'s paid file links with the host they belong to, so SiteA can mark them', () => {
    const page = readFileSync('app/free-wedding-planner/page.tsx', 'utf8');
    expect(page).toMatch(/planner-product-\$\{file\.id\}`\} href=\{hrefFrom\(PARENT_HOST, file\.route\)\}/);
  });

  it('links to The Knot alternative page for a guest list or website', () => {
    expect(markup).toMatch(/href="[^"]*\/the-knot-alternative"[^>]*data-testid="free-planner-alternatives"|data-testid="free-planner-alternatives"[^>]*href="[^"]*\/the-knot-alternative"/);
  });
});
