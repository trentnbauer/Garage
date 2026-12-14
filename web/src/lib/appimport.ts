// Exports from other car apps whose format is known from their source: Torq (CSV), and May and OdoDash (JSON backup).
// Each becomes the same table the file import already checks, with the columns already matched, so the owner only reviews the rows.
import { parseCsv, type ImportMap } from './fileimport.ts';

export type AppFile = { app: string; label: string; head: string[]; rows: string[][]; map: ImportMap };

const HEAD = ['Date', 'Odometer', 'Type', 'Description', 'Cost', 'Fuel added', 'Price per unit', 'Full tank', 'Partial fill', 'Notes'];
const COLS: ImportMap['cols'] = { date: 0, odo: 1, type: 2, title: 3, cost: 4, volume: 5, ppu: 6, full: 7, partial: 8, notes: 9 };
const str = (v: unknown) => (v == null ? '' : String(v));
const mapFor = (odoUnit: 'km' | 'mi', volUnit: 'L' | 'gal'): ImportMap => ({ cols: COLS, kind: 'service', dates: 'ymd', odoUnit, volUnit });

/** Torq's CSV: one row per service item, repair, accessory and tyre swap. Rows of one service (same day and reading) become one entry. */
function torq(text: string): AppFile[] | null {
  const all = parseCsv(text), h = all[0];
  if (!h || h[0] !== 'record_type' || !h.includes('odometer_km') || !h.includes('record_title')) return null;
  const at = (r: string[], k: string) => r[h.indexOf(k)] ?? '';
  const rows: string[][] = [], svc = new Map<string, { r: string[]; items: string[]; cost: number }>();
  for (const r of all.slice(1)) {
    const t = at(r, 'record_type'), date = at(r, 'date'), odo = at(r, 'odometer_km'), cost = parseFloat(at(r, 'cost')) || 0;
    if (t === 'service' || t === 'service_extra') {
      const k = date + '|' + odo, s = svc.get(k) ?? { r, items: [], cost: 0 };
      const item = t === 'service_extra' ? at(r, 'record_title') : [at(r, 'category_or_part'), at(r, 'brand'), at(r, 'specification')].filter(Boolean).join(' ');
      if (item) s.items.push(item);
      s.cost += cost; svc.set(k, s);
    } else if (t === 'repair') rows.push([date, odo, 'Repair', at(r, 'record_title'), '', '', '', '', '', at(r, 'notes')]);
    else if (t === 'accessory') rows.push([date, odo, 'Upgrade', [at(r, 'record_title'), at(r, 'brand')].filter(Boolean).join(' · '), at(r, 'cost'), '', '', '', '', at(r, 'notes')]);
    else if (t === 'tyre_swap') rows.push([date, odo, 'Service', at(r, 'record_title') || 'Tyre swap', '', '', '', '', '', at(r, 'notes')]);
    // repair_part, accessory_removal, tyre_set, service_plan and vehicle rows add nothing a history entry needs
  }
  for (const [k, s] of svc) rows.push([k.split('|')[0], k.split('|')[1], 'Service', [...new Set(s.items)].join(', ') || 'Service', s.cost ? String(s.cost) : '', '', '', '', '', at(s.r, 'notes')]);
  return [{ app: 'Torq', label: 'Torq export', head: HEAD, rows, map: mapFor('km', 'L') }];
}

type J = Record<string, unknown>;
/** May and OdoDash: the backup's data.json (or the JSON export). One table per vehicle: fill-ups, expenses and maintenance events. */
function may(text: string): AppFile[] | null {
  if (!text.trimStart().startsWith('{')) return null;
  let d: J; try { d = JSON.parse(text); } catch { return null; }
  if (!d || !Array.isArray(d.vehicles) || !d.export_info) return null;
  const pref = (d.user_preferences || {}) as J, out: AppFile[] = [];
  for (const v of d.vehicles as J[]) {
    const rows: string[][] = [];
    for (const f of (v.fuel_logs as J[]) || []) {
      if (f.is_missed) continue; // a fill-up the owner didn't log; there is nothing to record
      rows.push([str(f.date), str(f.odometer), 'Fuel', ['Fill-up', f.station].filter(Boolean).join(' · '), str(f.total_cost), str(f.volume), str(f.price_per_unit), f.is_full_tank === false ? 'no' : 'yes', f.is_full_tank === false ? 'yes' : '', str(f.notes)]);
    }
    for (const e of (v.expenses as J[]) || []) rows.push([str(e.date), str(e.odometer), str(e.category), [e.description, e.vendor].filter(Boolean).join(' · ') || str(e.category), str(e.cost), '', '', '', '', str(e.notes)]);
    for (const m of (v.maintenance_events as J[]) || []) rows.push([str(m.performed_date), str(m.odometer), str(m.maintenance_type) || 'Service', str(m.name), '', '', '', '', '', str(m.notes)]);
    const mi = /mi/i.test(str(v.odometer_unit) || str(pref.distance_unit)), gal = /gal/i.test(str(pref.volume_unit));
    out.push({ app: 'May / OdoDash', label: str(v.name) || [v.make, v.model].filter(Boolean).join(' ') || 'Vehicle', head: HEAD, rows, map: mapFor(mi ? 'mi' : 'km', gal ? 'gal' : 'L') });
  }
  return out.length ? out : null;
}

/** A known app's export as ready-matched tables, or null when the file isn't one (the usual column matching then applies). */
export const detectApp = (text: string): AppFile[] | null => may(text) || torq(text);
