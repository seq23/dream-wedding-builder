import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import ts from 'typescript';
import * as theme from '../src/theme';
import * as statusBar from '../src/statusBar';

// On Android the time and battery icons were white on our cream screens (24 Dec 2026). The first test
// renders the real root layout, which every screen sits inside.
function rootLayout(): any {
  const element = (type: any, props: any) => ({ type, props });
  const stubs: Record<string, unknown> = {
    'react': { useEffect: () => {} },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { AppState: {}, Platform: { OS: 'android' }, StatusBar: 'StatusBar', View: 'View' },
    'expo-router': { Stack: 'Stack' },
    'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider' },
    'expo-font': { useFonts: () => [true, null] },
    '@expo-google-fonts/instrument-serif': {},
    '@expo-google-fonts/instrument-sans': {},
    '@expo-google-fonts/dm-mono': {},
    '../src/sharing/runtime': {},
    '../src/sharing/lifecycle': {},
    '../src/sharingSwitch': { SHARING: false },
    '../src/theme': theme,
    '../src/statusBar': statusBar,
    '../src/rating': { rating: { opened: async () => {} } },
  };
  const js = ts.transpileModule(readFileSync(resolve('app/_layout.tsx'), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const output = { exports: {} as any };
  new Script(`(function(require,module,exports){${js}\n})`).runInThisContext()((id: string) => {
    if (id in stubs) return stubs[id];
    throw new Error(`unexpected import ${id}`);
  }, output, output.exports);
  return output.exports.default();
}

const find = (node: any, type: string): any[] => {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(n => find(n, type));
  return [...(node.type === type ? [node] : []), ...find(node.props?.children, type)];
};

test('every screen has dark time and battery icons on our cream background', () => {
  const bars = find(rootLayout(), 'StatusBar');
  assert.equal(bars.length, 1);
  assert.equal(bars[0].props.barStyle, 'dark-content');
});

test('the icons are dark on light colours and light on dark ones', () => {
  for (const light of [theme.color.ivory, theme.color.ivoryRaised, theme.color.blueSoft, theme.color.coralSoft]) {
    assert.equal(statusBar.barStyleFor(light), 'dark-content', light);
  }
  for (const dark of [theme.color.midnight, theme.color.blue, '#000000']) {
    assert.equal(statusBar.barStyleFor(dark), 'light-content', dark);
  }
});
