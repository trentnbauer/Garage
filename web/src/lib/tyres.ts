// Tyre sets, tread readings and what the wear pattern says (alignment or pressures).
// Depths are stored in millimetres. Each person shows and types them in mm or in 32nds of an inch (DepthUnit).

export type Wheel = 'fl' | 'fr' | 'rl' | 'rr';
export const WHEELS: [Wheel, string][] = [['fl', 'Front left'], ['fr', 'Front right'], ['rl', 'Rear left'], ['rr', 'Rear right']];
/** Inner (engine side), centre and outer groove, plus the cold pressure. */
export type Groove = { i: number | null; c: number | null; o: number | null; bar?: number | null };
export interface TreadRead { id: string; date: string; odo: number | ''; set: string; w: Partial<Record<Wheel, Groove>>; rotated?: boolean }
export interface TyreSet {
  id: string; name: string; tyre?: string; size?: string; dot?: string; where?: string; notes?: string;
  fitted?: { date: string; odo: number | '' }; // while it's on the car
  dist?: number; // distance covered on earlier stints
}
export interface Tyres { sets: TyreSet[]; on?: string; reads: TreadRead[] }

export const LEGAL = 1.6, LOW = 3; // the legal minimum, and where most makers say to replace
export type DepthUnit = 'mm' | '32';
export const MM32 = 25.4 / 32;
/** Someone's depth unit: their own choice, else 32nds when the garage counts in miles and mm otherwise. */
export const depthUnit = (u: { treadUnit?: DepthUnit } | undefined, sys: 'km' | 'mi'): DepthUnit => u?.treadUnit ?? (sys === 'mi' ? '32' : 'mm');
/** The replace-soon and legal lines in the unit shown: 4/32 and 2/32 in, 3 mm and 1.6 mm out. */
export const lowAt = (u: DepthUnit) => (u === '32' ? 4 * MM32 : LOW);
export const legalAt = (u: DepthUnit) => (u === '32' ? 2 * MM32 : LEGAL);
/** A depth as typed in the unit, to millimetres. Accepts "6" or "6/32" for 32nds. */
export const toMm = (text: string, u: DepthUnit) => { const n = parseFloat(text.replace(',', '.').replace(/\s*\/\s*32\s*$/, '')); return isNaN(n) ? null : u === '32' ? n * MM32 : n; };
/** Millimetres as a number in the unit: one decimal, so 6/32 comes back as 6. */
export const inUnit = (mm: number, u: DepthUnit) => Number((u === '32' ? mm / MM32 : mm).toFixed(1));
/** A depth for typing back into a field, or the em dash when unmeasured. */
export const depthText = (mm: number | null | undefined, u: DepthUnit) => (mm == null ? '' : u === '32' ? String(inUnit(mm, u)) : mm.toFixed(1));
export const depthWord = (u: DepthUnit) => (u === '32' ? '32nds of an inch' : 'mm');
const amount = (mm: number, u: DepthUnit) => (u === '32' ? `${inUnit(mm, u)}/32` : `${mm} mm`);
export const EDGE = 1.0, MID = 0.8, AXLE = 1.0; // mm of uneven wear that count as a pattern

const nums = (g?: Groove) => (g ? [g.i, g.c, g.o].filter((x): x is number => x != null && !isNaN(x)) : []);
export const lowest = (g?: Groove) => { const n = nums(g); return n.length ? Math.min(...n) : null; };
const full = (g?: Groove): g is { i: number; c: number; o: number } => nums(g).length === 3 && g!.i != null && g!.c != null && g!.o != null;
export const depthColor = (mm: number | null, u: DepthUnit = 'mm') => (mm == null ? 'var(--mut)' : mm < legalAt(u) ? 'var(--down)' : mm < lowAt(u) ? 'var(--warn)' : 'var(--up)');

/** A set's readings, oldest first. */
export const readsOf = (t: Tyres | undefined, set: string) => (t?.reads || []).filter(r => r.set === set).sort((a, b) => (+a.odo || 0) - (+b.odo || 0) || a.date.localeCompare(b.date));

/** DOT week and year ("2423" = week 24 of 2023) to age in years. */
export function dotAge(dot: string | undefined, today: string) {
  const m = (dot || '').replace(/\D/g, '').match(/^(\d{2})(\d{2})$/);
  if (!m || +m[1] < 1 || +m[1] > 53) return null;
  const made = new Date(2000 + +m[2], 0, 1 + (+m[1] - 1) * 7);
  return (new Date(today + 'T00:00').getTime() - made.getTime()) / (365.25 * 864e5);
}

export type Finding = { wheel?: Wheel; axle?: 'front' | 'rear'; kind: 'inner' | 'outer' | 'centre' | 'edges' | 'axle'; mm: number; fix: 'alignment' | 'pressure'; worse?: Wheel };

