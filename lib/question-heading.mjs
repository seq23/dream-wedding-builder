// Every H2 a reader sees is phrased as the question it answers (Search Readiness b3:
// "H2s phrased as the questions people ask"). The weekly sample of 3 December 2026
// failed b3 on 14 of 16 pages across all four sites, and the cause was shared: the
// templates printed block labels ("Quick answer", "Working view", "Frequently asked
// questions", "Related guides") and authored statement headings verbatim. This module
// is the one place a heading becomes a question. The app templates call it through
// lib/question-heading.ts, and scripts/seo/normalize_question_entity.mjs applies it to
// the H2s of the engine-written /questions/ pages before they are committed.
//
// Section headings are authored as statements ("One row per guest, always") or as
// imperatives ("Build from venue capacity rules"). Only an imperative can be turned
// into "How do I ...?" and still be a sentence; prefixing a statement produced
// headings such as "How do I one row per guest, always?" on the live sites. A
// statement is looked up in AUTHORED_QUESTIONS below, a reviewed map from the authored
// wording to its question, so the frozen content records keep their words. One the
// map does not know keeps its wording, and tests/unit/question-heading.test.tsx fails
// on it for every hub, guide, landing and product page.

export const IMPERATIVE = new Set([
  'adapt', 'add', 'agree', 'anchor', 'ask', 'assign', 'book', 'budget', 'build', 'calculate', 'check', 'choose', 'close',
  'collect', 'compare', 'confirm', 'create', 'customize', 'decide', 'define', 'design', 'distribute', 'end', 'establish', 'finalize', 'finish',
  'freeze', 'give', 'handle', 'issue', 'keep', 'list', 'make', 'manage', 'map', 'model', 'move', 'name', 'organize', 'pack', 'place', 'plan', 'prepare',
  'preserve', 'print', 'protect', 'reconcile', 'record', 'rehearse', 'review', 'schedule', 'separate', 'sequence', 'set',
  'settle', 'share', 'start', 'test', 'total', 'track', 'turn', 'update', 'use', 'work', 'write',
]);

// The labels the templates themselves print. Keys are the label as written in the
// template; the value is what a reader sees.
export const BLOCK_QUESTIONS = Object.freeze({
  'Quick answer': 'What is the quick answer?',
  'The short answer': 'What is the short answer?',
  'Working view': 'What does the plan look like at a glance?',
  'Frequently asked questions': 'What else do couples ask?',
  'Related guides': 'Which guides should I read next?',
  'Related planning questions': 'Which related questions should I read next?',
  'Related questions': 'Which related questions should I read next?',
  'Also on this site': 'What else on this site can help?',
  'Sources': 'Which sources should I check?',
  'What the sources say': 'What do the sources say?',
  'Now answer it for your wedding': 'How do I answer it for my wedding?',
  'What this page recommends': 'What does this page recommend?',
  'Actual previews from the paid PDF and workbook': 'What do the paid PDF and workbook look like?',
  'What is shown—and what stays protected': 'What is shown, and what stays protected?',
  'What this product helps you finish': 'What does this product help me finish?',
  'From purchase to working handoff': 'How do I get from purchase to a working handoff?',
  'Read the planning method': 'Where can I read the planning method?',
  'Best supporting guides': 'Which guides support this tool?',
  'Plan it from one checklist': 'Can I plan it all from one checklist?',
});

