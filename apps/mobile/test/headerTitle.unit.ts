// At the largest text size on Android a header read "Your wedding deta..": the title grew past the
// room left beside "← Back". This draws the real tab stack at real phone widths and text sizes and
// checks every title it can show against that room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { SCREENS, type Tab } from '../src/screens';

function headerSize(tab: Tab, width: number, fontScale: number, os: 'ios' | 'android'): number {
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  const fakes: Record<string, unknown> = {
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { Platform: { OS: os }, useWindowDimensions: () => ({ width, fontScale }) },
    'expo-router': { Stack: Object.assign(() => null, { Screen: 'Screen' }) },
    './theme': { color: {}, font: {} },
    './screens': { SCREENS },
    './nav': { headerFor: () => ({}) },
  };
  const module = { exports: {} as any };
  const js = ts.transpileModule(readFileSync('src/tabStack.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  return module.exports.TabStack({ tab }).props.screenOptions.headerTitleStyle.fontSize;
}

// Each title's width as a multiple of its size, read from the Instrument Sans SemiBold file the
// app ships. A new or renamed title has no number here and fails until it is measured.
const EM: Record<string, number> = {
  'Two phones': 5.76, 'Printable copy': 6.84, 'Your wedding week': 9.28, 'Payments': 4.79, 'Your plan': 4.54,
  'Add your own task': 8.71, 'Your wedding details': 9.95, 'Your traditions': 7.09, 'More': 2.46, 'The full plan': 5.78,
};
// Screens under a tab have the native header. Onboarding screens draw none (app/_layout.tsx).
const TITLED = SCREENS.filter(s => s.tab);
// "← Back" and "✕ Close" grow with her text too; "✕ Close", the wider, is 4 of its 16 size.
// Around them: 16 at each edge of the bar and 12 between the button and the title.
const room = (width: number, fontScale: number) => width - 32 - (4 * 16 * fontScale + 12);

test('every header title is whole beside Back or Close at any phone width and text size (Android)', () => {
  assert.ok(TITLED.length >= 10);
  for (const s of TITLED) for (const width of [320, 360, 375, 411]) for (const scale of [1, 1.15, 1.3, 1.5, 1.8, 2]) {
    assert.ok(EM[s.title], `measure the new title "${s.title}"`);
    // Android draws the title at its size times her text size (never more on Android 14 and up).
    const drawn = EM[s.title]! * headerSize(s.tab!, width, scale, 'android') * scale;
    assert.ok(drawn <= room(width, scale), `"${s.title}" at ${width} wide, text ${scale}: ${Math.round(drawn)} wide in ${Math.round(room(width, scale))}`);
  }
});

test('the header keeps its size at normal text, and the iPhone header is as before', () => {
  for (const width of [320, 360, 375, 390, 411, 430, 834]) {
    assert.equal(headerSize('plan', width, 1, 'android'), 17);
    for (const scale of [1, 1.5, 2, 3.57]) assert.equal(headerSize('plan', width, scale, 'ios'), 17);
  }
  assert.ok(headerSize('plan', 411, 1.5, 'android') * 1.5 > 17, 'the title still grows with her text');
  assert.match(readFileSync('app/_layout.tsx', 'utf8'), /<Stack screenOptions=\{\{ headerShown: false/);
});
