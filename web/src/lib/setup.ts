// First-run setup and the getting-started list on Home: the choices and what's left to do. The screens are in screens/Onboarding.tsx and ui/GettingStarted.tsx.
import type { Garage, Units, User, Vehicle } from './model.ts';
import { tl } from './i18n.ts';

export type Region = 'au' | 'nz' | 'uk' | 'us' | 'eu';
export type Basics = { units: Units; currency: string; fuelCents: boolean; parts: 'metric' | 'imperial' | 'both'; driverSide: 'left' | 'right' };
/** What each place usually uses. A starting point: every one can be changed on the same screen. */
export const REGIONS: Record<Region, Basics> = {
  au: { units: 'km', currency: '$', fuelCents: true, parts: 'metric', driverSide: 'right' },
  nz: { units: 'km', currency: '$', fuelCents: false, parts: 'metric', driverSide: 'right' },
  uk: { units: 'mi', currency: '£', fuelCents: false, parts: 'metric', driverSide: 'right' },
  us: { units: 'mi', currency: '$', fuelCents: false, parts: 'imperial', driverSide: 'left' },
  eu: { units: 'km', currency: '€', fuelCents: false, parts: 'metric', driverSide: 'left' },
};
/** The place to start on, from the browser's language ("en-GB"). */
export function regionOf(language: string): Region {
  const cc = language.split('-').pop()!.toLowerCase(), by: Record<string, Region> = { nz: 'nz', gb: 'uk', us: 'us' };
  return by[cc] || (/^(at|be|de|es|fi|fr|gr|hr|it|lt|lv|nl|pt|sk|sl|et|el|ee|si)$/.test(cc) ? 'eu' : 'au');
}

/** Where an invite link leads: the join page for that person, with their one-time code. */
export const inviteUrl = (x: { id: string; code: string }) => `${location.origin}/?user=${encodeURIComponent(x.id)}&setup=${encodeURIComponent(x.code)}`;

/** Waits for Garage to come back after a restore, then reloads the page. false: it took over 90 seconds. */
export async function reloadWhen(ready: (s: { me: string | null; garage: { users?: unknown[] } }) => boolean) {
  for (let n = 0; n < 60; n++) {
    await new Promise(ok => setTimeout(ok, 1500));
    const s = await fetch('/api/state', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (s && ready(s)) { window.location.reload(); return true; }
  }
  return false;
}

export type Todo = { k: 'garage' | 'people' | 'service' | 'protect' | 'email' | 'backup' | 'fuel' | 'due' | 'install'; done: boolean; who?: User; car?: Vehicle };
/** What's left for this person to do. seen: the member steps already opened on this device. */
export function todos(g: Garage, me: User, seen: { due?: boolean; install?: boolean } = {}): Todo[] {
  const live = g.vehicles.filter(v => !v.sold);
  if (me.role === 'viewer') return [];
  if (me.role !== 'admin') return [
    ...(live.length ? [{ k: 'fuel' as const, done: g.records.some(r => r.type === 'Fuel' && r.by === me.id) }, { k: 'due' as const, done: !!seen.due }] : []),
    { k: 'install', done: !!seen.install },
  ];
  const others = g.users.filter(u => u.id !== me.id && !u.removed), who = others.find(u => u.inviteUntil && !u.hasPin);
  const car = live.find(v => !g.records.some(r => r.vid === v.id) && !g.reminders.some(r => r.vid === v.id && !r.auto));
  return [
    { k: 'garage', done: true },
    { k: 'people', done: others.length > 0 && !who, who },
    ...(live.length ? [{ k: 'service' as const, done: !car, car }] : []),
    { k: 'protect', done: !!me.hasTotp || !!me.passkeys?.length },
    { k: 'email', done: !!g.smtp?.enabled },
    { k: 'backup', done: g.users.some(u => u.savedBackup) },
  ];
}

export const roleHint = (r: User['role']) => r === 'admin' ? tl('Everything a member can do, plus people and settings.') : r === 'viewer' ? tl('Can look at everything but not change it.') : tl('Can add and change cars, jobs, fill-ups and photos.');
export const roleName = (r: User['role']) => r === 'admin' ? tl('Admin') : r === 'viewer' ? tl('View only') : tl('Member');
