import { describe, expect, it } from 'vitest';
import { budgetShape } from '@/components/seo/BudgetEvidence';
import { plannerLandings } from '@/data/planner-landings';
import { promoCodePages } from '@/data/promo-code-pages';

// Search check b5: a visible FAQ whose answers run 40-60 words. The weekly page reader failed these
// templates in Jan 2027 on answers of 13-38 words. Budget pages take their FAQ from their own data file.
const words = (text: string) => text.trim().split(/\s+/).length;
const pages = [...promoCodePages, ...plannerLandings.filter((page) => !budgetShape(page.slug))];

describe('FAQ answers are long enough to quote', () => {
  it.each(pages.map((page) => [page.slug, page] as const))('%s: every answer is 40-60 words', (_slug, page) => {
    const off = page.faqs.filter((faq) => words(faq.answer) < 40 || words(faq.answer) > 60);
    expect(off.map((faq) => `${words(faq.answer)}: ${faq.question}`)).toEqual([]);
  });
});
