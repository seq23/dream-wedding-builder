// The store files tell the truth about the build (app-ready, 27 Nov 2026): the Play listing is the App
// Store description word for word, every field fits its store limit, every screen name and button the
// App Review notes quote is in the app's code, and every price the notes name is the app's own price.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buyLabel, compareLine, OFFER_DETAIL, OFFER_NAME, OFFER_TAG, PRODUCTS, type ProductId } from '../src/billing/offers';
// @ts-ignore plain JavaScript module
import { catalog as playCatalog } from '../scripts/store/play-products.mjs';
import { softMin } from '../../../tests/soft-limit';
import { TABS } from '../src/screens';

const root = join(import.meta.dirname, '..');
const store = (f: string) => readFileSync(join(root, 'store', f), 'utf8');
const between = (text: string, start: string, end: string) => {
  const from = text.indexOf(start), to = text.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from, `has its ${start} section`);
  return text.slice(from, to);
};
const apple = store('app-store-next-version.md');
const description = between(apple, '## Description', '## End of description').split('\n').slice(1).join('\n').trim();
const promo = between(apple, '## Promotional text', '## Description').split('\n').slice(1).join('\n').trim();
const play = JSON.parse(store('google-play.json')) as { listings: Record<string, { title: string; short: string; full: string }> };

const code = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? code(p) : /\.(tsx?|json)$/.test(f) ? [readFileSync(p, 'utf8')] : [];
});
const appText = [...code(join(root, 'app')), ...code(join(root, 'src'))].join('\n');

