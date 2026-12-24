// At large text on a 320 point phone the "›" of a button sat on a line of its own (walks of 24 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { keepArrow } from '../src/arrow';

test('the last "›" is drawn joined to the word before it, and nothing else changes', () => {
  assert.equal(keepArrow('Start my free plan ›'), 'Start my free plan\u00a0›');
  assert.equal(keepArrow('Continue · step 1 of 4 ›'), 'Continue · step 1 of 4\u00a0›');
  assert.equal(keepArrow('More › details ›'), 'More › details\u00a0›');
  for (const same of ['Tick the ones you have done', '← Back', 'Saving your plan…', '']) assert.equal(keepArrow(same), same);
});

/** Every button that draws the words it was handed, and every filled button. */
function buttons(file: string) {
  const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { name: string; words: string; spoken: boolean }[] = [];
  const attr = (open: ts.JsxOpeningElement, name: string) =>
    open.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name)?.initializer?.getText() ?? '';
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'Pressable' && attr(node.openingElement, 'accessibilityRole') === '"button"') {
      const filled = /color\.blue/.test(attr(node.openingElement, 'style'));
      for (const child of node.children) {
        if (!ts.isJsxElement(child) || child.openingElement.tagName.getText() !== 'Text') continue;
        const words = child.children.map(c => c.getText()).join('').trim();
        if (/\blabel\b/.test(words) || (filled && /color\.onBlue/.test(attr(child.openingElement, 'style')))) {
          found.push({ name: `${file}: ${words.slice(0, 70)}`, words, spoken: !!attr(node.openingElement, 'accessibilityLabel') });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

test('every shared and filled button draws its arrow joined, and is still named by its plain words', () => {
  const screens = (readdirSync('app', { recursive: true }) as string[]).filter(f => f.endsWith('.tsx')).map(f => `app/${f}`);
  const all = [...screens, 'src/ui.tsx'].flatMap(buttons);
  assert.ok(all.length >= 16, `only ${all.length} buttons read`);
  for (const b of all) {
    assert.match(b.words, /^\{keepArrow\(/, b.name);
    assert.ok(b.spoken, `${b.name}: no spoken name`);
  }
});
