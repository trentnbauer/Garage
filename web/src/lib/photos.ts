import { fdate, type Garage, type Settings, uid, type Vehicle } from './model.ts';
import { tl } from './i18n.ts';

/** SHA-256 of a file's bytes, to spot the same photo picked twice. None where the browser has no crypto.subtle (plain http off localhost). */
export async function fileHash(f: Blob): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const d = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** A photo on this car with that fingerprint: in a task or the car's own photos. */
export function findPhoto(g: Garage, vid: string, hash: string): { src: string; where: string; at?: string } | null {
  for (const t of Object.values(g.boards[vid] || {}).flat()) {
    const p = (t.photos || []).find(x => x.hash === hash);
    if (p) return { src: p.src, where: t.title, at: p.at };
  }
  const p = g.vehicles.find(v => v.id === vid)?.gallery?.find(x => x.hash === hash);
  return p ? { src: p.src, where: tl('Car photos'), at: p.at } : null;
}

/** How a side tag reads, by the garage's setting: Left / Right, or Driver / Passenger with the driver on the side set on the car, else the garage's, else the right. */
export function sideLabel(s: Pick<Settings, 'sideLabels' | 'driverSide'>, side: 'left' | 'right', car?: Pick<Vehicle, 'driverSide'>) {
  if (s.sideLabels !== 'dp') return side === 'left' ? tl('Left') : tl('Right');
  return side === (car?.driverSide || s.driverSide || 'right') ? tl('Driver') : tl('Passenger');
}

type Placed = { id: string; src: string; hash?: string; at: string };
/** Where a picked photo goes: a photo already on this car is linked (same file, no second upload), one already in `here` is skipped, anything else is uploaded with `put`. The note says what happened to a repeat. */
export async function placePhoto(g: Garage, vid: string, fl: Blob & { name?: string }, here: { src: string; hash?: string }[], put: () => Promise<{ id: string; src: string }>, at: string): Promise<{ photo?: Placed; note?: string }> {
  const hash = await fileHash(fl).catch(() => undefined), name = fl.name || tl('This photo');
  const hit = hash ? findPhoto(g, vid, hash) : null;
  if (hash && here.some(p => p.hash === hash || (hit && p.src === hit.src))) return { note: tl('{name} is already here, so it wasn’t added again.', { name }) };
  if (hit) return { photo: { id: uid(), src: hit.src, hash, at }, note: tl('{name} is already on this car, in {where}{when}. It’s linked here instead of uploaded again.', { name, where: hit.where, when: hit.at ? tl(', added {date}', { date: fdate(hit.at.slice(0, 10)) }) : '' }) };
  const r = await put();
  return { photo: { id: r.id, src: r.src, hash, at } };
}
