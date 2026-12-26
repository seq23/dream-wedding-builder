import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import data from '@/data/app_ask.json';
import { GET } from '@/app/go/[store]/route';
import { askPlannerHref, askStoreLinks } from '@/lib/app-ask';
import { addAsks, askSources, run } from '@/scripts/seo/add_question_asks.mjs';
import { askFacts, askTally, checkAsk } from '@/scripts/validators/app_ask_contract.mjs';

const root = process.cwd();
const call = (store: string, query: string) =>
  GET(new Request(`https://weddingplannerfree.com/go/${store}${query}`, { headers: { host: 'weddingplannerfree.com' } }), { params: Promise.resolve({ store }) });

describe('the ask links', () => {
  it('the top and end asks carry different tags, so a tap says which one it was', () => {
    expect(askPlannerHref('weddingplannerfree.com', '/about', 'top')).toMatch(/slug=about&cta=ask-top$/);
    expect(askPlannerHref('weddingplannerfree.com', '/about', 'end')).toMatch(/slug=about&cta=ask-end$/);
    expect(askStoreLinks('top').map((link) => link.href)).toEqual(['/go/app-store?at=ask-top', '/go/google-play?at=ask-top']);
    expect(askStoreLinks('end').map((link) => link.href)).toEqual(['/go/app-store?at=ask-end', '/go/google-play?at=ask-end']);
  });

  it('a tap from an ask reaches Google Play with the ask named; any other query value is dropped', async () => {
    const plain = (await call('google-play', '')).headers.get('location')!;
    const tagged = (await call('google-play', '?at=ask-end')).headers.get('location')!;
    expect(tagged).toBe(`${plain}&referrer=utm_source%3Dweddingplannerfree%26utm_campaign%3Dask-end`);
    expect((await call('google-play', '?at=https://evil.example')).headers.get('location')).toBe(plain);
    const apple = (await call('app-store', '')).headers.get('location');
    expect((await call('app-store', '?at=ask-top')).headers.get('location')).toBe(apple);
  });
});

describe('the question-page ask', () => {
  const sources = askSources(root);
  const page = '<main>\n<h1>Q</h1>\n<p class="direct-answer">A.</p>\n<p>Body.</p>\n<p class="site-action"><a href="/x">Plan</a></p>\n</main>';

  it('goes right after the answer and replaces the one end button, and a second run changes nothing', () => {
    const once = addAsks(page, 'a-question', sources);
    expect(once.indexOf('data-testid="app-ask-top"')).toBeGreaterThan(once.indexOf('class="direct-answer"'));
    expect(once.indexOf('data-testid="app-ask-top"')).toBeLessThan(once.indexOf('Body.'));
    expect(once.indexOf('data-testid="app-ask-end"')).toBeGreaterThan(once.indexOf('Body.'));
    expect(once).not.toContain('class="site-action"');
    expect(addAsks(once, 'a-question', sources)).toBe(once);
  });

  it('refuses a page it cannot place the ask on, and a folder with no pages', () => {
    expect(() => addAsks(page.replace('direct-answer', 'other'), 'q', sources)).toThrow('no direct answer');
    expect(() => addAsks(page.replace('site-action', 'other'), 'q', sources)).toThrow('no end button');
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-'));
    fs.mkdirSync(path.join(empty, 'public/questions'), { recursive: true });
    expect(() => run(empty)).toThrow('holds no pages');
  });

  it('every committed question page carries both asks', () => {
    const dir = path.join(root, 'public/questions');
    const files = fs.readdirSync(dir).filter((file) => file.endsWith('.html'));
    expect(files.length).toBeGreaterThan(0);
    const missing = files.filter((file) => {
      const html = fs.readFileSync(path.join(dir, file), 'utf8');
      return checkAsk(`/questions/${file.slice(0, -5)}`, html, data.excluded).failures.length > 0;
    });
    expect(missing).toEqual([]);
  });

  it('runs after the engine writes the pages and before they are committed', () => {
    const script = fs.readFileSync(path.join(root, '.github/scripts/search_loop_commit.sh'), 'utf8');
    const at = script.indexOf('node scripts/seo/add_question_asks.mjs');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(script.indexOf('git commit'));
  });
});

describe('the built-page check', () => {
  const words = (count: number) => Array.from({ length: count }, () => 'word').join(' ');
  const top = '<aside data-testid="app-ask-top"><a href="/free-wedding-planner">Open</a></aside>';
  const end = '<aside data-testid="app-ask-end"></aside>';
  const page = (before: number, after: number, extra = '') => `<main><p>${words(before)}</p>${extra}${top}<p>${words(after)}</p>${end}</main>`;
  const failures = (html: string, pathname = '/guide', excluded: Record<string, string> = {}) => checkAsk(pathname, html, excluded).failures;

  it('passes a page with the ask after the answer and at the end', () => {
    expect(failures(page(10, 90))).toEqual([]);
    // A guide or landing page ends on its planner button with the store row joined to it.
    expect(failures(page(10, 90).replace(end, '<div data-testid="app-ask-end-stores"></div>'))).toEqual([]);
  });
  it('fails a missing, late or lone ask', () => {
    expect(failures('<main><p>words</p></main>')).toEqual(['no ask after the answer', 'no ask at the end']);
    expect(failures(page(60, 40))[0]).toMatch(/% down the page$/);
    expect(failures(page(10, 90).replace(end, ''))).toEqual(['no ask at the end']);
    expect(failures('<div>no main</div>')).toEqual(['no <main> to read the ask from']);
  });
  it('fails a store link that is not ours ahead of our ask', () => {
    expect(failures(page(10, 90, '<a href="https://apps.apple.com/app/rival/id1">Rival</a>'))).toEqual(['a store link that is not ours comes before our ask']);
  });
  it('fails a page that must not be asked on and is', () => {
    expect(failures(page(10, 90), '/privacy', { '/privacy': 'policy page' })[0]).toContain('must not');
    expect(failures('<main><p>Policy.</p></main>', '/privacy', { '/privacy': 'policy page' })).toEqual([]);
  });
  it('a run that read no page has not passed', () => {
    const tally = askTally();
    tally.add('/privacy', askFacts('<main></main>'), { '/privacy': 'policy page' });
    expect(tally.failure()).toContain('checked 0 pages');
    tally.add('/guide', askFacts(page(10, 90)), {});
    expect(tally.failure()).toBeNull();
    expect(tally.summary()).toContain('pages=1 excluded=1');
  });
  it('policy and checkout pages are on the list, each with a reason', () => {
    for (const pathname of ['/privacy', '/terms', '/disclaimer', '/editorial-policy', '/refund-policy', '/shop', '/app']) {
      expect(data.excluded[pathname as keyof typeof data.excluded], pathname).toBeTruthy();
    }
  });
});
