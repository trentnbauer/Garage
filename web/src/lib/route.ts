// The screen in the address bar: /, /settings, /mechanics, /admin/<tab>, /car/<id>/<section>, /task/<id> (an open task, for sharing). A bare /todo or /photos opens that section of the first car.
import { SECS, type Sec } from './model.ts';

export type Route = { view: 'home' | 'car' | 'settings' | 'admin' | 'mechanics'; activeId?: string; sec?: Sec; adminTab?: string; task?: string; missing?: 'page' | 'task' };
// Admin's tabs, so a mistyped one says so.
export const ADMIN_TABS = ['access', 'garage', 'people', 'ai', 'email', 'tunnel', 'crowdsec', 'log', 'env', 'data'] as const;
const slug = (s: Sec) => (s === 'board' ? 'todo' : s);
const secOf = (x?: string) => (Object.keys(SECS) as Sec[]).find(k => slug(k) === x);

export function toPath(u: Route): string {
  if (u.view === 'settings') return '/settings';
  if (u.view === 'mechanics') return '/mechanics';
  if (u.view === 'admin') return '/admin' + (u.adminTab ? '/' + u.adminTab : '');
  if (u.view === 'car') return '/car/' + encodeURIComponent(u.activeId || '') + (u.sec && u.sec !== 'overview' ? '/' + slug(u.sec) : '');
  return '/';
}

export function fromPath(path: string): Route {
  const [a, b, c, ...more] = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  // An address Garage has no page for opens the nearest real one, marked missing so the screen says so.
  const lost = (r: Route): Route => ({ ...r, missing: 'page' });
  if (a === 'settings') return b ? lost({ view: 'settings' }) : { view: 'settings' };
  if (a === 'mechanics') return b ? lost({ view: 'mechanics' }) : { view: 'mechanics' };
  if (a === 'admin') return !b ? { view: 'admin' } : (ADMIN_TABS as readonly string[]).includes(b) && !c ? { view: 'admin', adminTab: b } : lost({ view: 'admin' });
  if (a === 'task') return b && !c ? { view: 'car', activeId: '', sec: 'board', task: b } : lost({ view: 'home' });
  if (a === 'car' && b) { const r: Route = { view: 'car', activeId: b, sec: secOf(c) || 'overview' }; return (c && !secOf(c)) || more.length ? lost(r) : r; }
  if (!a) return { view: 'home' };
  const s = secOf(a);
  return s && !b ? { view: 'car', activeId: '', sec: s } : lost({ view: 'home' });
}

/** Where Trip (the road trip planner) shows the trips made with a car, or '' when its address isn't set or isn't a web address. */
export function tripJournal(tripUrl: string | undefined, carId: string): string {
  const s = (tripUrl || '').trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : 'https://' + s);
    return /^https?:$/.test(u.protocol) ? u.origin + '/journal?car=' + encodeURIComponent(carId) : '';
  } catch { return ''; }
}
