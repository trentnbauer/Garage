// History from another app's export (CSV, TSV, semicolon files): AI or the owner matches its columns to Garage's fields, the owner checks the rows, then they're added.
import { type Garage, type Rec, type RecType, uid } from './model.ts';
import { track } from './actions.ts';
import { tl, tx } from './i18n.ts';

export const FIELDS = [
  ['date', 'Date'], ['odo', 'Odometer'], ['type', 'Type'], ['title', 'Description'], ['cost', 'Cost'],
  ['volume', tl('Fuel added')], ['ppu', tl('Price per litre/gallon')], ['full', tl('Full tank')], ['partial', tl('Partial fill')], ['notes', 'Notes'],
] as const;
export type Field = typeof FIELDS[number][0];
/** Column index per field; kind is what a row is when the file has no type column; units are the file's own. */
export type ImportMap = { cols: Partial<Record<Field, number>>; kind: 'service' | 'fuel'; dates: 'dmy' | 'mdy' | 'ymd'; odoUnit: 'km' | 'mi'; volUnit: 'L' | 'gal'; types?: Record<string, RecType> }; // types: the file's own words for each kind of entry
export type ImportRow = { type: RecType; date: string; odo: number | ''; title: string; cost: number | null; volume: number | null; partial: boolean; notes: string };

const MAX_ROWS = 5000;
/** Rows of a delimited text file. The delimiter (comma, semicolon or tab) is the one the header line uses most; quoted fields may hold it, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const head = text.slice(0, text.search(/\r?\n|$/)), d = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === d) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; if (rows.length > MAX_ROWS) break; }
    else cell += c;
  }
  row.push(cell.trim()); if (row.some(Boolean) && rows.length <= MAX_ROWS) rows.push(row);
  return rows;
}

const HINTS: [Field, RegExp][] = [ // English first, then common German, French, Spanish, Portuguese and Italian words
  ['date', /date|^day$|when|datum|fecha|^data$|^dat/i], ['odo', /od[oóô]|mileage|kilom|^km$|^miles?$|reading|kilometerstand|tacho|quilom|chilom/i],
  ['type', /^type$|category|kind|^service ?type|^typ$|^tipo$|categor|^art$/i],
  ['ppu', /price ?per|per ?(litre|liter|gallon|gal|unit)\b|unit ?price|^price$|^ppu$|preis ?pro|prix ?(au|par)|precio ?por|preço ?por/i],
  ['cost', /cost|price|total|amount|paid|\$|€|£|preis|betrag|kosten|prix|montant|coût|precio|importe|valor|costo|prezzo/i],
  ['volume', /litre|liter|litro|gallon|volume|quantity|^fuel$|qty|menge|quantit|cantidad/i],
  ['full', /full|tank|voll|plein|lleno|cheio|pieno/i], ['partial', /partial|teil/i], ['notes', /note|comment|remark|notiz|bemerk|observa|nota/i],
  ['title', /desc|title|service|work|item|what|summary|beschreib|titel|libell|travaux|descri|servi|lavoro|intervento/i],
];
/** A first match by column names, for when AI help is off (and as the start when it's on). Each column is used once. */
export function guessMap(headers: string[], rows: string[][] = []): ImportMap {
  const cols: ImportMap['cols'] = {}, used = new Set<number>();
  for (const [f, re] of HINTS) { const i = headers.findIndex((h, j) => !used.has(j) && re.test(h.trim())); if (i >= 0 && cols[f] === undefined) { cols[f] = i; used.add(i); } }
  const fuel = cols.volume !== undefined && cols.title === undefined;
  return { cols, kind: fuel ? 'fuel' : 'service', dates: guessDates(rows.map(r => r[cols.date ?? -1] || '')), odoUnit: /mile|\(mi\)/i.test(headers[cols.odo ?? -1] || '') ? 'mi' : 'km', volUnit: /gal/i.test(headers[cols.volume ?? -1] || '') ? 'gal' : 'L' };
}
/** Day/month order from the dates themselves: a first part over 12 means day first, a second over 12 month first. Otherwise day first. */
export function guessDates(ds: string[]): ImportMap['dates'] {
  for (const d of ds) { const p = d.match(/^(\d{1,4})\D(\d{1,2})\D(\d{1,4})/); if (!p) continue; if (p[1].length === 4) return 'ymd'; if (+p[1] > 12) return 'dmy'; if (+p[2] > 12) return 'mdy'; }
  return 'dmy';
}

