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
