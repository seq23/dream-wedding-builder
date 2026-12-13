#!/usr/bin/env node
// Points every engine-written question page's Article at the one Organization
// record instead of inlining a thin copy of it.
//
// Why: the shared engine (seq23/search-loop src/render.mjs) builds the Article's
// `author` and `publisher` from search-loop.config.json's `publisher` block, which
// carries only a name and a url, so each page shipped an inline
// `{"@type":"Organization","name":...,"url":...}` with no logo and no sameAs. That
// inline node sits in the page graph on line 11, ahead of the header's complete
// entity graph, so an engine reading the page's first Organization sees the thin
// one: the Search Readiness check c1 ("Organization with name, url, logo and
// sameAs on every sampled page") failed on 3 November 2026 for
// /questions/free-wedding-planning-checklist-pdf and
// /questions/printable-wedding-checklist-free with "Organization lacks logo,
// sameAs". data/seo/entity.json is the only place logo and sameAs are written
// (lib/site-home.ts already emits publisher as {"@id": siteOrganizationId(host)}
// on every app route), so the fix is a reference, never a second copy.
//
// Runs in .github/scripts/search_loop_commit.sh between the engine's write and
// the commit, so a page the engine publishes tomorrow is corrected before it is
// committed.
//
// The reference carries the brand's name as well as its @id (Search Readiness c6,
// 25 Nov 2026: /questions/complete-checklist-for-wedding-planning read "no named
// author or reviewer is visible"). A bare {"@id"} left the Article's author with no
// name, so nothing tied the visible byline "Published <date> · Dream Wedding
// Builder" to the author. The node stays untyped, so it is still a reference and
// never a second, thin Organization for c1 to read first.
import { readQuestionRetirements } from '../../lib/question-retirements.mjs';
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || '.';
const dir = path.join(root, 'public/questions');
const entity = JSON.parse(fs.readFileSync(path.join(root, 'data/seo/entity.json'), 'utf8'));
const brandId = entity?.brand?.['@id'];
const brandName = entity?.brand?.name;

if (!brandId || !brandName) {
  console.error('[normalize:question-entity] FAIL: data/seo/entity.json has no brand["@id"] and name to point the pages at');
  process.exit(1);
}
const isReference = v => v['@id'] === brandId && v.name === brandName && Object.keys(v).length === 2;
const pages = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort() : [];
if (pages.length === 0) {
  try {
    const inventory = readQuestionRetirements(root);
    console.log(`[normalize_question_entity] OK: ${inventory.count} retired questions resolve directly to ${inventory.targets.length} kept main-site destinations; publisher entity complete`);
  } catch (error) {
    console.error(`[normalize_question_entity] FAIL: ${error.message}`);
    process.exit(1);
  }
  process.exit(0);
}

// Every ld+json block except the header's entity graph, which carries data-entity.
const BLOCK = /<script type="application\/ld\+json"(?![^>]*\bdata-entity=)[^>]*>([\s\S]*?)<\/script>/g;
const ARTICLE = /Article|BlogPosting|NewsArticle|WebPage|FAQPage|QAPage|CollectionPage/;

/** Replace an inline Organization (or a bare @id) on author/publisher with a named reference to brandId. */
function pointAtBrand(node, changed) {
  for (const key of ['author', 'publisher']) {
    const v = node[key];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    // A Person byline is a real byline, not a stand-in for the Organization.
    if (/Person/.test(String(v['@type'] ?? ''))) continue;
    if (isReference(v)) continue; // already a named reference
    const bareBrandRef = v['@id'] === brandId && v['@type'] === undefined;
    if (!bareBrandRef && !/Organization|Corporation|NewsMediaOrganization/.test(String(v['@type'] ?? ''))) continue;
    node[key] = { '@id': brandId, name: brandName };
    changed.push(`${key}`);
  }
}

function walk(x, changed) {
  if (Array.isArray(x)) { for (const v of x) walk(v, changed); return; }
  if (!x || typeof x !== 'object') return;
  if (ARTICLE.test(String(x['@type'] ?? ''))) pointAtBrand(x, changed);
  for (const v of Object.values(x)) walk(v, changed);
}

let rewritten = 0;
let seen = 0;
const problems = [];

for (const file of pages) {
  const p = path.join(dir, file);
  const before = fs.readFileSync(p, 'utf8');
  const changed = [];
  let blocks = 0;
  let after = before.replace(BLOCK, (whole, json) => {
    blocks += 1;
    let data;
    try { data = JSON.parse(json); } catch {
      problems.push(`${file}: a JSON-LD block is not valid JSON`);
      return whole;
    }
    const mine = [];
    walk(data, mine);
    if (mine.length === 0) return whole;
    changed.push(...mine);
    return whole.replace(json, JSON.stringify(data));
  });
  // Ensure every question page carries an explicit linked author byline and /about link (Search Readiness c6).
  const aboutHref = 'https://weddingplannerfree.com/about';
  after = after.replace(
    /<p class="page-dates">Published (<time [^>]+>[^<]+<\/time>) · Dream Wedding Builder<\/p>/,
    `<p class="page-dates">By <a href="${aboutHref}" rel="author">${brandName}</a> · Publisher: ${brandName}, a Spry Labs company · Published $1</p>`
  );
  after = after.replace(
    /<nav aria-label="Primary"><a href="https:\/\/weddingplannerfree\.com\/questions">Planning questions<\/a><a href="https:\/\/weddingplannerfree\.com\/guides">Guides<\/a><a href="https:\/\/weddingplannerfree\.com\/shop">Shop<\/a><\/nav>/,
    `<nav aria-label="Primary"><a href="https://weddingplannerfree.com/questions">Planning questions</a><a href="https://weddingplannerfree.com/guides">Guides</a><a href="https://weddingplannerfree.com/shop">Shop</a><a href="${aboutHref}">About</a></nav>`
  );
  after = after.replace(
    /<footer class="site-footer"><p>Dream Wedding Builder, a Spry Labs company\./,
    `<footer class="site-footer"><p>By <a href="${aboutHref}" rel="author">${brandName}</a>, a Spry Labs company.`
  );
  if (blocks === 0) { problems.push(`${file}: no page JSON-LD block`); continue; }
  seen += 1;
  if (after !== before) { fs.writeFileSync(p, after); rewritten += 1; }
}

if (problems.length) {
  console.error(`[normalize:question-entity] FAIL: ${problems.length} page(s) could not be normalized:`);
  for (const x of problems.slice(0, 20)) console.error(`  - ${x}`);
  process.exit(1);
}

console.log(`[normalize:question-entity] OK: ${seen} page(s) read, ${rewritten} rewritten to point author/publisher at ${brandId}`);
