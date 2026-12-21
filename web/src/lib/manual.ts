// Workshop manuals: text page by page for search and AI help, and the PDF for reading. pdf.js loads only when needed.
import { type Manual, manualName, SPEC_DEF, type Units, type Vehicle } from './model.ts';

const STOP = new Set('the and for with from this that what how should does into your have has are was not but can will its out off any all fix check replace install help need needs about when then than them they there their which would could just only also more most some very'.split(' '));
export type Excerpt = { name: string; page: number; score: number; text: string };

/** The pages that best match a question: each term counts, repeats a little more, top 5, about `size` characters each from just before the first match. */
export function bestPages(books: { name: string; pages: string[] }[], query: string, size = 2600): Excerpt[] {
  const terms = [...new Set(query.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [])].filter(t => !STOP.has(t));
  if (!terms.length) return [];
  return books.flatMap(b => b.pages.map((txt, i) => {
    const low = txt.toLowerCase(); let sc = 0, first = -1;
    for (const t of terms) { let n = 0, at = low.indexOf(t); if (at > -1 && (first < 0 || at < first)) first = at; while (at > -1 && n < 6) { n++; at = low.indexOf(t, at + t.length); } sc += n ? 2 + n : 0; }
    const st = Math.max(0, first - Math.round(size / 4));
    return { name: b.name.replace(/\.[a-z0-9]+$/i, ''), page: i + 1, score: sc, text: (st ? '…' : '') + txt.slice(st, st + size) + (txt.length > st + size ? '…' : '') };
  })).filter(x => x.score > 3).sort((a, b) => b.score - a.score).slice(0, 5);
}

/** "From the manual: Haynes p.12, 40" for the pages an answer used. */
export const refsLine = (ex: Excerpt[]) => (ex.length ? 'From the manual: ' + [...new Set(ex.map(x => x.name))].map(n => n + ' p.' + ex.filter(x => x.name === n).map(x => x.page).sort((a, b) => a - b).join(', ')).join(' · ') : '');

