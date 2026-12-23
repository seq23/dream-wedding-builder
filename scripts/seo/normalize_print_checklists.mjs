#!/usr/bin/env node
// Puts the one-page printable list (data/seo/print_checklists.json) on its
// question page, with a print button and a print style that prints only the
// list, and gives the page the title that promises it.
//
// Why: two pages were titled "printable" and "PDF" and had nothing to print.
// The title and the list are written together, so one cannot ship without the
// other. Runs in .github/scripts/search_loop_commit.sh after every engine run.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const START = '<!-- print-checklist:start -->';
const END = '<!-- print-checklist:end -->';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
.print-checklist { border: 2px solid var(--champagne); border-radius: 1rem; padding: 1.25rem; margin: 1.5rem 0; }
.print-checklist h2 { margin: 0 0 .75rem; }
.print-checklist h3 { margin: 1rem 0 .25rem; font-size: 1rem; }
.print-checklist ul { list-style: none; margin: 0; padding: 0; }
.print-checklist label { display: flex; gap: .6rem; align-items: flex-start; padding: .2rem 0; line-height: 1.4; }
.print-checklist input { width: 1.1rem; height: 1.1rem; margin: .15rem 0 0; flex: none; }
.print-checklist button { border: 0; font: inherit; font-weight: 700; cursor: pointer; }
.print-checklist .from { display: none; }
@media screen and (max-width: 420px) { .print-checklist { margin-left: -.75rem; margin-right: -.75rem; padding: .75rem; } }
@media print {
  @page { margin: 12mm; }
  html, body { background: #fff !important; color: #000 !important; }
  .site-header, .site-footer, main > :not(article), .search-loop-page > :not(.print-checklist) { display: none !important; }
  main, .search-loop-page { max-width: none; margin: 0; padding: 0; background: #fff; box-shadow: none; border-radius: 0; }
  .print-checklist { border: 0; padding: 0; margin: 0; font-size: 11pt; break-inside: avoid; }
  .print-checklist button { display: none; }
  .print-checklist h2 { font-size: 16pt; margin-bottom: 2mm; }
  .print-checklist h3 { font-size: 11pt; margin: 3mm 0 1mm; }
  .print-checklist label { padding: .6mm 0; line-height: 1.25; }
  .print-checklist input { width: 3.5mm; height: 3.5mm; }
  .print-checklist .from { display: block; margin-top: 4mm; font-size: 9pt; }
}
`;

export function checklistBlock(page, url) {
  const groups = page.groups.map((g) => [
    `<h3>${esc(g.label)}</h3>`,
    '<ul>',
    ...g.items.map((i) => `<li><label><input type="checkbox"><span>${esc(i.line)}</span></label></li>`),
    '</ul>'
  ].join('\n')).join('\n');
  return [
    START,
    '<section class="print-checklist" id="print-list">',
    `<style>${CSS}</style>`,
    `<h2>${esc(page.heading)}</h2>`,
    '<button type="button" class="button" onclick="window.print()">Print or save as PDF</button>',
    groups,
    `<p class="from">${esc(url.replace(/^https:\/\//, ''))}</p>`,
    '</section>',
    END
  ].join('\n');
}

export function applyPrintChecklist(html, page, siteName) {
  const canonical = html.match(/<link[^>]*rel="canonical"[^>]*>/)?.[0].match(/href="([^"]+)"/)?.[1];
  const h1End = html.indexOf('</h1>');
  if (!canonical || h1End < 0) throw new Error('page has no canonical link or no h1');
  const title = `${esc(page.title)} — ${esc(siteName)}`;

  let out = html.replace(new RegExp(`${START}[\\s\\S]*?${END}\\n?`, 'g'), '');
  const at = out.indexOf('<section', out.indexOf('</h1>'));
  if (at < 0) throw new Error('page has no section to put the list before');
  const head = out.slice(0, at).replace(/\n?$/, '\n');
  out = `${head}${checklistBlock(page, canonical)}\n${out.slice(at)}`;
  // On a phone the list sits below the answer; say so in the first screen.
  out = out.replace('</h1>', () => `</h1>\n${START}<p class="print-jump"><a href="#print-list">Print this list on one page</a></p>${END}`);

  out = out.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
  out = out.replace(/<meta\b[^>]*>/g, (tag) =>
    /(?:property="og:title"|name="twitter:title")/.test(tag) ? tag.replace(/content="[^"]*"/, () => `content="${title}"`) : tag
  );
  return out;
}

export function run(root = '.') {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'search-loop.config.json'), 'utf8'));
  const { pages } = JSON.parse(fs.readFileSync(path.join(root, 'data/seo/print_checklists.json'), 'utf8'));
  let written = 0;
  for (const [slug, page] of Object.entries(pages)) {
    const file = path.join(root, cfg.output.dir, `${slug}.html`);
    // A listed page that is gone is a broken promise, not a quiet skip.
    const before = fs.readFileSync(file, 'utf8');
    const after = applyPrintChecklist(before, page, cfg.site_name);
    if (after !== before) {
      fs.writeFileSync(file, after);
      written += 1;
    }
  }
  return { read: Object.keys(pages).length, written };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { read, written } = run(process.argv[2] || '.');
  if (read === 0) {
    console.error('[normalize:print-checklists] FAIL: data/seo/print_checklists.json lists no page');
    process.exit(1);
  }
  console.log(`[normalize:print-checklists] OK: ${read} page(s) read, ${written} written`);
}
