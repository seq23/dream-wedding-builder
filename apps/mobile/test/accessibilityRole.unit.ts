// Android stops the app on an accessibilityRole it does not know. "status" did, on the price screen,
// Traditions and Sharing (24 Dec 2026). The allowed list is read from the React Native this app builds with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Script } from 'node:vm';
import ts from 'typescript';

function androidRoles(): Set<string> {
  const kotlin = readFileSync(resolve('node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/ReactAccessibilityDelegate.kt'), 'utf8');
  const body = kotlin.split('enum class AccessibilityRole {')[1]?.split(';')[0] ?? '';
  return new Set(body.split(',').map(name => name.replace(/\/\/.*$/gm, '').trim().toLowerCase()).filter(Boolean));
}

/** Every value an accessibilityRole can take: written out, or either side of a choice. Anything else cannot be checked. */
function values(node: ts.Expression): string[] | null {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return values(node.expression);
  if (ts.isConditionalExpression(node)) {
    const a = values(node.whenTrue), b = values(node.whenFalse);
    return a && b ? [...a, ...b] : null;
  }
  if (ts.isIdentifier(node) && node.text === 'undefined') return [];
  return null;
}

function rolesIn(file: string, text: string): { where: string; roles: string[] | null }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { where: string; roles: string[] | null }[] = [];
  const add = (node: ts.Node, value: ts.Expression | undefined) =>
    found.push({ where: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, roles: value ? values(value) : null });
  function visit(node: ts.Node) {
    if (ts.isJsxAttribute(node) && node.name.getText() === 'accessibilityRole') {
      const set = node.initializer;
      add(node, set && ts.isJsxExpression(set) ? set.expression : set as ts.StringLiteral | undefined);
    }
    if (ts.isPropertyAssignment(node) && node.name.getText().replace(/['"]/g, '') === 'accessibilityRole') add(node, node.initializer);
    if (ts.isShorthandPropertyAssignment(node) && node.name.text === 'accessibilityRole') add(node, undefined);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

function appFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? appFiles(path) : /\.tsx?$/.test(path) ? [path] : [];
  });
}

test('every accessibilityRole in the app is one Android accepts', () => {
  const allowed = androidRoles();
  assert.ok(allowed.has('button') && allowed.has('header') && allowed.size > 30, `React Native's role list was not read (${allowed.size})`);
  const found = [...appFiles('app'), ...appFiles('src')].flatMap(file => rolesIn(file, readFileSync(file, 'utf8')));
  assert.ok(found.length > 50, `only ${found.length} roles found`);
  const bad = found.filter(f => !f.roles || f.roles.some(role => !allowed.has(role)));
  assert.deepEqual(bad.map(f => `${f.where} ${f.roles ? f.roles.join('/') : 'a value this test cannot read: write the role out'}`), []);
});

test('the role check reads choices and objects, and refuses what it cannot read', () => {
  const roles = (text: string) => rolesIn('x.tsx', text).map(f => f.roles);
  assert.deepEqual(roles(`<View accessibilityRole={many ? 'checkbox' : 'status'} />`), [['checkbox', 'status']]);
  assert.deepEqual(roles(`const p = { accessibilityRole: 'status' };`), [['status']]);
  assert.deepEqual(roles(`<View accessibilityRole={role} />`), [null]);
});

function statusLine(os: 'ios' | 'android') {
  const said: unknown[][] = [];
  const stubs: Record<string, unknown> = {
    'react': { useEffect: (run: () => void) => run() },
    'react/jsx-runtime': { jsx: (type: unknown, props: unknown) => ({ type, props }) },
    'react-native': { Platform: { OS: os }, Text: 'Text', AccessibilityInfo: { announceForAccessibilityWithOptions: (...args: unknown[]) => said.push(args) } },
  };
  const js = ts.transpileModule(readFileSync(resolve('src/StatusText.tsx'), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const output = { exports: {} as any };
  new Script(`(function(require,module,exports){${js}\n})`).runInThisContext()((id: string) => {
    if (id in stubs) return stubs[id];
    throw new Error(`unexpected import ${id}`);
  }, output, output.exports);
  return { line: output.exports.StatusText({ children: 'Saving…' }), said };
}

test('a status line is announced on iPhone and is a polite live region on Android', () => {
  const ios = statusLine('ios'), android = statusLine('android');
  assert.deepEqual(ios.said, [['Saving…', { queue: true }]]);
  assert.deepEqual(android.said, []);
  for (const { line } of [ios, android]) {
    assert.equal(line.props.accessibilityLiveRegion, 'polite');
    assert.equal(line.props.accessibilityRole, undefined);
    assert.equal(line.props.children, 'Saving…');
  }
});