/** A search's terms, lower case: "quoted phrases" stay whole (spacing ignored), other words of two or more letters or digits. */
export function queryTerms(q: string) {
  const low = q.toLowerCase(), phrases = [...low.matchAll(/"([^"]+)"/g)].map(m => (m[1].match(/[a-z0-9]+/g) || []).join(' ')).filter(p => p.includes(' '));
  const words = (low.replace(/"[^"]+"/g, ' ').match(/[a-z0-9]+/g) || []).filter(t => t.length > 1);
  return [...new Set([...phrases, ...words])];
}
export type Hit = { mid: string; page: number; hits: number; snip: string; mark: string };
/**
 * Pages of any of the manuals with every term, in its text or in the owner's bookmark for it, best first:
 * a bookmark that names a term, then terms near the top of the page (its heading), then how often they appear (10 a term at most).
 * Equal scores keep manual and page order.
 */
export function searchBooks(books: { id: string; pages: string[]; marks?: Manual['marks'] }[], terms: string[]): Hit[] {
  if (!terms.length) return [];
  const score = new Map<Hit, number>();
  const hits = books.flatMap(b => b.pages.flatMap((txt, i) => {
    const mark = (b.marks || []).filter(k => k.page === i + 1).map(k => k.label).join(' · ');
    const flat = txt.replace(/\s+/g, ' '), low = flat.toLowerCase(), all = (low + ' ' + mark.toLowerCase()).replace(/[^a-z0-9]+/g, ' ');
    if (!terms.every(t => all.includes(t))) return [];
    let hits = 0, sc = 0; const ml = mark.toLowerCase();
    terms.forEach(t => { let at = low.indexOf(t), n = 0; while (at > -1) { n++; at = low.indexOf(t, at + t.length); } hits += n; sc += Math.min(n, 10) + (low.slice(0, 200).includes(t) ? 3 : 0) + (ml.includes(t) ? 5 : 0); });
    const first = Math.min(...terms.map(t => low.indexOf(t)).filter(n => n > -1)), st = Number.isFinite(first) ? Math.max(0, first - 70) : 0;
    const h = { mid: b.id, page: i + 1, hits, mark, snip: (st ? '…' : '') + flat.slice(st, st + 180) + (flat.length > st + 180 ? '…' : '') };
    score.set(h, sc);
    return [h];
  }));
  return hits.sort((a, b) => score.get(b)! - score.get(a)!); // stable, so ties stay in manual and page order
}

const cache = new Map<string, Promise<string[]>>();
/** A manual's text, page by page (fetched once). */
export const pagesOf = (m: Manual) => { if (!m.text) return Promise.resolve([]); if (!cache.has(m.id)) cache.set(m.id, fetch(m.text, { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : [])).catch(() => [])); return cache.get(m.id)!; };
const booksOf = (v: Vehicle) => Promise.all((v.manuals || []).map(async m => ({ name: manualName(m), pages: await pagesOf(m) })));
export async function excerpts(v: Vehicle, query: string, size?: number) { return bestPages(await booksOf(v), query, size); }

export const pdfjs = async () => {
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
};
const docs = new Map<string, Promise<import('pdfjs-dist').PDFDocumentProxy>>();
/** The manual's PDF, ready to render (loaded once). */
export const pdfOf = (m: Manual) => { if (!docs.has(m.id)) docs.set(m.id, pdfjs().then(lib => lib.getDocument({ url: m.src, withCredentials: true }).promise)); return docs.get(m.id)!; };


// Pages already read are kept in IndexedDB per file, so a failed or closed import resumes where it stopped when the same file is chosen again.
// shortcut: browser-local only (not shared between devices), and entries stay if the import is never retried.
const store = (): Promise<IDBDatabase | null> => new Promise(ok => {
  if (typeof indexedDB === 'undefined') return ok(null);
  const r = indexedDB.open('garage-ocr', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pages');
  r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
});
const idb = async <T>(fn: (s: IDBObjectStore) => IDBRequest<T>, write = false): Promise<T | undefined> => {
  try {
    const db = await store(); if (!db) return;
    return await new Promise<T>((ok, no) => { const r = fn(db.transaction('pages', write ? 'readwrite' : 'readonly').objectStore('pages')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  } catch { return; }
};
const sigOf = (f: File) => `${f.name}|${f.size}|${f.lastModified}|`;

type Ocr = { recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> };
type Pdf = import('pdfjs-dist').PDFDocumentProxy;
const tesseract = async (): Promise<Ocr> => {
  const url = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
  const ocr = await import(/* @vite-ignore */ url);
  const createWorker = ocr.createWorker ?? ocr.default?.createWorker;
  if (typeof createWorker !== 'function') throw new Error('Could not initialise the OCR engine.');
  return createWorker('eng', 1, {
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
    langPath: 'https://tessdata.projectnaptha.com/4.0.0'
  });
};

/** Page i's own text, or, when it has none, the text OCR reads in a render of it (on the server when it can, else here). lines collects its lines with their font size. */
async function readPage(doc: Pdf, i: number, preserveLines: boolean, ocr: () => Promise<Ocr>, lines?: Line[], progress?: (msg: string) => void): Promise<string> {
  const pg = await doc.getPage(i);
  try {
    const tc = await pg.getTextContent();
    if (lines) { let t = '', size = 0; for (const x of tc.items) { if (!('str' in x)) continue; t += x.str; if (x.str.trim()) size = Math.max(size, Math.hypot(x.transform[2], x.transform[3]) || x.height || 0); /* the empty item that ends a line has the next line's size */ if (x.hasEOL) { if (t.trim()) lines.push({ page: i, text: t.replace(/\s+/g, ' ').trim(), size }); t = ''; size = 0; } else t += ' '; } if (t.trim()) lines.push({ page: i, text: t.replace(/\s+/g, ' ').trim(), size }); }
    const text = tc.items.map(x => ('str' in x ? x.str + (preserveLines && x.hasEOL ? '\n' : ' ') : '')).join('').replace(preserveLines ? /[^\S\n]+/g : /\s+/g, ' ').trim();
    if (text) return text;
    progress?.(`OCR page ${i} of ${doc.numPages}…`);
    const base = pg.getViewport({ scale: 1 });
    const scale = Math.min(2, 3000 / Math.max(base.width, base.height), Math.sqrt(9000000 / (base.width * base.height)));
    const vp = pg.getViewport({ scale }), canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not create an OCR canvas.');
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      const jpg = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/jpeg', 0.8));
      const got = jpg ? await (await import('./receipt.ts')).serverOcr(jpg) : null;
      return (got ?? (await (await ocr()).recognize(canvas)).data.text).replace(preserveLines ? /[^\S\n]+/g : /\s+/g, ' ').trim();
    } finally { canvas.width = canvas.height = 0; }
  } finally { pg.cleanup(); }
}

// A PDF manual is uploaded first and read afterwards by every signed-in browser that has Garage open: the server hands
// each one an unread page at a time, so several devices share a big scan, and builds the manual's text once the last page is in.
let reads: ReadonlyMap<string, { read: number; total: number }> = new Map();
const readSubs = new Set<() => void>();
const setRead = (id: string, n: { read: number; total: number }) => { reads = new Map(reads).set(id, n); readSubs.forEach(f => f()); };
export const onReads = (f: () => void) => { readSubs.add(f); return () => { readSubs.delete(f); }; };
export const getReads = () => reads;

/**
 * Reads pages of manual m for the server until none is left to hand out. Resolves with its text file's address when this
 * device sent the last page; true when the server says m is no longer waiting (read by others, or removed); false when every
 * page left is out with other devices, the server refused, or stop() said to stop.
 */
export async function helpRead(m: Manual, stop: () => boolean, ocr: () => Promise<Ocr> = tesseract): Promise<string | boolean> {
  const base = '/api/manuals/' + encodeURIComponent(m.id), call = (path: string, body?: unknown) => fetch(base + path, { method: body ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), credentials: 'same-origin' });
  let doc: Pdf | undefined, worker: Promise<Ocr> | undefined;
  try {
    while (!stop()) {
      const r = await call('/claim');
      if (r.status === 404) return true;
      if (!r.ok) return false;
      const c = (await r.json()) as { page: number; read: number; total: number };
      setRead(m.id, c);
      if (!c.page) return false;
      doc ??= await pdfOf(m);
      const lines: Line[] = [], text = await readPage(doc, c.page, true, () => (worker ??= ocr()), lines);
      const put = await call('/pages/' + c.page, { text, lines });
      if (put.status === 404) return true;
      if (!put.ok) return false;
      const p = (await put.json()) as { read: number; total: number; text?: string };
      setRead(m.id, p);
      if (p.text) return p.text;
    }
    return false;
  } finally { if (worker) await (await worker).terminate().catch(() => {}); }
}

/** Extract native text first; OCR image-only pages (on the server when it can, else locally in the browser). */
/** lines, when given, collects each line of a PDF's own text with its font size, for buildToc to find headings. */
export async function readPages(file: File, progress: (msg: string) => void, preserveLines = false, lines?: Line[]): Promise<string[]> {
  const pages: string[] = [];
  if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const sig = sigOf(file) + (preserveLines ? 'L|' : ''); // pages read without line breaks can't be reused when lines are wanted
    let worker: Promise<Ocr> | undefined;
    const ocrWorker = () => (worker ??= tesseract());
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const done = await idb<string>(s => s.get(sig + i));
        if (typeof done === 'string') { pages.push(done); progress(`Resuming… page ${i} of ${doc.numPages} already read`); continue; }
        const text = await readPage(doc, i, preserveLines, ocrWorker, lines, progress);
        pages.push(text);
        await idb(s => s.put(text, sig + i), true);
        progress(`Read page ${i} of ${doc.numPages}…`);
      }
    } finally {
      try { if (worker) await (await worker).terminate(); } finally { await doc.destroy(); }
    }
    if (pages.length === doc.numPages) await idb(s => s.delete(IDBKeyRange.bound(sig, sig + '\uffff')), true);
  } else {
    const t = (await file.text()).replace(/\r/g, '');
    for (let i = 0; i < t.length; i += 3000) pages.push(t.slice(i, i + 3000));
  }
  if (!pages.some(p => p.trim())) throw new Error('No readable text found, including after OCR. Check the scan quality and try again.');
  return pages;
}

