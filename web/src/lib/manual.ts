// Workshop manuals: text page by page for search and AI help, and the PDF for reading. pdf.js loads only when needed.
import { type Manual, manualName, SPEC_DEF, type Vehicle } from './model.ts';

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

const cache = new Map<string, Promise<string[]>>();
/** A manual's text, page by page (fetched once). */
export const pagesOf = (m: Manual) => { if (!cache.has(m.id)) cache.set(m.id, fetch(m.text, { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : [])).catch(() => [])); return cache.get(m.id)!; };
const booksOf = (v: Vehicle) => Promise.all((v.manuals || []).map(async m => ({ name: manualName(m), pages: await pagesOf(m) })));
export async function excerpts(v: Vehicle, query: string, size?: number) { return bestPages(await booksOf(v), query, size); }

const pdfjs = async () => {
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

/** Extract native text first; OCR image-only pages locally in the browser. */
export async function readPages(file: File, progress: (msg: string) => void, preserveLines = false): Promise<string[]> {
  const pages: string[] = [];
  if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const sig = sigOf(file);
    let worker: { recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | undefined;
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const done = await idb<string>(s => s.get(sig + i));
        if (typeof done === 'string') { pages.push(done); progress(`Resuming… page ${i} of ${doc.numPages} already read`); continue; }
        const pg = await doc.getPage(i);
        try {
          const tc = await pg.getTextContent();
          let text = tc.items.map(x => ('str' in x ? x.str + (preserveLines && x.hasEOL ? '\n' : ' ') : '')).join('').replace(preserveLines ? /[^\S\n]+/g : /\s+/g, ' ').trim();
          if (!text) {
            progress(`OCR page ${i} of ${doc.numPages}…`);
            if (!worker) {
              const url = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
              const ocr = await import(/* @vite-ignore */ url);
              const createWorker = ocr.createWorker ?? ocr.default?.createWorker;
              if (typeof createWorker !== 'function') throw new Error('Could not initialise the OCR engine.');
              worker = await createWorker('eng', 1, {
                workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
                corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
                langPath: 'https://tessdata.projectnaptha.com/4.0.0'
              });
            }
            const base = pg.getViewport({ scale: 1 });
            const scale = Math.min(2, 3000 / Math.max(base.width, base.height), Math.sqrt(9000000 / (base.width * base.height)));
            const vp = pg.getViewport({ scale }), canvas = document.createElement('canvas');
            canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
            try {
              const ctx = canvas.getContext('2d');
              if (!ctx) throw new Error('Could not create an OCR canvas.');
              await pg.render({ canvasContext: ctx, viewport: vp }).promise;
              text = (await worker!.recognize(canvas)).data.text.replace(preserveLines ? /[^\S\n]+/g : /\s+/g, ' ').trim();
            } finally { canvas.width = canvas.height = 0; }
          }
          pages.push(text);
          await idb(s => s.put(text, sig + i), true);
          progress(`Read page ${i} of ${doc.numPages}…`);
        } finally { pg.cleanup(); }
      }
    } finally {
      try { if (worker) await worker.terminate(); } finally { await doc.destroy(); }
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

/** The instruction for "Fill with AI": extract only what the excerpts state, as JSON shaped like the Specs tab. */
export function specPrompt(car: string, def: Record<string, [string, string, [string, string, string, number][], boolean, string, string[]?]>, ex: Excerpt[]) {
  const shape = Object.entries(def).map(([k, d]) => `"${k}": [{${d[2].map(c => `"${c[0]}": "${c[1]}"`).join(', ')}, "page": "manual page"}]  // ${d[0]}${d[5] ? ' (look for: ' + d[5].join(', ') + ')' : ''}`).join('\n');
  return `You extract specifications for a ${car} from its workshop manual. Use ONLY values stated in the excerpts below — never guess or use general knowledge. Keep units exactly as written. Reply with JSON only, no prose, in this shape (omit groups with nothing found, keep each value short):\n{\n${shape}\n}\n\n--- WORKSHOP MANUAL EXCERPTS ---\n` + ex.map(x => `[${x.name} p.${x.page}]\n${x.text}`).join('\n\n') + '\n--- END ---';
}

/** Merge the AI's specs in: new rows are added, blank values in matching rows are filled, nothing entered is changed. A row's _ai lists the fields AI filled. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mergeSpecs(specs: Record<string, any>, reply: string, def: Record<string, [string, string, [string, string, string, number][], boolean, string, string[]?]>) {
  const m = String(reply || '').match(/\{[\s\S]*\}/);
  let data: Record<string, unknown>;
  try { data = JSON.parse(m ? m[0] : ''); } catch { throw new Error('The AI reply wasn’t in a format Garage could read. Try again.'); }
  const sp = structuredClone(specs || {}), pages = new Set<number>(); let added = 0, filled = 0;
  for (const [k, d] of Object.entries(def)) {
    const rows = Array.isArray(data[k]) ? (data[k] as Record<string, unknown>[]) : []; if (!rows.length) continue;
    const f0 = d[2][0][0], fields = d[2].map(c => c[0]); sp[k] = sp[k] || [];
    for (const r of rows) {
      if (!r || !r[f0]) continue;
      const pg = parseInt(String(r.page ?? '').replace(/\D/g, ''), 10); if (pg) pages.add(pg);
      const same = sp[k].find((x: Record<string, string>) => (x[f0] || '').trim().toLowerCase() === String(r[f0]).trim().toLowerCase());
      if (same) { for (const f of fields.slice(1)) if (!same[f] && r[f]) { same[f] = String(r[f]); same._ai = [same._ai, f].filter(Boolean).join(' '); filled++; } continue; }
      const row: Record<string, string> = Object.fromEntries(fields.map(f => [f, r[f] ? String(r[f]) : '']));
      row._ai = fields.filter(f => row[f]).join(' ');
      const blank = sp[k].findIndex((x: Record<string, string>) => !Object.values(x || {}).some(Boolean));
      if (blank > -1) sp[k][blank] = row; else sp[k].push(row); added++;
    }
    if (!d[3]) sp._shown = [...new Set([...(sp._shown || []), k])];
  }
  return { specs: sp, added, filled, pages: [...pages].sort((a, b) => a - b) };
}

type Ask = (req: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }>;
/**
 * Asks the AI for the specs on the manual's spec pages; the reply goes to mergeSpecs. books: pages already in hand, e.g. a manual just read.
 * small: one spec group per request, from that group's own pages, which small models get right far more often than the whole lot at once.
 */
export async function askSpecs(car: Vehicle, ai: Ask, books?: { name: string; pages: string[] }[], small = false, step?: (title: string) => void) {
  const bk = books || await booksOf(car), name = [car.year, car.make, car.model, car.engine].filter(Boolean).join(' ');
  const ask = async (def: typeof SPEC_DEF, ex: Excerpt[]) => { const r = await ai({ prompt: specPrompt(name, def, ex), json: true, temperature: 0 }); if (r.error) throw new Error(r.error); return r.text || ''; };
  if (!small) {
    const ex = bestPages(bk, SPEC_QUERY);
    if (!ex.length) throw new Error('Couldn’t find spec pages in the manual. Check its text is searchable on the Manual tab.');
    return ask(SPEC_DEF, ex);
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
  return JSON.stringify(all);
}
/** Whether AI filled this cell, for its marker. */
export const byAi = (row: Record<string, string> | undefined, f: string) => !!row?._ai?.split(' ').includes(f);
