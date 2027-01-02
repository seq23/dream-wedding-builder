#!/usr/bin/env node
// One chat-story video from one spec:
//   node scripts/brand_social/render_chat.mjs scripts/brand_social/chats/52.json --out <dir> --assets <dir> [--stills 0,3.5]
// Writes <out>/video.mp4, cover.jpg and post.json. It films the LIVE planner (reading only),
// (or shows real screenshots of the app, from --assets), draws the chat around it, synthesises the sound, and refuses to keep a video that breaks a
// rule in chat_checks.mjs. It posts and queues nothing.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { CARD, CREDITS, THREAD, creditsAt, forbiddenInClip, longestStill, stillLimit, timelineProblems } from './chat_checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONTS = path.join(HERE, '..', 'pinterest', 'fonts');
const PLANNER = 'https://weddingplannerfree.com/free-wedding-planner';
const FPS = 30;
const CROP = { x: 29, width: 282, view: 256 }; // css px of the planner that fill the 831 px card

const stop = (why) => { console.error(`STOP: ${why}`); process.exit(1); };
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };

/** Films every app step of the spec on the live planner. Returns {name: {file, css}} per shot. */
async function film(browser, spec, work) {
  const context = await browser.newContext({ viewport: { width: 340, height: 720 }, deviceScaleFactor: 4, locale: 'en-US' });
  // Reading only: nothing is sent to the site and no visit is counted.
  await context.route('**/*', (route) => {
    const q = route.request();
    const blocked = q.method() !== 'GET' || /cloudflareinsights|google-analytics|googletagmanager|\/beacon|\/api\/(?!health)/.test(q.url());
    return blocked ? route.abort() : route.continue();
  });
  const page = await context.newPage();
  const res = await page.goto(PLANNER, { waitUntil: 'networkidle', timeout: 45000 });
  if (!res || !res.ok()) stop(`the live planner answered ${res ? res.status() : 'nothing'}`);
  await page.getByTestId('journey-skip').click();
  const box = (sel) => page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
  });
  const id = (t) => `[data-testid="${t}"]`;
  const shots = {};
  const shoot = async (name, top, bottom) => {
    const clip = { x: CROP.x, y: Math.round(top), width: CROP.width, height: Math.round(bottom - top) };
    // The site's header sticks to the window, so a long shot would have it pasted across the list.
    const nodes = await page.evaluate(() => {
      for (const el of document.querySelectorAll('body *')) {
        const at = getComputedStyle(el).position;
        if (at === 'sticky') el.style.position = 'static';
        else if (at === 'fixed') el.style.visibility = 'hidden';
      }
      const out = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.textContent.trim();
        if (!text || n.parentElement.closest('script,style')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width && r.height) out.push({ text, top: r.top + window.scrollY, bottom: r.bottom + window.scrollY });
      }
      for (const el of document.querySelectorAll('input[type="email"]')) {
        const r = el.getBoundingClientRect();
        if (r.width) out.push({ text: 'email field', top: r.top + window.scrollY, bottom: r.bottom + window.scrollY });
      }
      return out;
    });
    const bad = forbiddenInClip(nodes, clip);
    if (bad.length) stop(`shot "${name}" would film: ${bad.join(' | ')}`);
    const file = path.join(work, `shot-${name}.png`);
    await page.screenshot({ path: file, clip, fullPage: true, animations: 'disabled' });
    shots[name] = { file, css: clip.height };
  };
  const view = async (name, top) => shoot(name, top, top + CROP.view);

  const date = page.locator('#wedding-date');
  const dateTop = (await box('#wedding-date')).top - 38;
  if (spec.app.some((s) => s.do === 'date')) await view('date-0', dateTop);
  await date.click({ position: { x: 20, y: 20 } });
  for (const s of spec.app.filter((a) => a.do === 'date' && a.keys)) {
    await date.focus();
    await page.keyboard.type(s.keys);
    await view(s.shot, dateTop);
  }
  await date.fill(spec.weddingDate);
  await page.getByTestId('dated-plan').waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  const planText = await page.getByTestId('dated-plan').innerText();
  const year = spec.weddingDate.slice(0, 4);
  if (!planText.includes(year)) stop(`the planner did not show a plan for ${spec.weddingDate}`);

  const wants = (what) => spec.app.some((s) => s.do === what);
  if (wants('result')) {
    const plan = await box(id('dated-plan'));
    const lock = await box(id('full-plan-locked'));
    const first = await box(id('dated-window-12-plus'));
    await shoot('result', plan.top - 8, lock.top - 6);
    shots.result.pan = Math.max(0, Math.min(first.top - 6 - (plan.top - 8), lock.top - 6 - (plan.top - 8) - CROP.view));
    const third = await box(`${id('dated-window-12-plus')} ${id('dated-task-text')} >> nth=2`);
    await shoot('window', first.top, Math.min(third.bottom + 5, lock.top - 6));
  }
  if (wants('tasks')) {
    const win = await box(id('dated-window-9-months'));
    await view('tasks', win.top);
    const add = page.getByTestId('dated-task-add-9-months');
    const addTop = (await box(id('dated-task-add-9-months'))).top - 10;
    await view('add', addTop);
    await add.click();
    const input = page.getByTestId('dated-task-input');
    await input.waitFor();
    let value = '';
    let n = 0;
    const typed = async () => { const name = `typed-${n++}`; await input.fill(value); await view(name, addTop); return name; };
    await view('form', addTop);
    for (const s of spec.app.filter((a) => a.do === 'type' || a.do === 'erase')) {
      s.frames = [];
      const count = s.do === 'type' ? s.text.length : s.count;
      for (let i = 0; i < count; i += 1) {
        value = s.do === 'type' ? value + s.text[i] : value.slice(0, -1);
        s.frames.push(await typed());
      }
    }
    await page.getByTestId('dated-task-save').click();
    const row = page.getByTestId('dated-task-text').filter({ hasText: value.trim() });
    await row.waitFor({ timeout: 10000 });
    const bottom = await row.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    const top = (await box(id('dated-window-9-months'))).top;
    await shoot('added', top, bottom + 10);
    shots.added.pan = Math.max(0, bottom + 10 - top - CROP.view);
  }
  // One named window of the free plan, with the couple's own ticks if the story has them.
  for (const s of spec.app.filter((a) => a.do === 'section')) {
    const section = id(`dated-window-${s.window}`);
    for (const i of s.tick || []) await page.locator(`${section} ${id('dated-task-toggle')}`).nth(i).click();
    const win = await box(section);
    const lock = page.locator(`${section} ${id('full-plan-locked')}`);
    const end = (await lock.count()) ? (await box(`${section} ${id('full-plan-locked')}`)).top - 6 : win.bottom;
    await shoot(s.shot, win.top, end);
    shots[s.shot].pan = Math.max(0, end - win.top - CROP.view);
  }
  await context.close();
  return shots;
}