/** Words that find spec pages: torque, capacities, pressures, tune, alignment, brakes, electrics, dimensions. */
export const SPEC_QUERY = 'specification torque nm ft-lb tightening capacity litres quarts oil coolant transmission differential brake fluid tyre tire pressure kpa psi spark plug gap ignition timing idle speed rpm valve clearance camber caster toe alignment ride height brake pad rotor disc minimum thickness battery alternator fuse weight wheelbase dimensions filter bulb belt size trailer roof load tow';

/**
 * The instruction for "Fill with AI": extract only what the excerpts state, as JSON shaped like the Specs tab.
 * Each column shows its example, so the AI puts a grade (5W-30) in Type rather than the kind of fluid, and amounts keep their units.
 * have: the specs already recorded, whose row names the AI reuses so a match fills blanks instead of adding a near-duplicate row.
 */
export function specPrompt(car: string, def: Record<string, [string, string, [string, string, string, number][], boolean, string, string[]?]>, ex: Excerpt[], have: Record<string, unknown> = {}) {
  const shape = Object.entries(def).map(([k, d]) => `"${k}": [{${d[2].map(c => `"${c[0]}": "${c[1]}${c[2] && /^e\.g\./.test(c[2]) ? ' (' + c[2] + ')' : c[2] ? ' (e.g. ' + c[2] + ')' : ''}"`).join(', ')}, "src": "the excerpt header it came from, e.g. ${ex[0] ? ex[0].name + ' p.' + ex[0].page : 'Haynes p.12'}"}]  // ${d[0]}${d[5] ? ' (look for: ' + d[5].join(', ') + ')' : ''}`).join('\n');
  const named = Object.keys(def).map(k => [def[k][0], ((Array.isArray(have[k]) ? have[k] : []) as Record<string, string>[]).map(r => r?.[def[k][2][0][0]]).filter(Boolean)] as const).filter(([, n]) => n.length);
  return `You extract specifications for a ${car} from its workshop manual. Use ONLY values stated in the excerpts below — never guess or use general knowledge. Fill each field with what its example shows: a type is a grade or specification (5W-30, DOT 4), not just the kind of fluid. Every amount keeps its unit exactly as written (4.5 L, 88 Nm, 30 psi); if the manual gives the unit only in a heading, add it. Reply with JSON only, no prose, in this shape (omit groups with nothing found, keep each value short):\n{\n${shape}\n}\n` +
    (named.length ? `\nAlready recorded — when the manual gives the same item, use exactly this name:\n${named.map(([t, n]) => `${t}: ${n.join('; ')}`).join('\n')}\n` : '') +
    '\n--- WORKSHOP MANUAL EXCERPTS ---\n' + ex.map(x => `[${x.name} p.${x.page}]\n${x.text}`).join('\n\n') + '\n--- END ---';
}

