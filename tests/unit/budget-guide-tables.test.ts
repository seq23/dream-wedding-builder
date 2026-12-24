import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Guide from '@/app/guides/[slug]/page';
import registry from '@/data/authority/content_registry.json';
import hubs from '@/data/seo/hub_pages.json';
import { HubPage } from '@/components/seo/HubPage';
import { budgetShape } from '@/components/seo/BudgetEvidence';
import { guideRecommendation } from '@/lib/seo';

// A budget guide that promises a layout or a list of categories has to show one. The categories
// guide named its categories only inside a sentence, and search check d2 failed it (23 Dec 2026).
const LAYOUT_GUIDES = ['wedding-budget-template', 'wedding-budget-calculator', 'wedding-budget-spreadsheet-categories'];

describe('budget guides that need a table', () => {
  it.each(LAYOUT_GUIDES)('%s renders a table whose rows fill every column', (slug) => {
    const table = budgetShape(slug)?.table;
    expect(table?.rows.length).toBeGreaterThan(1);
    for (const row of table!.rows) {
      expect(row).toHaveLength(table!.headers.length);
      for (const cell of row) expect(cell.trim()).not.toBe('');
    }
  });

  it('gives each category the categories guide names its own row', () => {
    const slug = 'wedding-budget-spreadsheet-categories';
    const guide = registry.pages.find((page) => page.slug === slug)!;
    const named = guide.answer!.match(/major categories for (.+?); then/)![1].split(/, (?:and )?/);
    const rows = budgetShape(slug)!.table!.rows.map((row) => row[0].toLowerCase());
    expect(named.length).toBeGreaterThan(1);
    for (const category of named) expect(rows).toContain(category.toLowerCase());
  });

  it('shows the categories as a table on the page, not again as a sentence', async () => {
    const slug = 'wedding-budget-spreadsheet-categories';
    const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));
    expect(html).toContain('data-testid="guide-table"');
    expect(html).toContain('set up the major categories shown in the table below');
    // The numbered steps may still name them: a list item is a list. A paragraph is what d2 fails.
    const paragraphs = [...html.matchAll(/<p[\s>][^]*?<\/p>/g)].map((match) => match[0]);
    expect(paragraphs.length).toBeGreaterThan(1);
    expect(paragraphs.filter((p) => p.includes('venue, food and'))).toEqual([]);
  });
});

// Search check d2 (23 Dec 2026): the calculator guide ran its four-step method and its three
// left-out lines as sentences. A method is a numbered list and a set of items is a list.
describe('the calculator guide lays its method and its hidden lines out as lists', () => {
  const slug = 'wedding-budget-calculator';
  const guide = registry.pages.find((page) => page.slug === slug)!;
  const items = (html: string) => [...html.matchAll(/<li[^>]*>([^]*?)<\/li>/g)].map((match) => match[1]);
  const render = async () => renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));

  it('numbers the Quick answer steps and says exactly what the sentence said', async () => {
    const steps = budgetShape(slug)!.quick_answer_steps!;
    const list = (await render()).match(/Quick answer<\/h2><ol[^>]*>([^]*?)<\/ol>/)![1];
    expect(items(list)).toHaveLength(steps.length);
    // Joined back up, the steps are the registry's own recommendation: no fact added or dropped.
    const sentence = guideRecommendation(guide).toLowerCase().replace(', and only then', ', only then');
    expect(`${steps.map((step) => step.toLowerCase().replace(/\.$/, '')).join(', ')}.`).toBe(sentence);
  });

  it('gives each left-out line its own list item, not a paragraph', async () => {
    const section = guide.sections.find((s) => s.heading === 'Add the three lines that are usually missing') as { list?: string[] };
    expect(section.list).toHaveLength(3);
    const html = await render();
    const paragraphs = [...html.matchAll(/<p[\s>][^]*?<\/p>/g)].map((match) => match[0]);
    for (const line of section.list!) {
      expect(items(html)).toContain(line);
      expect(paragraphs.filter((p) => p.includes(line))).toEqual([]);
    }
  });
});

// The same check's page-quality read flagged these guides as repeated template text: each printed
// its whole verification sentence in a section and then again as a footer.
describe('a guide states its verification boundary once', () => {
  it.each(registry.pages.map((page) => [page.slug, page] as const))('%s', async (slug, page) => {
    const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));
    const shown = [...html.matchAll(/<(p|footer)[\s>][^]*?<\/\1>/g)].map((match) => match[0].replaceAll('&#x27;', "'"));
    const sentence = page.verification_boundary!;
    expect(shown.filter((block) => block.includes(sentence))).toHaveLength(1);
  });
});

// Search check d2 (24 Dec 2026): the spreadsheet page's quick answer and the calculator's worked
// example still ran their items and steps as sentences. Both are lists now.
describe('the last two prose lists on the budget pages', () => {
  const liTexts = (html: string) => [...html.matchAll(/<li[^>]*>([^]*?)<\/li>/g)].map((match) => match[1]);

  it('numbers the calculator worked example and adds or drops no sentence', async () => {
    const slug = 'wedding-budget-calculator';
    const example = registry.pages.find((page) => page.slug === slug)!.examples.find((e) => e.title === 'Working example')!;
    const steps = budgetShape(slug)!.example_steps!;
    expect(steps.join(' ')).toBe(example.body);
    const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));
    const list = html.match(/How would this work in practice\?<\/h2><ol[^>]*>([^]*?)<\/ol>/)![1];
    expect(liTexts(list)).toEqual(steps);
  });

  it('lists the five numbers and the five extra lines on the spreadsheet page', () => {
    const slug = 'wedding-budget-spreadsheet';
    const page = hubs.pages[slug];
    const html = renderToStaticMarkup(createElement(HubPage, { slug, page }));
    const answer = html.match(/data-testid="hub-answer">([^]*?)<\/section>/)![1];
    const [numbers, extras] = page.answer_lists;
    expect(numbers.items).toHaveLength(5);
    expect(answer).toMatch(/<ol[^>]*>/);
    expect(liTexts(answer)).toEqual([...numbers.items, ...extras.items]);
    expect(answer.match(/<p[\s>][^]*?<\/p>/g)!.join(' ')).not.toContain('contracted amount');
  });
});
