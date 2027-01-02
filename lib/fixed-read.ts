// The fixed-list answer for step 2 of the free journey ("your wedding, described"): no
// model, no network, never fails. Split out of lib/wedding-read.ts (11 Dec 2026) so the phone
// app can build the same answer itself when the website's read fails or is slow (a couple on
// a bad connection must still reach step 2; device gate run 48716423556). Nothing here may
// import model, key or database code: apps/mobile bundles this file through @core/fixed-read.
import { trends } from '@/data/trends';
import type { Trend } from '@/data/types';
import { venueExamples } from '@/data/planning';
import { rankVenueTypes, isDestination } from '@/lib/venue-fit';
import { SEASONS, SETTINGS, MOODS, LOVES, BUDGETS, WEDDING_COLOURS, MAX_COLOURS, herSwatches, traditionList, type Answers, type Swatch, type WeddingRead } from '@/lib/wedding-read-shared';

export const WISH_MAX = 400;
export const MAX_PHOTOS = 3;

// ---- What she told us ---------------------------------------------------------
export const oneOf = <T extends readonly string[]>(list: T, v: unknown): string => (typeof v === 'string' && (list as readonly string[]).includes(v) ? v : '');
export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const HEX = /^#[0-9a-f]{6}$/i;

/** Keeps only what the form can send, in the sizes it can send it. Never throws. */
export function cleanAnswers(raw: unknown): Answers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const f = (r.facts && typeof r.facts === 'object' ? r.facts : {}) as Record<string, unknown>;
  const guests = Number(String(f.guests ?? '').replace(/[^0-9]/g, ''));
  const photos = (Array.isArray(r.photos) ? r.photos : []).slice(0, MAX_PHOTOS).map(p => {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    return {
      loves: [...new Set((Array.isArray(o.loves) ? o.loves : []).map(l => oneOf(LOVES, l)).filter(Boolean))],
      colours: (Array.isArray(o.colours) ? o.colours : []).filter((c): c is string => typeof c === 'string' && HEX.test(c)).slice(0, 5)
    };
  });
  return {
    path: r.path === 'idea' ? 'idea' : 'dk',
    wish: r.path === 'idea' ? text(r.wish, WISH_MAX) : '',
    colours: [...new Set((Array.isArray(r.colours) ? r.colours : []).map(c => oneOf(WEDDING_COLOURS.map(w => w.name), c)).filter(Boolean))].slice(0, MAX_COLOURS),
    season: oneOf(SEASONS, r.season),
    setting: oneOf(SETTINGS, r.setting),
    moods: [...new Set((Array.isArray(r.moods) ? r.moods : []).map(m => oneOf(MOODS, m)).filter(Boolean))],
    photos,
    where: text(f.where, 60),
    guests: Number.isInteger(guests) && guests >= 2 && guests <= 2000 ? guests : null,
    budget: oneOf(BUDGETS, f.budget),
    tradition: traditionList(f.tradition).join(', '),
    venueBooked: f.venueBooked === true,
    dateSet: f.dateSet === true
  };
}

/** Only what she said or tapped: the words an idea must trace back to. Never the model's words. */
export function herWords(a: Answers): string {
  return [a.wish, a.season === 'Not sure' ? '' : a.season, a.setting, ...a.moods, ...a.photos.flatMap(p => p.loves), traditionList(a.tradition).filter(t => t !== 'Other').join(' ')].filter(Boolean).join(' ').toLowerCase();
}

// ---- Tracing ideas to her words -------------------------------------------------
export const words = (list: string[]) => new RegExp(`\\b(?:${list.map(w => w.replace(/[-\s]/g, '[- ]')).join('|')})(?:s|es)?\\b`, 'i');