// Placeholders models write when the manual doesn't say: never worth a cell.
export const JUNK = /^(unknown|n\/?a|none|nil|tb[ac]|varies|-+|\?+|…|\.+|see (the )?manual.*|refer to.*|check .*|not (specified|stated|given|listed|available|found|applicable).*)$/i;
// A type that only names the kind of fluid ("Oil"), not its grade.
const GENERIC = /^(engine |gear(box)? |transmission |brake |hydraulic )?(oil|fluid|coolant|antifreeze|grease|lubricant|liquid|water)$/i;
/** The numbers in a text, normalised ("4,5" → "4.5", "1.0" → "1"), to check an AI's figures against what it was given. */
export const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) || []).map(n => String(+n.replace(',', '.')));
// Names match whatever their case, spacing or bracketed note: "Engine oil" is the row "Engine Oil (-15c to 30c+)".
export const key = (s: unknown) => String(s ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
/**
 * Why an AI value isn't kept, or '' to keep it. col: the column's [field, label, example]. source: the manual text the AI was given, when known.
 * Amount columns (their example is a number and unit) need a unit; every number must be in the manual, so nothing is made up or converted.
 */
export function junk(v: string, col: [string, string, string, number?], source?: string) {
  if (!v || JUNK.test(v)) return 'blank';
  if (v.length > 60) return 'too long';
  if (col[0] === 'type' && GENERIC.test(v)) return 'not a grade';
  if (/^e\.g\. -?[\d.]+(?:–[\d.]+)?\s*[a-wyz°%]/i.test(col[2]) && !(/\d/.test(v) && /[a-z°%]/i.test(v))) return 'no unit';
  if (source) { const have = new Set(nums(source)); if (nums(v).some(n => !have.has(n))) return 'not in the manual'; }
  return '';
}

/**
 * Merge the AI's specs in: new rows are added, blank values in matching rows are filled, nothing entered is changed. A row's _ai lists the fields AI filled.
 * Values that fail junk() are skipped (counted in skipped), and a new row with nothing left but its name isn't added.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mergeSpecs(specs: Record<string, any>, reply: string, def: Record<string, [string, string, [string, string, string, number][], boolean, string, string[]?]>, source?: string) {
  const m = String(reply || '').match(/\{[\s\S]*\}/);
  let data: Record<string, unknown>;
  try { data = JSON.parse(m ? m[0] : ''); } catch { throw new Error('The AI reply wasn’t in a format Garage could read. Try again.'); }
  const sp = structuredClone(specs || {}), pages = new Set<number>(); let added = 0, filled = 0, skipped = 0;
  for (const [k, d] of Object.entries(def)) {
    const rows = Array.isArray(data[k]) ? (data[k] as Record<string, unknown>[]) : []; if (!rows.length) continue;
    const f0 = d[2][0][0], fields = d[2].map(c => c[0]); sp[k] = sp[k] || [];
    for (const r of rows) {
      if (!r || !r[f0] || String(r[f0]).length > 60 || JUNK.test(String(r[f0]).trim())) continue;
      const ok = (f: string) => { const v = String(r[f] ?? '').trim(), why = junk(v, d[2].find(c => c[0] === f)!, source); if (why && why !== 'blank') skipped++; return why ? '' : v; };
      // src: "Haynes p.43" (older replies: page "43"). Kept on the row so the value links to its page.
      const sm = String(r.src ?? r.page ?? '').trim().match(/^(.*?)\s*(?:p(?:age)?\.?\s*)?(\d+)$/i), pg = sm ? +sm[2] : 0, src = pg ? (sm![1] ? sm![1] + ' p.' : 'p.') + pg : '';
      if (pg) pages.add(pg);
      const same = sp[k].find((x: Record<string, string>) => key(x[f0]) && key(x[f0]) === key(r[f0]));
      // _no: values the owner marked wrong on this row; they aren't put back.
      if (same) { for (const f of fields.slice(1)) { if (same[f]) continue; const v = ok(f); if (!v) continue; if (String(same._no || '').split('\n').includes(`${f}=${v}`)) { skipped++; continue; } same[f] = v; same._ai = [same._ai, f].filter(Boolean).join(' '); if (src) same._src = src; filled++; } continue; }
      const row: Record<string, string> = Object.fromEntries(fields.map((f, i) => [f, i ? ok(f) : String(r[f]).trim()]));
      if (!fields.slice(1).some(f => row[f])) continue;
      row._ai = fields.filter(f => row[f]).join(' ');
      if (src) row._src = src;
      const blank = sp[k].findIndex((x: Record<string, string>) => !Object.values(x || {}).some(Boolean));
      if (blank > -1) sp[k][blank] = row; else sp[k].push(row); added++;
    }
    if (!d[3] && sp[k].length) sp._shown = [...new Set([...(sp._shown || []), k])];
  }
  return { specs: sp, added, filled, skipped, pages: [...pages].sort((a, b) => a - b) };
}

export type Ask = (req: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }>;
/**
 * Asks the AI for the specs on the manual's spec pages; the reply goes to mergeSpecs. books: pages already in hand, e.g. a manual just read.
 * Returns the reply and the manual text it was read from, for mergeSpecs to check values against.
 * small: one spec group per request, from that group's own pages, which small models get right far more often than the whole lot at once.
 */
export async function askSpecs(car: Vehicle, ai: Ask, books?: { name: string; pages: string[] }[], small = false, step?: (title: string) => void) {
  const bk = books || await booksOf(car), name = [car.year, car.make, car.model, car.engine].filter(Boolean).join(' ');
  const seen: string[] = [];
  const ask = async (def: typeof SPEC_DEF, ex: Excerpt[]) => { seen.push(...ex.map(x => x.text)); const r = await ai({ prompt: specPrompt(name, def, ex, car.specs || {}), json: true, temperature: 0 }); if (r.error) throw new Error(r.error); return r.text || ''; };
  if (!small) {
    const ex = bestPages(bk, SPEC_QUERY);
    if (!ex.length) throw new Error('Couldn’t find spec pages in the manual. Check its text is searchable on the Manual tab.');
    return { reply: await ask(SPEC_DEF, ex), source: seen.join('\n') };
  }
  const all: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(SPEC_DEF)) {
    const ex = bestPages(bk, [d[0], d[4], ...d[2].map(c => c[1]), ...(d[5] || [])].join(' '), 1200).slice(0, 3);
    if (!ex.length) continue;
    step?.(d[0]);
    const m = (await ask({ [k]: d }, ex)).match(/\{[\s\S]*\}/);
    try { const o = JSON.parse(m ? m[0] : ''); if (Array.isArray(o?.[k])) all[k] = o[k]; } catch { /* a group the model garbled is skipped; the rest still count */ }
  }
  if (!Object.keys(all).length) throw new Error('Couldn’t find specs in the manual. Check its text is searchable on the Manual tab.');
  return { reply: JSON.stringify(all), source: seen.join('\n') };
}
/** The note on a Fill with AI message for values left out by junk(). */
export const skip = (n: number) => n ? ` Skipped ${n} value${n === 1 ? '' : 's'} that didn’t look right (no unit, not a grade, or not in the manual).` : '';
/** Whether AI filled this cell, for its marker. */
export const byAi = (row: Record<string, string> | undefined, f: string) => !!row?._ai?.split(' ').includes(f);
/** Where an AI-filled row came from: the PDF page to open, if its manual is still there and is a PDF. */
export function srcLink(src: string | undefined, manuals: Manual[]) {
  const m = String(src || '').match(/^(.*) p\.(\d+)$/), names = manuals.map(x => [x, manualName(x).replace(/\.[a-z0-9]+$/i, '')] as const);
  const man = m ? names.find(([, n]) => n === m[1])?.[0] : names.length === 1 && /^p\.\d+$/.test(String(src)) ? names[0][0] : undefined;
  const pg = String(src || '').match(/(\d+)$/)?.[1];
  return man && pg && /\.pdf$/i.test(man.name) ? `${man.src}#page=${pg}` : '';
}

