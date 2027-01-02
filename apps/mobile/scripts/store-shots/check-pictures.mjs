// NO STORE PICTURE MAY SHOW A PRICE, "FREE" OR "NO CHARGE" (Apple refuses it, and the app screen inside a
// picture counts). Reads every store picture with tesseract, as drawn and inverted (light text on dark).
// The only money allowed is the example couple's own vendor payments (examples.mjs) and their sums.
// A picture it cannot read is a failure, never a pass: its caption has to be found in what was read.
//   node scripts/store-shots/check-pictures.mjs              (the committed store pictures)
//   node scripts/store-shots/check-pictures.mjs <picture>... (any other picture)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { EXAMPLE_PAYMENTS } from './examples.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const board = JSON.parse(fs.readFileSync(here('./storyboard.json'), 'utf8'));
const store = here('../../store/');
const head = n => board.pictures.find(p => p.n === n).head;

const committed = () => [
  ...board.pictures.map(p => ({ file: path.join(store, 'app-store', `dream-wedding-${String(p.n).padStart(2, '0')}.png`), caption: p.head })),
  ...board.play.map((n, i) => ({ file: path.join(store, 'google-play', `phone-${i + 1}.png`), caption: head(n) })),
  { file: path.join(store, 'google-play', 'feature-graphic.png'), caption: board.banner.head },
];
const asked = process.argv.slice(2);
const pictures = asked.length ? asked.map(file => ({ file })) : committed();

const sums = EXAMPLE_PAYMENTS.reduce((all, p) => [...all, ...all.map(s => s + p.cents)], [0]);
const allowed = new Set(sums.map(c => (c / 100).toFixed(2)));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-check-'));
const ocr = file => execFileSync('tesseract', [file, 'stdout', '--psm', '3', '-l', 'eng'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const words = text => text.toLowerCase().match(/[a-z]{3,}/g) ?? [];

/** What is wrong with the words read from one picture. */
function problems(text, caption) {
  const found = [];
  if (/\bfree\b/i.test(text)) found.push('says "free"');
  if (/no\s+charge/i.test(text)) found.push('says "no charge"');
  if (/\b(price[ds]?|pricing|discount|per (month|year)|trial)\b/i.test(text)) found.push('uses price wording');
  // Any amount with cents, or a currency sign before a number.
  for (const m of text.matchAll(/(?:([$€£])\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?(?![\d:])/g)) {
    if (!m[1] && !m[3]) continue;
    const value = `${m[2].replaceAll(',', '')}${m[3] ?? '.00'}`;
    if (!allowed.has(value)) found.push(`shows a money amount that is not an example payment: ${m[0]}`);
  }
  const read = new Set(words(text));
  if (caption) {
    const want = words(caption);
    if (want.filter(w => read.has(w)).length < Math.ceil(want.length * 0.7)) found.push('could not be read: its own caption was not found');
  } else if (read.size < 5) found.push('could not be read: fewer than five words found');
  return found;
}

let bad = 0;
for (const { file, caption } of pictures) {
  const name = path.relative(process.cwd(), file);
  let found;
  try {
    // Three reads: grey alone loses a headline on the coral background, colour alone loses pale text.
    const colour = path.join(work, 'colour.png'), plain = path.join(work, 'plain.png'), inverted = path.join(work, 'inverted.png');
    await sharp(file).flatten({ background: '#fff' }).toFile(colour);
    const flat = await sharp(colour).grayscale().png().toBuffer();
    fs.writeFileSync(plain, flat);
    await sharp(flat).negate({ alpha: false }).toFile(inverted);
    found = problems([colour, plain, inverted].map(ocr).join('\n'), caption);
  } catch (error) {
    found = [`could not be read: ${error.code === 'ENOENT' ? `missing ${error.path}` : error.message.split('\n')[0]}`];
  }
  if (found.length) bad++;
  console.log(`${found.length ? 'FAIL' : 'ok  '} ${name}${found.length ? `: ${[...new Set(found)].join('; ')}` : ''}`);
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`${pictures.length - bad} of ${pictures.length} pictures pass`);
process.exit(bad || !pictures.length ? 1 : 0);
