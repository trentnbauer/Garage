import type { Consumable, Garage, InboxItem, ShelfItem, Tool, ToolSpec } from './model.ts';

/** Consumables at or below their low mark: these go on the Shopping list. */
export const lowStock = (g: Pick<Garage, 'consumables'>) => (g.consumables || []).filter(c => c.low != null && c.qty <= c.low);

/** The owned tool, or wishlist entry, a suggested tool already matches: its type or name appears in the suggestion. */
export function toolFor(tools: Tool[] | undefined, text: string, want = false) {
  const t = text.toLowerCase(), has = (x: string) => x.trim().length > 2 && t.includes(x.trim().toLowerCase());
  return (tools || []).find(x => !!x.want === want && (has(x.type) || has(x.name)));
}
/** A wishlist entry for a tool, with what it was wanted for. */
export const wantTool = (name: string, why: string, at: string, id: string): Tool => ({ id, type: '', name: name.trim().slice(0, 120), model: '', specs: [], loc: '', lent: '', notes: why, at, want: true });

export type Found = { kind: 'consumable'; item: Consumable } | { kind: 'spare'; item: ShelfItem } | { kind: 'tool'; item: Tool };
/** The workshop item a scanned barcode belongs to. */
export function findCode(g: Pick<Garage, 'consumables' | 'shelf' | 'tools'>, code: string): Found | null {
  const c = code.trim(); if (!c) return null;
  const hit = <T extends { code?: string }>(l: T[] | undefined) => (l || []).find(x => x.code?.trim() === c);
  const a = hit(g.consumables); if (a) return { kind: 'consumable', item: a };
  const b = hit(g.shelf); if (b) return { kind: 'spare', item: b };
  const t = hit(g.tools); return t ? { kind: 'tool', item: t } : null;
}

export const toolPrompt = (type: string, model: string) => `You are filling in a tool record for a home mechanic's workshop.
Tool type: ${type || 'unknown'}
Make and model: ${model}

Give the manufacturer's published specifications for this exact model, as you remember them. Pick the figures that matter for car work for this kind of tool: for example max torque and breakaway torque for an impact wrench, the torque range and accuracy for a torque wrench, lift capacity for a jack, voltage and battery platform for cordless tools, drive size for anything with a square drive.
Include units in each value. Leave out anything you are not sure of rather than guessing. If you don't know this model at all, return an empty list.
Answer with JSON only: {"name": "<full product name>", "specs": [{"k": "<spec name>", "v": "<value with unit>"}]}`;

/** The AI's answer as spec rows, all marked as unchecked AI figures. Rows without a name or value are dropped. */
export function parseTool(text: string): { name: string; specs: ToolSpec[] } {
  const m = text.match(/\{[\s\S]*\}/);
  let o: { name?: unknown; specs?: unknown } = {};
  try { o = JSON.parse(m ? m[0] : ''); } catch { /* no JSON: nothing filled */ }
  const str = (x: unknown, n: number) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim().slice(0, n) : '');
  const specs = (Array.isArray(o.specs) ? o.specs : []).map((r: { k?: unknown; v?: unknown }) => ({ k: str(r?.k, 60), v: str(r?.v, 80), ai: true })).filter(r => r.k && r.v).slice(0, 12);
  return { name: str(o.name, 120), specs };
}

type Ask = (req: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }>;
export async function askTool(ai: Ask, type: string, model: string) {
  const r = await ai({ prompt: toolPrompt(type, model), json: true, temperature: 0 });
  if (r.error) throw new Error(r.error);
  return parseTool(r.text || '');
}

