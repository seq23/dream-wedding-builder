// The iPhone's largest text size cut the header's "Back" in half and showed only a slice of the
// wedding date (gate pictures of 23 Dec 2026). Each test draws the real component at that size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { plainDate } from '@core/dated-plan';
import { keepArrow } from '../src/arrow';

type Node = { type: unknown; props: Record<string, any> };

/** Runs a component file with stand-ins for the phone, and returns what it exports. */
function load(path: string, os: string, fontScale: number, state: unknown[] = [], width = 375): Record<string, (props: any) => any> {
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  let hook = 0;
  const useState = (first: unknown) => {
    const at = hook++;
    if (at >= state.length) state[at] = first;
    return [state[at], (next: unknown) => { state[at] = next; }];
  };
  const fakes: Record<string, unknown> = {
    'react': { useState, useEffect: () => {} },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: os }, Pressable: 'Pressable', Text: 'Text', View: 'View', ScrollView: 'ScrollView', BackHandler: {}, useWindowDimensions: () => ({ fontScale, width }) },
    '@react-native-community/datetimepicker': 'DateTimePicker',
    '@core/dated-plan': { plainDate },
    './arrow': { keepArrow },
    './theme': { color: {}, font: {}, type: { button: {} }, space: { 2: 8, 3: 12, 4: 16 } },
    './screens': { HOME: '/plan', byRoute: () => ({ back: '/plan' }) },
    'expo-router': { router: {} },
  };
  const module = { exports: {} as Record<string, (props: any) => any> };
  const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  return module.exports;
}

const all = (node: any): Node[] => Array.isArray(node) ? node.flatMap(all) : node && typeof node === 'object' ? [node, ...all(node.props?.children)] : [];

test('the header words keep their size on an iPhone, the pill stays a 44 point button that says its name', () => {
  for (const [name, spoken] of [['BackButton', 'Back'], ['CloseButton', 'Close']]) {
    const nodes = all(load('src/nav.tsx', 'ios', 3.5)[name]({ route: '/x' }));
    const button = nodes.find(n => n.type === 'Pressable')!;
    assert.equal(button.props.accessibilityLabel, spoken);
    assert.ok(button.props.style.minHeight >= 44 && button.props.style.minWidth >= 44);
    assert.equal(nodes.find(n => n.type === 'Text')!.props.allowFontScaling, false, name);
  }
  assert.equal(all(load('src/nav.tsx', 'android', 2).BackButton({ route: '/x' })).find(n => n.type === 'Text')!.props.allowFontScaling, true);
});

const DAY = '2027-09-18';
function picker(os: string, fontScale: number, value: string) {
  const state: unknown[] = [];
  const chosen: string[] = [];
  const draw = () => all(load('src/WeddingDatePicker.tsx', os, fontScale, state).WeddingDatePicker({ value, onChange: (v: string) => chosen.push(v) }));
  return {
    chosen,
    words: () => draw().find(n => n.type === 'Text')?.props.children as string | undefined,
    button: () => draw().find(n => n.type === 'Pressable')?.props,
    calendar: () => draw().find(n => n.type === 'DateTimePicker')?.props,
    /** The two boxes around the iPhone's calendar: the room it has, then the calendar as drawn. */
    boxes: () => draw().filter(n => n.type === 'View').map(n => n.props),
  };
}

// The iPhone's calendar at the largest text ran off the screen: Saturday and the next-month arrow
// were out of sight (simulator pictures of 24 Dec 2026). 343 and 288 points are the room on a 375
// and a 320 screen; 420 by 480 is a calendar wider than either.
test('at the largest text the iPhone calendar is shrunk to fit, all of it inside the screen', () => {
  for (const room of [343, 288]) {
    const p = picker('ios', 3.5, DAY);
    p.button()!.onPress();
    p.boxes()[0].onLayout({ nativeEvent: { layout: { width: room, height: 480 } } });
    p.boxes()[1].onLayout({ nativeEvent: { layout: { width: 420, height: 480 } } });
    const [outer, inner] = p.boxes();
    const [{ scale }] = inner.style.transform;
    assert.equal(scale, room / 420);
    assert.equal(inner.style.transformOrigin, 'top left', 'shrunk toward the corner it starts from');
    assert.equal(inner.style.alignSelf, 'flex-start', 'measured at its own width, not the screen width');
    assert.equal(outer.style.height, 480 * scale, 'no empty gap left under it');
    assert.equal(p.calendar()!.display, 'inline');
  }
  const fits = picker('ios', 3.5, DAY);
  fits.button()!.onPress();
  fits.boxes()[0].onLayout({ nativeEvent: { layout: { width: 343 } } });
  fits.boxes()[1].onLayout({ nativeEvent: { layout: { width: 330, height: 340 } } });
  assert.deepEqual(fits.boxes()[1].style.transform, [{ scale: 1 }]);
  assert.equal(fits.boxes()[0].style, undefined);
  const droid = picker('android', 3.5, DAY);
  droid.button()!.onPress();
  assert.deepEqual(droid.boxes(), [], 'Android opens its own dialog');
  const ordinary = picker('ios', 1, '');
  ordinary.button()!.onPress();
  assert.equal(ordinary.calendar()!.display, 'inline');
  assert.deepEqual(ordinary.boxes(), [], 'at the ordinary text size nothing is wrapped round the calendar');
});

