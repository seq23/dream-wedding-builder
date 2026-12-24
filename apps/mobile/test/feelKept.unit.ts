import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import ts from 'typescript';
import * as journey from '../src/journey';
import { keepArrow } from '../src/arrow';
import * as welcomeStart from '../src/welcomeStart';
import * as firstScreen from '../src/firstScreen';
import * as datedPlan from '@core/dated-plan';

// Her answers on "What should your wedding feel like?" were lost if she left the app before asking
// (feel audit, 23 Dec 2026). These tests run the real screen with a small hook runtime: answer,
// throw the screen away (the app was closed), open it again over the same phone storage.
const JOURNEY = 'dw.journey.v1';

// `files` are the photo copies on the phone; `pick` is what her library hands back next.
interface Phone { mem: Map<string, string>; planDate: string | null; files: Set<string>; pick: string | null; gate?: Promise<void> }
const phone = (over: Partial<Phone> = {}): Phone => ({ mem: new Map(), planDate: null, files: new Set(), pick: null, ...over });

const settle = () => new Promise<void>(r => setTimeout(r, 0));

// The real stacking rule (src/stack.ts) reading a pretend phone's text size.
function stackAt(fontScale: number) {
  const js = ts.transpileModule(readFileSync(resolve('src/stack.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} as any };
  new Script(`(function(require,module,exports){${js}\n})`).runInThisContext()(() => ({ useWindowDimensions: () => ({ width: 320, fontScale }) }), module, module.exports);
  return module.exports;
}

async function open(ph: Phone, fontScale = 1) {
  let slots: any[] = []; let at = 0; let dirty = false; let effects: (() => void)[] = [];
  const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((d, i) => Object.is(d, b[i]));
  const hooks = {
    useRef: (init: unknown) => { const k = at++; return (slots[k] ??= { current: init }); },
    useState: (init: unknown) => {
      const k = at++; const slot = (slots[k] ??= { v: init });
      return [slot.v, (u: any) => { const v = typeof u === 'function' ? u(slot.v) : u; if (!Object.is(v, slot.v)) { slot.v = v; dirty = true; } }];
    },
    useMemo: (fn: () => unknown) => { const k = at++; return (slots[k] ??= { v: fn() }).v; },
    useEffect: (fn: () => void, deps: unknown[]) => {
      const k = at++; const prev = slots[k];
      if (!prev || !same(prev.deps, deps)) { slots[k] = { deps }; effects.push(fn); }
    },
  };
  const useTypedState = (initial: unknown) => {
    const [value, setValue] = hooks.useState(initial);
    const latest = hooks.useRef(initial);
    return [value, (next: any) => { latest.current = typeof next === 'function' ? next(latest.current) : next; setValue(latest.current); }, () => latest.current];
  };
  const storage = {
    getItem: async (k: string) => { const v = ph.mem.get(k) ?? null; if (k === JOURNEY) await ph.gate; return v; },
    setItem: async (k: string, v: string) => { ph.mem.set(k, v); },
  };
  const element = (type: any, props: any) => ({ type, props });
  const names = (...list: string[]) => Object.fromEntries(list.map(n => [n, n]));
  const stubs: Record<string, unknown> = {
    'react': hooks,
    '../src/stack': stackAt(fontScale),
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': names('ActivityIndicator', 'Image', 'Pressable', 'Text', 'View'),
    'expo-router': { router: { push() {}, replace() {} } },
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    '../src/firstScreen': firstScreen,
    '../src/journey': journey,
    '../src/welcomeStart': welcomeStart,
    '@core/dated-plan': datedPlan,
    '../src/TypingBox': { TypingBox: 'TypingBox', useTypedState, flushFields: async () => {} },
    '../src/ui': names('PlannedScreen'),
    '../src/ReportAnswerLink': names('ReportAnswer'),
    '../src/build': { PREVIEW: false, partOfFullPlan: () => '' },
    '../src/savedDate': { savedDate: { read: async () => ph.planDate } },
    '../src/savedProgress': { savedProgress: {} },
    '../src/useFullPlanPrice': { useFullPlanPrice: () => '' },
    '../src/WeddingDatePicker': names('WeddingDatePicker'),
    '../src/photos': { MAX_PHOTOS: 3, pickPhoto: async () => {
      if (!ph.pick) return null;
      ph.files.add(`${ph.pick}.jpg`);
      return { id: ph.pick, uri: `file:///before/${ph.pick}.jpg`, file: `${ph.pick}.jpg`, width: 800, height: 600, colours: ['#aabbcc'], loves: [] };
    } },
    // The app's folder has moved since the copy was made: only the name still finds it.
    '../src/keptPhotos': { phonePhotos: {
      uri: async (name: string) => ph.files.has(name) ? `file:///now/${name}` : null,
      remove: async (name: string) => { ph.files.delete(name); },
    } },
    '../src/StepBar': { StepBar: 'StepBar' },
    '../src/draftReview': {},
    '../src/theme': { color: {}, font: {}, radius: {}, space: [], type: {} }, '../src/arrow': { keepArrow },
  };
  const js = ts.transpileModule(readFileSync(resolve('app/feel.tsx'), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const output = { exports: {} as any };
  new Script(`(function(require,module,exports){${js}\n})`).runInThisContext()((id: string) => {
    if (id in stubs) return stubs[id];
    throw new Error(`unexpected import ${id}`);
  }, output, output.exports);

  let tree: any;
  const render = () => {
    do {
      at = 0; dirty = false; effects = [];
      tree = output.exports.default();
      for (const run of effects) run();
    } while (dirty);
  };
  const flush = async () => { for (let i = 0; i < 5; i++) { await settle(); if (dirty) render(); } };
  render();
  await flush();

  const all = (node: any, out: any[] = []): any[] => {
    if (Array.isArray(node)) for (const child of node) all(child, out);
    else if (node && typeof node === 'object' && node.props) { out.push(node); all(node.props.children, out); }
    return out;
  };
  const find = (what: string, match: (n: any) => boolean) => {
    const found = all(tree).find(match);
    assert.ok(found, `not on screen: ${what}`);
    return found.props;
  };
  const labelled = (label: string) => find(label, n => n.props.label === label || n.props.accessibilityLabel === label);
  return {
    flush,
    labelled,
    // Step 1's two choice cards and the row that holds them.
    cards: () => {
      const row = find('the two choices', n => n.props.accessibilityRole === 'radiogroup');
      return { direction: row.style.flexDirection, flex: all(row.children).filter(n => n.props.accessibilityRole === 'radio').map(n => n.props.style.flex) };
    },
    photoRows: () => all(tree).filter(n => n.type === 'View' && all(n.props.children).some(c => c.type === 'Image') && n.props.style?.[1]?.flexDirection).map(n => [n.props.style[1].flexDirection, n.props.children[1].props.style.flex]),
    shows: (label: string) => all(tree).some(n => n.props.label === label || n.props.accessibilityLabel === label),
    picker: () => find('the date picker', n => n.type === 'WeddingDatePicker'),
    images: () => all(tree).filter(n => n.type === 'Image').map(n => n.props.source.uri as string),
    boxes: () => all(tree).filter(n => n.type === 'Pressable' && n.props.accessibilityRole === 'checkbox').map(n => n.props),
    async do(act: () => void) { act(); render(); await flush(); },
  };
}

const WISH = 'candlelit long tables, 40 people, my mother’s garden';

test('what she typed and tapped is still there after she leaves the app', async () => {
  const ph = phone();
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled('Your wedding in your own words').onChangeText(WISH));
  await first.do(() => first.picker().onChange('2027-06-12'));

  const again = await open(ph);
  assert.equal(again.labelled('I have an idea')['aria-checked'], true);
  assert.equal(again.labelled('Your wedding in your own words').value, WISH);
  assert.equal(again.picker().value, '2027-06-12');
});

test('chips and ticks come back too', async () => {
  const ph = phone();
  const first = await open(ph);
  await first.do(() => first.labelled('I don’t know yet').onPress());
  const mood = journey.MOODS[1]!;
  const setting = journey.SETTINGS[0]!;
  await first.do(() => first.labelled(mood).onPress());
  await first.do(() => first.labelled(setting).onPress());

  const again = await open(ph);
  assert.equal(again.labelled(mood).on, true);
  assert.equal(again.labelled(setting).on, true);
});

test('nothing is kept until she answers something', async () => {
  const ph = phone();
  await open(ph);
  assert.equal(ph.mem.has(JOURNEY), false);
});

test('a date she has since changed in the plan is not undone by the one she picked here', async () => {
  const ph = phone({ planDate: '2027-05-01' });
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.picker().onChange('2027-06-12'));
  assert.equal((await open(ph)).picker().value, '2027-06-12');
  ph.planDate = '2027-09-18';
  assert.equal((await open(ph)).picker().value, '2027-09-18');
});

test('a tap before the kept answers are back does not write over them', async () => {
  const ph = phone();
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled('Your wedding in your own words').onChangeText(WISH));
  const kept = ph.mem.get(JOURNEY);

  let release = () => {};
  ph.gate = new Promise<void>(r => { release = () => r(); });
  const slow = await open(ph);
  await slow.do(() => slow.labelled('I don’t know yet').onPress());
  assert.equal(ph.mem.get(JOURNEY), kept);
  release();
  await slow.flush();
  assert.equal(slow.labelled('Your wedding in your own words').value, WISH);
});

test('what she keeps on her page is still kept after she leaves the app', async () => {
  const read = { by: 'ai', headline: 'A garden in June', read: 'Soft and green.', directions: [], colours: [], venueTypes: [{ id: 'family-garden', name: 'A family garden', why: 'It is outside in June.' }], ideas: [{ id: 'long-tables', name: 'Long tables by candlelight', cost: 'low', why: 'Everyone sits together.' }], details: [], ask: [], honest: '', photoNotes: [] };
  const ph = phone();
  ph.mem.set(JOURNEY, JSON.stringify({ answers: journey.EMPTY_ANSWERS, read, reason: 'ai', picks: [] }));
  const first = await open(ph);
  const toKeep = 'Continue · step 2 of 4 ›';
  await first.do(() => first.labelled(toKeep).onPress());
  const box = first.boxes()[0];
  assert.ok(box, 'nothing to keep on her page');
  assert.equal(box['aria-checked'], false);
  await first.do(() => box.onPress());

  const again = await open(ph);
  await again.do(() => again.labelled(toKeep).onPress());
  assert.equal(again.boxes()[0]['aria-checked'], true);
});

const ADD = 'Add a photo ›';

test('the photo she added is shown again after she leaves the app', async () => {
  const ph = phone({ pick: '1' });
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled(ADD).onPress());
  assert.deepEqual(first.images(), ['file:///before/1.jpg']);
  assert.equal(ph.mem.get(JOURNEY)!.includes('file:///'), false, 'a path was saved, and the app folder moves');
  assert.deepEqual((await open(ph)).images(), ['file:///now/1.jpg']);
});

test('a photo she removed stays gone, and its copy is deleted', async () => {
  const ph = phone({ pick: '1' });
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled(ADD).onPress());
  await first.do(() => first.labelled('Remove this photo').onPress());
  assert.deepEqual([...ph.files], []);
  assert.deepEqual((await open(ph)).images(), []);
});