// Authored statement headings (data/authority/content_registry.json, data/seo/hub_pages.json,
// data/planner-landings.ts, including table captions) and the question each answers.
// Reviewed one by one on 3 December 2026 against the section it heads.
export const AUTHORED_QUESTIONS = Object.freeze({
  // hub pages
  'What the paid download includes': 'What does the paid download include?',
  'What the preview proves — and what it does not': 'What does the preview prove, and what does it not?',
  'Foundation': 'What belongs in the foundation stage?',
  'Booking and build': 'What gets booked and built next?',
  'One person, one record': 'Why does each guest need exactly one record?',
  'What the book already gave you': 'What did the book already give me?',
  'What the paid workbook adds': 'What does the paid workbook add?',
  'How readers use the book and the files together': 'How do readers use the book and the files together?',
  'There is still no vendor-questions product, and the suite does not add one': 'Is there a vendor-questions product?',
  'Where the money answers land: the Wedding Budget Spreadsheet': 'Where do the money answers land?',
  'There is no separate guest-list product; the guest master is a sheet inside the seating tool': 'Is there a separate guest-list product?',
  'Dream Wedding Operations Suite': 'What does the Dream Wedding Operations Suite include?',
  // guides
  'Four decisions block everything downstream': 'Which four decisions block everything downstream?',
  'The template is a data structure before it is a diagram': 'Why is the template a data structure before it is a diagram?',
  'One row per guest, always': 'Why does every guest get exactly one row?',
  'Two outputs, one source': 'How do two outputs come from one source?',
  'Five fields per row, or it is not a template': 'Which five fields does every row need?',
  'Six columns, because one number answers nothing': 'Which six columns does a wedding budget need?',
  'The guest list rule that prevents the worst outcome': 'Which guest list rule prevents the worst outcome?',
  'Gifts are a records problem': 'Why are gifts a records problem?',
  'Two bags, because they live in different places': 'Why pack two bags instead of one?',
  'A kit without a named carrier is not a plan': 'Who carries the kit on the day?',
  'The handover is the job': 'Why is the handover the real job?',
  'Decision authority is what you are actually buying': 'What am I actually buying?',
  'Contracts, not summaries': 'Why work from contracts, not summaries?',
  // planner landings
  'Why the per-guest number is a poor budget and a good sanity check': 'Why is the per-guest number a poor budget but a good sanity check?',
  'The full sequence, by months remaining': 'What is the full sequence, by months remaining?',
  'The dependency chain most timelines get wrong': 'Which dependency chain do most timelines get wrong?',
  'Tradeoffs that generally work': 'Which tradeoffs generally work?',
  'Tradeoffs that usually cost more than they save': 'Which tradeoffs usually cost more than they save?',
  'What the house has to supply': 'What does the house have to supply?',
  'When a backyard wedding is genuinely cheaper': 'When is a backyard wedding genuinely cheaper?',
  'What a backyard buys that no venue sells': 'What does a backyard give that no venue sells?',
  'The courthouse variant': 'What about a courthouse wedding?',
  'Why the average wedding cost is a bad number': 'Why is the average wedding cost a bad number?',
  'The five numbers that decide everything else': 'Which five numbers decide everything else?',
  'What a first quote will actually contain': 'What will a first quote actually contain?',
  'A plan dated back from your appointment': 'How do I date a plan back from my appointment?',
  'Legal day now, party later': 'Can we do the legal day now and the party later?',
  'The conversation that saves the friendship': 'Which conversation saves the friendship?',
  'If she is also the one running the day': 'What if she is also the one running the day?',
  'Where Dream Wedding fits, and where it does not': 'Where does Dream Wedding fit, and where does it not?',
  'Be fair to the person you ask': 'How do I stay fair to the person I ask?',
  'If your wedding is less than six months away': 'What if my wedding is less than six months away?',
  'Adding your own tasks and traditions': 'How do I add my own tasks and traditions?',
  'What the sources describe for the traditional day': 'What do the sources describe for the traditional day?',
  'Planning both on one calendar': 'How do I plan both on one calendar?',
  'Doing it yourselves': 'Can we do it ourselves?',
  // planner landing table captions
  'All-in planning range by guest count, at published benchmark rates': 'What is the all-in planning range by guest count, at published benchmark rates?',
  'License and ceremony fees at four large offices (read 21 November 2026)': 'What do four large offices charge for the license and ceremony (read 21 November 2026)?',
  'Her jobs by month: expected and optional': 'What are her jobs by month, expected and optional?',
  'Zola and The Knot side by side (read 21 November 2026)': 'How do Zola and The Knot compare side by side (read 21 November 2026)?',
  'What each day usually holds': 'What does each day usually hold?',
  'The traditional split, as a starting point': 'What is the traditional split, as a starting point?',
  'Planner costs by level of service (Joy, updated 12 August 2026)': 'What do planners cost by level of service (Joy, updated 12 August 2026)?',
  // engine-written /questions/ pages committed before search-loop.config.json asked for question headings
  'Building a reliable master timeline and checklist': 'How do I build a reliable master timeline and checklist?',
  'Managing your budget and vendor contracts without help': 'How do I manage the budget and vendor contracts without help?',
  'Handling the wedding day schedule yourself': 'How do I handle the wedding day schedule myself?',
  'Managing the final two months and seating arrangements': 'How do I manage the final two months and seating arrangements?',
  'Twelve to eighteen months before your wedding': 'What happens twelve to eighteen months before the wedding?',
  'Six to nine months before your wedding': 'What happens six to nine months before the wedding?',
  'Three to six months before your wedding': 'What happens three to six months before the wedding?',
  'Power, lighting, and sound for outdoor celebrations': 'What power, lighting, and sound does an outdoor celebration need?',
  'Restrooms, trash, and weather backup plans': 'How do I plan restrooms, trash, and a weather backup?',
  'Rentals, seating plans, and coordination help': 'Which rentals, seating plans, and coordination help do I need?',
  'Before you plan your yard setup': 'What should I check before I plan the yard setup?',
  'Organizing your seating plan and guest list': 'How do I organize the seating plan and guest list?',
  'Why You Need a Dedicated Outdoor Wedding Checklist PDF': 'Why do I need a dedicated outdoor wedding checklist PDF?',
  'Weather and Comfort Planning for Guests': 'How do I plan for guests’ weather and comfort?',
  'Power, Sound, and Lighting Logistics': 'How do I handle power, sound, and lighting?',
  'Permits, Restrooms, and Waste Management': 'How do I handle permits, restrooms, and waste?',
  'Questions to ask before you sign a contract': 'What should I ask before I sign a contract?',
  'Comparing indoor spaces to outdoor grounds': 'How do indoor spaces compare to outdoor grounds?',
  'Organize your venue tasks with a timeline': 'How do I organize venue tasks with a timeline?',
  'Before you sign your venue contract': 'What should I check before I sign the venue contract?',
});