/** A pasted list of tools, one a line: "Type: Name | Spec: value | Spec: value". Type and specs are optional; blank lines and # comments are skipped. */
export function parseToolList(text: string): { type: string; name: string; model: string; specs: ToolSpec[] }[] {
  return text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).slice(0, 500).flatMap(l => {
    const [head, ...rest] = l.split('|').map(x => x.trim());
    const m = head.match(/^([^:]{1,40}):\s*(.+)$/), name = (m ? m[2] : head).slice(0, 120);
    const all = rest.map(x => x.match(/^([^:]{1,60}):\s*(.+)$/)).filter(Boolean).map(x => ({ k: x![1].trim(), v: x![2].trim().slice(0, 80) }));
    const model = all.find(x => /^model( (no|number))?\.?$/i.test(x.k))?.v || ''; // a "Model:" spec fills the tool's model field
    return name ? [{ type: m ? m[1].trim() : '', name, model, specs: all.filter(x => x.v !== model || !/^model/i.test(x.k)).slice(0, 12) }] : [];
  });
}

export const toolListPrompt = (raw: string) => `Below is text copied from a web page or document about tools, such as a tool kit's contents. Turn it into a list of the tools in it for a home mechanic's workshop.

Write one tool a line, exactly like:
Type: Name | Spec: value | Spec: value

Rules:
- Type is a short group such as Ratchet, Socket set, Spanner set, Screwdriver set, Pliers, Hammer, Hex keys.
- Most important: keep sets together. Never write a line for a single socket, spanner, hex key, bit or screwdriver size. Wrong: "Socket: 10mm socket", "Socket: 12mm socket". Right: one line for all of one drive size's sockets, with the sizes as specs, e.g. "Socket set: 3/8" drive sockets | Drive: 3/8" | Metric: 10–19mm | AF: 9/16–3/4"". The same for spanners, hex keys, bits and screwdrivers: one line per set.
- Put the brand at the start of the name if the text gives one. Give sizes, drive, length and capacity as specs, with units.
- If the text gives a tool's model number, put it in a "Model" spec without any # in front, e.g. "Impact wrench: Ryobi 18V ONE+ impact wrench | Model: R18IW7-0". Keep a serial number and purchase date as specs too.
- Batteries and chargers count as tools. Two of the same tool are two lines.
- Leave out "Tool Only", the toolbox, chest, trolley, trays, prices, warranty, registration dates, which kit it came in, and marketing text.
- Use only what the text says. Don't add tools or sizes it doesn't list.
Answer with the lines only: no heading, numbering or notes.

TEXT:
${raw.slice(0, 20000)}`;

/** The AI's answer as list lines: code fences, bullets and numbering it added are taken off. */
export const toolListLines = (text: string) => text.split('\n').map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(l => l && !l.startsWith('```')).join('\n');

