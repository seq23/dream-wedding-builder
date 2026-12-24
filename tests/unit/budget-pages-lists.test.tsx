import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import Guide from '@/app/guides/[slug]/page';
import { HubPage } from '@/components/seo/HubPage';
import { budgetShape } from '@/components/seo/BudgetEvidence';
import registry from '@/data/authority/content_registry.json';
import { hubBySlug } from '@/lib/seo';

// Search check d2 (24 Dec 2026): the budget calculator guide and the budget spreadsheet page
// still ran steps and sets of options as sentences after #362 and #366.
const CALC = 'wedding-budget-calculator';
const SHEET = 'wedding-budget-spreadsheet';
const guide = registry.pages.find((page) => page.slug === CALC)!;
const calcHtml = async () => renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug: CALC }) }));
const sheetHtml = () => renderToStaticMarkup(<HubPage slug={SHEET} page={hubBySlug(SHEET)} />);
const blocks = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}[\\s>][^]*?</${tag}>`, 'g'))].map((match) => match[0]);

describe('a passage laid out as steps says what its sentence said', () => {
  it.each([CALC, SHEET])('%s FAQ steps join back into the answer search engines read', (slug) => {
    const stepped = budgetShape(slug)!.faqs.filter((faq) => faq.steps);
    expect(stepped.length).toBeGreaterThan(0);
    for (const faq of stepped) expect(faq.steps!.join(' ')).toBe(faq.answer);
  });

  it('the calculator worked example joins back into the registry example', () => {
    const example = guide.examples.find((item) => item.title !== 'Control check')!;
    expect(budgetShape(CALC)!.example_steps!.join(' ')).toBe(example.body);
  });
});

describe('the pages show those passages as lists, not paragraphs', () => {
  it('calculator guide: worked example, two FAQ answers and the records to collect', async () => {
    const html = await calcHtml();
    const lists = blocks(html, 'li').join('');
    const paragraphs = blocks(html, 'p').join('');
    const shape = budgetShape(CALC)!;
    for (const line of [...shape.example_steps!, ...shape.faqs.flatMap((faq) => faq.steps ?? [])]) {
      expect(lists).toContain(line);
      expect(paragraphs).not.toContain(line);
    }
    for (const record of ['Written quotes', 'Signed contracts', 'Invoices', 'Verified payment records']) expect(lists).toContain(record);
    expect(paragraphs).not.toContain('stationery design, and most');
  });

  it('spreadsheet page: Quick answer, the separate lines and two FAQ answers', () => {
    const html = sheetHtml();
    const lists = blocks(html, 'li').join('');
    const paragraphs = blocks(html, 'p').join('');
    const shape = budgetShape(SHEET)!;
    for (const line of [...shape.quick_answer_blocks!.flatMap((block) => block.items), ...shape.faqs.flatMap((faq) => faq.steps ?? [])]) {
      expect(lists).toContain(line);
    }
    expect(lists).toContain('Separate lines for taxes, service fees');
    expect(paragraphs).not.toContain(hubBySlug(SHEET).direct_answer.slice(0, 60));
    expect(paragraphs).not.toContain('keep a separate line for');
    expect(paragraphs).not.toContain('decor, entertainment');
  });
});
