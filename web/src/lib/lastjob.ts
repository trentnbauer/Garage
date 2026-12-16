// The jobs behind Home's "Last job" strip and its recent-jobs list.
import { tasks } from './mentions.ts';
import type { Garage } from './model.ts';

export interface Opened { id: string; at: string }
const key = (me: string) => 'garage-last-job:' + me;
// Opens are kept on the device and on the server (/api/opened), so they follow the person; the device copy shows at once.
export const lastOpened = (me: string): Opened[] => {
  try { const v = JSON.parse(localStorage.getItem(key(me)) || '[]'); return Array.isArray(v) ? v : [v]; } catch { return []; } // a lone object: saved before the list
};
/** Both lists as one, newest first, each job once. Keeps 20, not 5: some will be finished or deleted by the time Home lists them. */
export const mergeOpened = (a: Opened[], b: Opened[]) =>
  [...a, ...b].sort((x, y) => (x.at < y.at ? 1 : -1)).filter((o, i, all) => all.findIndex(p => p.id === o.id) === i).slice(0, 20);
export const saveOpened = (me: string, list: Opened[]) => { try { localStorage.setItem(key(me), JSON.stringify(list)); } catch { /* storage unavailable */ } };
export const rememberOpened = (me: string, id: string) => saveOpened(me, mergeOpened([{ id, at: new Date().toISOString() }], lastOpened(me)));

type Recent = ReturnType<typeof tasks>[number] & { at: string; did: 'opened' | 'updated' };
/** The unfinished jobs this person opened or changed last, newest first, on cars they still have. */
export function recentJobs(g: Garage, me: string, opened: Opened[], n = 5): Recent[] {
  const live = new Set(g.vehicles.filter(v => !v.sold).map(v => v.id));
  return tasks(g).filter(x => x.col !== 'done' && live.has(x.vid)).flatMap(x => {
    const changed = (x.task.activity || []).reduce((m, a) => (a.by === me && a.at > m ? a.at : m), '');
    const seen = opened.find(o => o.id === x.task.id)?.at || '';
    const at = seen > changed ? seen : changed;
    return at ? [{ ...x, at, did: seen > changed ? 'opened' as const : 'updated' as const }] : [];
  }).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, n);
}