/**
 * What the wear on a set says. Wear is measured from the first reading since the set went on, the last rotation
 * or the last alignment (aligned: that date), so a tyre that started uneven isn't blamed. With one reading in that
 * window, or two too close together (minGap, in the car's distance unit), each tyre is judged on its shape.
 */
export function analyse(reads: TreadRead[], aligned: string, minGap: number) {
  let from = 0;
  reads.forEach((r, k) => { if (r.rotated) from = k; });
  if (aligned) { const k = reads.findIndex(r => r.date > aligned); from = k < 0 ? reads.length : Math.max(from, k); }
  const win = reads.slice(from), last = win[win.length - 1];
  if (!last) return { findings: [] as Finding[], last: null, base: null };
  const b = win[0] !== last && +last.odo - +win[0].odo >= minGap ? win[0] : null;
  const wear: Partial<Record<Wheel, { i: number; c: number; o: number }>> = {};
  WHEELS.forEach(([k]) => {
    const l = last.w[k], s = b?.w[k];
    if (!full(l)) return;
    if (full(s)) wear[k] = { i: s.i - l.i, c: s.c - l.c, o: s.o - l.o };
    else { const m = Math.max(l.i, l.c, l.o); wear[k] = { i: m - l.i, c: m - l.c, o: m - l.o }; }
  });
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const findings: Finding[] = [];
  WHEELS.forEach(([k]) => {
    const w = wear[k]; if (!w) return;
    const d = w.i - w.o;
    if (Math.abs(d) >= EDGE) findings.push({ wheel: k, kind: d > 0 ? 'inner' : 'outer', mm: r1(Math.abs(d)), fix: 'alignment' });
    else if (w.c - Math.max(w.i, w.o) >= MID) findings.push({ wheel: k, kind: 'centre', mm: r1(w.c - Math.max(w.i, w.o)), fix: 'pressure' });
    else if (Math.min(w.i, w.o) - w.c >= MID) findings.push({ wheel: k, kind: 'edges', mm: r1(Math.min(w.i, w.o) - w.c), fix: 'pressure' });
  });
  // Left against right on one axle: with a baseline, wear since then; without, the depth now (same set, same start).
  (['front', 'rear'] as const).forEach(axle => {
    const [L, R] = axle === 'front' ? ['fl', 'fr'] as const : ['rl', 'rr'] as const;
    const avg = (x: { i: number; c: number; o: number }) => (x.i + x.c + x.o) / 3;
    let d: number | null = null;
    if (b && wear[L] && wear[R] && full(b.w[L]) && full(b.w[R])) d = avg(wear[L]!) - avg(wear[R]!);
    else if (!b && full(last.w[L]) && full(last.w[R])) d = avg(last.w[R] as never) - avg(last.w[L] as never);
    if (d != null && Math.abs(d) >= AXLE) findings.push({ axle, kind: 'axle', mm: r1(Math.abs(d)), fix: 'alignment', worse: d > 0 ? L : R });
  });
  return { findings, last, base: b };
}

/** Distance left until the lowest groove on the car reaches the replace-soon line (3 mm, or 4/32), from how fast it has worn on this set. */
export function distLeft(reads: TreadRead[], u: DepthUnit = 'mm') {
  const pts = reads.map(r => ({ odo: +r.odo, mm: Math.min(...WHEELS.map(([k]) => lowest(r.w[k]) ?? Infinity)) })).filter(p => p.odo > 0 && isFinite(p.mm));
  if (pts.length < 2) return null;
  const a = pts[0], z = pts[pts.length - 1], rate = (a.mm - z.mm) / (z.odo - a.odo);
  if (!(rate > 0)) return null;
  return Math.max(0, Math.round((z.mm - lowAt(u)) / rate / 100) * 100);
}

/** Distance a set has done: earlier stints plus the current one. */
export const setDist = (s: TyreSet, odo: number) => (s.dist || 0) + (s.fitted && +s.fitted.odo ? Math.max(0, odo - +s.fitted.odo) : 0);

/** The words for a finding, e.g. "Front left is wearing on its inner edge: 1.6 mm more than the outer" (or 1.3/32 in 32nds). */
export function findingText(f: Finding, u: DepthUnit = 'mm') {
  const name = (k: Wheel) => WHEELS.find(x => x[0] === k)![1];
  if (f.kind === 'axle') return `${f.axle === 'front' ? 'Front' : 'Rear'} tyres are wearing unevenly: ${name(f.worse!).toLowerCase()} has ${amount(f.mm, u)} more gone than the other side`;
  const n = name(f.wheel!);
  if (f.kind === 'inner' || f.kind === 'outer') return `${n} is wearing on its ${f.kind} edge: ${amount(f.mm, u)} more than the ${f.kind === 'inner' ? 'outer' : 'inner'}`;
  if (f.kind === 'centre') return `${n} is wearing in the centre (${amount(f.mm, u)} more than the edges), which usually means it's running too hard`;
  return `${n} is wearing on both edges (${amount(f.mm, u)} more than the centre), which usually means it's running too soft or overloaded`;
}
