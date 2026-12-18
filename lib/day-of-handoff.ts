// Day-of Handoff: what the couple hands their coordinator, MC and DJ (Phase 5).
// The builder (/day-of-handoff) opens from a buyer's signed order link, like /full-plan,
// and keeps everything in that browser. The read-only link (/day-of-handoff/view#h=...)
// carries the whole handoff inside the URL fragment, which browsers never send to a
// server, so nothing about the wedding is stored by us and no one needs an account.
// Anyone holding the link can read it; the builder says so before it copies one.

export const HANDOFF_STORAGE_KEY = 'dwb-day-of-handoff';
/** Who opens the builder: a Handoff Pack buyer, or a suite buyer (the pack replaces the suite's handoff packet). */
export const HANDOFF_PRODUCT_IDS = ['day-of-handoff-pack', 'operations-suite'];
/** Longest link we hand out. Most chat apps and browsers take far more; this keeps it pasteable. */
export const HANDOFF_LINK_MAX = 12000;

export const LIMITS = { run: 60, contacts: 30, names: 30, songs: 40, text: 160, note: 400 } as const;

export type RunRow = { time: string; what: string; who: string; cue: string };
export type ContactRow = { role: string; name: string; phone: string };
export type NameRow = { name: string; sayIt: string; role: string };
export type Handoff = {
  v: 1;
  couple: string;
  date: string;
  venue: string;
  run: RunRow[];
  contacts: ContactRow[];
  names: NameRow[];
  mustPlay: string[];
  doNotPlay: string[];
  mcNotes: string;
  notes: string;
};

export const emptyHandoff = (): Handoff => ({ v: 1, couple: '', date: '', venue: '', run: [], contacts: [], names: [], mustPlay: [], doNotPlay: [], mcNotes: '', notes: '' });

/** A sample filled in for the page that sells the pack and for the empty builder. Invented names only. */
export const sampleHandoff = (): Handoff => ({
  v: 1, couple: 'Ana and Sam', date: '2027-06-12', venue: 'Garden ceremony, barn reception',
  run: [
    { time: '15:30', what: 'Guests seated', who: 'Ushers', cue: 'Prelude playlist' },
    { time: '16:00', what: 'Processional', who: 'Coordinator cues wedding party', cue: 'Song 1 on the must-play list' },
    { time: '16:25', what: 'Recessional, then family photos', who: 'Photographer with the family list', cue: 'Recessional song' },
    { time: '17:30', what: 'Grand entrance', who: 'MC introduces the couple', cue: 'Entrance song' },
    { time: '17:45', what: 'Dinner service', who: 'Caterer', cue: 'Dinner playlist' },
    { time: '18:45', what: 'Toasts: maid of honor, then best man', who: 'MC', cue: 'Mic to the head table' },
    { time: '19:00', what: 'First dance, then open dancing', who: 'DJ', cue: 'First dance song' },
  ],
  contacts: [
    { role: 'Coordinator', name: 'Jordan', phone: '' },
    { role: 'Venue manager', name: 'Pat', phone: '' },
    { role: 'Caterer lead', name: 'Riley', phone: '' },
  ],
  names: [{ name: 'Siobhan', sayIt: 'shuh-VAWN', role: 'Maid of honor' }, { name: 'Nguyen', sayIt: 'nwin', role: 'Best man' }],
  mustPlay: ['Processional: chosen song', 'First dance: chosen song'],
  doNotPlay: ['Chicken Dance'],
  mcNotes: 'Keep each announcement under 30 seconds. Ask guests to stay seated for the toasts.',
  notes: 'Rain plan: ceremony moves into the barn. The coordinator makes the call by 1 PM.',
});

const str = (value: unknown, max: number = LIMITS.text) => (typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const rows = <T>(value: unknown, max: number, make: (row: Record<string, unknown>) => T, keep: (row: T) => boolean): T[] =>
  (Array.isArray(value) ? value : []).slice(0, max * 4).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object').map(make).filter(keep).slice(0, max);

/** Cleans anything (saved state, a decoded link) into a Handoff. Never throws; unknown input gives an empty handoff. */
export function parseHandoff(input: unknown): Handoff {
  if (!input || typeof input !== 'object') return emptyHandoff();
  const raw = input as Record<string, unknown>;
  const date = str(raw.date, 10);
  return {
    v: 1,
    couple: str(raw.couple, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    venue: str(raw.venue),
    run: rows(raw.run, LIMITS.run, r => ({ time: str(r.time, 8), what: str(r.what), who: str(r.who), cue: str(r.cue) }), r => Boolean(r.time || r.what)),
    contacts: rows(raw.contacts, LIMITS.contacts, r => ({ role: str(r.role, 60), name: str(r.name, 80), phone: str(r.phone, 30) }), r => Boolean(r.role || r.name)),
    names: rows(raw.names, LIMITS.names, r => ({ name: str(r.name, 80), sayIt: str(r.sayIt, 80), role: str(r.role, 60) }), r => Boolean(r.name)),
    mustPlay: (Array.isArray(raw.mustPlay) ? raw.mustPlay : []).slice(0, LIMITS.songs).map(s => str(s)).filter(Boolean),
    doNotPlay: (Array.isArray(raw.doNotPlay) ? raw.doNotPlay : []).slice(0, LIMITS.songs).map(s => str(s)).filter(Boolean),
    mcNotes: str(raw.mcNotes, LIMITS.note),
    notes: str(raw.notes, LIMITS.note),
  };
}

/** Run-of-show rows in time order; rows without a valid HH:MM keep their place at the end. */
export function sortedRun(run: RunRow[]): RunRow[] {
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  return [...run.filter(r => ok(r.time)).sort((a, b) => a.time.localeCompare(b.time)), ...run.filter(r => !ok(r.time))];
}

const toB64Url = (bytes: Uint8Array) => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = (text: string) => {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
  return new Uint8Array(await out.arrayBuffer());
}

/** The fragment for the read-only link: 'z' + deflated JSON where the browser can compress, else 'j' + plain JSON. */
export async function encodeHandoff(handoff: Handoff): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(parseHandoff(handoff)));
  if (typeof CompressionStream === 'function') return 'z' + toB64Url(await through(json, new CompressionStream('deflate-raw')));
  return 'j' + toB64Url(json);
}

/** Reads a fragment back. A broken or tampered link gives null, never a half-built page. */
export async function decodeHandoff(fragment: string): Promise<Handoff | null> {
  const body = fragment.replace(/^#?h=/, '');
  if (!body || body.length > HANDOFF_LINK_MAX) return null;
  try {
    const bytes = fromB64Url(body.slice(1));
    const json = body[0] === 'z' ? await through(bytes, new DecompressionStream('deflate-raw')) : body[0] === 'j' ? bytes : null;
    if (!json || json.length > 64 * 1024) return null;
    return parseHandoff(JSON.parse(new TextDecoder().decode(json)));
  } catch { return null; }
}

/** The builder link for a buyer: the same signed token as the download, opened on /day-of-handoff. '' when the product does not include it. */
export function handoffUrlFor(productId: string | undefined, downloadUrl: string) {
  return productId && HANDOFF_PRODUCT_IDS.includes(productId) && downloadUrl.includes('/api/download/') ? downloadUrl.replace('/api/download/', '/day-of-handoff?t=') : '';
}