test('a photo whose copy is no longer on the phone is not shown as an empty frame', async () => {
  const ph = phone({ pick: '1' });
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled(ADD).onPress());
  ph.files.clear();
  assert.deepEqual((await open(ph)).images(), []);
});

test('a photo picked while the kept ones are still loading does not lose either', async () => {
  const ph = phone({ pick: '1' });
  const first = await open(ph);
  await first.do(() => first.labelled('I have an idea').onPress());
  await first.do(() => first.labelled(ADD).onPress());

  let release = () => {};
  ph.gate = new Promise<void>(r => { release = () => r(); });
  ph.pick = '2';
  const slow = await open(ph);
  await slow.do(() => slow.labelled('I have an idea').onPress());
  await slow.do(() => slow.labelled(ADD).onPress());
  release();
  await slow.flush();
  assert.deepEqual(slow.images(), ['file:///now/1.jpg', 'file:///before/2.jpg']);
});

// On an iPhone SE at the largest text the two cards sat side by side and "don't know" broke in the
// middle of its words (24 Dec 2026).
test('at large text the two choices sit one above the other, each as tall as its words', async () => {
  for (const scale of [2, 3.571]) {
    const big = await open(phone(), scale);
    assert.deepEqual(big.cards(), { direction: 'column', flex: [undefined, undefined] });
  }
  for (const scale of [1, 1.4]) {
    const usual = await open(phone(), scale);
    assert.deepEqual(usual.cards(), { direction: 'row', flex: [1, 1] });
  }
});

test('at large text her photo sits above its questions', async () => {
  for (const [scale, want] of [[2, ['column', undefined]], [1, ['row', 1]]] as const) {
    const ph = phone({ pick: 'one' });
    const screen = await open(ph, scale);
    await screen.do(() => screen.labelled('I don’t know yet').onPress());
    await screen.do(() => screen.labelled('Add a photo ›').onPress());
    assert.deepEqual(screen.photoRows(), [want]);
  }
});
