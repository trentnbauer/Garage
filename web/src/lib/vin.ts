// VIN lookup: the US government's free vPIC service (vpic.nhtsa.dot.gov) decodes a 17-character VIN into
// make, model, year and engine. It covers cars sold in the US and many others from the big makers. Shared with
// the server, which asks vPIC, so the browser never talks to it directly.

/** A modern 17-character VIN: letters and digits, never I, O or Q. Older cars' chassis numbers can't be looked up. */
export const vinOk = (vin?: string) => /^[A-HJ-NPR-Z0-9]{17}$/i.test((vin || '').trim());

export type VinInfo = { year?: number; make?: string; model?: string; engine?: string; transmission?: string; fuelSystem?: string };

const title = (s: string) => (s.length > 3 && s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : s); // MAZDA → Mazda, BMW stays
const num = (s?: string) => { const n = parseFloat(s || ''); return Number.isFinite(n) && n > 0 ? n : 0; };

/** What Garage keeps from one vPIC DecodeVinValues result. Empty when vPIC knows nothing useful. */
export function fromVpic(r: Record<string, string | undefined>): VinInfo {
  const out: VinInfo = {}, year = num(r.ModelYear), litres = num(r.DisplacementL), cyl = num(r.EngineCylinders);
  if (year >= 1950 && year < 2100) out.year = year;
  if (r.Make) out.make = title(r.Make.trim());
  if (r.Model) out.model = [r.Model.trim(), r.Trim?.trim()].filter(Boolean).join(' ');
  const engine = [litres ? `${litres.toFixed(1)} L` : '', cyl ? `${cyl}-cyl` : '', r.EngineModel?.trim(), /electric/i.test(r.ElectrificationLevel || '') ? r.ElectrificationLevel : ''].filter(Boolean).join(' ');
  if (engine) out.engine = engine;
  if (r.TransmissionStyle) out.transmission = [r.TransmissionSpeeds ? `${r.TransmissionSpeeds}-speed` : '', r.TransmissionStyle.trim()].filter(Boolean).join(' ');
  const fuel = r.FuelTypePrimary || '';
  if (/diesel/i.test(fuel)) out.fuelSystem = 'Diesel'; else if (/^electric/i.test(fuel)) out.fuelSystem = 'Electric';
  return out;
}

// Safety recalls: NHTSA's recall list for a make, model and year (api.nhtsa.gov). US-market campaigns only, which may not
// apply to a car sold elsewhere. Shared by the server, which asks NHTSA, and the demo, which asks from the browser.

export interface Recall { id: string; title: string; date: string; summary: string; consequence: string; remedy: string; task?: string; dismissed?: boolean; fresh?: boolean }

/** NHTSA names models its own way ("MIATA", not "MX-5 Miata"): try the whole name, then each word of it. */
export const recallModels = (model: string) => [...new Set([model.trim(), ...model.split(/[\s/]+/).filter(w => w.length > 2 && !/^\d+$/.test(w))])].filter(Boolean).slice(0, 4);

const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
// Older campaigns are written in capitals: read them as sentences.
const calm = (s: string) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : s);
/** One recall from NHTSA's answer; its date comes as dd/mm/yyyy. */
export function fromNhtsa(r: Record<string, unknown>): Recall | null {
  const id = String(r.NHTSACampaignNumber || '').trim(); if (!id) return null;
  const parts = String(r.Component || '').split(':').map(s => s.trim()).filter(Boolean);
  const title = parts.length ? sentence(parts[0]) + (parts.length > 1 ? ' · ' + parts[parts.length - 1].toLowerCase() : '') : 'Recall';
  const d = String(r.ReportReceivedDate || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return { id, title, date: d ? `${d[3]}-${d[2]}-${d[1]}` : '', summary: calm(String(r.Summary || '')), consequence: calm(String(r.Consequence || '')), remedy: calm(String(r.Remedy || '')) };
}

/** A fresh check over the last one: dismissed and added-as-task recalls stay so; ones new since a previous check are marked fresh. */
export function mergeRecalls(old: Recall[] | undefined, found: Recall[]): Recall[] {
  return found.map(r => { const o = old?.find(x => x.id === r.id); return o ? { ...r, task: o.task, dismissed: o.dismissed } : { ...r, ...(old ? { fresh: true } : {}) }; })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Where to read a campaign in full. */
export const recallUrl = (id: string) => `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(id)}`;