/** Pages for a note's reference: every page holding all the words, most hits first; a number on its own is that page. */
export function findPages(books: { m: Manual; pages: string[] }[], q: string, max = 8, len = 120) {
  const n = q.trim().replace(/^p(?:age)?\.?\s*/i, '');
  if (/^\d{1,4}$/.test(n)) return books.filter(b => +n >= 1 && +n <= Math.max(b.pages.length, b.m.pages || 0)).map(b => ({ m: b.m, page: +n, snip: (b.pages[+n - 1] || '').slice(0, len).replace(/\s+/g, ' ') }));
  const terms = [...new Set(q.toLowerCase().match(/[a-z0-9]+/g) || [])].filter(t => t.length > 1);
  if (!terms.length) return [];
  return books.flatMap(b => b.pages.flatMap((txt, i) => {
    const low = txt.toLowerCase(); if (!terms.every(t => low.includes(t))) return [];
    const hits = terms.reduce((a, t) => a + low.split(t).length - 1, 0), st = Math.max(0, low.indexOf(terms[0]) - 40);
    return [{ m: b.m, page: i + 1, hits, snip: (st ? '…' : '') + txt.slice(st, st + len).replace(/\s+/g, ' ') + '…' }];
  })).sort((a, b) => b.hits - a.hits).slice(0, max);
}

