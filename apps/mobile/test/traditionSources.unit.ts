// The App Store line says the full plan's tradition steps come "each with its source". This draws the
// real traditions screen and reads what a buyer, and someone who has not paid, can see and open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { PLAN_WINDOWS } from '@core/dated-plan';
import { emptyProgress } from '@core/plan-progress';
import * as packsModule from '../src/traditionPacks';
import { loadTraditions } from '../src/traditionView';
import { boundedRead } from '../src/boundedRead';
import { keepArrow } from '../src/arrow';

const { TRADITION_PREVIEWS, parseTraditionPack } = packsModule;
type Pack = packsModule.TraditionPack;
type Node = { type: unknown; props: Record<string, any> };

const COUNTS: Record<string, number> = { catholic: 14, jewish: 14, hindu: 14, 'muslim-nikah': 14, nigerian: 11, mexican: 12, 'chinese-tea': 12 };
/** Stand-in packs with the shipped counts. The paid text is not in this public repo; set
 * TRADITION_PACKS_DIR to run the same checks on the real files. */
function packs(): Pack[] {
  const dir = process.env.TRADITION_PACKS_DIR;
  return TRADITION_PREVIEWS.map(p => dir
    ? parseTraditionPack(JSON.parse(readFileSync(join(dir, `${p.id}.json`), 'utf8')))!
    : { id: p.id, tasks: Array.from({ length: COUNTS[p.id] }, (_, i) => ({ id: `t${i}`, windowId: PLAN_WINDOWS[i % PLAN_WINDOWS.length].id, text: `${p.id} step ${i}`, source: `https://example.org/${p.id}/${i}` })) });
}

const all = (node: any): Node[] => Array.isArray(node) ? node.flatMap(all) : node && typeof node === 'object' ? [node, ...all(node.props?.children)] : [];
const words = (node: any): string[] => all(node).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join(''));

/** The real screen with stand-ins for the phone. `plan` is what the device holds: null before paying. */
async function openScreen(plan: { packs?: Pack[] } | null) {
  const state: unknown[] = [];
  const opened: string[] = [];
  const effects: Array<() => unknown> = [];
  let slot = 0;
  let focused = false;
  const element = (type: unknown, props: Record<string, any>) => ({ type, props });
  const fakes: Record<string, unknown> = {
    'react': {
      useState: (first: unknown) => { const i = slot++; if (!(i in state)) state[i] = first; return [state[i], (next: unknown) => { state[i] = next; }]; },
      useCallback: (fn: unknown) => fn,
    },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { Linking: { openURL: async (url: string) => { opened.push(url); } }, Pressable: 'Pressable', Text: 'Text', View: 'View' },
    'expo-router': { useFocusEffect: (fn: () => unknown) => { if (!focused) effects.push(fn); } },
    '@react-native-async-storage/async-storage': {},
    '@core/dated-plan': { PLAN_WINDOWS },
    '@core/plan-progress': { emptyProgress },
    '../../../src/sharing/runtime': { activePlan: async () => plan, retryStart: () => {} },
    '../../../src/boundedRead': { boundedRead },
    '../../../src/sharing/useSharing': { useSharingRevision: () => 0 },
    '../../../src/journey': { journeyStore: () => ({ read: async () => null }), traditionPackFor: () => null },
    '../../../src/ui': { PlannedScreen: 'PlannedScreen', GoButton: 'GoButton' },
    '../../../src/savedProgress': { savedProgress: { read: async () => emptyProgress() } },
    '../../../src/traditionPacks': packsModule,
    '../../../src/traditionView': { loadTraditions },
    '../../../src/theme': { color: {}, radius: {}, space: {}, type: {} }, '../../../src/arrow': { keepArrow },
    '../../../src/build': { partOfFullPlan: () => 'part of the full plan' },
    '../../../src/useFullPlanPrice': { useFullPlanPrice: () => null },
    '../../../src/StatusText': { StatusText: 'Text' },
  };
  const module = { exports: {} as { default: () => Node } };
  const js = ts.transpileModule(readFileSync('app/(tabs)/traditions/index.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', js)((name: string) => { if (!(name in fakes)) throw new Error(`no stand-in for ${name}`); return fakes[name]; }, module, module.exports);
  const draw = () => { slot = 0; return module.exports.default(); };
  draw();
  focused = true;
  effects.forEach(run => run());
  await new Promise(resolve => setImmediate(resolve));
  const links = () => all(draw()).filter(n => n.type === 'Pressable' && words(n).includes(keepArrow('Read the source ›')));
  const press = (name: string) => all(draw()).find(n => n.type === 'Pressable' && words(n).some(w => w.startsWith(name)))!.props.onPress();
  return { opened, links, press, words: () => words(draw()) };
}

test('a full-plan buyer sees every task of every tradition with its own source', async () => {
  const files = packs();
  let shown = 0;
  for (const pack of files) {
    const screen = await openScreen({ packs: files });
    screen.press(TRADITION_PREVIEWS.find(p => p.id === pack.id)!.name);
    const text = screen.words();
    const links = screen.links();
    assert.equal(links.length, pack.tasks.length, pack.id);
    pack.tasks.forEach((task, i) => {
      assert.ok(text.includes(task.text), `${pack.id}: ${task.id} is not shown`);
      assert.ok(text.includes(PLAN_WINDOWS.find(w => w.id === task.windowId)!.label));
      assert.equal(links[i].props.accessibilityLabel, `Read the source for: ${task.text}`);
      assert.ok(links[i].props.style.minHeight >= 44);
      links[i].props.onPress();
      assert.equal(screen.opened.at(-1), task.source, `${pack.id}: ${task.id} opens another task's source`);
      shown++;
    });
  }
  assert.equal(shown, 91);
});

test('before paying, and with no pack delivered, only the free example and its source are there', async () => {
  const files = packs();
  for (const plan of [null, {}, { packs: [] as Pack[] }]) {
    for (const preview of TRADITION_PREVIEWS) {
      const screen = await openScreen(plan);
      screen.press(preview.name);
      const links = screen.links();
      assert.equal(links.length, 1, preview.id);
      links[0].props.onPress();
      assert.deepEqual(screen.opened, [preview.example.source]);
      const text = screen.words();
      assert.ok(text.includes('Free example') && text.includes(preview.example.text));
      for (const task of files.find(p => p.id === preview.id)!.tasks) if (task.text !== preview.example.text) assert.ok(!text.includes(task.text), `${preview.id}: paid task shown before paying`);
    }
  }
});

test('a task with no source shows no link', async () => {
  const [first, ...rest] = packs();
  const bare = { ...first, tasks: [{ ...first.tasks[0], source: '' }, ...first.tasks.slice(1)] };
  const screen = await openScreen({ packs: [bare, ...rest] });
  screen.press(TRADITION_PREVIEWS.find(p => p.id === bare.id)!.name);
  assert.equal(screen.links().length, bare.tasks.length - 1);
  assert.ok(screen.words().includes(bare.tasks[0].text));
});
