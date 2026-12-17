// Slow work (reading and uploading a manual) that carries on after you leave the page that started it.
export type Job = { ok: boolean; t: string; busy: boolean; sec: string; vid: string };
let jobs: ReadonlyMap<string, Job> = new Map();
const subs = new Set<() => void>(), chains = new Map<string, Promise<unknown>>(), running = new Map<string, number>();
const put = (key: string, j: Job | null) => { const m = new Map(jobs); if (j) m.set(key, j); else m.delete(key); jobs = m; subs.forEach(f => f()); };
const warn = (e: Event) => { e.preventDefault(); };

export const getJobs = () => jobs;
export const onJobs = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const clearJob = (key: string) => { if (!jobs.get(key)?.busy) put(key, null); };
export const jobSay = (key: string, ok: boolean, t: string) => { const j = jobs.get(key); if (j) put(key, { ...j, ok, t }); };

/** Runs fn after anything already running under the same key. Closing or reloading the page asks first while it runs. */
export function runJob(key: string, at: { sec: string; vid: string }, t: string, fn: () => Promise<unknown>): Promise<void> {
  if (!running.size && typeof window !== 'undefined') window.addEventListener('beforeunload', warn);
  running.set(key, (running.get(key) || 0) + 1);
  if (running.get(key) === 1) put(key, { ok: true, t, busy: true, ...at });
  const next = (chains.get(key) || Promise.resolve()).then(fn).catch(e => jobSay(key, false, (e as Error).message)).then(() => {
    const left = running.get(key)! - 1;
    if (left) { running.set(key, left); return; }
    running.delete(key); chains.delete(key);
    const j = jobs.get(key); if (j) put(key, { ...j, busy: false });
    if (!running.size && typeof window !== 'undefined') window.removeEventListener('beforeunload', warn);
  });
  chains.set(key, next);
  return next;
}
