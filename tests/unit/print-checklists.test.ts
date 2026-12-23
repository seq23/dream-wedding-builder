import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script with no types
import { applyPrintChecklist } from '../../scripts/seo/normalize_print_checklists.mjs';

type Item = { line: string; source: string };
type Page = { title: string; heading: string; groups: { label: string; items: Item[] }[] };

const read = (file: string) => fs.readFileSync(file, 'utf8');
const config = JSON.parse(read('search-loop.config.json'));
const pages: Record<string, Page> = JSON.parse(read('data/seo/print_checklists.json')).pages;
const questionPages = fs.readdirSync('public/questions').filter((f) => f.endsWith('.html'));
const decode = (s: string) => s.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

describe('a page that says "to print" has a list to print', () => {
  it('covers the backyard and venue pages', () => {
    expect(Object.keys(pages).sort()).toEqual(['backyard-wedding-checklist-printable', 'wedding-venue-questions-checklist-pdf']);
  });

  it.each(Object.entries(pages))('%s', (slug, page) => {
    const html = read(`public/questions/${slug}.html`);
    const lines = page.groups.flatMap((g) => g.items.map((i) => i.line));
    const boxes = [...html.matchAll(/<input type="checkbox"><span>([^<]*)<\/span>/g)].map((m) => decode(m[1]));
    expect(boxes).toEqual(lines);
    expect(html).toContain('onclick="window.print()">Print or save as PDF</button>');
    expect(html).toContain('href="#print-list"');
    expect(html).toContain('.search-loop-page > :not(.print-checklist) { display: none !important; }');
    expect(html).toContain(`<title>${page.title} — ${config.site_name}</title>`);
    expect(page.title).toMatch(/to print/);
    // What the publish script would write is what is committed.
    expect(applyPrintChecklist(html, page, config.site_name)).toBe(html);
  });

  it.each(Object.entries(pages))('%s says nothing on the list that the page did not already say', (slug, page) => {
    const draft = JSON.parse(read(`data/search-loop/drafts/${slug}.json`));
    const said = JSON.stringify([draft.direct_answer, draft.sections, draft.faq]).replace(/\\"/g, '"').toLowerCase();
    for (const item of page.groups.flatMap((g) => g.items)) {
      expect(item.source.length, item.line).toBeGreaterThan(10);
      expect(said, item.line).toContain(item.source.toLowerCase());
    }
  });

  it('is put back after every engine run', () => {
    expect(read('.github/scripts/search_loop_commit.sh')).toMatch(/^node scripts\/seo\/normalize_print_checklists\.mjs$/m);
  });
});

describe("question pages carry this site's own name", () => {
  const OTHER = 'Wedding Checklist PDF';

  it('in the title, the share card, the header and the breadcrumb of every question page', () => {
    expect(config.site_name).toBe('Wedding Planner Free');
    expect(questionPages.length).toBeGreaterThan(20);
    for (const file of questionPages) {
      const html = read(`public/questions/${file}`);
      expect(html.match(/<title>([^<]*)<\/title>/)?.[1], file).toMatch(/— Wedding Planner Free$/);
      expect(html, file).toContain('content="Wedding Planner Free" property="og:site_name"');
      expect(html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0], file).not.toContain(OTHER);
      expect(html.match(/<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/)?.[0], file).toContain('>Wedding Planner Free</a>');
      expect(html, file).not.toContain(`"name":"${OTHER}"`);
      expect(html, file).not.toContain(`— ${OTHER}`);
    }
  });

  it('in the files the next page is written from', () => {
    expect(JSON.stringify([config.site_name, config.template.header_html])).not.toContain(OTHER);
    const entity = JSON.parse(read('data/seo/entity.json'));
    expect(JSON.stringify(entity)).not.toContain(`"name":"${OTHER}"`);
  });
});
