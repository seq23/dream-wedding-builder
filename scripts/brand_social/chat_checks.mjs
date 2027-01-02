// The pass lines a chat-story video must meet, checked on the spec and on what was filmed.
// Pure functions, so tests/unit/chat-video.test.ts can break each one.

/** Seconds a first-time viewer needs to read new words once at an easy pace (her ruling on 52 and 53). */
export function readSeconds(text) {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return 1 + 0.35 * words;
}

const PLANNER_HOLD = 2.5; // a planner view sits still this long before it moves or leaves
const END_HOLD = 3; // the end card
const QUICK_GAP = 0.5; // two lines of a burst still land one after the other
/** App steps that show a finished planner view to be read; the others are the viewer watching typing and taps. */
const READING_STEPS = ['result', 'added', 'section', 'phone'];
const secs = (n) => `${n.toFixed(2)}s`;

/**
 * Every wait the pace rule asks of a spec, as {from, to, needs, what}: something new to read lands
 * at `from`, and `to` is when the next thing lands, it is taken down, or the video ends.
 */
export function holds(spec) {
  const beats = spec.beats || [];
  const moments = new Map();
  const add = (at, text, min = 0, quick = false) => {
    const m = moments.get(at) || { at, words: [], min: 0, quick: false };
    if (text) m.words.push(text);
    m.min = Math.max(m.min, min);
    m.quick = m.quick || quick;
    moments.set(at, m);
  };
  if (spec.hook) add(0, spec.hook);
  for (const b of beats) {
    if (b.say) add(b.at, b.text, b.shot ? PLANNER_HOLD : 0, Boolean(b.quick));
    else if (b.banner) add(b.at, b.text);
    else if (b.type) add(b.at, b.type);
    else if (b.sheet) add(b.at, '', PLANNER_HOLD);
    else if (b.screen === 'app') add(b.at, (b.head || []).join(' '), PLANNER_HOLD);
  }
  const screens = beats.filter((b) => b.screen).map((b) => b.at);
  const edges = [...new Set([...moments.keys(), ...screens])].sort((a, b) => a - b);
  const after = (t) => edges.find((e) => e > t + 1e-9) ?? spec.seconds;
  const list = [...moments.values()].sort((a, b) => a.at - b.at);
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i];
    const label = m.words.join(' / ') || 'picture';
    const own = Math.max(m.min, readSeconds(m.words.join(' ')));
    if (!m.quick) out.push({ from: m.at, to: after(m.at), needs: own, what: label });
    else {
      // A burst: the lines may land close together, but all of them must be readable before what follows.
      const run = [m];
      while (run[run.length - 1].quick && list[i + 1]) run.push(list[(i += 1)]);
      for (let k = 1; k < run.length; k += 1) out.push({ from: run[k - 1].at, to: run[k].at, needs: QUICK_GAP, what: run[k - 1].words.join(' ') });
      const all = run.flatMap((r) => r.words).join(' ');
      const last = run[run.length - 1];
      out.push({ from: m.at, to: after(last.at), needs: readSeconds(all), what: all });
      out.push({ from: last.at, to: after(last.at), needs: Math.max(last.min, readSeconds(last.words.join(' '))), what: last.words.join(' ') });
    }
  }
  for (const b of beats.filter((x) => x.banner && x.for)) {
    out.push({ from: b.at, to: b.at + b.for, needs: readSeconds(b.text), what: b.text, banner: true });
  }
  const app = [...(spec.app || [])].sort((a, b) => a.at - b.at);
  const nextScreen = (t) => screens.find((s) => s > t + 1e-9) ?? spec.seconds;
  const sheetAfter = (t) => beats.find((b) => b.sheet && b.at > t + 1e-9)?.at ?? spec.seconds;
  for (let i = 0; i < app.length; i += 1) {
    const first = app[i];
    if (!READING_STEPS.includes(first.do)) continue;
    // Steps that show the same picture are one view; its scroll is the only time it moves.
    const view = [first];
    while (app[i + 1] && app[i + 1].shot === first.shot && app[i + 1].at < nextScreen(first.at)) view.push(app[(i += 1)]);
    const leaves = Math.min(app[i + 1] ? app[i + 1].at : spec.seconds, nextScreen(first.at), sheetAfter(first.at));
    let from = first.at;
    for (const s of view.filter((v) => v.pan)) {
      out.push({ from, to: s.pan[0], needs: PLANNER_HOLD, what: `planner view ${first.shot}` });
      from = s.pan[1];
    }
    out.push({ from, to: leaves, needs: PLANNER_HOLD, what: `planner view ${first.shot}` });
  }
  const end = beats.find((b) => b.screen === 'end');
  if (end) out.push({ from: end.at, to: spec.seconds, needs: END_HOLD, what: 'end card' });
  return out;
}

/** The longest the picture may stand still: as long as the slowest read in this video, and no longer. */
export function stillLimit(spec) {
  return Math.max(3, ...holds(spec).map((h) => h.needs)) + 0.5;
}

