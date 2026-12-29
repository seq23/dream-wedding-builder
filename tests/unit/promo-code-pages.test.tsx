// The "<rival> promo code", "<rival> alternative", "is <rival> free" and comparison pages (panel 28 Dec 2026).
// Each test names the failure it catches. They judge what a page does, not its wording; only the safety lines are pinned.
import { existsSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import { ComparedApps } from '@/components/ComparedApps';
import { PromoCodePage } from '@/components/PromoCodePage';
import { GET as llmsTxt } from '@/app/llms.txt/route';
import { promoCodePages, comparedApps, COMPARED_SLUG, PROMO_BUTTON, disclosureLine, agedRivalClaims, brokenRivalClaims, warnAgedRivalClaims, readDateMs } from '@/data/promo-code-pages';
import { plannerLandings } from '@/data/planner-landings';
import { labelFor } from '@/lib/site-directory';
import { documentTitle } from '@/lib/seo';
import ownership from '@/data/seo/route_ownership.json';

const PROMO = ['aisle-planner-promo-code', 'appy-couple-promo-code', 'joy-wedding-promo-code', 'planning-wedding-promo-code', 'the-knot-promo-code', 'weddingwire-promo-code', 'zola-promo-code'];
const SLUGS = [...PROMO, 'is-zola-free', 'the-knot-alternative', 'zola-alternative'];
const ALL = [...SLUGS, COMPARED_SLUG];

const page = (slug: string) => promoCodePages.find((p) => p.slug === slug)!;
const html = (slug: string) => renderToStaticMarkup(slug === COMPARED_SLUG ? <ComparedApps /> : <PromoCodePage page={page(slug)} />);
// Visible text: a small scanner (no tag-stripping regex): drops <script> bodies and every tag, decodes the apostrophe.
function text(markup: string): string {
  let out = '';
  let i = 0;
  while (i < markup.length) {
    if (markup[i] !== '<') { out += markup[i++]; continue; }
    const close = markup.indexOf('>', i);
    const tag = markup.slice(i + 1, close < 0 ? undefined : close).toLowerCase();
    if (tag.startsWith('script')) { const end = markup.toLowerCase().indexOf('</script', i); i = end < 0 ? markup.length : markup.indexOf('>', end) + 1; }
    else i = close < 0 ? markup.length : close + 1;
    out += ' ';
  }
  return out.split('&#x27;').join('’').split('&#39;').join('’').replace(/\s+/g, ' ');
}
const jsonLd = (markup: string) => [...markup.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { const v = JSON.parse(m[1]); return Array.isArray(v) ? v : [v]; });
const header = (markup: string) => markup.slice(markup.indexOf('data-testid="promo-first-screen"'), markup.indexOf('</header>'));
const byTestId = (markup: string, id: string) => text(markup.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[\\s\\S]*?</\\1>`))![0]).trim();
const anchors = (markup: string) => [...markup.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => ({ tag: m[0].slice(0, m[0].indexOf('>') + 1), words: text(m[0]).trim() }));
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? '';

describe('promo, alternative and comparison pages', () => {
  it('there are exactly these pages, each with a route file and an owner', () => {
    expect(promoCodePages.map((p) => p.slug).sort()).toEqual([...SLUGS].sort());
    for (const slug of ALL) {
      expect(existsSync(`app/${slug}/page.tsx`), slug).toBe(true);
      expect(JSON.stringify(ownership), slug).toContain(JSON.stringify({ path: `/${slug}`, host: 'weddingplannerfree.com' }).slice(0, -1));
      expect(labelFor(`/${slug}`), slug).toBeTruthy();
    }
  });

  it.each(ALL)('%s: one H1, and the button, disclosure and both store badges sit in the first screen block', (slug) => {
    const markup = html(slug);
    expect((markup.match(/<h1[ >]/g) ?? []).length).toBe(1);
    const top = header(markup);
    for (const id of ['promo-planner-link', 'promo-disclosure', 'promo-store-badges']) expect(top).toContain(`data-testid="${id}"`);
    // our button comes before either store link
    expect(top.indexOf('data-testid="promo-planner-link"')).toBeLessThan(top.indexOf('data-testid="promo-store-badges"'));
    expect(text(top)).toContain('not affiliated');
  });

  it.each(SLUGS)('%s: says it sells no rival code and is not affiliated, above the table', (slug) => {
    const p = page(slug);
    const markup = html(slug);
    expect(text(header(markup))).toContain(disclosureLine(p.rival, p.owner));
    expect(markup.indexOf('data-testid="promo-disclosure"')).toBeLessThan(markup.indexOf('<table'));
  });

  it.each(PROMO)('%s: the code question is answered in the first line, directly under the H1', (slug) => {
    const markup = html(slug);
    const first = byTestId(markup, 'promo-first-line');
    expect(first).toMatch(/code/i);
    expect(markup.indexOf('data-testid="promo-h1"')).toBeLessThan(markup.indexOf('data-testid="promo-first-line"'));
    expect(markup.indexOf('data-testid="promo-first-line"')).toBeLessThan(markup.indexOf('data-testid="promo-planner-link"'));
  });

  it.each(PROMO)('%s: names the search and answers the discount-code and referral-code questions', (slug) => {
    const p = page(slug);
    const seen = text(html(slug)).toLowerCase();
    expect(seen).toContain(p.search.toLowerCase());
    const questions = p.faqs.map((f) => f.question.toLowerCase());
    for (const ask of ['discount code', 'referral code']) expect(questions.some((q) => q.includes(ask)), ask).toBe(true);
  });

  it.each(SLUGS)('%s: asks "Like <rival>?", then a sourced table with the button and badges right under it', (slug) => {
    const p = page(slug);
    const markup = html(slug);
    const compare = markup.slice(markup.indexOf('data-testid="promo-compare"'));
    expect(p.likeHeading.startsWith(`Like ${p.rival}?`)).toBe(true);
    expect(text(compare.slice(0, compare.indexOf('<table')))).toContain(p.likeHeading);
    expect(p.comparison.rows.length).toBeGreaterThan(2);
    for (const row of p.comparison.rows) for (const source of [row.source, ...(row.also ? [row.also] : [])]) expect(compare).toContain(`href="${source.url}"`);
    const under = compare.slice(compare.indexOf('</table>'), compare.indexOf('data-testid="promo-compare-source"'));
    expect(under).toContain('data-testid="promo-planner-link-bottom"');
    expect(under).toContain('data-testid="promo-store-badges-under"');
  });

  it.each(ALL)('%s: every planner button lands on the date step, not on the quiz', (slug) => {
    const buttons = anchors(html(slug)).filter((a) => a.words === PROMO_BUTTON);
    expect(buttons.length).toBeGreaterThan(1);
    for (const button of buttons) expect(attr(button.tag, 'href')).toMatch(/\/free-wedding-planner#your-date$/);
  });

  it.each(ALL)('%s: a link to another company is nofollow', (slug) => {
    const outbound = anchors(html(slug)).filter((a) => {
      const href = attr(a.tag, 'href');
      return href.startsWith('https://') && !/weddingplannerfree\.com|dreamweddingbuilder|apps\.apple\.com\/us\/app\/(dream-wedding[^"]*\/)?id6834891267|play\.google\.com/.test(href);
    });
    expect(outbound.length).toBeGreaterThan(0);
    for (const link of outbound) expect(attr(link.tag, 'rel'), link.tag).toContain('nofollow');
  });

  it.each(ALL)('%s: never claims what we cannot back', (slug) => {
    const seen = text(html(slug));
    for (const banned of ['same features', 'independent', 'scam', 'guaranteed code', 'bought in the app', 'full plan', 'Banner reads']) {
      expect(seen.toLowerCase(), banned).not.toContain(banned.toLowerCase());
    }
  });

  it('our side never prints a price other than $0', () => {
    const ours = [
      ...promoCodePages.flatMap((p) => [p.headline, p.answer, p.likeHeading, p.description, p.title, ...p.comparison.rows.map((row) => row.ours)]),
      ...Object.values(comparedApps[0]).filter((v) => typeof v === 'string')
    ];
    for (const line of ours) {
      // A rival's price may share a headline with ours; the sentence that is about us may only say $0.
      for (const sentence of (line as string).split(/(?<=\.)\s+/).filter((s) => /\b(our|ours|this plan|dream wedding)\b/i.test(s))) {
        expect(sentence.match(/\$\d[\d.]*/g)?.filter((price) => price.replace(/\.$/, '') !== '$0') ?? [], sentence).toEqual([]);
      }
    }
  });

  // The only rival codes any page may print, each read on the rival's own page.
  it('a quoted rival code is dated, and Zola’s says what it is for and that we have not tested it', () => {
    const codes = new Set(ALL.flatMap((slug) => text(html(slug)).match(/\b[A-Z]{4,}\d{2}\b/g) ?? []));
    expect([...codes].sort()).toEqual(['CYBER50', 'TINSEL50']);
    const zola = text(html('zola-promo-code'));
    expect(zola).toContain('not tested');
    expect(zola).toContain('15 Jan 2027');
    expect(byTestId(html('zola-promo-code'), 'promo-first-line')).toContain('holiday card');
    expect(byTestId(html('the-knot-promo-code'), 'promo-first-line')).toContain('ended 1 Dec 2026');
  });

  it('Joy shows its 20% discount and no 25% banner', () => {
    const joy = text(html('joy-wedding-promo-code')) + text(html(COMPARED_SLUG));
    expect(joy).toContain('20%');
    expect(joy).not.toContain('25%');
  });

  it('planning.wedding’s $9 is told as the price after two projects, never as a plan price', () => {
    for (const slug of ['planning-wedding-promo-code', COMPARED_SLUG]) {
      const theirs = text(html(slug)).replace(/Wedding Checklist PDF, \$9 once/g, "");
      const nines = theirs.match(/.{0,120}\$9(?!\.?\d).{0,80}/g) ?? [];
      expect(nines.length).toBeGreaterThan(0);
      for (const said of nines) expect(said, said).toMatch(/after (your second|two)|once you have bought two/i);
    }
    expect(text(html('planning-wedding-promo-code'))).toContain('$29');
  });

  it('the Zola sale is told as announced, not as done', () => {
    const vs = JSON.stringify(plannerLandings.find((l) => l.slug === 'zola-vs-the-knot'));
    expect(vs).toContain('does not say it has closed');
    expect(vs).toContain('pymnts.com');
    expect(vs).not.toContain('reuters.com');
  });

  it('the Knot alternative keeps no row we lose, and still says when a rival is the better pick', () => {
    const p = page('the-knot-alternative');
    for (const row of p.comparison.rows) expect(row.what).not.toMatch(/rsvp|website|registry|vendor|invitation|seating|guest/i);
    expect(p.pick?.some((c) => /Joy|Zola|WeddingWire/.test(c.choose))).toBe(true);
  });

  it.each(ALL)('%s: title, description and JSON-LD match what the page shows', (slug) => {
    const markup = html(slug);
    const seen = text(markup);
    const nodes = jsonLd(markup);
    const faq = nodes.find((n) => n['@type'] === 'FAQPage');
    expect(faq.mainEntity.length).toBeGreaterThan(1);
    for (const q of faq.mainEntity) { expect(seen).toContain(q.name); expect(seen).toContain(q.acceptedAnswer.text.replace(/'/g, '’').replace(/\s+/g, ' ')); }
    for (const node of nodes) if (node['@type'] === 'Product') expect(seen).toContain(`$${node.offers.price}`);
    expect(JSON.stringify(nodes)).not.toContain('Coupon');
    if (slug === COMPARED_SLUG) return;
    const p = page(slug);
    expect(documentTitle(p.title).absolute.length).toBeGreaterThanOrEqual(30);
    expect(documentTitle(p.title).absolute.length).toBeLessThanOrEqual(65);
    expect(p.description.length).toBeGreaterThanOrEqual(120);
    expect(p.description.length).toBeLessThanOrEqual(160);
    expect(nodes.find((n) => n['@type'] === 'Article').headline).toBe(p.headline);
  });

  it('the comparison page lists every compared app once, ours first and the rest A to Z, each cell sourced', () => {
    const names = comparedApps.map((a) => a.app);
    expect(names[0]).toContain('Dream Wedding');
    expect(names.slice(1)).toEqual([...names.slice(1)].sort((a, b) => a.localeCompare(b)));
    const markup = html(COMPARED_SLUG);
    for (const app of comparedApps) {
      expect(text(markup)).toContain(app.price);
      for (const source of app.sources) expect(markup).toContain(`href="${source.url}"`);
      if (app.page) expect(markup).toContain(`/${app.page}"`);
    }
  });

  it('llms.txt lists every page', async () => {
    const body = await (await llmsTxt(new Request('https://weddingplannerfree.com/llms.txt', { headers: { host: 'weddingplannerfree.com' } }))).text();
    for (const slug of ALL) expect(body, slug).toContain(`/${slug}`);
  });

  it('a rival claim with no https source, or an unreadable or future date, fails', () => {
    const day = Date.UTC(2026, 11, 28);
    expect(brokenRivalClaims(day)).toEqual([]);
    expect(brokenRivalClaims(Date.now())).toEqual([]);
    expect(Number.isNaN(readDateMs('last week'))).toBe(true);
    const zola = page('zola-promo-code');
    const rows = (change: object) => [{ ...zola, comparison: { read: '28 Dec 2026', rows: [{ ...zola.comparison.rows[0], ...change }] } }];
    for (const change of [{ read: 'last week' }, { read: '29 Dec 2026' }, { source: { label: 'x', url: '' } }, { source: { label: 'x', url: 'http://zola.com' } }, { also: { label: 'x', url: 'http://zola.com' } }]) {
      expect(brokenRivalClaims(day, rows(change), []), JSON.stringify(change)).toHaveLength(1);
    }
    expect(brokenRivalClaims(day, [], [{ ...comparedApps[1], sources: [] }])).toEqual([`${COMPARED_SLUG}: ${comparedApps[1].app}`]);
  });

  it('writes every App Store source as a listing address, and backs an Android cell with Google Play', () => {
    const listings = JSON.stringify([promoCodePages, comparedApps]).match(/https:\/\/apps\.apple\.com[^"\\]*/g) ?? [];
    expect(listings.length).toBeGreaterThan(5);
    for (const url of listings) expect(url).toMatch(/^https:\/\/apps\.apple\.com\/us\/app\/([a-z0-9-]+\/)?id\d+$/);
    const android = promoCodePages.flatMap((p) => (p.comparison?.rows ?? []).filter((row) => row.theirs.includes('Android')));
    expect(android.length).toBeGreaterThan(1);
    for (const row of android) {
      expect([row.source.url, row.also?.url].some((url) => url?.startsWith('https://play.google.com/store/apps/details?id=')), row.source.url).toBe(true);
    }
  });

  it('an old rival claim warns with its page and date, and never fails for age alone', () => {
    const later = Date.UTC(2027, 11, 28);
    expect(brokenRivalClaims(later)).toEqual([]);
    expect(agedRivalClaims(later)[0]).toMatch(/was read \d+ \w{3} \d{4}, \d+ days ago\./);
    const printed: string[] = [];
    warnAgedRivalClaims(later, (line) => printed.push(line));
    for (const slug of SLUGS) expect(printed.join('\n')).toContain(`::warning title=Rival fact due a re-read::${slug}: `);
    // The real run: what is due today shows up in the CI log.
    warnAgedRivalClaims(Date.now());
  });

  it('the rendered rival facts show their source link and read date', () => {
    for (const p of promoCodePages) for (const fact of p.sections.flatMap((s) => s.facts)) {
      const markup = html(p.slug);
      expect(markup).toContain(`href="${fact.sourceUrl}"`);
      expect(text(markup)).toContain(`read ${fact.read}`);
    }
  });

  it.each(['the-knot-promo-code', 'weddingwire-promo-code'])('%s: the privacy-label headline matches the label it quotes', (slug) => {
    const p = page(slug);
    const [theirs, ours] = p.labelSources!;
    for (const label of [theirs, ours]) expect(header(html(slug))).toContain(`href="${label.sourceUrl}"`);
    const kinds = theirs.text.match(/Data Used to Track You”: (.+?)\.$/)![1].match(/“[^”]+”/g)!;
    expect(p.headline).toContain(`lists ${kinds.length} kinds`);
  });

  it('a rival number in a headline shows its source and read date on the first screen', () => {
    const top = header(html('aisle-planner-promo-code'));
    expect(top).toContain('href="https://www.aisleplanner.com/pricing"');
    expect(text(top)).toContain(`read ${page('aisle-planner-promo-code').headlineFact!.read}`);
    expect(page('aisle-planner-promo-code').headline).toContain('$54.99');
  });

  it('the store badges keep a 44px touch height', () => {
    expect(readFileSync('components/StoreBadges.tsx', 'utf8')).toContain('min-h-11');
  });
});