/** Runs inside the browser: builds the 1080x1920 stage once, then render(t) draws any moment. */
function stage(spec, shots) {
  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (cls, parent, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; parent.appendChild(d); return d; };
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const COLORS = { Mom: '#b3547a', Him: '#1f6f86', Jade: '#2e6b4a', Sis: '#c26e3a' };
  const avatar = (who, cls = 'av') => `<span class="${cls}" style="background:${COLORS[who] || '#6a4fa0'}">${who[0]}</span>`;
  const ease = (p) => 1 - (1 - Math.max(0, Math.min(1, p))) ** 3;
  const root = $('#stage');
  const chat = el('chat', root);
  el('status furn', chat, `<b>${spec.clock}</b><span class="sig"><i></i><i></i><i></i><i></i><em></em></span>`);
  const hook = el('hook', chat, esc(spec.hook));
  const head = el('head', chat);
  const clipBox = el('thread', chat);
  const list = el('list', clipBox);
  const field = el('field furn', chat, '<span></span><i></i>');
  const keys = el('keys furn', chat);
  for (const [cls, row] of [['r1', 'qwertyuiop'], ['r2', 'asdfghjkl'], ['r3', '⇧zxcvbnm⌫'], ['r4', ['123', ' ', '↵']]]) {
    const line = el(`row ${cls}`, keys);
    for (const k of row) el(`key k${k === ' ' ? 'space' : k.length > 1 || '⇧⌫↵'.includes(k) ? 'wide' : k}`, line, k).dataset.k = k;
  }
  const banners = el('banners', chat);

  const app = el('app', root);
  const title = el('title', app);
  const card = el('card', app, '<div class="bar">weddingplannerfree.com</div><div class="body"><img></div>');
  const ring = el('ring', root);

  el('end', root, `<div class="big">Plan yours free</div><div class="pill">weddingplannerfree.com</div><hr><div class="or">Or get the app</div>
    <div class="store" style="top:940px"><b>Dream Wedding: Checklist</b><br>on the App Store</div>
    <div class="store" style="top:1085px"><b>Dream Wedding Planner &amp; Budget</b><br>on Google Play</div>
    <div class="official">Official Dream Wedding account</div>`);
  // The disclosure as one lockup that reads "Dramatized story", DRAMA loud (her ask on 52 and 53).
  const tag = el('label', root, '<b>DRAMA</b><span>tized story</span>');

  const screens = spec.beats.filter((b) => b.screen);
  const last = (arr, t) => arr.filter((b) => b.at <= t + 1e-6).pop();
  let built = '';
  let bannerKey = '';
  // The phone's share sheet: a plain one of our own, with no maker's logo or app icons.
  const sheet = el('sheet', app);
  sheet.style.display = 'none';
  const credits = el('credits', root);

  function bubble(b) {
    const row = document.createElement('div');
    row.className = `msg ${b.say === 'me' ? 'me' : 'them'}`;
    let inner = b.text ? `<p>${esc(b.text)}</p>` : '';
    if (b.photo) inner = `<img class="photo" src="${spec.assets[b.photo]}">${inner}`;
    if (b.shot) inner = `<img class="grab" src="${shots[b.shot].file}">${inner}`;
    // The file the app made, as it lands in a chat: its first page, its name, its kind.
    if (b.file) inner = `<div class="file"><div class="page"><img src="${spec.assets[b.file.preview]}"></div><div class="meta"><b>${esc(b.file.name)}</b><span>PDF Document</span></div></div>${inner}`;
    row.innerHTML = `${b.say === 'me' ? '' : avatar(b.thread)}<div class="bubble ${b.photo || b.shot || b.file ? 'media' : ''}">${inner}</div>`;
    return row;
  }

  function drawChat(t, screen) {
    const who = screen.who;
    head.innerHTML = `<span class="back">‹</span>${avatar(who, 'av big')}<b>${who}</b>`;
    hook.style.display = t < spec.hookUntil ? 'block' : 'none';
    const shown = spec.beats.filter((b) => b.say && b.thread === who && b.at <= t + 1e-6);
    const dots = spec.beats.find((b) => b.typing === who && t >= b.at && t < b.until);
    const key = `${who}:${shown.length}:${dots ? 1 : 0}`;
    if (key !== built) {
      built = key;
      list.innerHTML = '';
      for (const b of shown) list.appendChild(bubble(b));
      if (dots) el('msg them dots', list, `${avatar(who)}<div class="bubble"><span>${who} is typing</span><i></i><i></i><i></i></div>`);
    }
    if (dots) list.lastChild.querySelectorAll('i').forEach((d, i) => { d.style.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(2 * Math.PI * (t * 1.4 - i * 0.18))); });
    const newest = dots ? dots.at : shown.length ? shown[shown.length - 1].at : 0;
    const rise = newest > screen.at + 1e-6 && list.lastChild ? list.lastChild.offsetHeight * (1 - ease((t - newest) / 0.18)) : 0;
    list.style.transform = `translateY(${rise}px)`;

    const typing = spec.beats.find((b) => b.type && t >= b.at && t < b.until);
    let text = '';
    let pressed = '';
    if (typing) {
      const half = (typing.until - typing.at) / 2;
      const n = typing.type.length;
      const p = t - typing.at;
      const count = p < half ? Math.min(n, Math.ceil((p / half) * n * 1.6)) : Math.max(0, n - Math.floor(((p - half) / half) * n * 1.6));
      text = typing.type.slice(0, count);
      if (p < half * 0.7 && count) pressed = typing.type[count - 1];
      if (p >= half && count < n) pressed = '⌫';
    }
    field.querySelector('span').textContent = text;
    field.classList.toggle('live', Boolean(text));
    keys.querySelectorAll('.key').forEach((k) => k.classList.toggle('down', k.dataset.k === pressed));

    const live = spec.beats.filter((b) => b.banner && b.at <= t + 1e-6 && t < b.at + (b.for || 99) && b.at >= screen.at);
    const nowKey = live.map((b) => b.at).join(',');
    if (nowKey !== bannerKey) {
      bannerKey = nowKey;
      banners.innerHTML = live.map((b) => `<div class="banner">${avatar(b.banner)}<div><b>${b.banner}</b><p>${esc(b.text)}</p></div></div>`).join('');
    }
    [...banners.children].forEach((d, i) => { d.style.transform = `translateY(${-(1 - ease((t - live[i].at) / 0.25)) * 260}px)`; d.style.opacity = ease((t - live[i].at) / 0.15); });
  }

  function drawApp(t, screen) {
    const heads = screen.head;
    title.innerHTML = `<div>${esc(heads[0])}</div><div class="second">${esc(heads[1])}</div>`;
    const step = last(spec.app, t);
    const img = card.querySelector('img');
    card.querySelector('.bar').textContent = step.do === 'phone' ? 'Dream Wedding app' : 'weddingplannerfree.com';
    const send = spec.beats.find((b) => b.sheet && t >= b.at);
    sheet.style.display = send ? 'block' : 'none';
    if (send) {
      if (!sheet.innerHTML) {
        sheet.innerHTML = `<div class="panel"><div class="doc"><img src="${spec.assets[send.sheet.preview]}"><div><b>${esc(send.sheet.name)}</b><span>PDF Document</span></div></div>
          <hr><div class="to">${avatar(send.sheet.to, 'av face')}<p>${send.sheet.to}</p></div><div class="act" style="top:466px">Copy</div><div class="act" style="top:542px">Print</div></div>`;
      }
      const up = ease((t - send.at) / 0.3);
      sheet.classList.toggle('moving', t - send.at < 0.3);
      sheet.style.background = `rgba(27,31,59,${0.4 * up})`;
      sheet.firstElementChild.style.transform = `translateY(${(1 - up) * 1100}px)`;
    }
    if (step.do === 'phone') {
      // The app's own screen, cropped to [x, y, width] of the screenshot and never redrawn.
      if (img.getAttribute('src') !== spec.assets[step.shot]) img.src = spec.assets[step.shot];
      const [x, y, width] = step.crop;
      Object.assign(img.style, { width: 'auto', transformOrigin: '0 0', transform: `scale(${831 / width}) translate(${-x}px, ${-y}px)` });
      return;
    }
    let name = step.shot;
    if (step.frames) name = step.frames[Math.min(step.frames.length - 1, Math.floor(((t - step.at) / (step.until - step.at)) * step.frames.length))];
    if (step.do === 'result' || step.do === 'added') name = step.do;
    const shot = shots[name];
    if (img.getAttribute('src') !== shot.file) img.src = shot.file;
    const pan = step.pan ? (shot.pan || 0) * Math.max(0, Math.min(1, (t - step.pan[0]) / (step.pan[1] - step.pan[0]))) : 0;
    img.style.transform = `translateY(${-pan * (831 / spec.cropWidth)}px)`;
  }

  // Movie credits: one steady roll, placed by creditsAt so the pace check reads the same movement.
  function drawCredits(t, screen) {
    if (!credits.innerHTML) credits.innerHTML = screen.lines.map((line, i) => `<div class="line ${line.part ? 'part' : i ? '' : 'lead'}">${esc(line.part || line)}</div>`).join('');
    const length = (screens[screens.indexOf(screen) + 1]?.at ?? spec.seconds) - screen.at;
    window.creditsAt(screen.lines, t - screen.at, length, window.CREDITS).forEach((at, i) => {
      Object.assign(credits.children[i].style, { top: `${at.y}px`, opacity: at.o });
    });
  }

  window.render = async (t) => {
    const screen = last(screens, t);
    // Big with the hook for the first two seconds, settles for the chat, small over the planner and end card.
    tag.classList.toggle('small', screen.screen !== 'chat');
    tag.style.transform = screen.screen === 'chat' ? `scale(${1 - 0.28 * ease((t - 2) / 0.35)})` : 'none';
    chat.style.display = screen.screen === 'chat' ? 'block' : 'none';
    app.style.display = screen.screen === 'app' ? 'block' : 'none';
    $('.end').style.display = screen.screen === 'end' ? 'block' : 'none';
    credits.style.display = screen.screen === 'credits' ? 'block' : 'none';
    if (screen.screen === 'chat') drawChat(t, screen);
    if (screen.screen === 'app') drawApp(t, screen);
    if (screen.screen === 'credits') drawCredits(t, screen);
    if (screen.screen === 'end') {
      // After the credits the end card rolls up into place instead of cutting in.
      const rolls = screens[screens.indexOf(screen) - 1]?.screen === 'credits';
      const up = rolls ? ease((t - screen.at) / 0.35) : 1;
      Object.assign($('.end').style, { transform: `translateY(${(1 - up) * 160}px)`, opacity: up });
      $('.end').classList.toggle('moving', up < 1);
    }
    const tap = spec.beats.find((b) => b.tap && t >= b.at && t < b.at + 0.45);
    ring.style.display = tap ? 'block' : 'none';
    if (tap) {
      const p = (t - tap.at) / 0.45;
      Object.assign(ring.style, { left: `${tap.tap[0] - 60}px`, top: `${tap.tap[1] - 60}px`, transform: `scale(${0.4 + 0.8 * ease(p)})`, opacity: 1 - p * 0.8 });
    }
    await Promise.all([...document.images].filter((i) => i.getAttribute("src")).map((i) => i.decode().catch(() => { throw new Error(`picture did not load: ${i.src.slice(-40)}`); })));
  };

  // Words a viewer must read stay inside x 60..920, y 220..1440 (clear of the buttons, top bar and
  // caption on TikTok, Reels and Threads), and the newest message is never cut off by the header. "furn" is decoration.
  window.problems = () => {
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const parent = n.parentElement;
      if (!n.textContent.trim() || parent.closest('.furn, .moving') || !parent.checkVisibility({ opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      const inThread = parent.closest('.thread');
      if (inThread && r.bottom <= 514) continue;
      if (parent.closest('.banner') && r.top < 514) continue;
      if (r.width && (r.left < 60 || r.right > 920 || r.top < 220 || r.bottom > 1440)) out.push(`"${n.textContent.trim().slice(0, 30)}" at ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`);
    }
    const newest = chat.style.display !== 'none' && list.lastElementChild;
    if (newest && !newest.style.transform && newest.getBoundingClientRect().top < 512 && !list.style.transform.match(/[1-9]/)) out.push('the newest message is cut off by the header');
    const label = root.querySelector('.label');
    const box = label.getBoundingClientRect();
    const parts = [...label.children];
    const onTop = parts.every((part) => {
      const r = part.getBoundingClientRect();
      return part.checkVisibility({ opacityProperty: true }) && r.width && label.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    if (!onTop || label.textContent.toLowerCase() !== 'dramatized story') out.push('the "Dramatized story" label is not on screen in full');
    // It never covers anything the viewer reads or looks at.
    const thread = clipBox.getBoundingClientRect();
    for (const other of root.querySelectorAll('.hook, .head, .banner, .bubble, .title, .card, .big, .panel, .line')) {
      if (!other.checkVisibility({ opacityProperty: true })) continue;
      const r = other.getBoundingClientRect();
      const top = other.closest('.thread') ? Math.max(r.top, thread.top) : r.top;
      if (r.left < box.right && r.right > box.left && top < box.bottom && r.bottom > box.top) out.push(`the label covers the ${other.className.split(' ')[0]}`);
    }
    if (hook.checkVisibility() && hook.getBoundingClientRect().bottom > head.getBoundingClientRect().top) out.push('the hook line runs into the chat name');
    return out;
  };
}

const CSS = `
@font-face{font-family:DWSerif;src:url(FONTS/InstrumentSerif-Regular.ttf)}
@font-face{font-family:DWSerif;font-style:italic;src:url(FONTS/InstrumentSerif-Italic.ttf)}
@font-face{font-family:Sans;src:url(FONTS/InstrumentSans.ttf);font-weight:400 700}
@font-face{font-family:Mono;src:url(FONTS/DMMono-Medium.ttf)}
*{margin:0;padding:0;box-sizing:border-box}
body,#stage{width:1080px;height:1920px;overflow:hidden;position:relative;font-family:Sans;color:#1B1F3B}
.chat,.app,.end{position:absolute;inset:0}
.chat{background:#ebe6dd}
.chat:before{content:"";position:absolute;left:0;top:0;width:1080px;height:512px;background:#1B1F3B;z-index:2}
.status{position:absolute;left:75px;right:40px;top:36px;z-index:3;display:flex;justify-content:space-between;align-items:center;color:#fff;font-size:40px}
.sig{display:flex;align-items:flex-end;gap:5px}.sig i{width:9px;background:#fff;border-radius:2px}
.sig i:nth-child(1){height:12px}.sig i:nth-child(2){height:18px}.sig i:nth-child(3){height:25px}.sig i:nth-child(4){height:32px}
.sig em{width:62px;height:30px;background:#fff;border-radius:8px;margin-left:16px}
.label{position:absolute;left:60px;top:224px;z-index:9;display:flex;align-items:baseline;white-space:nowrap;transform-origin:left top;line-height:1;padding:6px 30px 8px;border-radius:30px;background:#FAF7F2;color:#1B1F3B;border:3px solid #2747D9}
.label b{font:700 102px/1 Sans;color:#2747D9;-webkit-text-stroke:2px #2747D9}
.label span{font:600 50px/1 Sans}
.label.small{padding:8px 20px 10px;border-radius:22px}
.label.small b{font-size:50px;-webkit-text-stroke:1px #2747D9}.label.small span{font-size:34px}
.hook{position:absolute;left:60px;width:860px;top:350px;z-index:3;font:68px/1.1 DWSerif;color:#FAF7F2}
.head{position:absolute;left:60px;top:426px;height:76px;z-index:3;display:flex;align-items:center;gap:20px;color:#fff;font-size:46px}
.back{font-size:70px;line-height:60px}
.av{display:inline-flex;align-items:center;justify-content:center;flex:none;width:66px;height:66px;border-radius:50%;color:#fff;font-weight:700;font-size:32px}
.av.big{width:74px;height:74px;font-size:36px}
.thread{position:absolute;left:0;top:${THREAD.top}px;width:1080px;height:${THREAD.height}px;overflow:hidden}
.list{position:absolute;left:0;bottom:0;width:1080px;display:flex;flex-direction:column;gap:18px;padding-bottom:8px}
.msg{display:flex;align-items:flex-end;gap:18px;padding:0 180px 0 56px}
.msg.me{justify-content:flex-end;padding:0 180px 0 120px}
.bubble{background:#fff;border-radius:42px;border-bottom-left-radius:10px;padding:24px 34px;font-size:60px;font-weight:600;line-height:1.18;max-width:740px;box-shadow:0 3px 8px rgba(27,31,59,.12)}
.me .bubble{background:#2747D9;color:#fff;border-radius:42px;border-bottom-right-radius:10px}
.bubble.media{padding:${CARD.bubblePad}px}.bubble.media p{padding:12px 24px 10px}
.photo{display:block;width:600px;border-radius:34px}
.grab{display:block;max-width:${CARD.maxWidth}px;max-height:${CARD.maxHeight}px;border-radius:30px;background:#fff}
.dots .bubble{display:flex;align-items:center;gap:14px;font-size:34px;color:#6b6f85;padding:24px 30px}
.dots i{width:22px;height:22px;border-radius:50%;background:#8a8ea3}
.field{position:absolute;left:49px;top:1290px;width:982px;height:100px;background:#fff;border-radius:50px;display:flex;align-items:center;padding:0 40px;font-size:52px}
.field i{position:absolute;right:14px;top:10px;width:80px;height:80px;border-radius:50%;background:#c3cdf4}
.field.live i{background:#2747D9}
.keys{position:absolute;left:0;top:1409px;width:1080px;height:511px;background:#d6d2ca;padding-top:19px}
.row{display:flex;justify-content:center;gap:11px;margin-bottom:18px}
.key{width:96px;height:104px;border-radius:14px;background:#f7f5f1;display:flex;align-items:center;justify-content:center;font-size:46px;box-shadow:0 3px 0 rgba(0,0,0,.18)}
.key.kwide{width:138px;background:#bdb9b1}.r4 .key.kwide{width:200px}.key.kspace{width:628px}
.key.down{background:#9aa9ec}
.banners{position:absolute;left:60px;top:524px;width:860px;z-index:1;display:flex;flex-direction:column;gap:18px}
.banner{background:#fff;border-radius:36px;padding:26px 30px;display:flex;gap:24px;align-items:flex-start;box-shadow:0 14px 40px rgba(27,31,59,.35)}
.banner b{font-size:40px;display:block}.banner p{font-size:50px;line-height:1.2;font-weight:500}
.banners:empty{display:none}
.banners{z-index:4}
.app,.end{background:#FAF7F2}
.title{position:absolute;left:60px;width:814px;top:300px;text-align:center;font:104px/1.05 DWSerif}
.title .second{font-style:italic;color:#2747D9}
.card{position:absolute;left:49px;top:590px;width:837px;height:840px;border-radius:30px;overflow:hidden;background:#fff;border:3px solid #1B1F3B;box-shadow:0 18px 50px rgba(27,31,59,.18)}
.card .bar{position:relative;z-index:1;height:84px;background:#1B1F3B;color:#fff;font-weight:700;font-size:36px;display:flex;align-items:center;justify-content:center}
.card .body{position:relative;height:756px;overflow:hidden}.card img{display:block;width:831px}
.end div{position:absolute;left:49px;width:837px;text-align:center}
.file{width:640px;border-radius:32px;overflow:hidden;background:#fff;color:#1B1F3B}
.file .page{height:340px;overflow:hidden;background:#fff;border-bottom:3px solid #dedad2}.file .page img{display:block;width:640px}
.file .meta{padding:18px 26px 20px;line-height:1.25}.file .meta b{display:block;font-size:38px}.file .meta span{font-size:34px;color:#6b6f85;font-weight:500}
.sheet{position:absolute;inset:0;z-index:5}
.panel{position:absolute;left:0;top:830px;width:1080px;height:1090px;background:#fff;border-radius:48px 48px 0 0;box-shadow:0 -12px 40px rgba(27,31,59,.25)}
.doc{position:absolute;left:80px;top:44px;width:840px;display:flex;gap:34px;align-items:center}
.doc img{width:120px;height:155px;object-fit:cover;object-position:top;border:3px solid #dedad2;border-radius:12px;flex:none}
.doc b{display:block;font-size:44px;line-height:1.2}.doc span{font-size:36px;color:#6b6f85}
.panel hr{position:absolute;left:80px;width:840px;top:236px;border:0;border-top:3px solid #dedad2}
.to{position:absolute;left:80px;top:268px;width:150px;text-align:center;font-size:40px;font-weight:600}
.av.face{width:140px;height:140px;font-size:66px}
.panel .act{position:absolute;left:80px;width:840px;height:68px;padding:0 30px;line-height:68px;border-radius:18px;background:#f1efe9;font-size:44px}
.credits{position:absolute;inset:0;background:#FAF7F2}
.line{position:absolute;left:49px;width:837px;text-align:center;font:96px/1.1 DWSerif;white-space:nowrap}
.line.lead{font-style:italic;color:#2747D9}
.line.part{font:500 48px/106px Mono;letter-spacing:10px;text-transform:uppercase;color:#2747D9}
.big{top:350px;font:124px/1.1 DWSerif;white-space:nowrap}
.pill{top:540px;height:150px;line-height:150px;border-radius:40px;background:#2747D9;color:#fff;font-size:66px;font-weight:700}
.end hr{position:absolute;left:49px;width:837px;top:778px;border:0;border-top:3px solid #c9c5bd}
.or{top:820px;font:italic 84px/1.1 DWSerif;color:#2747D9}
.store{font-size:46px;line-height:1.35;color:#4a4e66}.store b{color:#1B1F3B;font-size:48px}
.official{top:1270px;font:36px/1.2 Mono}
.ring{position:absolute;width:120px;height:120px;border-radius:50%;border:10px solid #2747D9;background:rgba(39,71,217,.2);z-index:8;display:none}
`;

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) stop(`${cmd} failed: ${(r.stderr || r.error?.message || '').slice(-600)}`);
  return r.stderr;
};

function sound(spec, work) {
  const events = [];
  const add = (t, k, more = {}) => events.push({ t, k, ...more });
  const screens = spec.beats.filter((b) => b.screen);
  screens.forEach((s, i) => {
    const to = screens[i + 1] ? screens[i + 1].at : spec.seconds;
    if (s.screen === 'end') add(s.at, 'end');
    else add(s.at, 'bed', { mood: s.screen, to });
  });
  for (const b of spec.beats) {
    if (b.say === 'me' && b.at > 0) add(b.at, 'send');
    if (b.say === 'them') add(b.at || 0.05, 'msg');
    if (b.banner) add(b.at, 'banner');
    if (b.type) add(b.at, 'typing', { to: b.until });
    if (b.tap) add(b.at, 'tap');
  }
  for (const s of spec.app) {
    if (s.do === 'date' && s.keys) [...s.keys].forEach((_, i) => add(s.at + i * 0.09, 'key'));
    if (s.frames) s.frames.forEach((_, i) => add(s.at + (i * (s.until - s.at)) / s.frames.length, 'key'));
  }
  const file = path.join(work, 'events.json');
  fs.writeFileSync(file, JSON.stringify({ seconds: spec.seconds, seed: spec.seed, events }));
  const raw = path.join(work, 'raw.wav');
  const out = path.join(work, 'sound.wav');
  run('python3', [path.join(HERE, 'chat_sound.py'), file, raw]);
  const target = 'loudnorm=I=-14:TP=-1.5:LRA=11';
  const measured = JSON.parse(run('ffmpeg', ['-hide_banner', '-i', raw, '-af', `${target}:print_format=json`, '-f', 'null', '-']).match(/\{[^{}]*"input_i"[^{}]*\}/)[0]);
  run('ffmpeg', ['-y', '-i', raw, '-af', `${target}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`, '-ar', '48000', '-ac', '2', out]);
  return out;
}

/** What is pasted under the video, and the settings that go with it. */
const captionText = (p) => [`${p.number} - ${p.title}`, '', 'Caption:', p.caption, '', 'Pinned comment:', p.pinnedComment, '',
  `On screen label: ${p.label}`, `AI-generated: ${p.isAiGenerated ? 'yes' : 'no'}`, `Promotes our own brand: ${p.isBrandOrganic ? 'yes' : 'no'}`,
  `Sound: ${p.sound}`, ''].join('\n');

/** What a finished render leaves in <out>. video.mp4 comes last, so it is never there without the rest. */
export const OUTPUTS = ['cover.jpg', 'caption.txt', 'post.json', 'contact-sheet.jpg', 'video.mp4'];

/** A render that stops must not leave an earlier run's files looking like its own. */
export function clearOutputs(out) {
  for (const dir of [out, path.join(out, 'work')]) for (const name of OUTPUTS) fs.rmSync(path.join(dir, name), { force: true });
}

/** Makes every output in work/ (video.mp4 and cover.png are already there) and moves them into <out> only when all of them exist. */
export function finish(spec, work, out, exec = run) {
  exec('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(work, 'cover.png'), '-q:v', '2', path.join(work, 'cover.jpg')]);
  const post = { number: spec.id, title: spec.title, ...spec.post };
  fs.writeFileSync(path.join(work, 'post.json'), `${JSON.stringify(post, null, 2)}\n`);
  fs.writeFileSync(path.join(work, 'caption.txt'), captionText(post));
  exec('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(work, 'video.mp4'), '-vf', `fps=1/2,scale=270:480,tile=6x${Math.ceil(spec.seconds / 12)}:color=white`, '-frames:v', '1', '-q:v', '3', path.join(work, 'contact-sheet.jpg')]);
  for (const name of OUTPUTS) fs.renameSync(path.join(work, name), path.join(out, name));
}

async function main() {
  const specFile = process.argv[2];
  const out = arg('--out');
  const assets = arg('--assets');
  if (!specFile || !out || !assets) stop('usage: render_chat.mjs <spec.json> --out <dir> --assets <dir> [--stills 0,3.5]');
  if (!arg('--stills')) clearOutputs(out);
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
  const problems = timelineProblems(spec);
  if (problems.length) stop(problems.join('; '));
  const started = Date.now();
  const work = path.resolve(out, 'work');
  fs.mkdirSync(work, { recursive: true });
  spec.assets = {};
  spec.cropWidth = CROP.width;
  const pictures = [
    ...spec.beats.flatMap((b) => [b.photo, b.sheet?.preview, b.file?.preview]),
    ...spec.app.filter((a) => a.do === 'phone').map((a) => a.shot),
  ];
  for (const name of pictures.filter(Boolean)) {
    const file = path.resolve(assets, name);
    if (!fs.existsSync(file)) stop(`asset missing: ${file}`);
    spec.assets[name] = pathToFileURL(file).href;
  }
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    // A spec that only shows the app's screens never opens the web planner.
    const shots = spec.app.every((a) => a.do === 'phone') ? {} : await film(browser, spec, work);
    const filmed = Date.now();
    for (const s of Object.values(shots)) s.file = pathToFileURL(s.file).href;
    const html = path.join(work, 'stage.html');
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${CSS.replaceAll('FONTS', pathToFileURL(FONTS).href)}</style><body><div id="stage"></div></body>`);
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(html).href);
    await page.evaluate(`window.CREDITS=${JSON.stringify(CREDITS)};window.creditsAt=${creditsAt.toString()}`);
    await page.evaluate(`(${stage.toString()})(${JSON.stringify(spec)}, ${JSON.stringify(shots)})`);
    // A brand face that does not load must stop the render, never fall back to the browser's own.
    const unloaded = await page.evaluate(async () => {
      const wanted = ['40px DWSerif', 'italic 40px DWSerif', '40px Sans', '700 40px Sans', '40px Mono'];
      const faces = await Promise.all(wanted.map((f) => document.fonts.load(f)));
      await document.fonts.ready;
      return wanted.filter((_, i) => !faces[i].length);
    });
    if (unloaded.length) stop(`font did not load: ${unloaded.join(', ')}`);
    const draw = async (t) => { await page.evaluate((x) => window.render(x), t); return page.screenshot({ type: 'png' }); };

    const stills = arg('--stills');
    if (stills) {
      for (const t of stills.split(',').map(Number)) {
        fs.writeFileSync(path.join(work, `still-${t}.png`), await draw(t));
        console.log(t, JSON.stringify(await page.evaluate(() => window.problems())));
      }
      if (errors.length) stop(errors.join('; '));
      return;
    }

    const wav = sound(spec, work);
    const tmp = path.join(work, 'video.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', wav,
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-aac_pns', '0', '-shortest', '-movflags', '+faststart', tmp], { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = new Promise((resolve) => ff.on('close', resolve));
    const changed = [];
    const bad = new Set();
    let previous = null;
    for (let f = 0; f < Math.round(spec.seconds * FPS); f += 1) {
      const png = await draw(f / FPS);
      changed.push(!previous || !png.equals(previous));
      previous = png;
      if (f % 5 === 0) for (const p of await page.evaluate(() => window.problems())) bad.add(`${(f / FPS).toFixed(2)}s ${p}`);
      if (f === 0) fs.writeFileSync(path.join(work, 'cover.png'), png);
      if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    if ((await done) !== 0) stop('ffmpeg did not finish the video');
    if (errors.length) stop(errors.join('; '));
    if (bad.size) stop([...bad].slice(0, 8).join('; '));
    const still = longestStill(changed, FPS);
    if (still > stillLimit(spec)) stop(`the picture stands still for ${still.toFixed(2)}s, more than the ${stillLimit(spec).toFixed(2)}s the slowest read needs`);

    finish(spec, work, out);
    console.log(JSON.stringify({ video: path.join(out, 'video.mp4'), seconds: spec.seconds, longestStill: Number(still.toFixed(2)), filmSeconds: Math.round((filmed - started) / 1000), renderSeconds: Math.round((Date.now() - filmed) / 1000) }));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => stop(e.message));
}
