import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Home from '@/app/page';
import { AppCodeCard } from '@/components/AppCodeOffer';

// On the web the app is Dream Wedding Builder. "Wedding Planner Free" is only the site's name: a buyer sent to look
// for an app by that name finds someone else's and cannot use her code (1 Jan 2027).
const root = path.resolve(__dirname, '../..');
const files = (dir: string): string[] => readdirSync(path.join(root, dir)).flatMap((name) => {
  const file = path.join(dir, name);
  return statSync(path.join(root, file)).isDirectory() ? files(file) : /\.(tsx?|json)$/.test(name) ? [file] : [];
});

describe('the web names the app Dream Wedding Builder', () => {
  it('no page, email or data file calls it the Wedding Planner Free app', () => {
    const all = ['app', 'components', 'lib', 'config', 'data'].flatMap(files);
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter((file) => /wedding\s+planner\s+free\s+app\b/i.test(readFileSync(path.join(root, file), 'utf8')))).toEqual([]);
  });

  it('a buyer holding a code gets the right name, both store links and the code', () => {
    const html = renderToStaticMarkup(<AppCodeCard code="TEST-CODE" maxDevices={3} />);
    expect(html).toContain('the Dream Wedding Builder app');
    expect(html).toContain('href="/go/app-store"');
    expect(html).toContain('href="/go/google-play"');
    expect(html).toContain('TEST-CODE');
  });

  // What a buyer keeps or forwards. The PDFs are built by hand with reportlab, so CI reads their generators.
  it('the shared day-of page and the PDF generators no longer sign with the site name', () => {
    const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
    const view = read('app/day-of-handoff/view/page.tsx');
    expect(view).toContain('The couple wrote this with Dream Wedding;');
    expect(view).not.toMatch(/wedding planner free/i);
    for (const kit of ['closeout', 'contract']) {
      const source = read(`scripts/products/build_${kit}_pack.py`);
      expect(source, kit).toContain('c.setAuthor("Dream Wedding Builder")');
      expect(source, kit).toContain('· Dream Wedding Builder ·');
      expect(source, kit).not.toMatch(/wedding planner free/i);
    }
  });

  // The handoff pack has two editions: the one the website sells, and the one inside the store app.
  it.each([
    ['web', 'Dream Wedding Builder', 'Dream Wedding Planner'],
    ['app', 'Dream Wedding Planner & Builder Kits', 'Dream Wedding Builder'],
  ])('the %s edition of the handoff pack is signed %s on its cover, footers and author field', (edition, mine, other) => {
    const out = execFileSync('python3', ['tests/fixtures/handoff_words.py', edition], { cwd: root, encoding: 'utf8' });
    const { author, drawn } = JSON.parse(out) as { author: string; drawn: string[] };
    expect(author).toBe(mine);
    expect(drawn).toContain(`${mine.toUpperCase()} · PRINTABLE PACK`);
    expect(drawn.filter((line) => line.includes(`· ${mine} ·`))).toHaveLength(11);
    expect(drawn.join('\n').toLowerCase()).not.toContain(other.toLowerCase());
  });

  it('the home page names the three kits and links to each', () => {
    const line = renderToStaticMarkup(<Home />).split('data-testid="home-kits"')[1]?.split('</div>')[0] ?? '';
    for (const [route, name] of [['courthouse-wedding-kit', 'Courthouse Wedding Kit'], ['maid-of-honor-kit', 'Maid of Honor Kit'], ['closeout-kit', 'Wedding Closeout Kit']]) {
      expect(line).toContain(`href="/products/${route}"`);
      expect(line).toContain(`>${name}</a>`);
    }
  });
});