test('a plan time band is never wider than the screen, so its words wrap instead of being cut', () => {
  for (const width of [320, 375]) {
    const windows = [{ id: '12-plus', label: '12+ months before' }, { id: 'wedding-week', label: 'Wedding week' }];
    const nodes = all(load('src/WindowTabs.tsx', 'ios', 3.5, [], width).WindowTabs({ windows, selected: '12-plus', onSelect: () => {} }));
    const tabs = nodes.filter(n => n.type === 'Pressable');
    assert.equal(tabs.length, 2);
    for (const tab of tabs) assert.ok(tab.props.style.maxWidth <= width - 32, `${tab.props.style.maxWidth} on a ${width} screen`);
    for (const word of nodes.filter(n => n.type === 'Text')) assert.equal(word.props.numberOfLines, undefined);
  }
  assert.match(readFileSync('app/(tabs)/plan/index.tsx', 'utf8'), /<WindowTabs windows=/, 'the Plan screen draws these bands');
});

test('at large text an iPhone writes the whole date out, and a tap opens the calendar', () => {
  for (const scale of [1.79, 3.5]) {
    const p = picker('ios', scale, DAY);
    assert.equal(p.words(), plainDate(DAY));
    assert.equal(p.button()!.accessibilityLabel, `Wedding date: ${plainDate(DAY)}`);
    assert.equal(p.calendar(), undefined, 'no pill that would show a slice of it');
    p.button()!.onPress();
    assert.equal(p.calendar()!.display, 'inline');
    p.calendar()!.onChange({}, new Date(2027, 9, 2, 12));
    assert.deepEqual(p.chosen, ['2027-10-02']);
    assert.equal(p.calendar(), undefined);
  }
});

test('at ordinary text sizes the iPhone keeps its own date control, and an empty date is never filled in', () => {
  for (const scale of [1, 1.35]) {
    const set = picker('ios', scale, DAY);
    assert.equal(set.button(), undefined);
    assert.equal(set.calendar()!.display, 'default');
  }
  for (const scale of [1, 3.5]) {
    const empty = picker('ios', scale, '');
    assert.equal(empty.words(), 'Choose wedding date\u00a0›');
    assert.equal(empty.calendar(), undefined);
    empty.button()!.onPress();
    assert.equal(empty.calendar()!.display, 'inline');
    assert.deepEqual(empty.chosen, []);
  }
  const droid = picker('android', 1, DAY);
  assert.equal(droid.words(), plainDate(DAY));
  droid.button()!.onPress();
  assert.equal(droid.calendar()!.display, 'default');
});

// Android shaved the foot of the logo's "g": its line was shorter than the serif's (large-text
// pictures of 24 Dec 2026). Instrument Serif: 990 up, 310 down, and the g reaches 299 of 1000.
test('the logo has room below its letters for the g, and takes no more space for it', () => {
  const nodes = all(load('src/Logo.tsx', 'android', 2).Logo({}));
  const word = nodes.find(n => n.type === 'Text')!;
  const { fontSize, lineHeight, paddingBottom = 0, marginBottom = 0 } = word.props.style;
  for (const scale of [1, word.props.maxFontSizeMultiplier]) {
    const below = (0.31 * fontSize - (1.3 * fontSize - lineHeight) / 2) * scale;
    assert.ok(below + paddingBottom >= 0.299 * fontSize * scale, `the g is shaved at text size ${scale}`);
  }
  assert.equal(marginBottom, -paddingBottom);
});

// The same shave under "When is your wedding?" at large text (pictures of 24 Dec 2026): every serif
// line with a set height needs the room, wherever it is written.
test('every serif heading has room below its letters, and takes no more space for it', () => {
  const files = ['app', 'src'].flatMap(dir => readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file)).map(file => `${dir}/${file}`));
  const bare: string[] = [];
  let serif = 0;
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const parts = node.properties.map(part => part.getText());
        if (parts.some(part => /^fontFamily:\s*font\.serif/.test(part)) && parts.some(part => part.startsWith('lineHeight'))) {
          serif += 1;
          if (!parts.some(part => part === '...serifFoot' || part.startsWith('paddingBottom'))) bare.push(`${file}: ${node.getText()}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(bare, []);
  assert.ok(serif >= 5, `only ${serif} serif styles were read`);
  const room = readFileSync('src/theme.ts', 'utf8').match(/serifFoot = \{ paddingBottom: (\d+), marginBottom: -(\d+) \}/)!;
  assert.ok(Number(room[1]) >= 4, 'less than 4 points of room shaves the g');
  assert.equal(room[1], room[2]);
});