/** One tool as a list line, the way parseToolList reads it back. */
export const listLine = (t: { type: string; name: string; model: string; specs: ToolSpec[] }) => [`${t.type ? t.type + ': ' : ''}${t.name}`, ...(t.model ? [`Model: ${t.model}`] : []), ...t.specs.map(s => `${s.k}: ${s.v}`)].join(' | ');
/** The owned tool a listed one already is: the same model number, or the same name. */
export const ownedAs = (tools: Tool[], t: { name: string; model: string }) => tools.find(x => !x.want && ((t.model && x.model.trim().toLowerCase() === t.model.trim().toLowerCase()) || x.name.trim().toLowerCase() === t.name.trim().toLowerCase()));
/** List lines with any single sockets, spanners, hex keys, bits or screwdrivers merged into one set per type and drive size. */
export function groupSets(lines: string): string {
  type T = ReturnType<typeof parseToolList>[0] & { sizes?: string[] };
  const out: T[] = [], sets = new Map<string, T>();
  for (const t of parseToolList(lines)) {
    const m = t.type.match(/^(deep socket|socket|spanner|ring spanner|open end spanner|combination spanner|hex key|allen key|torx key|bit|screwdriver)s?$/i);
    if (!m) { out.push(t); continue; }
    const drive = t.specs.find(s => /drive/i.test(s.k))?.v || '', key = m[1].toLowerCase() + '|' + drive;
    let g = sets.get(key);
    const brand = t.name.match(/^([A-Za-z][\w&-]*)\s/)?.[1] || ''; // the set keeps a brand its first piece starts with, e.g. Kincrome
    if (!g) { g = { type: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' set', name: `${brand && brand.toLowerCase() !== m[1].split(' ')[0].toLowerCase() ? brand + ' ' : ''}${drive ? drive + ' drive ' : ''}${m[1].toLowerCase()}s`, model: '', specs: drive ? [{ k: 'Drive', v: drive }] : [], sizes: [] }; sets.set(key, g); out.push(g); }
    const size = t.specs.find(s => /size/i.test(s.k))?.v || t.name.match(/(PH|PZ|SL|T)?\d[\d./x×-]*\s*(mm|")?/i)?.[0].trim() || t.name;
    g.sizes!.push(size);
  }
  return out.map(t => listLine({ ...t, name: t.sizes ? `${t.name} (${t.sizes.length})` : t.name, specs: [...t.specs, ...(t.sizes ? [{ k: 'Sizes', v: t.sizes.join(', ') }] : [])] })).join('\n');
}

export type ReceiptAs = 'tool' | 'consumable' | 'spare' | 'skip';
const CONSUMABLE = /\b(oil(?! filter)|wd-?40|grease|lubric|spray|cleaner|degreaser|fluid|coolant|antifreeze|tape|gloves?|rags?|wipes|sealant|silicone|loctite|thread ?lock|cable ties?|zip ties?|sandpaper|abrasive|polish|wax|solvent|adhesive|glue|primer|paint|rust|penetrat|contact cleaner|brake clean|shop towel|absorbent)/i;
const TOOL = /\b(socket|spanner|wrench|ratchet|screwdriver|driver|pliers|cutters?|hammer|mallet|jack|stands?|gauge|tester|multimeter|meter|torch|light|drill|grinder|saw|vice|clamp|puller|separator|press|kit|set|tool|charger|inflator|compressor|creeper|funnel|scanner|obd)\b/i;
/** Where a receipt line most likely belongs in the workshop: consumables first, as "brake cleaner spray" isn't a tool. */
export const guessAs = (name: string, g?: Pick<Garage, 'consumables' | 'shelf'>): ReceiptAs => {
  const n = name.trim().toLowerCase(), has = (l: { name: string }[] = []) => l.some(x => x.name.trim().toLowerCase() === n); // something you already stock goes back where it is
  return has(g?.consumables) ? 'consumable' : has(g?.shelf) ? 'spare' : CONSUMABLE.test(name) ? 'consumable' : TOOL.test(name) ? 'tool' : 'spare';
};

/** Files an emailed receipt's items to the workshop and takes the email out of the inbox. A consumable or spare with the same name gets the quantity added; a tool keeps the receipt and its price. */
export function fileToWorkshop(g: Garage, itemId: string, items: { name: string; qty: number; cost: number; as: ReceiptAs }[], id: () => string, at: string): Garage {
  const it: InboxItem | undefined = (g.inbox || []).find(x => x.id === itemId); if (!it) return g;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase(), day = it.at.slice(0, 10);
  let { tools, consumables, shelf } = g;
  for (const x of items.filter(x => x.as !== 'skip' && x.name.trim() && x.qty >= 1)) {
    const name = x.name.trim().slice(0, 120), qty = Math.round(x.qty);
    if (x.as === 'consumable') consumables = consumables.some(c => same(c.name, name)) ? consumables.map(c => (same(c.name, name) ? { ...c, qty: c.qty + qty } : c)) : [...consumables, { id: id(), name, qty, unit: '', low: null, loc: '', at }];
    else if (x.as === 'spare') shelf = shelf.some(c => same(c.name, name)) ? shelf.map(c => (same(c.name, name) ? { ...c, qty: c.qty + qty } : c)) : [...shelf, { id: id(), name, partNo: '', qty, fits: '', at }];
    else for (let i = 0; i < Math.min(qty, 20); i++) tools = [...tools, { id: id(), type: '', name, model: '', specs: [...(x.cost > 0 ? [{ k: 'Price', v: x.cost.toFixed(2) }] : []), { k: 'Bought', v: day }], loc: '', lent: '', notes: it.subject ? `From the receipt “${it.subject}”` : '', at, files: it.files }];
  }
  return { ...g, tools, consumables, shelf, inbox: (g.inbox || []).filter(x => x.id !== itemId) };
}