/** Every reason this spec must not be rendered; an empty list means go. */
export function timelineProblems(spec) {
  const problems = [];
  const beats = spec.beats || [];
  const screens = beats.filter((b) => b.screen);
  if (!spec.hook) problems.push('no hook line');
  if (!screens.length || screens[0].at !== 0) problems.push('no screen at 0 s, so frame 0 would be blank');
  if (!beats.some((b) => b.say && b.text && b.at === 0)) problems.push('no message on screen at frame 0');
  if (!screens.some((b) => b.screen === 'end')) problems.push('no end card');
  for (const b of beats) {
    if (!(b.at >= 0 && b.at < spec.seconds)) problems.push(`a beat at ${b.at}s is outside the video`);
  }
  const landing = beats.filter((b) => b.text && (b.say || b.banner)).map((b) => b.at);
  for (const at of new Set(landing.filter((t, i) => landing.indexOf(t) !== i))) problems.push(`two messages land together at ${at}s`);
  // A file sent from the app is shown being sent: the app screen, then the share sheet, then the chat (her ask on 52).
  const onApp = Math.min(...(spec.app || []).filter((a) => a.do === 'phone').map((a) => a.at));
  for (const b of beats.filter((x) => x.file)) {
    const sheet = beats.find((x) => x.sheet && x.sheet.name === b.file.name && x.at < b.at);
    if (!sheet || !(onApp < sheet.at)) problems.push(`"${b.file.name}" lands in the chat without the app screen and the share sheet first`);
  }
  for (const h of holds(spec)) {
    const held = h.to - h.from;
    if (held + 1e-9 < h.needs) problems.push(`beat at ${h.from}s ("${h.what}") is held ${secs(held)}, needs ${secs(h.needs)}`);
  }
  for (const roll of beats.filter((b) => b.screen === 'credits')) {
    const end = Math.min(spec.seconds, ...screens.map((s) => s.at).filter((at) => at > roll.at));
    creditsShown(roll.lines, end - roll.at).forEach((shown, i) => {
      const words = roll.lines[i].part || roll.lines[i];
      if (shown + 1e-9 < readSeconds(words)) problems.push(`credit "${words}" is on screen ${secs(shown)}, needs ${secs(readSeconds(words))}`);
    });
  }
  return problems;
}

/** Movie credits: one steady roll between `top` and `bottom`; each line fades at the two edges. */
export const CREDITS = { top: 380, bottom: 1420, start: 560, end: 1180, fade: 50, lead: 200, part: 90, gap: 40, pitch: 112, height: 106, holdIn: 1.2, holdOut: 1.9, ease: 0.06 };

/**
 * Where every credits line is `p` seconds into a roll of `length` seconds, as {y, o}. A line is a
 * string, or {part} for a heading. The renderer draws with this same function, so it takes no outer names.
 */
export function creditsAt(lines, p, length, c) {
  let next = 0;
  const tops = lines.map((line, i) => {
    const y = next + (i && line.part ? c.gap : 0);
    next = y + (i === 0 ? c.lead : line.part ? c.part : c.pitch);
    return y;
  });
  const distance = Math.max(0, c.start + tops[tops.length - 1] - c.end);
  const u = Math.max(0, Math.min(1, (p - c.holdIn) / (length - c.holdIn - c.holdOut)));
  const a = c.ease;
  const gone = u < a ? (u * u) / (2 * a * (1 - a)) : u > 1 - a ? 1 - ((1 - u) * (1 - u)) / (2 * a * (1 - a)) : (u - a / 2) / (1 - a);
  return tops.map((top) => {
    const y = c.start + top - distance * gone;
    return { y, o: Math.max(0, Math.min(1, (y - c.top) / c.fade, (c.bottom - c.height - y) / c.fade)) };
  });
}

/** Seconds each credits line is on screen at full strength. */
export function creditsShown(lines, length) {
  const step = 1 / 30;
  const seen = lines.map(() => 0);
  for (let p = 0; p < length; p += step) creditsAt(lines, p, length, CREDITS).forEach((l, i) => { if (l.o === 1) seen[i] += step; });
  return seen;
}

// What the recording of the planner may never show (panel MUST-FIX H): the locked paid tasks,
// a price, or an ask for an email address.
const NEVER_FILM = /\$\s?\d|🔒|More in the|email me|your email|email field/i;

/** `nodes` are the page's visible text boxes {text, top, bottom}; `clip` is the filmed rectangle. */
export function forbiddenInClip(nodes, clip) {
  return nodes
    .filter((n) => n.bottom > clip.y && n.top < clip.y + clip.height && NEVER_FILM.test(n.text))
    .map((n) => n.text.slice(0, 60));
}

/** The longest stretch, in seconds, that the picture did not change. `changed` has one flag a frame. */
export function longestStill(changed, fps) {
  let run = 0;
  let worst = 0;
  for (const c of changed) {
    run = c ? 1 : run + 1;
    worst = Math.max(worst, run);
  }
  return worst / fps;
}

/** The chat area under the header, and the largest planner card that may be sent into it. A taller card is shrunk whole, never cut by the header (55 and 57 were). */
export const THREAD = { top: 512, height: 758 };
export const CARD = { maxWidth: 660, maxHeight: 720, bubblePad: 10 };