/** Manual pages referred to in a note: "Haynes p.142", "Haynes page 142", or a bare "p.142" when the car has one manual.
 * href opens a PDF at the page; '' for a manual that isn't a PDF. */
export function manualRefs(text: string, manuals: Manual[]) {
  if (!manuals.length || !text) return [];
  const names = manuals.map(m => [m, manualName(m)] as const).sort((a, b) => b[1].length - a[1].length);
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\w.])(?:(${names.map(n => esc(n[1])).join('|')})\\s+)?(?:p\\.|page)\\s?(\\d{1,4})(?!\\w)`, 'gi');
  const out: { start: number; end: number; label: string; href: string; manual: Manual; page: number }[] = [];
  for (const x of text.matchAll(re)) {
    const m = x[1] ? names.find(n => n[1].toLowerCase() === x[1].toLowerCase())![0] : manuals.length === 1 ? manuals[0] : null, page = +x[2];
    if (!m || page < 1 || (m.pages && page > m.pages)) continue;
    out.push({ start: x.index!, end: x.index! + x[0].length, label: x[0], href: /\.pdf$/i.test(m.name) ? `${m.src}#page=${page}` : '', manual: m, page });
  }
  return out;
}

/** The JSON object in an AI reply, or null. */
export const jsonOf = (reply: string) => { const m = String(reply || '').match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } };
/** Numbers in an AI value that aren't in what it was given: made up, or converted. */
export const unseen = (v: string, source: string) => { const have = new Set(nums(source)); return nums(v).filter(n => !have.has(n)); };
const exText = (ex: Excerpt[]) => ex.map(x => `[${x.name} p.${x.page}]\n${x.text}`).join('\n\n');
const srcOf = (r: { src?: unknown; page?: unknown }) => { const m = String(r.src ?? r.page ?? '').trim().match(/^(.*?)\s*(?:p(?:age)?\.?\s*)?(\d+)$/i); return m ? (m[1] ? m[1] + ' p.' : 'p.') + m[2] : ''; };

