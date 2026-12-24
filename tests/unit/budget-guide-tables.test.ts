import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Guide from '@/app/guides/[slug]/page';
import registry from '@/data/authority/content_registry.json';
import { budgetShape } from '@/components/seo/BudgetEvidence';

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