// An idea carrying a culture or a place is offered only when she named it. The
// sample caught Italian ideas given to a bride who never said Italian (13 Nov 2026).
export const MARKERS: Record<string, { her: RegExp; idea: RegExp }> = {
  italian: { her: words(['italian', 'italy', 'tuscan', 'tuscany', 'amalfi', 'sicilian', 'roman', 'villa', 'aperitivo', 'gelato', 'pasta']), idea: words(['italian', 'italy', 'tuscan', 'aperitivo', 'spritz', 'burrata', 'mozzarella', 'pasta', 'gelato', 'affogato', 'tiramisu', 'limoncello', 'villa', 'olive oil']) },
  mexican: { her: words(['mexican', 'mexico', 'latin', 'latina', 'latino', 'hispanic', 'mariachi', 'taco']), idea: words(['mexican', 'mariachi', 'taco', 'tequila']) },
  japanese: { her: words(['japanese', 'japan', 'sushi']), idea: words(['japanese', 'sushi', 'hand-roll', 'omakase']) },
  spanish: { her: words(['spanish', 'spain', 'flamenco', 'andalusian']), idea: words(['flamenco', 'spanish']) },
  chinese: { her: words(['chinese', 'china', 'tea ceremony', 'fortune cookie']), idea: words(['chinese', 'fortune-cookie', 'fortune cookie']) },
  gospel: { her: words(['gospel', 'church', 'choir', 'faith', 'christian', 'baptist', 'catholic', 'soul']), idea: words(['gospel']) },
  beach: { her: words(['beach', 'coast', 'coastal', 'ocean', 'seaside', 'lake', 'island', 'pool']), idea: words(['beach', 'poolside', 'boat']) },
  oyster: { her: words(['oyster', 'seafood', 'coastal', 'raw bar', 'lobster', 'caviar']), idea: words(['oyster', 'caviar', 'lobster']) },
  mystic: { her: words(['tarot', 'astrology', 'zodiac', 'witchy', 'mystic', 'celestial', 'moon', 'stars']), idea: words(['tarot', 'astrology']) }
};

