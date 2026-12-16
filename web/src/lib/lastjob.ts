// The jobs behind Home's "Last job" strip and its recent-jobs list.
import { tasks } from './mentions.ts';
import type { Garage } from './model.ts';

export interface Opened { id: string; at: string }
const key = (me: string) => 'garage-last-job:' + me;
// shortcut: opens are remembered per device; changes are saved in the garage and follow the person. Save opens on the server if that matters.
export const lastOpened = (me: string): Opened[] => {
  try { const v = JSON.parse(localStorage.getItem(key(me)) || '[]'); return Array.isArray(v) ? v : [v]; } catch { return []; } // a lone object: saved before the list
};
// Keeps 20, not 5: some will be finished or deleted by the time Home lists them.
export const rememberOpened = (me: string, id: string) => { try { localStorage.setItem(key(me), JSON.stringify([{ id, at: new Date().toISOString() }, ...lastOpened(me).filter(o => o.id !== id)].slice(0, 20))); } catch { /* storage unavailable */ } };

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