export const SCHED_QUERY = 'maintenance schedule service interval every km miles months years change replace inspect routine servicing lubrication';
/** dist is in the garage's own unit. */
export type SchedJob = { title: string; days: number; dist: number; src: string };
/** The manual's maintenance intervals, for the owner to pick reminders from. Every number must be in the pages read; jobs with neither a time nor a distance are dropped. */
export async function askSchedule(car: Vehicle, ai: Ask, small = false, unit: Units = 'km'): Promise<{ jobs: SchedJob[]; skipped: number }> {
  const ex = bestPages(await booksOf(car), SCHED_QUERY, small ? 1800 : 2600).slice(0, small ? 3 : 5);
  if (!ex.length) throw new Error('Couldn’t find a maintenance schedule in the manual. Check its text is searchable on the Manual tab.');
  const name = [car.year, car.make, car.model, car.engine].filter(Boolean).join(' ');
  const r = await ai({ json: true, temperature: 0, prompt: `You read the routine maintenance schedule for a ${name} from its workshop manual. Use ONLY intervals stated in the excerpts below. List each job once with its normal-use interval, writing the time and distance exactly as the manual does (both kilometres and miles where it gives both). Omit time or distance if the manual doesn't give it. Reply with JSON only:\n{"jobs": [{"job": "Engine oil and filter change", "time": "12 months", "distance": "10,000 km", "src": "${ex[0].name} p.${ex[0].page}"}]}\n\n--- WORKSHOP MANUAL EXCERPTS ---\n${exText(ex)}\n--- END ---` });
  if (r.error) throw new Error(r.error);
  return parseSchedule(r.text || '', ex.map(x => x.text).join('\n'), unit);
}
/** Without a manual: the maker's usual schedule for this car, from what the AI knows. Nothing to check the numbers against, so each job says it's an estimate. */
export async function askTypicalSchedule(car: Vehicle, ai: Ask, unit: Units = 'km'): Promise<{ jobs: SchedJob[]; skipped: number }> {
  const name = [car.year, car.make, car.model, car.engine, car.transmission, car.fuelType].filter(Boolean).join(' ');
  const r = await ai({ json: true, temperature: 0, prompt: `List the manufacturer's routine maintenance schedule for a ${name} in normal use, as its owner's manual or service book gives it. Include only jobs you are confident the maker specifies for this model, each once, with its interval in time and/or distance, with distances in ${unit === 'km' ? 'kilometres' : 'miles'}. Leave out one-off checks, recalls and jobs with no interval. Reply with JSON only:\n{"jobs": [{"job": "Engine oil and filter change", "time": "12 months", "distance": "${unit === 'km' ? '10,000 km' : '6,000 miles'}"}]}` });
  if (r.error) throw new Error(r.error);
  const out = parseSchedule(r.text || '', r.text || '', unit); // the reply is the only source, so every figure in it counts as seen
  return { ...out, jobs: out.jobs.map(j => ({ ...j, src: '' })) };
}
/** The distance is the one written in the garage's unit; if the text only gives the other unit, there is none (it's never converted). */
export function parseSchedule(reply: string, source: string, unit: Units = 'km'): { jobs: SchedJob[]; skipped: number } {
  const data = jsonOf(reply); if (!data) throw new Error('The AI reply wasn’t in a format Garage could read. Try again.');
  const jobs: SchedJob[] = []; let skipped = 0;
  for (const j of Array.isArray(data.jobs) ? data.jobs : []) {
    const title = String(j?.job ?? '').trim(), time = String(j?.time ?? '').trim(), dist = String(j?.distance ?? '').trim();
    if (!title || title.length > 60 || JUNK.test(title) || jobs.some(x => key(x.title) === key(title))) continue;
    if (unseen(time + ' ' + dist, source).length) { skipped++; continue; }
    const t = time.match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo|week|wk|day)/i), d = [...dist.matchAll(/(\d[\d,. ]*)\s*(km|kilomet|mi|mile)/gi)].find(m => (/^mi/i.test(m[2]) ? 'mi' : 'km') === unit);
    const days = t ? Math.round(+t[1] * { y: 365, m: 365 / 12, w: 7, d: 1 }[t[2][0].toLowerCase() as 'y' | 'm' | 'w' | 'd']) : 0;
    const n = d ? Math.round(+d[1].replace(/[ ,]/g, '')) : 0;
    if (!days && !n) { skipped++; continue; }
    jobs.push({ title: title[0].toUpperCase() + title.slice(1), days, dist: n, src: srcOf(j) });
  }
  return { jobs, skipped };
}

export type PartIdea = { name: string; partNo: string; qty: number; unit: string; src: string };
/** Parts for a job, from the manual pages that match it and the car's part numbers. A part number has to be in what was sent, or it's left blank. */
export async function askParts(car: Vehicle, ai: Ask, job: string, specs: string, small = false): Promise<PartIdea[]> {
  const ex = (await booksOf(car).then(b => bestPages(b, job + ' parts replace new', small ? 1200 : 2600)).catch(() => [])).slice(0, small ? 2 : 4);
  const name = [car.year, car.make, car.model, car.engine].filter(Boolean).join(' ');
  const r = await ai({ json: true, temperature: 0, prompt: `List the parts and consumables needed for this job on a ${name}: "${job}". Include gaskets, seals, bolts that must be replaced, and fluids. Give a part number only if it appears below, never from memory. Reply with JSON only:\n{"parts": [{"name": "Oil filter", "partNo": "", "qty": 1, "unit": "", "src": "${ex[0] ? ex[0].name + ' p.' + ex[0].page : ''}"}]}\nunit is "" for a count, or L, ml, kg, g, m. src is the excerpt it came from, or "" if general knowledge.\n` +
    (specs ? `\n--- THE CAR'S RECORDED PARTS AND FLUIDS ---\n${specs}\n--- END ---\n` : '') + (ex.length ? `\n--- WORKSHOP MANUAL EXCERPTS ---\n${exText(ex)}\n--- END ---` : '') });
  if (r.error) throw new Error(r.error);
  const data = jsonOf(r.text || ''); if (!data) throw new Error('The AI reply wasn’t in a format Garage could read. Try again.');
  return parseParts(data, specs + '\n' + ex.map(x => x.text).join('\n'));
}
export function parseParts(data: { parts?: unknown }, source: string): PartIdea[] {
  const out: PartIdea[] = [], low = source.toLowerCase().replace(/[\s-]/g, '');
  for (const p of (Array.isArray(data?.parts) ? data.parts : []) as Record<string, unknown>[]) {
    const name = String(p?.name ?? '').trim(); if (!name || name.length > 60 || JUNK.test(name) || out.some(x => key(x.name) === key(name))) continue;
    const no = String(p?.partNo ?? '').trim(), unit = String(p?.unit ?? '').trim();
    out.push({ name, partNo: no && !JUNK.test(no) && low.includes(no.toLowerCase().replace(/[\s-]/g, '')) ? no : '', qty: +(p?.qty as number) > 0 && +(p?.qty as number) < 1000 ? +(p.qty as number) : 1, unit: ['L', 'ml', 'kg', 'g', 'm'].includes(unit) ? unit : '', src: srcOf(p) });
  }
  return out;
}

