// The pass lines a chat-story video must meet, checked on the spec and on what was filmed.
// Pure functions, so tests/unit/chat-video.test.ts can break each one.

/** Seconds a viewer needs for one message: 0.8 s plus 0.25 s a word, never more than 3 s. */
export function readSeconds(text) {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return Math.min(3, 0.8 + 0.25 * words);
}

/** Seconds the planner must sit still after a scroll, so the line scrolled to can be read. */
const PAN_HOLD = 1.5;

/** Every reason this spec must not be rendered; an empty list means go. */
export function timelineProblems(spec) {
  const problems = [];
  const beats = spec.beats || [];
  const screens = beats.filter((b) => b.screen);
  if (!(spec.seconds >= 18 && spec.seconds <= 24)) problems.push(`length ${spec.seconds}s is outside 18 to 24 s`);
  if (!spec.hook) problems.push('no hook line');
  if (!screens.length || screens[0].at !== 0) problems.push('no screen at 0 s, so frame 0 would be blank');
  if (!beats.some((b) => b.say && b.text && b.at === 0)) problems.push('no message on screen at frame 0');
  const end = screens.find((b) => b.screen === 'end');
  if (!end) problems.push('no end card');
  else if (spec.seconds - end.at < 2) problems.push('the end card holds for less than 2 s');
  for (const b of beats) {
    if (!(b.at >= 0 && b.at < spec.seconds)) problems.push(`a beat at ${b.at}s is outside the video`);
    if (!(b.text && (b.say || b.banner))) continue;
    const next = screens.find((s) => s.at > b.at);
    const gone = Math.min(next ? next.at : spec.seconds, b.for ? b.at + b.for : spec.seconds);
    const seen = gone - b.at;
    if (seen + 1e-9 < readSeconds(b.text)) problems.push(`"${b.text}" is on screen ${seen.toFixed(2)}s, needs ${readSeconds(b.text).toFixed(2)}s`);
  }
  for (const step of spec.app || []) {
    if (!step.pan) continue;
    const next = screens.find((s) => s.at > step.pan[0]);
    const held = (next ? next.at : spec.seconds) - step.pan[1];
    if (held + 1e-9 < PAN_HOLD) problems.push(`the planner scroll ending at ${step.pan[1]}s holds ${held.toFixed(2)}s, needs ${PAN_HOLD}s`);
  }
  return problems;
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