// What she said or tapped, and what in an idea answers it.
export const THEMES: Record<string, { her: RegExp; idea: RegExp }> = {
  garden: { her: words(['garden', 'botanical', 'greenery', 'flower', 'floral', 'bloom', 'meadow', 'the flowers']), idea: words(['garden', 'floral', 'flower', 'herb', 'meadow', 'petal', 'botanical', 'greenery', 'bloom']) },
  outdoor: { her: words(['outdoor', 'outdoors', 'outside', 'open-air', 'backyard', 'park', 'lawn', 'tent', 'field', 'under the stars', 'garden', 'farm']), idea: words(['outdoor', 'garden', 'meadow', 'parasol', 'field', 'sunset', 'tent', 'lawn']) },
  indoor: { her: words(['indoor', 'indoors', 'inside', 'ballroom', 'hall', 'loft', 'library', 'museum']), idea: words(['ballroom', 'room', 'draped', 'ceiling', 'lamp', 'library', 'hotel', 'club']) },
  relaxed: { her: words(['relaxed', 'casual', 'laid-back', 'chill', 'easy', 'backyard', 'picnic', 'family-style', 'low-key', 'cozy']), idea: words(['dinner-party', 'family-style', 'comfort', 'brunch', 'picnic', 'late-night', 'lounge', 'grilled cheese', 'postcard', 'casual', 'relaxed', 'welcome party']) },
  elegant: { her: words(['elegant', 'formal', 'black tie', 'classic', 'glam', 'glamorous', 'luxury', 'luxe', 'chic', 'sophisticated', 'timeless', 'villa', 'estate']), idea: words(['champagne', 'caviar', 'martini', 'candlelit', 'crystal', 'mirrored', 'opera', 'string quartet', 'pearl', 'chic', 'draped', 'elegant', 'calligraphy', 'supper club']) },
  city: { her: words(['city', 'urban', 'downtown', 'rooftop', 'loft', 'modern', 'industrial', 'nightlife']), idea: words(['martini', 'club', 'hotel', 'paparazzi', 'magazine', 'rooftop', 'silent disco', 'flash-photo', 'flash photo', 'newspaper']) },
  rustic: { her: words(['rustic', 'barn', 'farm', 'country', 'ranch', 'woodland', 'boho', 'cottage', 'harvest']), idea: words(['vintage', 'farm', 'vegetable', 'herb', 'wood', 'rustic', 'mismatched', 'harvest', 'lantern']) },
  cultural: { her: words(['cultural', 'culture', 'tradition', 'traditional', 'heritage', 'roots', 'catholic', 'jewish', 'hindu', 'muslim', 'nikah', 'nigerian', 'mexican', 'chinese', 'tea ceremony', 'sikh', 'anand karaj', 'protestant', 'christian']), idea: words(['cultural', 'tradition', 'heritage', 'choir', 'flamenco', 'mariachi', 'blessing', 'procession', 'family/friend']) },
  party: { her: words(['party', 'dance', 'dancing', 'dj', 'band', 'fun', 'late night', 'club', 'celebration']), idea: words(['dance floor', 'dj', 'band', 'after-party', 'karaoke', 'disco', 'sax', 'confetti', 'party', 'late-night', 'photo booth']) },
  intimate: { her: words(['intimate', 'small', 'tiny', 'cozy', 'close', 'micro', 'elopement', 'few']), idea: words(['dinner-party', 'handwritten', 'note', 'letter', 'tiny', 'supper', 'private', 'intimate', 'vows']) },
  light: { her: words(['candle', 'candlelit', 'candlelight', 'lights', 'lighting', 'glow', 'the light', 'evening', 'night', 'string lights', 'lantern', 'sunset']), idea: words(['candle', 'candlelit', 'lamp', 'lighting', 'sunset', 'night', 'glow']) },
  table: { her: words(['table', 'tablescape', 'dinner', 'long table', 'linen', 'the table', 'place setting']), idea: words(['table', 'tablescape', 'dinner', 'centerpiece', 'menu', 'place', 'linen', 'tablecloth', 'runner']) },
  food: { her: words(['food', 'foodie', 'menu', 'eat', 'dessert', 'cake', 'cocktail', 'drinks', 'bar', 'brunch', 'wine', 'coffee']), idea: words(['bar', 'station', 'cart', 'tray', 'dinner', 'dessert', 'cake', 'cocktail', 'bread', 'menu', 'tasting', 'espresso']) },
  photo: { her: words(['photo', 'photos', 'photography', 'memories', 'memory', 'film', 'camera']), idea: words(['photo', 'polaroid', 'camera', 'film', 'video', 'booth', 'portrait']) },
  fashion: { her: words(['dress', 'the dress', 'outfit', 'outfits', 'the outfits', 'attire', 'fashion', 'style', 'gown', 'suit']), idea: words(['hat', 'lipstick', 'boutonniere', 'charm', 'embroidery', 'perfume']) },
  music: { her: words(['music', 'band', 'live music', 'jazz', 'soul', 'choir', 'singer', 'sax', 'blues', 'strings']), idea: words(['band', 'sax', 'choir', 'quartet', 'opera', 'dj', 'singer', 'song', 'music']) },
  fall: { her: words(['fall', 'autumn', 'september', 'october', 'november']), idea: words(['harvest', 'autumn', 'comfort', 'candle', 'espresso']) },
  winter: { her: words(['winter', 'december', 'january', 'february', 'holiday', 'christmas', 'snow']), idea: words(['candle', 'comfort', 'soup', 'espresso', 'velvet']) },
  spring: { her: words(['spring', 'march', 'april', 'may']), idea: words(['flower', 'floral', 'petal', 'meadow', 'garden', 'pressed-flower']) },
  summer: { her: words(['summer', 'june', 'july', 'august', 'sunny']), idea: words(['sunset', 'cooling', 'parasol', 'spritz', 'gelato', 'outdoor', 'fan']) }
};

const ideaText = (t: Trend) => `${t.name} ${t.description}`.toLowerCase();
const DESTINATION_CATEGORY = 'Destination / Weekend Wow Moments';

