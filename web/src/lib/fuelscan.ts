// Fill-up from a photo of the pump or the receipt: read in the browser, and AI when that can't find the amounts.
import { FUELS } from './model.ts';

/** total in money, volume in the photo's unit, ppu in money per that unit (never cents). */
export type FuelScan = { total?: number; volume?: number; ppu?: number; unit?: 'L' | 'gal'; other?: 'L' | 'gal'; grade?: string; ai?: boolean };
const n = (s?: string) => (s ? +s.replace(',', '.') : 0), r2 = (x: number) => Math.round(x * 100) / 100, r3 = (x: number) => Math.round(x * 1000) / 1000;
/** Prices over 20 a unit are cents (or pence) a unit. shortcut: wrong for currencies priced in hundreds a litre (yen, rupees); add a per-currency scale if Garage supports them. */
const money = (p: number) => (p > 20 ? p / 100 : p);

/** The fuel grade in a text, as Garage names it. */
export function gradeOf(t: string): string | undefined {
  if (/diesel/i.test(t)) return 'Diesel';
  if (/\be85\b/i.test(t)) return 'E85';
  if (/\blpg\b|autogas/i.test(t)) return 'LPG';
  if (/\be10\b/i.test(t)) return 'E10';
  const ron = t.match(/\b(?:pulp|ulp|unleaded|premium|ron|octane)\s*(98|95|91)\b|\b(98|95|91)\s*(?:ron|octane|pulp|ulp|unleaded|premium)\b/i)?.slice(1).find(Boolean);
  if (ron || /premium|ultimate|v-?power|\bpulp\b/i.test(t)) return FUELS.find(f => f.includes(ron || '98'));
  if (/unleaded|\bulp\b|regular/i.test(t)) return FUELS[0];
}

/** Total, volume and price per unit from a pump display or a receipt's text. Two of the three give the third; three that don't add up give nothing. */
export function parseFuel(text: string): FuelScan {
  const t = text.replace(/\r/g, '');
  const vm = t.match(/(\d{1,3}[.,]\d{1,3})[ \t]*(l\b|ltrs?\b|litres?|liters?|gal(?:lons?)?\b)/i) || t.match(/(?:litres?|liters?|volume|ltrs?|gallons?)\D{0,15}?(\d{1,3}[.,]\d{1,3})/i);
  const pm = t.match(/(\d{1,3}[.,]\d{1,3})[ \t]*(?:\$|c|¢|p)?[ \t]*(?:\/|per)[ \t]*(?:l\b|ltr|litre|liter|gal)/i) || t.match(/(?:unit price|price|\$\/l|c\/l|cpl|ppl)\D{0,15}?(\d{1,3}[.,]\d{1,3})/i);
  const tm = t.match(/(?:total|sale|amount|paid|eftpos)\D{0,15}?(\d{1,4}[.,]\d{2})(?![\d.,])(?![ \t]*(?:l\b|ltr|litre|liter|gal|\/|per))/i) || t.match(/\$[ \t]*(\d{1,4}[.,]\d{2})(?!\d)(?![ \t]*(?:\/|per))/);
  let volume = n(vm?.[1]), ppu = money(n(pm?.[1])), total = n(tm?.[1]);
  const unit: FuelScan['unit'] = vm && /gal/i.test(vm[0]) ? 'gal' : vm ? 'L' : undefined;
  if (!total && volume && ppu) total = r2(volume * ppu);
  if (!volume && total && ppu) volume = r2(total / ppu);
  if (total && volume && ppu && Math.abs(total - volume * ppu) > Math.max(0.5, total * 0.03)) return { grade: gradeOf(t) };
  return { ...(total ? { total } : {}), ...(volume ? { volume } : {}), ...(ppu ? { ppu: r3(ppu) } : {}), ...(unit ? { unit } : {}), grade: gradeOf(t) };
}

type Ask = (req: { prompt: string; json?: boolean; temperature?: number; image?: string }) => Promise<{ text?: string; error?: string }>;
/** AI reads the photo (and the text found in it). Its figures must be in range and add up, or they're dropped. */
export async function askFuel(ai: Ask, text: string, image?: string): Promise<FuelScan> {
  const r = await ai({ json: true, temperature: 0, ...(image ? { image } : {}), prompt: `This is a photo of a fuel pump display or a fuel receipt. Read the fill-up from it. Reply with JSON only:\n{"total": 85.40, "volume": 45.21, "unit": "L", "price": 1.889, "grade": "Unleaded 91"}\ntotal is the amount paid, volume the fuel added, unit "L" or "gal", price per litre or gallon in dollars (not cents). Use null for anything you can't read; never guess.` + (text.trim() ? `\n\n--- TEXT FOUND IN THE PHOTO (may have errors) ---\n${text.slice(0, 3000)}\n--- END ---` : '') });
  if (r.error) throw new Error(r.error);
  let d: Record<string, unknown>;
  try { d = JSON.parse((r.text || '').match(/\{[\s\S]*\}/)?.[0] || ''); } catch { return {}; }
  let total = +(d.total as number) || 0, volume = +(d.volume as number) || 0, ppu = money(+(d.price as number) || 0);
  if (!(total > 0 && total < 2000)) total = 0;
  if (!(volume > 0 && volume < 500)) volume = 0;
  if (!(ppu > 0 && ppu < 20)) ppu = 0;
  if (total && volume && ppu && Math.abs(total - volume * ppu) > Math.max(0.5, total * 0.03)) ppu = 0; // the price is the likeliest misread
  if (!volume && total && ppu) volume = r2(total / ppu);
  return { ...(total ? { total: r2(total) } : {}), ...(volume ? { volume: r2(volume) } : {}), ...(ppu ? { ppu: r3(ppu) } : {}), unit: /gal/i.test(String(d.unit)) ? 'gal' : 'L', grade: gradeOf(String(d.grade || '')) || gradeOf(text), ai: true };
}

/** The scan in the form's units: litres for km garages, gallons for miles. A receipt in the other unit isn't converted: its volume and price per unit are left out, and `other` says what it was in. */
export function toForm(s: FuelScan, u: 'km' | 'mi'): FuelScan {
  const want = u === 'km' ? 'L' : 'gal';
  if (!s.unit || s.unit === want) return { ...s, unit: want };
  const { volume, ppu, ...rest } = s;
  return { ...rest, unit: want, other: s.unit };
}
