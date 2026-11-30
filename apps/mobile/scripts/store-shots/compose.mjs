// THE STORE IMAGES 6-10 for the App Store (1320 x 2868) in the frame and caption style of shots 1-5 (made 20 and 27 Nov
// 2026 from the live set's own captions; ../../store/app-store/README.md), and the Google Play phone shots 6-8
// (1080 x 1920 screens as they are, like phone-1..5.png). Shots 1-5 of both sets are kept as they are.
// Caption: the blue rule at y=210, an Instrument Serif headline under it, and on paid screens the DM Mono plan label at
// y=598, as on shots 4 and 5. Brand: design-dream-wedding. Every image is RGB with no alpha.
//   node scripts/store-shots/compose.mjs <screens dir from capture.mjs>
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const dir = process.argv[2];
if (!dir) { console.error('usage: compose.mjs <screens dir>'); process.exit(2); }
const board = JSON.parse(fs.readFileSync(here('./storyboard.json'), 'utf8'));
const store = here('../../store/');
const font = (pkg, f) => 'data:font/ttf;base64,' + fs.readFileSync(here(`./node_modules/@expo-google-fonts/${pkg}/${f}`)).toString('base64');
const uri = (f) => { if (!fs.existsSync(f)) throw Error(`NO_SCREEN ${f}`); return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); };
const IVORY = 'rgb(250,247,242)', BORDER = 'rgb(214,212,207)', BLUE = 'rgb(39,71,217)', MIDNIGHT = '#1B1F3B';
const FRAME = { left: 69, top: 705, width: 1182, border: 3, radius: 50 };
const H = board.caption; // headline size and line height, matched to shots 1-5 (see storyboard.json)

const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
const made = [];
for (const s of board.appstore) {
  const m = await sharp(`${dir}/${s.screen}.png`).metadata();
  if (m.width !== 1176 || m.height !== 2160) throw Error(`SCREEN_SIZE ${s.screen}: ${m.width}x${m.height}, want 1176x2160`);
  await p.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:IS;src:url(${font('instrument-serif', '400Regular/InstrumentSerif_400Regular.ttf')})}
    @font-face{font-family:MO;src:url(${font('dm-mono', '500Medium/DMMono_500Medium.ttf')})}
    html,body{margin:0;width:1320px;height:2868px;overflow:hidden;background:${IVORY}}
    .rule{position:absolute;left:84px;top:210px;width:108px;height:12px;border-radius:6px;background:${BLUE}}
    h1{position:absolute;left:84px;top:${H.top}px;width:1160px;margin:0;font:400 ${H.size}px/${H.line}px IS;color:${MIDNIGHT};letter-spacing:${H.spacing}px}
    .frame{position:absolute;left:${FRAME.left}px;top:${FRAME.top}px;width:${FRAME.width}px;height:2400px;box-sizing:border-box;border:${FRAME.border}px solid ${BORDER};border-radius:${FRAME.radius}px;background:${IVORY};overflow:hidden;box-shadow:0 0 60px 10px rgba(60,50,30,.06)}
    .frame img{display:block;width:1176px;height:2160px}
    .tag{position:absolute;left:84px;top:598px;color:${BLUE};font:500 36px/1 MO;letter-spacing:2px;white-space:nowrap}
  </style></head><body><div class="rule"></div><h1>${s.head.split('\n').join('<br>')}</h1>
  <div class="frame"><img src="${uri(`${dir}/${s.screen}.png`)}"></div>${s.label ? `<div class="tag">${s.label}</div>` : ''}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => ({ h1: document.querySelector('h1').getBoundingClientRect(), tag: document.querySelector('.tag')?.getBoundingClientRect() }));
  if (r.h1.bottom > (s.label ? 580 : 680)) throw Error(`CAPTION_TOO_TALL ${s.n}: ends at ${Math.round(r.h1.bottom)}`);
  if (r.tag && r.tag.right > 1236) throw Error(`LABEL_TOO_WIDE ${s.n}`);
  const file = `${store}app-store/dream-wedding-${String(s.n).padStart(2, '0')}.png`;
  await sharp(await p.screenshot({ type: 'png' })).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  made.push(file.replace(store, ''));
}
for (const s of board.play) {
  const file = `${store}google-play/phone-${s.n}.png`, m = await sharp(`${dir}/${s.screen}.png`).metadata();
  if (m.width !== 1080 || m.height !== 1920) throw Error(`SCREEN_SIZE ${s.screen}: ${m.width}x${m.height}, want 1080x1920`);
  await sharp(`${dir}/${s.screen}.png`).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  made.push(file.replace(store, ''));
}
await b.close();
console.log(`OUTPUT ${made.length} images:\n${made.join('\n')}`);