export type Line = { page: number; text: string; size: number };
export type TocItem = NonNullable<Manual['toc']>[0];
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A contents list for a manual whose PDF has none. First from its printed contents page ("Front brakes ..... 9-12" or
 * "Braking system 9•1"), each entry placed on the PDF page where its title appears; else from headings set larger than the text.
 * Fewer than three entries found counts as none.
 */
export function buildToc(pages: string[], lines: Line[] = []): TocItem[] {
  const fromContents = (): TocItem[] => {
    const at = pages.slice(0, Math.max(4, Math.min(30, Math.ceil(pages.length * 0.15)))).findIndex(p => /\b(contents|index of chapters)\b/i.test(p));
    if (at < 0) return [];
    const rows: { title: string; ref: number | null }[] = [];
    let last = at; // the contents can run over a few pages
    pages.slice(at, at + 4).forEach((pg, k) => pg.split('\n').forEach(ln => {
      const m = ln.trim().match(/^(?:\d{1,2}[A-Z]?\s+)?([A-Za-z][^\n]{2,79}?)[\s.·…_-]+((\d{1,2})\s*[•·-]\s*\d{1,3}|\d{1,4})$/);
      if (m && /[a-z]{3}/i.test(m[1])) { rows.push({ title: m[1].trim(), ref: m[3] ? null : +m[2] }); last = at + k; }
    }));
    if (rows.length < 3) return [];
    // A title is placed on the first later page that starts with it (a chapter's own heading), else that mentions it.
    const start = last + 1, find = (title: string) => {
      const n = norm(title); if (n.length < 4) return 0;
      const heads = pages.findIndex((p, i) => i >= start && norm(p.split('\n').slice(0, 4).join(' ')).includes(n));
      return heads > -1 ? heads + 1 : 0;
    };
    const found = rows.map(r => ({ ...r, page: find(r.title) }));
    // Printed page numbers: the difference to the PDF's page numbers that most found titles agree on.
    const diffs = new Map<number, number>();
    found.forEach(r => { if (r.page && r.ref != null) diffs.set(r.page - r.ref, (diffs.get(r.page - r.ref) || 0) + 1); });
    const best = [...diffs].sort((a, b) => b[1] - a[1])[0], off = best && best[1] >= 2 ? best[0] : null;
    return found.map(r => ({ title: r.title, page: r.ref != null && off != null ? r.ref + off : r.page, depth: 0 }))
      .filter(r => r.page >= 1 && r.page <= pages.length);
  };
  const fromHeadings = (): TocItem[] => {
    // The body text's size: the one at the middle of all the characters, so a few big lines don't count for much.
    const byChar = lines.filter(l => l.size).sort((a, b) => a.size - b.size), total = byChar.reduce((n, l) => n + l.text.length, 0);
    let seen = 0; const body = byChar.find(l => (seen += l.text.length) >= total / 2)?.size || 0;
    if (!body) return [];
    const big = lines.filter(l => l.size >= body * 1.3 && l.text.length >= 3 && l.text.length <= 80 && /[a-z]{3}/i.test(l.text));
    const pagesOf = new Map<string, Set<number>>();
    big.forEach(l => { const k = norm(l.text); pagesOf.set(k, (pagesOf.get(k) || new Set()).add(l.page)); });
    const out: TocItem[] = [];
    for (const l of big) {
      if ((pagesOf.get(norm(l.text))?.size || 0) > 3) continue; // a running header, on every page
      if (out.some(o => o.page === l.page) || out.some(o => norm(o.title) === norm(l.text))) continue; // one per page, each title once
      out.push({ title: l.text, page: l.page, depth: 0 });
    }
    return out.slice(0, 300);
  };
  const c = fromContents();
  if (c.length >= 3) return c;
  const h = fromHeadings();
  return h.length >= 3 ? h : [];
}

