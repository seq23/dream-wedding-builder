// At the largest text size the first screen's step names broke mid-word ("TEL/L US", "KEE/P"):
// four names shared one row whatever her text size. This draws the real step bar at real phone
// widths and text sizes and checks every word against the room its column gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { space, type, TITLE_MAX_SCALE } from '../src/theme';

type Node = { type: unknown; props: Record<string, any> };
const all = (node: any): Node[] => Array.isArray(node) ? node.flatMap(all) : node && typeof node === 'object' ? [node, ...all(node.props?.children)] : [];

function draw(width: number, fontScale: number) {
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  const fakes: Record<string, unknown> = {
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { Text: 'Text', View: 'View', useWindowDimensions: () => ({ width, fontScale }) },
    './theme': { color: {}, font: {}, space },
  };
  const module = { exports: {} as any };
  const js = ts.transpileModule(readFileSync('src/StepBar.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  const row = module.exports.StepBar({ step: 1 }) as Node;
  const cells = all(row.props.children).filter(n => n.type === 'View' && all(n.props.children).some(c => c.type === 'Text'));
  const names = all(row).filter(n => n.type === 'Text');
  // The room one column gets: the screen less the 16 point margin each side, shared as the styles say.
  const inner = width - 2 * space[4];
  const gap = row.props.style.columnGap;
  const basis = cells[0].props.style.flexBasis;
  const across = row.props.style.flexWrap === 'wrap' ? Math.floor((inner + gap) / (inner * parseFloat(basis) / 100 + gap)) : cells.length;
  return { row, names, across, column: (inner - (across - 1) * gap) / across };
}

// iPhone SE and a small Android through a large iPhone; Android goes to 2.0, iPhone to 3.6.
const WIDTHS = [320, 360, 375, 393, 411, 430];
const SCALES = [1, 1.15, 1.3, 1.5, 1.8, 2, 2.35, 2.75, 3.12, 3.57];

test('every step name is whole and on one line, at any phone width and text size', () => {
  for (const width of WIDTHS) for (const fontScale of SCALES) {
    const { names, column } = draw(width, fontScale);
    assert.equal(names.length, 4);
    for (const name of names) {
      const { fontSize, letterSpacing } = name.props.style;
      // DM Mono: each letter is 600 of 1000 units wide, and the spacing grows with the text too.
      const label = String(name.props.children);
      const needs = label.length * (fontSize * 0.6 + letterSpacing) * fontScale;
      assert.ok(needs <= column, `"${label}" needs ${Math.round(needs)} of ${Math.round(column)} at width ${width}, text ${fontScale}`);
      assert.equal(name.props.maxFontSizeMultiplier, undefined, 'her text size is never capped');
      assert.notEqual(name.props.allowFontScaling, false);
    }
  }
});

test('at the normal text size the four names stay in one row on every phone, under their own bars', () => {
  for (const width of WIDTHS) {
    const { row, across } = draw(width, 1);
    assert.equal(across, 4);
    assert.equal(row.props.style.flexWrap, 'nowrap');
    assert.equal(row.props.accessibilityLabel, 'Step 1 of 4: Tell us');
  }
  assert.equal(draw(411, 2).across, 2);
  assert.equal(draw(375, 3.57).across, 1);
});

// The biggest headline is 33 point Instrument Serif; "wedding" is 2.96 of its size wide.
test('the word "wedding" in the first headline fits an iPhone SE and up at the largest text', () => {
  const source = readFileSync('app/feel.tsx', 'utf8');
  const size = Number(source.match(/const h1 = \{[^}]*fontSize: (\d+)/)![1]);
  assert.match(source, /const headline = \{[^}]*maxFontSizeMultiplier: TITLE_MAX_SCALE \}/);
  const cap = TITLE_MAX_SCALE;
  assert.match(source, /<Text \{\.\.\.headline\}>What should your wedding feel like\?/);
  for (const width of WIDTHS.filter(w => w >= 375)) assert.ok(2.96 * size * Math.min(3.57, cap) <= width - 2 * space[4], `${width}`);
  assert.ok(cap >= 2, 'Android\'s largest text is never cut short');
});

// The same font at 26 points: "Reminders" is 3.7 of its size wide.
test('the word "Reminders" fits an iPhone SE at the largest text', () => {
  const source = readFileSync('app/reminders.tsx', 'utf8');
  assert.match(source, /maxFontSizeMultiplier=\{TITLE_MAX_SCALE\}>Reminders</);
  assert.ok(3.7 * type.title.fontSize * TITLE_MAX_SCALE <= 375 - 2 * space[4]);
});

test('the first screen draws this step bar', () => {
  assert.match(readFileSync('app/feel.tsx', 'utf8'), /<StepBar step=\{step\} \/>/);
});