/** How strongly an idea traces to her words: 0 means it does not, and it is never offered. */
export function traceScore(t: Trend, her: string): number {
  const idea = ideaText(t);
  let markerHits = 0;
  for (const m of Object.values(MARKERS)) {
    if (!m.idea.test(idea)) continue;
    if (!m.her.test(her)) return 0;
    markerHits++;
  }
  if (t.category === DESTINATION_CATEGORY && !isDestination(her) && !/\bweekend\b/.test(her)) return 0;
  let score = markerHits * 3;
  for (const th of Object.values(THEMES)) if (th.her.test(her) && th.idea.test(idea)) score++;
  // Her own words, four letters or more, that appear in the idea itself.
  for (const w of new Set(her.match(/[a-z]{4,}/g) ?? [])) if (!STOP.has(w) && new RegExp(`\\b${w.replace(/s$/, '')}s?\\b`).test(idea)) score++;
  return score;
}
const STOP = new Set(['with', 'that', 'this', 'want', 'wanted', 'like', 'feel', 'feeling', 'about', 'people', 'guests', 'wedding', 'some', 'very', 'really', 'have', 'just', 'from', 'into', 'more', 'less', 'lots', 'kind', 'sort', 'something', 'maybe', 'would', 'love', 'their', 'there', 'where', 'what', 'when', 'your', 'ours', 'them', 'they', 'sure', 'either', 'other', 'the table', 'place', 'table', 'light', 'dress', 'outfits', 'flowers']);

/** The ideas she may be offered, best traced first. */
export function tracedIdeas(a: Answers, limit = 24): { trend: Trend; score: number }[] {
  const her = herWords(a);
  return trends.map(trend => ({ trend, score: traceScore(trend, her) })).filter(x => x.score > 0)
    .sort((x, y) => y.score - x.score || (PRESSURE[x.trend.budgetPressure ?? 'Medium'] - PRESSURE[y.trend.budgetPressure ?? 'Medium']))
    .slice(0, limit);
}
const PRESSURE = { Low: 0, Medium: 1, High: 2 } as const;
export const costLevel = (t: Trend) => `${t.budgetPressure ?? 'Medium'} cost`;

// ---- The answer -------------------------------------------------------------------

/** Venue types she may be offered: from our list, sorted by her answers, never a destination type unless she named one. */
export function venueOptions(a: Answers) {
  const ranking = rankVenueTypes({ locations: a.where, guestCount: a.guests ? String(a.guests) : '', ownVibeWords: [a.wish, ...a.moods].join(' '), settings: a.setting && a.setting !== 'Either' ? [a.setting.toLowerCase()] : [] }, venueExamples);
  return ranking.shown.map(s => s.venue);
}


