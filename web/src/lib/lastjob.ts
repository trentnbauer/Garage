// The job behind Home's "Last job" strip.
import { tasks } from './mentions.ts';
import type { Garage } from './model.ts';

export interface Opened { id: string; at: string }
const key = (me: string) => 'garage-last-job:' + me;
// shortcut: opens are remembered per device; changes are saved in the garage and follow the person. Save opens on the server if that matters.
export const rememberOpened = (me: string, id: string) => { try { localStorage.setItem(key(me), JSON.stringify({ id, at: new Date().toISOString() })); } catch { /* storage unavailable */ } };
export const lastOpened = (me: string): Opened | null => { try { return JSON.parse(localStorage.getItem(key(me)) || 'null'); } catch { return null; } };

/** The unfinished job this person opened or changed last, on a car they still have. */
export function lastJob(g: Garage, me: string, opened: Opened | null) {
  const live = new Set(g.vehicles.filter(v => !v.sold).map(v => v.id));
  return tasks(g).filter(x => x.col !== 'done' && live.has(x.vid)).flatMap(x => {
    const changed = (x.task.activity || []).reduce((m, a) => (a.by === me && a.at > m ? a.at : m), '');
    const seen = opened?.id === x.task.id ? opened.at : '';
    const at = seen > changed ? seen : changed;
    return at ? [{ ...x, at, did: seen > changed ? 'opened' as const : 'updated' as const }] : [];
  }).reduce<null | (ReturnType<typeof tasks>[number] & { at: string; did: 'opened' | 'updated' })>((best, x) => (!best || x.at > best.at ? x : best), null);
}
