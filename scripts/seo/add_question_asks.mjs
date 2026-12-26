#!/usr/bin/env node
// Puts the page's ask on every engine-written question page: after the direct answer,
// and again where the engine puts its one button at the end (task cta, 25 Dec 2026).
//
// The shared engine (seq23/search-loop) writes these pages with a single planner button
// at the bottom, so this runs in .github/scripts/search_loop_commit.sh between the
// engine's write and the commit, like the other question-page normalizers. Lines come
// from data/app_ask.json, stores from config/app-stores.json, the price from
// lib/app-price.ts. Running it twice changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SITE = 'https://weddingplannerfree.com';
const readText = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
const escapeHtml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function askSources(root) {
  const copy = JSON.parse(readText(root, 'data/app_ask.json'));
  const stores = JSON.parse(readText(root, 'config/app-stores.json')).stores;
  const price = readText(root, 'lib/app-price.ts').match(/FULL_PLAN_PRICE_USD = (\d+(?:\.\d+)?);/)?.[1];
  if (!price) throw new Error('lib/app-price.ts: FULL_PLAN_PRICE_USD not found');
  const listed = ['app-store', 'google-play'].filter((id) => stores[id]?.listed === true && stores[id]?.url);
  const label = JSON.parse(readText(root, 'search-loop.config.json')).action?.label;
  if (!label) throw new Error('search-loop.config.json: action.label not found');
  return { copy, listed, price, label };
}

export function askHtml(slug, place, { copy, listed, price, label }) {
  const line = copy.lines[`/questions/${slug}`] ?? copy.default;
  const planner = `${SITE}/free-wedding-planner?page_kind=ask&slug=${encodeURIComponent(slug)}&cta=ask-${place}`;
  const storeLinks = listed.map((id) => `<a class="app-ask-store" data-store="${id}" href="/go/${id}?at=ask-${place}">${id === 'app-store' ? 'Get the iPhone app' : 'Get the Android app'}</a>`).join('');
  const terms = listed.length
    ? `The planner is free in your browser, no account. The app costs nothing to install, and its full plan is $${price} once per wedding (US price).`
    : 'The planner is free in your browser, no account.';
  return `<aside class="app-ask" data-testid="app-ask-${place}"><p class="app-ask-line">${escapeHtml(line)}</p><p class="app-ask-actions"><a class="button" data-testid="app-ask-${place}-planner" href="${escapeHtml(planner)}">${escapeHtml(label)} ›</a>${storeLinks}</p><p class="app-ask-terms">${escapeHtml(terms)}</p></aside>`;
}

const ASK = (place) => new RegExp(`\\n?<aside class="app-ask" data-testid="app-ask-${place}">[\\s\\S]*?</aside>`);
const ENGINE_BUTTON = /<p class="site-action">[\s\S]*?<\/p>/;
const ANSWER = /<p class="direct-answer">[\s\S]*?<\/p>/;

export function addAsks(html, slug, sources) {
  let out = html.replace(ASK('top'), '').replace(ASK('end'), '\n<p class="site-action"></p>');
  // The end ask replaces the engine's single button: one ask at the end, not two.
  if (!ANSWER.test(out)) throw new Error(`${slug}: no direct answer to put the ask after`);
  if (!ENGINE_BUTTON.test(out)) throw new Error(`${slug}: no end button to replace`);
  out = out.replace(ENGINE_BUTTON, () => askHtml(slug, 'end', sources));
  return out.replace(ANSWER, (answer) => `${answer}\n${askHtml(slug, 'top', sources)}`);
}

export function run(root) {
  const dir = path.join(root, 'public/questions');
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.html'));
  if (files.length === 0) throw new Error('public/questions holds no pages');
  const sources = askSources(root);
  let changed = 0;
  for (const file of files) {
    const full = path.join(dir, file);
    const before = fs.readFileSync(full, 'utf8');
    const after = addAsks(before, file.slice(0, -'.html'.length), sources);
    if (after !== before) { fs.writeFileSync(full, after); changed += 1; }
  }
  return { pages: files.length, changed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { pages, changed } = run(process.cwd());
    console.log(`[add_question_asks] OK: ${pages} question pages, ${changed} changed`);
  } catch (error) {
    console.error(`[add_question_asks] FAIL: ${error.message}`);
    process.exit(1);
  }
}