test('the Play listing is the App Store description word for word, inside every store limit', () => {
  const en = play.listings.en;
  assert.ok(en, 'an English Play listing');
  assert.equal(en.full, description);
  // 4,000 is the stores' limit (hard); the 1,000 floor is our own length, so it only warns (no-petty-tests).
  assert.ok(description.length > 0 && description.length <= 4000, `description ${description.length}`);
  softMin(description.length, 1000, 'store description');
  assert.ok(promo.length > 0 && promo.length <= 170, `promotional text ${promo.length}`);
  assert.ok(en.title.length > 0 && en.title.length <= 30, `title ${en.title.length}`);
  assert.ok(en.short.length > 0 && en.short.length <= 80, `short ${en.short.length}`);
  const heading = apple.match(/## Description \(≤ 4000\) — ([\d,]+) characters/);
  assert.equal(Number(heading?.[1].replace(',', '')), description.length, 'the character count in the heading is the real one');
});

test('every screen name and button the App Review notes quote is in the app', () => {
  const notes = store('review-notes.md').split('\n---\n')[1];
  assert.ok(notes, 'the notes block after the --- line');
  const quoted = [...notes.matchAll(/"([^"\n]{3,})"/g)].map(m => m[1]).filter(q => !q.includes('<'));
  assert.ok(quoted.length >= 20, `found ${quoted.length} quoted labels`);
  const missing = quoted.filter(q => !appText.includes(q.replace(/'/g, '’')) && !appText.includes(q));
  assert.deepEqual(missing, [], 'labels quoted in the notes but not in the app');
  // The one templated label: "Get Full wedding plan · <price> ›" is OFFER_NAME + the store price.
  assert.match(notes, /"Get Full wedding plan · <price> ›"/);
  assert.match(appText, /`Get \$\{name\} · \$\{price\} ›`/);
});

test('the prices the notes name are the app\'s own, product by product', () => {
  const head = store('review-notes.md').split('\n---\n')[0];
  const ids = [...head.matchAll(/`(dw_[a-z_]+)`/g)].map(m => m[1]);
  assert.deepEqual([...new Set(ids)].sort(), Object.keys(PRODUCTS).sort(), 'all five products are named');
  const line = head.match(/US prices (?:read the same\s+day|to set in the store \([^)]*\)): ([\s\S]+?), the same/)?.[1] ?? '';
  const prices = [...line.matchAll(/\$(\d+\.\d\d)/g)].map(m => Number(m[1]));
  assert.deepEqual(prices, [...new Set(ids)].map(id => PRODUCTS[id as keyof typeof PRODUCTS].priceUsd));
});

/** A PNG's width and height, from its IHDR header. */
const pngSize = (file: string) => {
  const b = readFileSync(file);
  assert.equal(b.subarray(1, 4).toString('latin1'), 'PNG', `${file} is a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

test('every file the "Before pasting" list names exists, next to the app or at the repo root', () => {
  const head = store('review-notes.md').split('\n---\n')[0];
  const named = [...head.matchAll(/`([\w./-]+(?:\.(?:md|json|png|ts|tsx)|\/))`/g)].map(m => m[1]);
  assert.ok(named.includes('store/app-store/iap-review/'), 'the IAP review screenshot step names its folder');
  assert.ok(named.length >= 5, `found ${named.length} file names`);
  const missing = named.filter(f => !existsSync(join(root, f)) && !existsSync(join(root, '..', '..', f)) && !existsSync(join(root, 'store', f))
    && !(f.endsWith('.png') && !f.includes('/') && existsSync(join(root, 'store', 'app-store', 'iap-review', f))));
  assert.deepEqual(missing, [], 'files the notes name that are not in the repo');
});

test('every in-app purchase has the buy screen\'s name, store-sized texts and a real review screenshot of its screen', () => {
  const doc = JSON.parse(store('in-app-products.json')) as { products: Record<string, { name: string; appStore: string; play: string; reviewShot: string }> };
  const paid = JSON.parse(store('paid-files.json')) as { storeText: Record<string, string[]> };
  assert.deepEqual(Object.keys(doc.products).sort(), Object.keys(PRODUCTS).sort(), 'all five products, no others');
  for (const [id, p] of Object.entries(doc.products)) {
    assert.equal(p.name, OFFER_NAME[id as ProductId], `${id}: the store name is the buy screen's name`);
    assert.ok(p.name.length <= 35, `${id}: App Store display name ${p.name.length} > 35`);
    assert.ok(p.appStore.length > 0 && p.appStore.length <= 55, `${id}: App Store description ${p.appStore.length}`);
    assert.ok(p.play.length > 0 && p.play.length <= 200, `${id}: Play description ${p.play.length}`);
    if (paid.storeText[id]) assert.equal(p.appStore, paid.storeText[id][0], `${id}: one App Store text, the one paid-files.json holds to the files`);
    assert.doesNotMatch(`${p.appStore} ${p.play}`, /\$\d|second phone|partner/i, `${id}: no price in the text and no feature this build lacks`);
    const shot = join(root, 'store', p.reviewShot);
    assert.ok(existsSync(shot), `${id}: review screenshot ${p.reviewShot}`);
    assert.deepEqual(pngSize(shot), { w: 1320, h: 2868 }, `${id}: a 6.9-inch iPhone screenshot`);
  }
  // Play gets exactly these titles and descriptions from ~/bin/play-products.
  for (const p of playCatalog.products as { id: string; title: string; description: string }[]) {
    assert.equal(p.title, doc.products[p.id].name, `${p.id}: Play title`);
    assert.equal(p.description, doc.products[p.id].play, `${p.id}: Play description`);
  }
  // The two Play lines that promised more than the product holds are gone.
  assert.doesNotMatch(JSON.stringify(doc), /budget line|its own checklist/);
  // The review shots are their own three screens (never a listing screenshot), every one is used, and the
  // notes tell the coordinator the same file for each product as this file does.
  const shots = Object.values(doc.products).map(p => p.reviewShot);
  assert.ok(shots.every(f => f.startsWith('app-store/iap-review/')), 'every review shot is in app-store/iap-review/');
  assert.deepEqual([...new Set(shots)].map(f => f.split('/').pop()).sort(), readdirSync(join(root, 'store', 'app-store', 'iap-review')).sort(), 'no unused file in iap-review/');
  const head = store('review-notes.md').split('\n---\n')[0];
  const told: Record<string, string> = {};
  for (const m of head.matchAll(/`(iap-[a-z-]+\.png)`\s+on\s+((?:`dw_[a-z_]+`(?:\s+and\s+)?)+)/g)) for (const id of m[2].match(/dw_[a-z_]+/g) ?? []) told[id] = m[1];
  assert.deepEqual(told, Object.fromEntries(Object.entries(doc.products).map(([id, p]) => [id, p.reviewShot.split('/').pop()])), 'the notes put each shot on the same products');
});

// The flows that take the review pictures wait for each offer card by its whole text. A new name or price
// left the old text in them, and the next picture run would have waited for a card that no longer exists.
test('the review-picture flows wait for each offer card as the buy screen writes it today', () => {
  const dir = join(root, '.maestro', 'iap');
  const filmed = 'review-recording.yaml';
  const priced = (f: string, key: string) => [...readFileSync(join(dir, f), 'utf8').matchAll(new RegExp(`(?:${key}): (".*\\\\\\$.*")$`, 'gm'))]
    .map(m => new RegExp(`^(?:${JSON.parse(m[1]) as string})$`));
  const waits = readdirSync(dir).filter(f => f !== filmed).flatMap(f => priced(f, 'visible|assertVisible'));
  const ids = Object.keys(PRODUCTS) as ProductId[];
  const card = (id: ProductId) => {
    const price = `$${PRODUCTS[id].priceUsd.toFixed(2)}`;
    return [OFFER_TAG[id], OFFER_NAME[id], OFFER_DETAIL[id], price, compareLine(id, { price, paid: false, preview: false })].filter(Boolean).join(', ');
  };
  assert.equal(waits.length, ids.length, 'one wait per product');
  for (const id of ids) assert.equal(waits.filter(w => w.test(card(id))).length, 1, `${id}: no flow waits for "${card(id)}"`);
  // The screen recording waits for the same Full plan card, then presses the button that opens the purchase.
  const plan: ProductId = 'dw_full_plan';
  assert.ok(priced(filmed, 'visible')[0]?.test(card(plan)), 'the recording waits for the Full plan card');
  const button = buyLabel(OFFER_NAME[plan], `$${PRODUCTS[plan].priceUsd.toFixed(2)}`);
  const pressed = priced(filmed, 'tapOn|element');
  assert.equal(pressed.length, 2, 'the buy button is scrolled to and tapped');
  assert.ok(pressed.every(p => p.test(button)), `the recording presses "${button}"`);
});

// An iPhone build says a tab as "Payments, tab, 3 of 4", or, in builds made while our own tab label
// dropped that ending, as "Payments" alone. A tap that names one form only misses the other.
test('every tab the review-picture flows tap is found with or without its position ending', () => {
  const dir = join(root, '.maestro', 'iap');
  const taps = readdirSync(dir).flatMap(f => [...readFileSync(join(dir, f), 'utf8').matchAll(/^\s*- tapOn: ("(?:\.\*)?(?:Plan|Traditions|Payments|☰ More)(?:\(|,|\.\*).*")$/gm)]
    .map(m => ({ f, tap: new RegExp(`^(?:${JSON.parse(m[1]) as string})$`) })));
  assert.equal(taps.length, 5, 'More in all four flows, and Payments in the recording');
  for (const { f, tap } of taps) {
    const i = TABS.findIndex(t => tap.test(t.label));
    assert.ok(i >= 0, `${f}: ${tap} misses the bare tab name`);
    assert.ok(tap.test(`${TABS[i].label}, tab, ${i + 1} of ${TABS.length}`), `${f}: ${tap} misses the name with its position`);
  }
});

// Run 53236640613: one tap on More was lost while the plan was still settling, and a button at the end of a
// page could not be centred before the scroll gave up at the tool's default 20 s.
test('the review-picture flows tap a tab again until its screen is up, and give a centred scroll a minute', () => {
  const dir = join(root, '.maestro', 'iap');
  let taps = 0, centred = 0;
  for (const f of readdirSync(dir)) {
    const text = readFileSync(join(dir, f), 'utf8');
    const all = [...text.matchAll(/tapOn: "(?:Plan|Traditions|Payments|☰ More)\(/g)].length;
    const retried = [...text.matchAll(/^- repeat:\n    times: 3\n    while:\n      notVisible: ".+"\n    commands:\n      - tapOn: "(?:Plan|Traditions|Payments|☰ More)\(/gm)].length;
    assert.equal(retried, all, `${f}: a tab tapped once only`);
    taps += all;
    for (const m of text.matchAll(/centerElement: true\n(?:\s+timeout: (\d+))?/g)) {
      centred++;
      assert.ok(Number(m[1] ?? 0) >= 60000, `${f}: a centred scroll with the default wait`);
    }
  }
  assert.ok(taps >= 5 && centred >= 5, `${taps} tab taps, ${centred} centred scrolls read`);
});

test('the store notes and the device gate call each purchase what the buy screen calls it', () => {
  const flat = (text: string) => text.replace(/\s+/g, ' ');
  const guide = between(flat(store('google-play.md')), 'the buy screen now says', 'Two descriptions');
  const declared = store('play-console-answers.md').split('\n').find(l => l.startsWith('| Allows purchases of digital goods')) ?? '';
  const gate = readFileSync(join(root, '..', '..', 'docs', 'device-gate.md'), 'utf8').split('\n').filter(l => /`paywall`|`owner-extras`/.test(l)).join(' ');
  for (const name of Object.values(OFFER_NAME)) {
    assert.ok(guide.includes(`"${name}"`), `google-play.md: ${name}`);
    assert.ok(declared.includes(name), `play-console-answers.md: ${name}`);
    assert.ok(gate.includes(`\`${name}\``), `device-gate.md: ${name}`);
  }
});

test('the App Store keywords fit, and none sells a human service the app is not', () => {
  const keywords = between(apple, '## Keywords (≤ 100)', '## Promotional text').split('\n').map(l => l.trim()).filter(l => /^[a-z ,-]+$/.test(l) && l.includes(','));
  assert.equal(keywords.length, 1, 'one keyword line');
  assert.ok(keywords[0].length <= 100, `keywords ${keywords[0].length}`);
  assert.doesNotMatch(keywords[0], /coordinator|planner service|hire/);
});

test('both stores declare the tradition pick the app sends to the AI model', () => {
  // The app sends it (the declared flow): if this goes, both labels can drop it together.
  assert.match(readFileSync(join(root, 'src', 'journey.ts'), 'utf8'), /tradition: a\.tradition/);
  const appleLabel = readFileSync(join(root, '..', '..', 'docs', 'app-privacy.md'), 'utf8');
  const declared = between(appleLabel, '## Declared', '## Not declared');
  assert.match(declared, /^\| Sensitive Info \| App Functionality, Other Purposes \|.*tradition/m, 'Apple: Sensitive Info carries the tradition pick');
  const playAnswers = store('play-console-answers.md');
  assert.match(playAnswers, /^\| Personal info → Religious beliefs, and Race and ethnicity \(the tradition/m, 'Play: the same choice');
  assert.doesNotMatch(playAnswers, /Apple has no such type/, 'the Play answers say where Apple carries it');
});

// Every screenshot slot each store takes is filled (her rule 29 Nov 2026: "fill it up to max"): the App Store's ten
// 6.9-inch iPhone shots (the app is iPhone only) and Google Play's eight phone shots, each RGB with no alpha channel.
const slotProblems = (dir: string, re: RegExp, size: { w: number; h: number }, max: number) => {
  const files = readdirSync(join(root, 'store', dir)).filter(f => re.test(f)).sort(), out: string[] = [];
  if (files.length !== max) out.push(`${dir}: ${files.length} of ${max}`);
  for (const f of files) {
    const b = readFileSync(join(root, 'store', dir, f)), got = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (got.w !== size.w || got.h !== size.h) out.push(`${f}: ${got.w}x${got.h}`);
    if (b[25] !== 2) out.push(`${f}: colour type ${b[25]}, not RGB`);
  }
  return out;
};
test('every App Store and Google Play screenshot slot is filled, at the store size, with no alpha', () => {
  assert.deepEqual(slotProblems('app-store', /^dream-wedding-\d\d\.png$/, { w: 1320, h: 2868 }, 10), []);
  assert.deepEqual(slotProblems('google-play', /^phone-\d+\.png$/, { w: 1080, h: 1920 }, 8), []);
});
test('the slot check fails on a short set and a wrong size (negative proof)', () => {
  assert.ok(slotProblems('google-play', /^phone-\d+\.png$/, { w: 1080, h: 1920 }, 9)[0] === 'google-play: 8 of 9');
  assert.ok(slotProblems('app-store', /^dream-wedding-01\.png$/, { w: 1080, h: 1920 }, 1).some(p => p.includes('1320x2868')));
});

// The App Store name, subtitle and keywords (11 Dec 2026): inside Apple's limits, no price word in the name or subtitle
// (App Review 2.3.7), and no keyword that repeats a name or subtitle word (Apple combines the three fields).
test('the App Store name, subtitle and keywords fit, carry no price word and never repeat each other', () => {
  const field = (h: string) => between(apple, `## ${h}`, '\n## ').split('\n').slice(1).map(l => l.trim()).filter(Boolean);
  const [name] = field('Name'), [subtitle] = field('Subtitle');
  const keywords = field('Keywords').at(-1) ?? '';
  assert.ok(name.length > 0 && name.length <= 30, `name ${name.length}`);
  assert.ok(subtitle.length > 0 && subtitle.length <= 30, `subtitle ${subtitle.length}`);
  assert.ok(keywords.length > 0 && keywords.length <= 100 && !/\s,|,\s/.test(keywords), `keywords ${keywords.length}`);
  assert.doesNotMatch(`${name} ${subtitle}`, /\bfree\b|\$\d/i);
  const titleWords = new Set(`${name} ${subtitle}`.toLowerCase().match(/[a-z]+/g));
  assert.deepEqual(keywords.split(',').flatMap(k => k.split(' ')).filter(w => titleWords.has(w)), []);
});

test('the picture job reads the same kit files the app downloads, and stops on one it cannot read', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dw-content-'));
  const asked = join(tmp, 'asked');
  // A stand-in for the private bucket: it writes one byte and notes the object asked for.
  writeFileSync(join(tmp, 'npx'), '#!/bin/sh\n[ -z "$FAKE_BUCKET_DOWN" ] || exit 1\nfor a in "$@"; do case "$a" in --file=*) printf x > "${a#--file=}";; dream-wedding-builder-products/*) echo "${a#*/}" >> "$FAKE_ASKED";; esac; done\n', { mode: 0o755 });
  const repo = join(root, '..', '..');
  const run = (out: string, env: Record<string, string>) => spawnSync(join(root, 'node_modules', '.bin', 'tsx'), [join(root, 'scripts', 'store-shots', 'fetch-content.mjs'), out],
    { cwd: repo, encoding: 'utf8', env: { ...process.env, PATH: `${tmp}:${process.env.PATH}`, FAKE_ASKED: asked, ...env } });

  const got = run(join(tmp, 'content'), {});
  assert.equal(got.status, 0, got.stderr);
  const keys = readFileSync(asked, 'utf8').trim().split('\n');
  const { archives } = JSON.parse(store('paid-files.json')) as { archives: Record<string, { key: string }> };
  for (const a of Object.values(archives)) assert.ok(keys.includes(a.key), `not read: ${a.key}`);
  const files = readdirSync(join(tmp, 'content'));
  assert.deepEqual(files.filter(f => !/^pack-.+\.json$/.test(f)).sort(), ['day-of-kit.zip', 'full-plan.json', 'printables.zip']);
  assert.equal(files.filter(f => /^pack-.+\.json$/.test(f)).length, 7);
  // The next step takes its packs from that folder, so a folder without one is named and no picture is made.
  const bare = spawnSync(process.execPath, [join(root, 'scripts', 'store-shots', 'capture.mjs'), tmp, tmp, join(tmp, 'screens')], { cwd: repo, encoding: 'utf8' });
  assert.equal(bare.status, 1, bare.stderr);
  assert.match(bare.stderr, /CONTENT_NOT_READ/);

  const down = run(join(tmp, 'down'), { FAKE_BUCKET_DOWN: '1' });
  assert.equal(down.status, 1);
  assert.match(down.stderr, /CONTENT_NOT_READ/);
});

// Run 53245035234: the recording waited for a "Close" button that iOS's share sheet does not have.
test('the screen recording drags the share sheet down and waits for no Close button', () => {
  const text = readFileSync(join(root, '.maestro', 'iap', 'review-recording.yaml'), 'utf8');
  const after = text.split('- tapOn: "Print or send ›"\n')[1] ?? '';
  const beforePayments = after.split('tapOn: "Payments(')[0] ?? '';
  assert.match(beforePayments, /^- swipe:\n    start: 50%, \d+%\n    end: 50%, 9\d%$/m, 'dragged down before Payments is tapped');
  assert.doesNotMatch(text, /"Close"/);
});

// Filmed 1 Jan 2027: a minute of iPhone home screen before the app, and one flow that met "The store is not
// answering right now" with nothing to press it again.
test('the recording is filmed from inside the walk, even after a missed still, and every flow retries the store', () => {
  const dir = join(root, '.maestro', 'iap');
  const flow = (f: string) => readFileSync(join(dir, f), 'utf8');
  const recording = flow('review-recording.yaml');
  assert.match(recording, /^- launchApp\n(#.*\n)*- startRecording: review-recording$/m, 'starts with the app');
  assert.match(recording, /- stopRecording\s*$/, 'stops at the end of the walk');
  const workflow = readFileSync(join(root, '..', '..', '.github', 'workflows', 'ios-iap-shots.yml'), 'utf8');
  const film = workflow.split('- name: Film the screen recording')[1]?.split('- uses:')[0] ?? '';
  assert.match(film, /if: \$\{\{ !cancelled\(\) \}\}/, 'a missed still does not cost the film');
  assert.doesNotMatch(film, /recordVideo/);
  assert.match(film, /find run .*-name 'review-recording\.mp4' -newer run\/\.film -exec cp \{\} shots\/review-recording\.mp4/);
  assert.match(film, /IAP_RECORDING_EMPTY/);
  assert.match(workflow, /defaults write com\.apple\.keyboard\.preferences DidShowContinuousPathIntroduction -bool true/, 'no keyboard tip on the film');
  for (const f of ['first-purchase.yaml', 'owner-extras.yaml', 'new-event.yaml', 'review-recording.yaml'])
    assert.match(flow(f), /visible: ".+"\n    timeout: 30000\n- runFlow: store-retry\.yaml\n- extendedWaitUntil:\n    visible: ".*\\\$/, `${f}: retries before waiting for the price`);
  assert.match(flow('store-retry.yaml'), /visible: "Try again"\n    commands:\n      - tapOn: "Try again"/);
});
