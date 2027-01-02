// At the largest text size the bottom tabs read "Tradi...", "Paym...", "Mo..." on every tab
// screen: the names grew past the room one tab has. This draws the real tab name at real phone
// widths and text sizes and checks each one against that room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { TABS } from '../src/screens';

function draw(label: string, width: number, fontScale: number, os: 'ios' | 'android') {
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  const fakes: Record<string, unknown> = {
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { Text: 'Text', Platform: { OS: os }, useWindowDimensions: () => ({ width, fontScale }) },
    './theme': { font: {} },
  };
  const module = { exports: {} as any };
  const js = ts.transpileModule(readFileSync('src/TabLabel.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  return module.exports.TabLabel({ color: 'blue', children: label, tabs: TABS.length }).props as Record<string, any>;
}

// Each name's width as a multiple of its size, read from the Instrument Sans SemiBold file the
// app ships ("☰" is not in it: the phone's own font draws it about one size wide). A renamed
// tab has no number here and fails until it is measured.
const EM: Record<string, number> = { Plan: 2.1, Traditions: 4.86, Payments: 4.79, '☰ More': 3.8 };
const WIDTHS = [320, 360, 375, 390, 393, 411, 430, 834];
const SCALES = [1, 1.15, 1.3, 1.5, 1.8, 2, 3.57];

test('every tab name is whole at any phone width and text size', () => {
  for (const { label } of TABS) for (const width of WIDTHS) for (const fontScale of SCALES) for (const os of ['ios', 'android'] as const) {
    const props = draw(label, width, fontScale, os);
    const scale = props.allowFontScaling === false ? 1 : Math.min(fontScale, props.maxFontSizeMultiplier || Infinity);
    const needs = EM[label] * props.style.fontSize * scale;
    const room = width / TABS.length - 10 - props.style.marginEnd;
    assert.ok(needs <= room, `"${label}" needs ${needs.toFixed(1)} of ${room.toFixed(1)} at width ${width}, text ${fontScale}, ${os}`);
    assert.equal(props.children, label);
  }
});

test('the names still grow with her text size where there is room, and the bar uses them', () => {
  assert.ok(draw('Plan', 390, 2, 'android').maxFontSizeMultiplier >= 1.2);
  assert.ok(draw('Plan', 834, 2, 'android').maxFontSizeMultiplier >= 2);
  // At the normal size on a 390 wide phone the name sits where the tab bar always drew it.
  assert.equal(draw('Traditions', 390, 1, 'android').style.marginEnd, 12);
  assert.equal(draw('Plan', 390, 2, 'ios').allowFontScaling, false);
  assert.match(readFileSync('app/(tabs)/_layout.tsx', 'utf8'), /tabBarLabel: \([^)]*\) => <TabLabel /);
});

// What each tab is given for VoiceOver, from the real layout file.
function spoken(os: 'ios' | 'android') {
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  const Tabs = Object.assign(() => null, { Screen: () => null });
  const fakes: Record<string, unknown> = {
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'expo-router': { Tabs }, 'react-native': { Platform: { OS: os } },
    '../../src/theme': { color: {} }, '../../src/screens': { TABS }, '../../src/TabLabel': {},
  };
  const module = { exports: {} as any };
  const js = ts.transpileModule(readFileSync('app/(tabs)/_layout.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  return (module.exports.default().props.children as { props: { options: { tabBarAccessibilityLabel?: string } } }[]).map(s => s.props.options.tabBarAccessibilityLabel);
}

test('VoiceOver on an iPhone hears which tab of how many', () => {
  assert.deepEqual(spoken('ios'), ['Plan, tab, 1 of 4', 'Traditions, tab, 2 of 4', 'Payments, tab, 3 of 4', '☰ More, tab, 4 of 4']);
  assert.deepEqual(spoken('android'), [undefined, undefined, undefined, undefined], 'Android says it itself');
});