const realDay = (d: string) => { const t = Date.parse(d + 'T00:00:00Z'); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
/** YYYY-MM-DD from a date in the file's order, or '' if it isn't a real day. A time after the date is ignored. */
export function toDate(s: string, order: ImportMap['dates']): string {
  const p = s.trim().match(/^(\d{1,4})[-/. ](\d{1,2})[-/. ](\d{1,4})/); if (!p) return '';
  const [y0, m, d] = order === 'ymd' || p[1].length === 4 ? [p[1], p[2], p[3]] : order === 'mdy' ? [p[3], p[1], p[2]] : [p[3], p[2], p[1]];
  const y = y0.length === 2 ? (+y0 > 50 ? '19' : '20') + y0 : y0;
  const out = `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return realDay(out) ? out : '';
}
/** A number written any common way: $1,234.50, 1.234,50, "62,310 km". NaN if there's none. dotGroups: 62.310 is 62310 (odometers and totals, never a price per litre). */
export function toNum(s: string, dotGroups = false): number {
  let t = String(s ?? '').replace(/[^\d.,-]/g, '');
  if (!/\d/.test(t)) return NaN;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c > d) t = /,\d{1,2}$/.test(t) && (d >= 0 || t.indexOf(',') === c) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else t = dotGroups && c < 0 && /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(/,/g, ''); // 62.310 is 62,310 where a dot groups thousands
  return parseFloat(t);
}
const yes = (s: string) => /^(y|yes|true|1|full|x|✓|ja|oui|s[ií]|sim|vero|voll|plein|lleno|cheio|pieno)$/i.test(s.trim());
export const REC_TYPES: RecType[] = ['Service', 'Repair', 'Inspection', 'Upgrade', 'Fuel', 'Registration', 'Insurance', 'Other'];
/** The different values in the type column (at most 30), with the kind of entry each looks like. */
export function typeValues(rows: string[][], m: ImportMap): [string, RecType][] {
  if (m.cols.type === undefined) return [];
  const vs = [...new Set(rows.map(r => (r[m.cols.type!] || '').trim()).filter(Boolean))].slice(0, 30);
  return vs.map(v => [v, m.types?.[v] || TYPES.find(([, re]) => re.test(v))?.[0] || 'Other']);
}
const TYPES: [RecType, RegExp][] = [['Fuel', /fuel|fill|refuel|gas|petrol|diesel|charg|tank|abastec|carbur|benzin|rifornim|repost/i], ['Repair', /repair|fix/i], ['Inspection', /inspect|check|mot|wof|rwc|safety/i],
  ['Upgrade', /upgrade|mod|accessor/i], ['Registration', /regis|rego|tax/i], ['Insurance', /insur/i], ['Service', /servi|maint|oil|wartung|entretien|manuten|mantenim|tagliando|revis/i]];

/** Why a file can't be imported as it is: its distances or fuel are in the other system. Garage doesn't convert, so the numbers go in as written, and only into a garage that counts the same way. */
export function unitClash(m: ImportMap, unit: 'km' | 'mi', fuel: boolean): string {
  const want = unit === 'km' ? 'L' : 'gal', odo = m.odoUnit !== unit, vol = fuel && m.volUnit !== want;
  if (!odo && !vol) return '';
  const file = [odo ? (m.odoUnit === 'km' ? 'kilometres' : 'miles') : '', vol ? (m.volUnit === 'L' ? 'litres' : 'gallons') : ''].filter(Boolean).join(' and ');
  return `This file is in ${file}, but this garage counts in ${unit === 'km' ? 'kilometres and litres' : 'miles and gallons'}. Garage doesn’t convert between them: change the garage’s units in Settings, or pick the units the file really uses.`;
}

/** The file's rows as entries, kept only where they make sense: a real date not in the future, and a description, or fuel added for a fill-up. */
export function applyMap(rows: string[][], m: ImportMap, TODAY: string): ImportRow[] {
  const at = (r: string[], f: Field) => (m.cols[f] === undefined ? '' : r[m.cols[f]!] ?? '');
  const out: ImportRow[] = [];
  for (const r of rows) {
    const date = toDate(at(r, 'date'), m.dates);
    if (!date || date > TODAY || date < '1900-01-01') continue;
    const tx = at(r, 'type'), vol = toNum(at(r, 'volume')), o = Math.round(toNum(at(r, 'odo'), true)), ppu = toNum(at(r, 'ppu'));
    const cost = m.cols.cost !== undefined ? toNum(at(r, 'cost'), true) : ppu * vol; // some apps (Fuelly) give only the price per unit
    const type: RecType = tx ? m.types?.[tx.trim()] || TYPES.find(([, re]) => re.test(tx))?.[0] || 'Other' : m.kind === 'fuel' || (vol > 0 && !at(r, 'title')) ? 'Fuel' : 'Service';
    const title = at(r, 'title').replace(/\s+/g, ' ').trim().slice(0, 120) || (type === 'Fuel' ? 'Fill-up' : tx.trim().slice(0, 120));
    if (!title) continue;
    const full = at(r, 'full'), part = at(r, 'partial');
    out.push({ type, date, odo: o > 0 && o < 2_000_000 ? o : '', title, cost: cost > 0 && cost < 1_000_000 ? Math.round(cost * 100) / 100 : null,
      volume: type === 'Fuel' && vol > 0 && vol < 10_000 ? Math.round(vol * 100) / 100 : null,
      partial: type === 'Fuel' && (part ? yes(part) : full ? !yes(full) : false), notes: at(r, 'notes').replace(/\s+/g, ' ').trim().slice(0, 500) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** True where the car already has an entry like it (same kind, day and reading), so importing the same file twice adds nothing twice. */
export const isDup = (g: Garage, vid: string, e: ImportRow) => g.records.some(r => r.vid === vid && r.date === e.date && (r.type === 'Fuel') === (e.type === 'Fuel') && (+r.odo || 0) === (+e.odo || 0) && (e.type === 'Fuel' || r.title.toLowerCase() === e.title.toLowerCase()));

type Ask = (req: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }>;
/** AI matches the columns, seeing only the column names and the first few rows. Its answer is checked: unknown columns are dropped. */
export async function askMap(ai: Ask, headers: string[], rows: string[][], unit: 'km' | 'mi'): Promise<ImportMap> {
  const base = guessMap(headers, rows), sample = rows.slice(0, 5);
  // Columns with a few short repeated values (a type or category column) are listed whole, so their words can be matched too.
  const few = headers.map((h, i) => [h, [...new Set(rows.map(r => (r[i] || '').trim()).filter(Boolean))]] as const).filter(([, vs]) => vs.length > 1 && vs.length <= 30 && vs.length < rows.length / 2 && vs.every(v => v.length <= 40 && !/\d/.test(v)));
  const r = await ai({ json: true, temperature: 0, prompt: `This is the start of a vehicle log exported from another app (columns, then example rows):
${[headers, ...sample].map(l => l.join(' | ')).join('\n')}
${few.length ? `\nEvery value in ${few.map(([h, vs]) => `"${h}": ${vs.map(v => `"${v}"`).join(', ')}`).join('; ')}\n` : ''}
Match the columns to these fields. Reply with JSON only, giving each field the exact column name, or null if no column fits:
{"date": "…", "odo": "…", "type": "…", "title": "…", "cost": "…", "volume": "…", "ppu": "…", "full": "…", "partial": "…", "notes": "…", "kind": "service", "dates": "dmy", "odoUnit": "${unit}", "volUnit": "${unit === 'km' ? 'L' : 'gal'}"}
- date: when it happened. odo: the odometer reading. type: a column saying what kind of entry each row is (service, repair, fuel…).
- title: what was done (not the car's name). cost: the total paid. volume: fuel added. ppu: the price per litre or gallon, only if there's no total. full: yes when the tank was filled up. partial: yes when it wasn't. notes: comments.
- kind: "fuel" if every row is a fill-up, else "service". dates: the order the dates are written in: "dmy", "mdy" or "ymd".
- odoUnit: "km" or "mi"; volUnit: "L" or "gal", from the column names or the figures.
- types: if there's a type column, each of its values (in any language) and the kind it is: one of ${REC_TYPES.join(', ')}. Like {"Refuel": "Fuel", "Oil change": "Service"}. Else {}.` });
  if (r.error) throw new Error(r.error);
  let d: Record<string, unknown>;
  try { d = JSON.parse((r.text || '').match(/\{[\s\S]*\}/)?.[0] || ''); } catch { return base; }
  const cols: ImportMap['cols'] = {}, norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
  for (const [f] of FIELDS) { const i = headers.findIndex(h => norm(h) === norm(d[f])); if (i >= 0 && d[f]) cols[f] = i; }
  if (cols.date === undefined) return base; // no usable answer
  const pick = <T extends string>(v: unknown, ok: readonly T[], dflt: T) => (ok.includes(v as T) ? v as T : dflt);
  const tv = d.types && typeof d.types === 'object' ? Object.entries(d.types as Record<string, unknown>).filter(([, t]) => REC_TYPES.includes(t as RecType)) : [];
  return { ...(tv.length ? { types: Object.fromEntries(tv) as Record<string, RecType> } : {}), cols, kind: pick(d.kind, ['service', 'fuel'], base.kind), dates: pick(d.dates, ['dmy', 'mdy', 'ymd'], base.dates), odoUnit: pick(d.odoUnit, ['km', 'mi'], base.odoUnit), volUnit: pick(d.volUnit, ['L', 'gal'], base.volUnit) };
}

/** Add the chosen entries to the car's history. The odometer moves up to the newest reading, as when logging by hand. */
export function importRows(g: Garage, vid: string, rows: ImportRow[], file: string, by: string | null): Garage {
  if (!rows.length) return g;
  const from = tl('Imported from {file}', { file });
  const recs: Rec[] = rows.map(e => ({ id: uid(), vid, by, type: e.type, date: e.date, odo: e.odo, title: e.title, cost: e.cost, notes: [e.notes, from].filter(Boolean).join('\n'),
    ...(e.type === 'Fuel' ? { gallons: e.volume || undefined, partial: e.partial } : {}) }));
  const top = Math.max(0, ...recs.map(r => +r.odo || 0));
  const vehicles = g.vehicles.map(v => (v.id === vid && top > +(v.odometer || 0) ? { ...v, odometer: top } : v));
  return track({ ...g, records: [...recs, ...g.records], vehicles }, by, vid, (recs.length === 1 ? tx('imported 1 entry from {file}', { file }) : tx('imported {length} entries from {file}', { length: recs.length, file })));
}
