// Large text on a small phone (iPhone SE and 320 point walks, 24 Dec 2026): the welcome title's "?"
// sat on a line of its own, "Continue · step 1 of 4" touched the sides of its button, and rows of
// two buttons stayed side by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

const screens = (readdirSync('app', { recursive: true }) as string[]).filter(f => f.endsWith('.tsx')).map(f => `app/${f}`);

type Tag = { name: string; attrs: Record<string, string>; node: ts.JsxElement | ts.JsxSelfClosingElement };
function tags(file: string): Tag[] {
  const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: Tag[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const open = ts.isJsxElement(node) ? node.openingElement : node;
      const attrs: Record<string, string> = {};
      for (const a of open.attributes.properties) if (ts.isJsxAttribute(a)) attrs[a.name.getText()] = a.initializer?.getText() ?? '';
      found.push({ name: open.tagName.getText(), attrs, node });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

// Each word's width as a multiple of its size, read from the Instrument Serif file the app ships.
// These are the longest words, with their punctuation, in the big headlines.
const EM: Record<string, number> = {
  'wedding?': 3.278, 'Reminders': 3.703, 'Traditions': 3.526, 'payments': 3.34, 'planner’s': 3.15,
  'partner’s': 3.037, 'wedding.': 3.174, 'traditional': 3.635, 'ceremony': 3.35,
};
const theme = readFileSync('src/theme.ts', 'utf8');
const cap = Number(theme.match(/TITLE_MAX_SCALE = ([\d.]+);/)?.[1]);
const size = Number(theme.match(/title: \{ fontFamily: font\.serif, fontSize: (\d+)/)?.[1]);

test('every big headline stops growing before its longest word is wider than a 320 point phone', () => {
  let headlines = 0;
  for (const file of screens) {
    for (const t of tags(file)) {
      if (t.name !== 'Text' || !/\btype\.title\b/.test(t.attrs.style ?? '')) continue;
      headlines++;
      assert.equal(t.attrs.maxFontSizeMultiplier, '{TITLE_MAX_SCALE}', `${file}: ${t.node.getText().slice(0, 80)}`);
    }
  }
  assert.ok(headlines >= 14, `only ${headlines} headlines read`);
  // The welcome title has the least room: the screen's own padding inside the shared screen's.
  assert.ok(EM['wedding?']! * size * cap <= 320 - 2 * 16 - 2 * 24, '"wedding?" must fit the welcome screen');
  for (const [word, em] of Object.entries(EM)) assert.ok(em * size * cap <= 320 - 2 * 16, `"${word}" must fit`);
  // The journey's own headlines are set larger (33 points) and take the same cap.
  assert.ok(EM['wedding.']! * 33 * cap <= 320 - 2 * 16);
  assert.match(readFileSync('app/feel.tsx', 'utf8'), /const headline = \{[^}]*maxFontSizeMultiplier: TITLE_MAX_SCALE \};/);
});

test('every filled button keeps room between its words and its sides', () => {
  let filled = 0;
  for (const file of screens) {
    for (const t of tags(file)) {
      const style = t.attrs.style ?? '';
      if (t.name !== 'Pressable' || !/backgroundColor: ?color\.blue\b/.test(style)) continue;
      filled++;
      assert.match(style, /paddingHorizontal: space\[\d\]/, `${file}: ${t.node.getText().slice(0, 80)}`);
    }
  }
  assert.ok(filled >= 5, `only ${filled} filled buttons read`);
});

test('two lines of words never touch the edge of an outlined or filled button', () => {
  // The shared button of every screen (src/ui.tsx).
  assert.match(readFileSync('src/ui.tsx', 'utf8'), /const buttonStyle = [^;]*paddingHorizontal: space\[\d\], paddingVertical: space\[\d\]/);
  let boxed = 0;
  for (const file of screens) {
    for (const t of tags(file)) {
      const style = t.attrs.style ?? '';
      if (t.name !== 'Pressable' || !/borderWidth|backgroundColor: [^,}]*color\.blue/.test(style)) continue;
      boxed++;
      // `box` (app/feel.tsx) carries its own padding all round.
      const room = /\bpadding: |\[box\b/.test(style) || (/paddingHorizontal: /.test(style) && /paddingVertical: /.test(style));
      assert.ok(room, `${file}: ${t.node.getText().slice(0, 80)}`);
    }
  }
  assert.ok(boxed >= 10, `only ${boxed} boxed buttons read`);
});

test('the empty name box shows a short example, and the line under it says the whole name it saves', () => {
  const box = tags('app/(tabs)/more/full-plan.tsx').find(t => t.attrs.accessibilityLabel === '"Name this wedding (optional)"')!;
  // "Our wedding – Dec 24, 2027" was cut to "Our wedding – Dec..." at large text.
  assert.equal(box.attrs.placeholder, '"Our wedding"');
  assert.match(readFileSync('app/(tabs)/more/full-plan.tsx', 'utf8'), /Leave it empty and it is called “\$\{defaultName \|\| 'Our wedding'\}”/);
});

test('every row of two buttons stacks at large text', () => {
  let rows = 0;
  for (const file of screens) {
    for (const t of tags(file)) {
      const style = t.attrs.style ?? '';
      if (t.name !== 'View' || !ts.isJsxElement(t.node) || !style.includes('flexDirection') || style.includes('flexWrap')) continue;
      // A row whose direct children are two or more things to press, or a list of them.
      const buttons = t.node.children.reduce((n, child) => {
        const text = child.getText();
        if (ts.isJsxElement(child) && child.openingElement.tagName.getText() === 'Pressable') return n + 1;
        return ts.isJsxExpression(child) && /\.map\(/.test(text) && text.includes('<Pressable') ? n + 2 : n;
      }, 0);
      if (buttons < 2) continue;
      rows++;
      assert.match(style, /flexDirection: stacked \? 'column' : 'row'/, `${file}: ${style}`);
    }
  }
  assert.ok(rows >= 3, `only ${rows} rows of buttons read`);
});

// A <Text> given nothing, or only a colour or a margin, draws in the phone's own font, not the app's.
// Text inside a <Text> takes the outer one's font; a spread ({...headline}) carries its own style.
test('no line of words is left in the phone\'s own font', () => {
  const ownFontless = (style: string) => {
    const body = style.replace(/^\{|\}$/g, '').trim();
    return (body === '' || body.startsWith('{') || /^\[\s*\{/.test(body)) && !/font|\.\.\.type\./i.test(body);
  };
  let read = 0;
  for (const file of screens) {
    for (const t of tags(file)) {
      if (t.name !== 'Text') continue;
      let outer: ts.Node | undefined = t.node.parent;
      while (outer && !(ts.isJsxElement(outer) && outer.openingElement.tagName.getText() === 'Text')) outer = outer.parent;
      const open = ts.isJsxElement(t.node) ? t.node.openingElement : t.node;
      if (outer || open.attributes.properties.some(ts.isJsxSpreadAttribute)) continue;
      read++;
      assert.ok(!ownFontless(t.attrs.style ?? ''), `${file}: ${t.node.getText().slice(0, 120)}`);
    }
  }
  assert.ok(read >= 100, `only ${read} lines of words read`);
});