// A direct question that only lacks its question mark ("Who can take each coordinator
// job", "What to bring on the day"). An embedded clause after a wh-word ("What the
// book already gave you", "When a backyard is cheaper") is not one: it needs the map.
const WH = new Set(['what', 'which', 'who', 'when', 'where', 'why', 'how']);
const AUX = new Set(['is', 'are', 'can', 'should', 'do', 'does', 'will']);
const EMBEDDED = new Set(['the', 'a', 'an', 'your', 'you', 'this', 'that', 'these', 'those', 'dream', 'readers', 'it', 'they', 'she', 'he', 'we', 'i']);

const decap = (s) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;
const clean = (s) => s.replace(/[.:]$/, '');

/** The question form of a heading, or the heading itself when it has none. */
export function questionHeading(heading) {
  const text = String(heading ?? '').trim().replace(/^\d+\.\s+/, '');
  if (text.endsWith('?')) return text;
  const mapped = BLOCK_QUESTIONS[text] ?? AUTHORED_QUESTIONS[text];
  if (mapped) return mapped;
  const words = text.split(/\s+/);
  const first = words[0]?.toLowerCase() ?? '';
  const second = words[1]?.toLowerCase() ?? '';
  if (first === 'how' && second === 'to') return `How do I ${clean(words.slice(2).join(' '))}?`;
  if (first === 'tips' && second === 'for') return `What helps with ${clean(words.slice(2).join(' '))}?`;
  if ((WH.has(first) && !EMBEDDED.has(second)) || AUX.has(first)) return `${clean(text)}?`;
  if (IMPERATIVE.has(first)) return `How do I ${decap(clean(text))}?`;
  return text;
}

/** True when the heading a reader sees is a question. */
export const isQuestion = (heading) => questionHeading(heading).endsWith('?');

// For static HTML (the engine-written /questions/ pages; scripts/seo/normalize_question_entity.mjs).
const ABOUT_URL = 'https://weddingplannerfree.com/about';
const decode = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const encode = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Every plain-text H2 as the question it answers; an H2 holding markup is left alone. */
export function questionH2s(html) {
  return html.replace(/<h2(\b[^>]*)>([^<]*)<\/h2>/g, (whole, attrs, inner) => {
    const text = decode(inner).trim();
    const question = questionHeading(text);
    return question === text ? whole : `<h2${attrs}>${encode(question)}</h2>`;
  });
}

/** "Published <date> · Brand" becomes "By <a rel=author>Brand</a> · Published <date>", as components/seo/PageByline prints it. */
export function authorByline(html, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.replace(new RegExp(`(<p class="page-dates">)((?:(?!</p>)[\\s\\S])*?) · ${esc}</p>`), (whole, open, dates) =>
    `${open}By <a href="${ABOUT_URL}" rel="author">${name}</a> · ${dates}</p>`);
}