// ---- The fixed-list answer (no model; always available) ---------------------------
const PALETTES: Record<string, { name: string; hex: string }[]> = {
  Spring: [{ name: 'Fresh green', hex: '#8FB98B' }, { name: 'Butter', hex: '#F3E3A1' }, { name: 'Lilac', hex: '#C8B6E2' }, { name: 'Ivory', hex: '#FAF7F2' }, { name: 'Sky', hex: '#A9C7E8' }],
  Summer: [{ name: 'Coral', hex: '#F28C6B' }, { name: 'Sea blue', hex: '#2E86AB' }, { name: 'Lemon', hex: '#F4D35E' }, { name: 'White', hex: '#FFFFFF' }, { name: 'Leaf green', hex: '#4C8C4A' }],
  Fall: [{ name: 'Amber', hex: '#D9822B' }, { name: 'Olive', hex: '#556B2F' }, { name: 'Cream', hex: '#FDFBF7' }, { name: 'Terracotta', hex: '#CC6633' }, { name: 'Charcoal', hex: '#333333' }],
  Winter: [{ name: 'Deep green', hex: '#1F4D3A' }, { name: 'Burgundy', hex: '#6D1A36' }, { name: 'Silver', hex: '#C0C0C0' }, { name: 'Midnight', hex: '#1B1F3B' }, { name: 'Snow', hex: '#F7F7F7' }],
  '': [{ name: 'Ivory', hex: '#FAF7F2' }, { name: 'Warm stone', hex: '#D3C2B1' }, { name: 'Deep green', hex: '#2F4F3A' }, { name: 'Candle gold', hex: '#E3B35A' }, { name: 'Midnight', hex: '#1B1F3B' }]
};
const DIRECTIONS: Record<string, { name: string; what: string }> = {
  Relaxed: { name: 'Long tables, easy evening', what: 'Seat everyone at long tables and serve the food family-style, so the evening runs at a talking pace. Keep the decor to greenery and candles so nothing feels staged.' },
  Elegant: { name: 'Candlelight and clean lines', what: 'Keep the colors few and let candlelight do most of the work. Choose one statement moment, such as the table setting or the cake, rather than many small ones.' },
  Garden: { name: 'Garden layers', what: 'Use potted plants, herbs and loose seasonal flowers so the space feels grown rather than decorated. Leave open lawn or floor for guests to move around.' },
  City: { name: 'A night out in town', what: 'Lean on the room itself: good lighting, a cocktail hour that feels like a night out, and music that builds as the night goes on.' },
  Rustic: { name: 'Wood, linen and lanterns', what: 'Bare wood tables, linen runners and lantern light give a warm, handmade feel. Keep the flowers loose and true to the season.' },
  Cultural: { name: 'Your traditions at the center', what: 'Build the day around the rituals, food and music your families know, and let the decor support them. Ask the elders which moments matter most to them.' },
  Party: { name: 'Dance floor first', what: 'Plan the evening around the dancing: a short dinner, early speeches and a floor that opens on time. Put the money into the music and the lighting.' },
  Intimate: { name: 'Small and close', what: 'With fewer guests, every place can be personal: a handwritten note, one shared table, a toast from anyone who wants to give one.' }
};
const THEME_TO_MOOD: Record<string, string> = { garden: 'Garden', outdoor: 'Garden', rustic: 'Rustic', elegant: 'Elegant', light: 'Elegant', city: 'City', party: 'Party', music: 'Party', intimate: 'Intimate', cultural: 'Cultural', relaxed: 'Relaxed', table: 'Relaxed', food: 'Relaxed' };
const DETAILS: Record<string, string[]> = {
  Relaxed: ['Long wooden tables with simple linen runners', 'Family-style platters passed down each table'],
  Elegant: ['Pillar candles in clear glass down every table', 'One statement arrangement at the head table'],
  Garden: ['Low arrangements of seasonal flowers and herbs', 'Potted greenery lining the aisle'],
  City: ['Warm uplighting on the walls of the room', 'A signature cocktail served as guests arrive'],
  Rustic: ['Lanterns along the paths and on the tables', 'Bare wood tables with mismatched vintage chairs'],
  Cultural: ['A family recipe on the menu, named on the card', 'Music from both families during dinner'],
  Party: ['A dance floor that opens straight after dinner', 'Late-night snacks when the dancing peaks'],
  Intimate: ['A handwritten note at every place', 'One long shared table for everyone']
};

export function moodsFor(a: Answers): string[] {
  if (a.moods.length) return a.moods;
  const her = herWords(a);
  const out: string[] = [];
  for (const [theme, th] of Object.entries(THEMES)) { const m = THEME_TO_MOOD[theme]; if (m && th.her.test(her) && !out.includes(m)) out.push(m); }
  if (traditionList(a.tradition).some(t => t !== 'Civil, not religious') && !out.includes('Cultural')) out.unshift('Cultural');
  return out.length ? out : ['Relaxed', 'Elegant'];
}

// A short label for a culture or setting her own words named, for the fixed-list headline.
const MARKER_LABEL: Record<string, string> = { italian: 'an Italian feel', mexican: 'a Mexican feel', japanese: 'a Japanese feel', spanish: 'a Spanish feel', chinese: 'a Chinese feel', gospel: 'a gospel feel', beach: 'a beach feel', oyster: 'a seaside feel', mystic: 'a mystical feel' };

/** A sentence about her wedding built from the parsed answers, never her raw typing
 * ("An elegant wedding with an Italian feel, outdoors, for 100."). */
