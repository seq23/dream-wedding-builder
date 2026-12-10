// One home for the parsing the repo used to hand-roll with regexes (code scanning,
// Dec 2026: 21 alerts were copies of the same few homemade cleanups).
//
//   HTML       a real parser (htmlparser2), never a tag regex: `</script >`, `<!--->`,
//              unquoted attributes and nested markup are what regexes get wrong.
//   Entities   one decode by the `entities` library, never a chain of .replace calls
//              (a chain decodes `&amp;lt;` twice).
//   Hosts      `new URL(x).hostname`, matched exactly or as a dot-suffix, never a
//              substring: `evilpinterest.com` and `x.com/?pinterest.com` are not ours.
//   Code       JSON written into generated JavaScript is escaped for `<`, `>`, `/` and
//              the two JS line terminators, so a value can never close the script.
import { parseDocument, DomUtils } from 'htmlparser2';
import { decodeHTML } from 'entities';

/** Decodes every HTML entity once (named, decimal and hex). */
export function decodeEntities(text) {
  return decodeHTML(String(text ?? ''));
}

/** The lowercased hostname of a URL, without a leading www.; '' when it is not a URL. */
export function hostOf(url) {
  try { return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

/** True when the URL's host is `domain` itself or a subdomain of it. */
export function hostIs(url, domain) {
  const host = hostOf(url);
  const want = String(domain ?? '').toLowerCase().replace(/^www\./, '');
  return Boolean(host && want) && (host === want || host.endsWith(`.${want}`));
}

const JS_UNSAFE = { '<': '\\u003C', '>': '\\u003E', '/': '\\u002F', '\u2028': '\\u2028', '\u2029': '\\u2029' };
/** JSON.stringify, made safe to paste into generated JavaScript or an inline <script>. */
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/[<>/\u2028\u2029]/g, (ch) => JS_UNSAFE[ch]);
}

const parse = (html) => parseDocument(String(html ?? ''), { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true });
const INERT = new Set(['template', 'noscript']);
const isInert = (el) => { for (let p = el.parent; p; p = p.parent) if (INERT.has(p.name)) return true; return false; };

/**
 * Every <script> element: { attrs, text, inert }. attrs are decoded and lowercased by
 * name; inert is true inside <template> or <noscript>, where a script never runs.
 * Markup inside a comment is a comment, so it is never returned.
 */
export function scriptElements(html) {
  return DomUtils.getElementsByTagName('script', parse(html).children, true)
    .map((el) => ({ attrs: { ...el.attribs }, text: DomUtils.textContent(el), inert: isInert(el) }));
}

const JS_TYPE = /^(?:module|(?:text|application)\/(?:java|ecma)script)$/i;
/** True when a <script> would run in a browser: not inert, and no type, or a JavaScript type. */
export function isEnabledScript(script) {
  const type = (script.attrs.type ?? '').trim();
  return !script.inert && (!type || JS_TYPE.test(type));
}

/** The raw text of each <script type="application/ld+json"> block, in document order. */
export function jsonLdBlocks(html) {
  return scriptElements(html).filter((s) => (s.attrs.type ?? '').trim().toLowerCase() === 'application/ld+json').map((s) => s.text);
}

const CLARITY_SRC = /clarity\.ms|clarity\.js|\/clarity[-.]/i;
/**
 * The Search Readiness auditor's `loadsClarity` rule: only an ENABLED <script> loads a
 * recorder. A <link rel="preload"> runs nothing, and a comment, <template> or <noscript>
 * is inert.
 */
export function loadsClarity(html) {
  return scriptElements(html).filter(isEnabledScript)
    .some((s) => (s.attrs.src ? CLARITY_SRC.test(s.attrs.src) : CLARITY_SRC.test(s.text)));
}

const HIDDEN = new Set(['script', 'style']);
const textOf = (nodes) => {
  const out = [];
  const walk = (list) => {
    for (const node of list) {
      if (node.type === 'text') out.push(node.data);
      else if (node.children && !HIDDEN.has(node.name)) walk(node.children);
    }
  };
  walk(nodes);
  return out.join(' ').replace(/\s+/g, ' ').trim();
};

/** What a reader sees: the text outside <script> and <style>, entities decoded, spaces collapsed. */
export function visibleText(html) {
  return textOf(parse(html).children);
}

/** The visible text of each element with this tag name, in document order. */
export function elementTexts(html, tag) {
  return DomUtils.getElementsByTagName(String(tag).toLowerCase(), parse(html).children, true).map((el) => textOf(el.children));
}
