import type { Consumable, Garage, ShelfItem, Tool, ToolSpec } from './model.ts';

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
export function parseToolList(text: string): { type: string; name: string; specs: ToolSpec[] }[] {
  return text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).slice(0, 500).flatMap(l => {
    const [head, ...rest] = l.split('|').map(x => x.trim());
    const m = head.match(/^([^:]{1,40}):\s*(.+)$/), name = (m ? m[2] : head).slice(0, 120);
    const specs = rest.map(x => x.match(/^([^:]{1,60}):\s*(.+)$/)).filter(Boolean).map(x => ({ k: x![1].trim(), v: x![2].trim().slice(0, 80) })).slice(0, 12);
    return name ? [{ type: m ? m[1].trim() : '', name, specs }] : [];
  });
}
