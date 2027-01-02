// THE STORE PICTURES: ten for the App Store (1320 x 2868), eight for Google Play (1080 x 1920) and the
// Google banner (1024 x 500), drawn from the app's own screens (capture.mjs) and storyboard.json: a
// caption, a paid label where the screen is paid, and the screen in a phone. Brand: design-dream-wedding.
// Every picture is RGB with no alpha.
//   node scripts/store-shots/compose.mjs <screens dir from capture.mjs> <content dir from fetch-content.mjs>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const [screens, content] = process.argv.slice(2);
if (!screens || !content) { console.error('usage: compose.mjs <screens dir> <content dir>'); process.exit(2); }
const board = JSON.parse(fs.readFileSync(here('./storyboard.json'), 'utf8'));
const store = here('../../store/');

const BG = { ivory: ['#FAF7F2', '#1B1F3B', '#2747D9', '#FFFFFF'], blue: ['#2747D9', '#FAF7F2', '#FAF7F2', '#1B1F3B'], coral: ['#F28C6B', '#1B1F3B', '#1B1F3B', '#FAF7F2'] };
const data = (file, type = 'image/png') => { if (!fs.existsSync(file)) throw Error(`NO_FILE ${file}`); return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`; };
const font = (pkg, file) => data(here(`../../node_modules/@expo-google-fonts/${pkg}/${file}`), 'font/ttf');
const FONTS = `@font-face{font-family:IS;src:url(${font('instrument-serif', '400Regular/InstrumentSerif_400Regular.ttf')})}
@font-face{font-family:IN;font-weight:600;src:url(${font('instrument-sans', '600SemiBold/InstrumentSans_600SemiBold.ttf')})}
@font-face{font-family:MO;src:url(${font('dm-mono', '500Medium/DMMono_500Medium.ttf')})}`;
const lines = text => text.split('\n').map(l => `<span>${l}</span>`).join('<br>');

// Pages of the printables she would open, from the sold files themselves (blank working tables).
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-kit-pages-'));
execFileSync('unzip', ['-o', '-q', path.join(content, 'printables.zip'), '-d', work]);
const pages = [];
for (const { file, page } of board.kitPages) {
  const pdf = fs.readdirSync(work, { recursive: true }).find(f => path.basename(f).startsWith(file) && f.endsWith('.pdf'));
  if (!pdf) throw Error(`NO_KIT_PDF ${file}`);
  const png = path.join(work, file);
  execFileSync('pdftoppm', ['-f', `${page}`, '-l', `${page}`, '-r', '200', '-png', '-singlefile', path.join(work, pdf), png]);
  const { width, height } = await sharp(`${png}.png`).metadata();
  const cut = await sharp(`${png}.png`).extract({ left: Math.round(width * 0.055), top: Math.round(height * 0.03), width: Math.round(width * 0.89), height: Math.round(height * 0.48) }).png().toBuffer();
  pages.push({ src: `data:image/png;base64,${cut.toString('base64')}`, ratio: height * 0.48 / (width * 0.89) });
}

const browser = await chromium.launch(process.env.DW_BROWSER_CHANNEL ? { channel: process.env.DW_BROWSER_CHANNEL } : {});
const tab = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });

// One headline size for the whole set: the largest that keeps every written line on one line.
await tab.setContent(`<!doctype html><meta charset="utf-8"><style>${FONTS} span{font:400 100px IS;letter-spacing:-1px;white-space:nowrap}</style>${board.pictures.map(p => lines(p.head)).join('<br>')}`);
await tab.evaluate(() => document.fonts.ready);
const widest = await tab.evaluate(() => Math.max(...[...document.querySelectorAll('span')].map(s => s.getBoundingClientRect().width)));
const HEAD = Math.min(176, Math.floor(100 * 1170 / widest));
if (HEAD < 120) throw Error(`CAPTION_TOO_LONG: the widest line only fits at ${HEAD}px`);

/**
 * A screen capture with the phone's status bar above it, its screen drawn `width` wide inside an even
 * bezel. `android` draws the plain Android frame (a small round camera hole): an iPhone's Dynamic Island
 * never goes in a Google picture.
 */
async function phone(name, width, android) {
  const file = path.join(screens, `${name}.png`);
  const meta = await sharp(file).metadata();
  const [r, g, b] = await sharp(file).extract({ left: 4, top: 4, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  const k = width / 1040, ink = (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#1B1F3B' : '#FFFFFF';
  const bar = 143 * k, bezel = 22 * k;
  const camera = android
    ? `left:${(1040 - 54) / 2 * k}px;top:${54 * k}px;width:${54 * k}px;height:${54 * k}px;border-radius:50%`
    : `left:${(1040 - 370) / 2 * k}px;top:${32 * k}px;width:${370 * k}px;height:${108 * k}px;border-radius:${60 * k}px`;
  return `<div class="phone" style="width:${width}px;padding:${bezel}px;border-radius:${(android ? 104 : 150) * k}px">
  <div class="screen" style="width:${width}px;border-radius:${(android ? 84 : 128) * k}px;background:rgb(${r},${g},${b})">
    <div style="height:${bar}px;position:relative;color:${ink};font:600 ${48 * k}px IN">
      <b style="position:absolute;left:${96 * k}px;top:${52 * k}px">11:00</b>
      <i style="position:absolute;${camera};background:#000"></i>
      <i style="position:absolute;right:${92 * k}px;top:${62 * k}px;width:${78 * k}px;height:${38 * k}px;border-radius:${10 * k}px;background:${ink}"></i>
    </div>
    <img src="${data(file)}" style="display:block;width:${width}px;height:${Math.round(meta.height * width / meta.width)}px">
  </div></div>`;
}

const SIZES = {
  apple: { w: 1320, h: 2868, k: 1, phone: 1040, top: 610 },
  play: { w: 1080, h: 1920, k: 1080 / 1320, phone: 800, top: 478, android: true },
};

/** The picture stops at `end`: what is above stays, fading out over its last `over` pixels. */
const fade = (size, body, end, over) => `<div style="position:absolute;left:0;top:0;width:${size.w}px;height:${end}px;overflow:hidden;-webkit-mask-image:linear-gradient(#000 calc(100% - ${over}px),transparent)">${body}</div>`;

async function draw(picture, size) {
  const [bg, ink, pill, pillInk] = BG[picture.bg];
  const k = size.k, center = (size.w - size.phone - 44 * size.phone / 1040) / 2;
  let body = `<div style="position:absolute;left:${center}px;top:${size.top}px">${await phone(picture.screen, size.phone, size.android)}</div>`;
  if (picture.layout === 'kits') {
    // The phone stops under the two "Open my" links (`cut`, in screen pixels) and the sheets are laid
    // out below it, so no app button is half covered. Each sheet keeps a paper margin.
    const s = size.phone / 1040, end = size.top + (22 + 143 + picture.cut) * s;
    const wide = size.android ? 640 : 960, pad = 40 * k, tall = (wide - 2 * pad) * pages[0].ratio + 2 * pad;
    const spot = size.android ? [[70, -2.5], [370, 2], [150, -1.5]] : [[90, -2.5], [270, 2], [130, -1.5]];
    const step = (size.h - 40 * k - tall - (end + 20)) / (pages.length - 1);
    body = fade(size, body, end, 70 * k) + pages.map((p, i) => `<img class="card" src="${p.src}" style="left:${spot[i][0]}px;top:${end + 20 + i * step}px;width:${wide - 2 * pad}px;padding:${pad}px;transform:rotate(${spot[i][1]}deg)">`).join('');
  }
  if (picture.layout === 'date') {
    // The phone ends behind the date card, so no half line of the screen shows under it.
    const field = path.join(screens, 'date-field.png'), meta = await sharp(field).metadata();
    const tall = meta.height * 1180 * k / meta.width, bottom = 160 * k;
    body = fade(size, body, size.h - bottom - tall / 2, tall / 2) +
      `<img class="card" src="${data(field)}" style="left:${(size.w - 1180 * k) / 2}px;bottom:${bottom}px;width:${1180 * k}px">`;
  }
  if (picture.layout === 'paper') {
    body = `<div class="paper" style="left:${90 * k}px;top:${size.top}px;width:${1140 * k}px;height:${size.h}px;border-radius:${40 * k}px;padding:${40 * k}px ${50 * k}px"><img src="${data(path.join(screens, `${picture.screen}.png`))}" style="width:100%;display:block"></div>`;
  }
  const label = picture.label ? board[picture.label] : '';
  const headTop = (picture.eyebrow ? 200 : 120) * k;
  await tab.setViewportSize({ width: size.w, height: size.h });
  await tab.setContent(`<!doctype html><meta charset="utf-8"><style>${FONTS}
  html,body{margin:0;width:${size.w}px;height:${size.h}px;overflow:hidden;background:${bg};position:relative}
  h1{position:absolute;left:0;width:100%;text-align:center;top:${headTop}px;margin:0;font:400 ${HEAD * k}px/1.04 IS;letter-spacing:${-k}px;color:${ink}}
  h1 span{white-space:nowrap}
  .eyebrow{position:absolute;left:0;width:100%;text-align:center;top:${104 * k}px;font:600 ${52 * k}px/1.2 IN;color:${ink}}
  .eyebrow span{white-space:nowrap}
  .label{position:absolute;left:0;width:100%;display:flex;justify-content:center;top:${headTop + HEAD * k * 2.08 + 34 * k}px}
  .label b{background:${pill};color:${pillInk};border-radius:${60 * k}px;padding:${18 * k}px ${40 * k}px;font:500 ${44 * k}px/1.2 MO;white-space:nowrap}
  .phone{background:#14151F;box-shadow:0 ${30 * k}px ${90 * k}px rgba(20,21,31,.34)}
  .screen{overflow:hidden}
  .card{position:absolute;display:block;background:#fff;border-radius:${28 * k}px;box-shadow:0 ${24 * k}px ${80 * k}px rgba(20,21,31,.38)}
  .paper{position:absolute;box-sizing:border-box;background:#fff;box-shadow:0 ${24 * k}px ${90 * k}px rgba(20,21,31,.22)}
  </style>${picture.eyebrow ? `<div class="eyebrow"><span>${board.eyebrow}</span></div>` : ''}<h1>${lines(picture.head)}</h1>${body}${label ? `<div class="label"><b>${label}</b></div>` : ''}`);
  await tab.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]));
  const wide = await tab.evaluate(w => [...document.querySelectorAll('h1 span, .label b, .eyebrow span')].filter(e => e.scrollWidth > w - 40 || e.getBoundingClientRect().width > w).map(e => e.textContent), size.w);
  if (wide.length) throw Error(`TEXT_TOO_WIDE picture ${picture.n}: ${wide.join(' | ')}`);
  const over = await tab.evaluate(() => { const l = document.querySelector('.label b'), s = document.querySelector('.phone, .paper'); return l ? l.getBoundingClientRect().bottom > s.getBoundingClientRect().top - 8 : false; });
  if (over) throw Error(`LABEL_UNDER_PHONE picture ${picture.n}`);
}

const save = async file => { await sharp(await tab.screenshot({ type: 'png' })).removeAlpha().png({ compressionLevel: 9 }).toFile(file); console.log(path.relative(store, file)); };
for (const picture of board.pictures) {
  await draw(picture, SIZES.apple);
  await save(path.join(store, 'app-store', `dream-wedding-${String(picture.n).padStart(2, '0')}.png`));
}
for (const [i, n] of board.play.entries()) {
  await draw(board.pictures.find(p => p.n === n), SIZES.play);
  await save(path.join(store, 'google-play', `phone-${i + 1}.png`));
}
const { banner } = board;
await tab.setViewportSize({ width: 1024, height: 500 });
await tab.setContent(`<!doctype html><meta charset="utf-8"><style>${FONTS}
html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:#FAF7F2;color:#1B1F3B;position:relative}
.brand{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:16px;font:400 38px/1 IS}
.brand small{display:block;font:500 18px/1.2 MO;letter-spacing:.14em;text-transform:uppercase;margin-top:6px}
h1{position:absolute;left:64px;top:160px;margin:0;font:400 92px/.98 IS;letter-spacing:-1px}
h1 span{white-space:nowrap}
.phone{background:#14151F;box-shadow:0 14px 44px rgba(20,21,31,.3)}.screen{overflow:hidden}
.blue{position:absolute;right:0;top:0;width:420px;height:500px;background:#2747D9}
</style><div class="brand"><svg width="56" height="56" viewBox="0 0 64 64"><path d="M24 8H44A8 8 0 0 1 52 16V56H24Z" fill="#F28C6B"/><path d="M12 18H32A8 8 0 0 1 40 26V64H12Z" fill="#2747D9"/></svg><div>Dream <em>Wedding</em><small>${banner.name}</small></div></div>
<h1>${lines(banner.head)}</h1><div class="blue"></div><div style="position:absolute;left:666px;top:44px">${await phone(banner.screen, 286, true)}</div>`);
await tab.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]));
const banned = await tab.evaluate(() => [...document.querySelectorAll('h1 span')].some(e => e.getBoundingClientRect().right > 590));
if (banned) throw Error('BANNER_HEAD_TOO_WIDE');
await save(path.join(store, 'google-play', 'feature-graphic.png'));
await browser.close();
fs.rmSync(work, { recursive: true, force: true });
console.log(`OUTPUT ${board.pictures.length + board.play.length + 1} pictures, headline ${HEAD}px`);