export function headlineFor(a: Answers): string {
  const her = herWords(a);
  const words = a.path === 'idea' ? Object.entries(MARKERS).filter(([, m]) => m.her.test(her)).map(([k]) => MARKER_LABEL[k]).filter(Boolean).slice(0, 1) : [];
  const moods = (a.moods.length ? a.moods : a.path === 'idea' && a.wish ? moodsFor(a) : []).map(m => m.toLowerCase());
  const base = moods.length ? `${/^[aeiou]/i.test(moods[0]) ? 'An' : 'A'} ${moods.slice(0, 2).join(', ')} wedding` : words.length ? 'A wedding' : 'Your wedding';
  const feel = words.length ? `${base} with ${words[0]}` : base;
  const setting = a.setting === 'Outdoors' || (a.path === 'idea' && !a.setting && THEMES.outdoor.her.test(her)) ? 'outdoors'
    : a.setting === 'Indoors' || (a.path === 'idea' && !a.setting && THEMES.indoor.her.test(her)) ? 'indoors' : '';
  const typedGuests = a.path === 'idea' ? Number(a.wish.match(/\b(\d{2,4})\s*(?:people|guests|of us)\b/i)?.[1] ?? 0) : 0;
  const guests = a.guests ?? (typedGuests >= 2 && typedGuests <= 2000 ? typedGuests : null);
  const rest = [setting, a.where ? `in ${a.where}` : '', a.season && a.season !== 'Not sure' ? `in the ${a.season.toLowerCase()}` : ''].filter(Boolean).join(' ');
  return `${feel}${rest ? `${words.length ? ', ' : ' '}${rest}` : ''}${guests ? `, for ${guests}` : ''}.`;
}

// Plain names for colours read from her photos, so the fixed-list answer can show her own colours.
const COLOUR_NAMES: [string, number, number, number][] = [
  ['Burgundy', 128, 0, 32], ['Wine', 94, 25, 40], ['Brick red', 170, 60, 50], ['Coral', 242, 140, 107], ['Terracotta', 204, 102, 51], ['Rust', 183, 65, 14],
  ['Tan', 210, 180, 140], ['Sand', 222, 200, 160], ['Cream', 253, 251, 247], ['Ivory', 250, 247, 242], ['White', 255, 255, 255], ['Warm gray', 160, 150, 140],
  ['Charcoal', 51, 51, 51], ['Black', 10, 10, 10], ['Brown', 110, 75, 45], ['Gold', 200, 160, 60], ['Butter', 243, 227, 161], ['Lemon', 244, 211, 94],
  ['Forest green', 30, 80, 45], ['Deep green', 1, 68, 33], ['Olive', 85, 107, 47], ['Sage', 156, 175, 136], ['Leaf green', 76, 140, 74], ['Fresh green', 143, 185, 139],
  ['Navy', 31, 42, 68], ['Sea blue', 46, 134, 171], ['Sky', 169, 199, 232], ['Dusty blue', 120, 150, 180], ['Lilac', 200, 182, 226], ['Plum', 110, 50, 90], ['Pink', 230, 170, 180]
];
function photoPalette(a: Answers): { name: string; hex: string }[] | null {
  const hexes = [...new Set(a.photos.flatMap(p => p.colours))].slice(0, 5);
  if (!hexes.length) return null;
  return hexes.map(hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const name = COLOUR_NAMES.reduce((best, c) => Math.hypot(c[1] - r, c[2] - g, c[3] - b) < Math.hypot(best[1] - r, best[2] - g, best[3] - b) ? c : best)[0];
    return { name, hex };
  });
}

const listWords = (names: string[]) => { const w = names.map(n => n.toLowerCase()); return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] ?? ''; };

const PALETTE_NAMES: Record<string, string> = { Spring: 'Spring garden', Summer: 'Bright summer', Fall: 'Autumn warmth', Winter: 'Deep winter', '': 'Candlelit neutrals' };
const sameColour = (x: Swatch, y: Swatch) => x.name.toLowerCase() === y.name.toLowerCase() || (HEX.test(x.hex) && HEX.test(y.hex) &&
  Math.hypot(...[1, 3, 5].map(i => parseInt(x.hex.slice(i, i + 2), 16) - parseInt(y.hex.slice(i, i + 2), 16))) < 24);

