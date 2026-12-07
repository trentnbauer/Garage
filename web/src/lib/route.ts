// The screen in the address bar: /, /settings, /mechanics, /admin/<tab>, /car/<id>/<section>, /task/<id> (an open task, for sharing). A bare /todo or /photos opens that section of the first car.
import { SECS, type Sec } from './model.ts';

export type Route = { view: 'home' | 'car' | 'settings' | 'admin' | 'mechanics'; activeId?: string; sec?: Sec; adminTab?: string; task?: string };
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
  const [a, b, c] = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  if (a === 'settings') return { view: 'settings' };
  if (a === 'mechanics') return { view: 'mechanics' };
  if (a === 'admin') return b ? { view: 'admin', adminTab: b } : { view: 'admin' };
  if (a === 'task' && b) return { view: 'car', activeId: '', sec: 'board', task: b };
  if (a === 'car' && b) return { view: 'car', activeId: b, sec: secOf(c) || 'overview' };
  const s = secOf(a);
  return s ? { view: 'car', activeId: '', sec: s } : { view: 'home' };
}