/** Every answer's colours, whoever wrote the rest. Her chosen colours are copied from her
 * answers unchanged and the read may add at most two that go with them; with none chosen
 * she gets three palettes to try and nothing is called hers. */
export function withColours(read: WeddingRead, a: Answers): WeddingRead {
  const yours = herSwatches(a.colours);
  const palette = read.colours.filter(c => HEX.test(c.hex));
  if (yours.length) {
    const goesWith: Swatch[] = [];
    for (const c of [...palette, ...(PALETTES[a.season === 'Not sure' ? '' : a.season] ?? PALETTES[''])]) {
      if (goesWith.length < 2 && ![...yours, ...goesWith].some(y => sameColour(y, c))) goesWith.push({ name: c.name, hex: c.hex });
    }
    return { ...read, yourColours: yours, goesWith, colourIdeas: [] };
  }
  const ideas: { name: string; colours: Swatch[] }[] = [];
  const add = (name: string, colours: Swatch[]) => {
    if (ideas.length < 3 && colours.length >= 3 && !ideas.some(i => i.name === name || sameColour(i.colours[0], colours[0]))) ideas.push({ name, colours: colours.slice(0, 5) });
  };
  const fromPhotos = photoPalette(a);
  if (fromPhotos && fromPhotos.length >= 3) add('From your photos', fromPhotos);
  add(read.by === 'ai' ? 'Made for your answers' : 'Made from your answers', palette);
  const season = a.season === 'Not sure' ? '' : a.season;
  for (const key of [season, '', 'Spring', 'Summer', 'Fall', 'Winter']) add(PALETTE_NAMES[key], PALETTES[key]);
  return { ...read, yourColours: [], goesWith: [], colourIdeas: ideas };
}

/** The plainer answer from our own lists: no model, no network, never fails. */
export function fixedRead(a: Answers): WeddingRead {
  const moods = moodsFor(a);
  const venues = a.venueBooked ? [] : venueOptions(a).slice(0, 3);
  const ideas = tracedIdeas(a, 4);
  const her = herWords(a);
  const guestsLine = a.guests ? ` for about ${a.guests} guests` : '';
  const farAway = isDestination(her) && a.where;
  return {
    by: 'fixed',
    headline: headlineFor(a),
    read: `Put together${guestsLine} from your answers, using fixed lists, without AI. It leans ${moods.slice(0, 2).map(m => m.toLowerCase()).join(' and ')}${a.colours.length ? `, built around your colors: ${listWords(a.colours)}` : ''}, and everything below can change as you decide more.`,
    directions: [...moods, 'Relaxed', 'Elegant'].filter((m, i, l) => l.indexOf(m) === i).slice(0, 2).map(m => DIRECTIONS[m]),
    colours: photoPalette(a) ?? PALETTES[a.season === 'Not sure' ? '' : a.season] ?? PALETTES[''],
    venueTypes: venues.map(v => ({ id: v.id, name: v.name, why: v.goodFor })),
    ideas: ideas.map(({ trend }) => ({ id: trend.id, name: trend.name, cost: costLevel(trend), why: trend.whyItStandsOut ?? trend.description })),
    details: [...(a.colours.length ? [`Linens, ribbon and flowers in your colors: ${listWords(a.colours)}.`] : []), ...moods.flatMap(m => DETAILS[m] ?? [])].slice(0, 5),
    ask: [
      ...(venues[0] ? venues[0].ask.slice(0, 2).map(x => `Ask each venue about ${x}.`) : ['Ask your venue what is included and what you must hire in.']),
      'Ask the caterer what family-style, buffet and plated service each change.',
      'Ask the florist which flowers are in season in your month.'
    ].slice(0, 4),
    honest: a.budget === 'Under $10,000' && (a.guests ?? 0) >= 100
      ? `With that budget and about ${a.guests} guests, food and drink will take most of it; a lunch reception or a shorter evening keeps the feel.`
      : farAway ? 'A faraway feel costs least when it comes from light, food and greenery close to home, not from travel.' : '',
    photoNotes: []
  };
}
