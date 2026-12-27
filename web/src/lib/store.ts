// Loads and saves the garage. The demo build keeps everything in memory (nothing is saved).
import { fromVpic } from './vin.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { carDates, emptyBoard, type Garage, SETTINGS0 } from './model.ts';
import { seed } from './seed.ts';
import { withDemo } from './demo-brakes.ts';
import { numberTasks, raiseDue } from './actions.ts';
import { merge } from './merge.ts';
import type { AiReq } from './ai.ts';
import { tl } from './i18n.ts';
import { forget, keep, readKept } from './offline.ts';

export const DEMO = !!import.meta.env.VITE_DEMO;

type Loaded = { garage: Garage; me: string | null };
export type Store = {
  g: Garage | null; me: string | null; error: string;
  update: (fn: (g: Garage) => Garage) => void;
  /** Sign in. `ticket` means a second step is needed: send the authenticator code to loginTotp. */
  login: (userId: string, cred: { pin?: string; newPin?: string; code?: string; setupCode?: string }) => Promise<{ error?: string; ticket?: string; totp?: boolean; passkey?: boolean }>;
  loginTotp: (ticket: string, code: string) => Promise<string>; // '' on success, else the reason
  /** Account and admin calls; reloads the garage after a change. */
  api: (method: string, path: string, body?: unknown) => Promise<{ ok: boolean; json: Record<string, unknown> & { error?: string } }>;
  addUser: (name: string, color: string, pin: string) => Promise<string>;
  /** First run: create the first admin and the garage's basics, and sign in. '' on success, else the reason. */
  setup: (d: { name: string; pin: string; color: string; email: string; signins: boolean; settings: { units: string; currency: string; accent: string; fuelCents: boolean; driverSide: 'left' | 'right' }; partUnits: string[] }) => Promise<string>;
  /** Ask the admin-configured AI. Nothing in the garage changes, so nothing reloads. */
  ai: (req: string | AiReq, onText?: (t: string, fresh?: boolean) => void) => Promise<{ text?: string; error?: string }>;
  logout: () => void;
  /** Fetch the garage again, after the server changed it. */
  reload: () => Promise<void>;
  /** No answer from the server: edits are kept on this device (pending counts them) and sent when it's back. */
  offline: boolean; pending: number;
  /** The Turnstile site key while the server holds this IP for a captcha, else ''. */
  challenge: string;
  /** Sends a Turnstile token. '' once it passed, else the reason. */
  solve: (token: string) => Promise<string>;
};

// The running server's version, from every state load, so the account menu always has it.
let runningVersion = import.meta.env.VITE_DEMO_VERSION || '';
export const appVersion = () => runningVersion;

// Any answer can say this IP is held for a captcha; the store shows it.
let held = (_k: string) => {};

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const json = await r.json().catch(() => ({}));
  if (typeof json?.challenge === 'string') held(json.challenge);
  return { ok: r.ok, status: r.status, json };
}

// A new garage arrives with nothing in it, not even people: that shows first-run setup.
const fill = (g: Garage): Garage => ({ ...g, settings: { ...SETTINGS0, ...(g.settings || {}) }, vehicles: g.vehicles || [], records: g.records || [], reminders: g.reminders || [], parts: g.parts || [], users: g.users || [], shelf: g.shelf || [], consumables: g.consumables || [], tools: g.tools || [], log: g.log || [], notes: g.notes || {}, boards: Object.fromEntries(Object.entries(g.boards || {}).map(([k, b]) => [k, { ...emptyBoard(), ...b }])) });

export function useStore(): Store {
  const [s, setS] = useState<Loaded | null>(null);
  const [error, setError] = useState(''), [challenge, setChallenge] = useState('');
  const [offline, setOffline] = useState(false), [pendingN, setPendingN] = useState(0);
  const pending = useRef(0), restored = useRef(false);
  useEffect(() => { held = setChallenge; }, []);
  // base: the server's copy this tab last saw; mine: this tab's copy. Saves and loads run one at a time, in order.
  const version = useRef(0), timer = useRef<number>(), base = useRef<Garage | null>(null), mine = useRef<Garage | null>(null), dirty = useRef(false), meRef = useRef<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const serial = useCallback(<T,>(f: () => Promise<T>) => { const p = queue.current.then(f, f); queue.current = p.catch(() => {}); return p; }, []);
  // This device's copy, for opening and editing with no signal.
  const persist = () => { if (!DEMO && meRef.current && base.current && mine.current) void keep({ me: meRef.current, version: version.current, base: base.current, mine: dirty.current ? mine.current : base.current, pending: pending.current }); };
  const [chan] = useState(() => (typeof BroadcastChannel === 'undefined' || DEMO ? null : new BroadcastChannel('garage')));

  const fetchState = useCallback(async (ifChanged = false) => {
    if (DEMO) { const garage = raiseDue(withDemo(seed())); setS({ garage, me: garage.users[0].id }); return; } // the demo opens already signed in; Sign out still shows the picker
    const r = await call('GET', '/api/state' + (ifChanged && meRef.current ? `?have=${version.current}&me=${encodeURIComponent(meRef.current)}` : '')).catch(() => null);
    if (!r) { // no answer at all: work from this device's copy
      setOffline(true);
      if (ifChanged || mine.current) return;
      const k = await readKept();
      if (!k) { setError(tl('Can’t reach the Garage server.')); return; }
      restored.current = true; version.current = k.version; base.current = k.base; mine.current = k.mine; meRef.current = k.me; dirty.current = k.pending > 0; pending.current = k.pending; setPendingN(k.pending);
      setS({ garage: k.mine, me: k.me });
      return;
    }
    if (!r.ok) { if (!ifChanged) setError(tl('Can’t reach the Garage server.')); return; }
    setOffline(false);
    // Edits left on this device last time (closed while offline) are merged in like any unsaved edit.
    if (!restored.current && r.json.me) {
      restored.current = true;
      const k = await readKept();
      if (k?.pending && k.me === r.json.me) { base.current = k.base; mine.current = k.mine; dirty.current = true; pending.current = k.pending; setPendingN(k.pending); }
    }
    if (ifChanged && r.json.version === version.current && r.json.me === meRef.current) { if (dirty.current) { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => serial(save), 0); } return; } // nothing new on the server: just send what's waiting
    setChallenge(typeof r.json.challenge === 'string' ? r.json.challenge : '');
    if (typeof r.json.appVersion === 'string') runningVersion = r.json.appVersion;
    const fresh = fill(r.json.garage);
    // Edits this tab hasn't saved yet go on top of the fresh copy instead of being dropped.
    const garage = dirty.current && base.current && mine.current ? raiseDue(merge(base.current, mine.current, fresh)) : numberTasks(fresh); // numbers from before an update show at once; they're saved with the next change
    version.current = r.json.version; base.current = fresh; mine.current = garage; meRef.current = r.json.me;
    setS({ garage, me: r.json.me });
    chan?.postMessage({ version: version.current, me: meRef.current });
    if (r.json.me) persist(); else if (!dirty.current) void forget();
    if (dirty.current) { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => serial(save), 400); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- save is hoisted and stable
  const load = useCallback(() => serial(() => fetchState()), [serial, fetchState]);
  useEffect(() => {
    const wake = () => { if (!DEMO && meRef.current && document.visibilityState === 'visible') serial(() => fetchState(true)); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake); };
  }, [serial, fetchState]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    const g = mine.current; if (!g || !dirty.current || DEMO) return;
    persist(); // before sending, so an edit made with no signal survives closing the app
    dirty.current = false;
    const sent = pending.current;
    const b = base.current, garage = Object.fromEntries(Object.entries(g).filter(([k, v]) => v !== b?.[k as keyof Garage])); // only the collections that changed: a whole garage can be megabytes
    const r = await call('PUT', '/api/state', { version: version.current, garage }).catch(() => null);
    if (r?.ok) { version.current = r.json.version; base.current = g; pending.current = Math.max(0, pending.current - sent); setPendingN(pending.current); setError(''); setOffline(false); persist(); chan?.postMessage({ version: version.current, me: meRef.current }); return; }
    dirty.current = true; // kept, and tried again with the next change
    if (!r) { setOffline(true); return; } // sent again when the server answers
    if (r?.status === 409) await fetchState(); // another tab or person saved first: merge onto theirs and save again
    else setError(r?.json.error || tl('Couldn’t save. Your last change may be lost.'));
  }

  // Another tab saved or signed in or out: catch up.
  useEffect(() => {
    if (!chan) return;
    chan.onmessage = (e: MessageEvent<{ version: number; me: string | null }>) => { if (e.data.version !== version.current || e.data.me !== meRef.current) load(); };
    return () => { chan.onmessage = null; };
  }, [chan, load]);

  // View-only people can look but not change anything: the server refuses their saves, so the app doesn't try.
  const ro = useRef(false); ro.current = !!s && s.garage.users?.find(u => u.id === s.me)?.role === 'viewer';
  const update = useCallback((fn: (g: Garage) => Garage) => {
    if (ro.current) { setError(tl('You have view-only access, so changes aren’t saved.')); window.setTimeout(() => setError(e => (e.startsWith('You have view-only') ? '' : e)), 4000); return; }
    setS(cur => {
      if (!cur) return cur;
      const garage = raiseDue(carDates(cur.garage, fn(cur.garage))); mine.current = garage; dirty.current = true; // a change (odometer, new schedule) can bring a job due
      window.clearTimeout(timer.current); timer.current = window.setTimeout(() => serial(save), 400);
      return { ...cur, garage };
    });
    pending.current++; setPendingN(pending.current);
  }, [serial]); // eslint-disable-line react-hooks/exhaustive-deps

  // While offline, ask again when the device says it's back, and every 20 seconds in case it can't tell.
  useEffect(() => {
    if (!offline) return;
    const retry = () => serial(() => fetchState(true));
    window.addEventListener('online', retry); const t = window.setInterval(retry, 20_000);
    return () => { window.removeEventListener('online', retry); window.clearInterval(t); };
  }, [offline, serial, fetchState]);

  const login = useCallback(async (userId: string, cred: { pin?: string; newPin?: string; code?: string; setupCode?: string }) => {
    if (DEMO) { setS(cur => cur && { ...cur, me: userId }); return {}; }
    const r = await call('POST', '/api/login', { userId, ...cred });
    if (!r.ok) return { error: r.json.error || tl('Couldn’t sign in') };
    if (r.json.tfa) return { ticket: r.json.ticket as string, totp: !!r.json.totp, passkey: !!r.json.passkey };
    await load();
    return {};
  }, [load]);

  const loginTotp = useCallback(async (ticket: string, code: string) => {
    const r = await call('POST', '/api/login/totp', { ticket, code });
    if (!r.ok) return r.json.error || tl('Couldn’t sign in');
    await load();
    return '';
  }, [load]);

  const api = useCallback(async (method: string, path: string, body?: unknown) => {
    if (DEMO && method === 'POST' && path === '/api/me') { // the demo keeps your own profile changes in memory
      setS(cur => cur && { ...cur, garage: { ...cur.garage, users: cur.garage.users.map(u => (u.id === cur.me ? { ...u, ...(body as object) } : u)) } });
      return { ok: true, json: {} };
    }
    if (DEMO && path.startsWith('/api/vin/')) { // no server in the demo: ask vPIC from the browser
      const info = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${path.slice(9)}?format=json`).then(r => r.json()).then(j => fromVpic(j?.Results?.[0] || {}), () => null);
      return info?.make || info?.model ? { ok: true, json: info } : { ok: false, json: { error: info ? tl('The VIN lookup didn’t recognise that VIN.') : tl('Couldn’t reach the VIN lookup. Try again later.') } };
    }
    if (DEMO) return { ok: false, json: { error: tl('The demo doesn’t save account or admin changes.') } };
    // Send any queued edit first, so the reload after this call can't drop it.
    window.clearTimeout(timer.current); await serial(save);
    const r = await call(method, path, body).catch(() => ({ ok: false, status: 0, json: { error: tl('Can’t reach the Garage server.') } }));
    if (r.ok) await load();
    return { ok: r.ok, json: r.json };
  }, [load, serial]); // eslint-disable-line react-hooks/exhaustive-deps

  const addUser = useCallback(async (name: string, color: string, pin: string) => {
    if (DEMO) {
      const id = 'u' + Date.now();
      setS(cur => cur && { me: id, garage: { ...cur.garage, users: [...cur.garage.users, { id, name, color, role: 'member', hasPin: !!pin }] } });
      return '';
    }
    const r = await call('POST', '/api/users', { name, color, pin: pin || undefined });
    if (!r.ok) return r.json.error || tl('Couldn’t add that person');
    await load();
    return '';
  }, [load]);

  const setup = useCallback(async (d: Parameters<Store['setup']>[0]) => {
    const r = await call('POST', '/api/setup', d).catch(() => ({ ok: false, status: 0, json: { error: tl('Can’t reach the Garage server.') } }));
    if (!r.ok) return r.json.error || tl('Couldn’t set up the garage.');
    await load();
    return '';
  }, [load]);

  // A prompt, or a chat with options. With onText the reply streams in as it's written; fresh means another helper took over and the reply starts again.
  const ai = useCallback(async (req: string | AiReq, onText?: (t: string, fresh?: boolean) => void): Promise<{ text?: string; error?: string }> => {
    if (DEMO) return { error: tl('The demo can’t reach an AI provider. On your own server an admin sets one up in Admin settings → AI help.') };
    const b = typeof req === 'string' ? { prompt: req } : req;
    if (!onText) {
      const r = await call('POST', '/api/ai', b).catch(() => ({ ok: false, status: 0, json: { error: tl('Can’t reach the Garage server.') } }));
      return r.ok ? { text: String(r.json.text || '') } : { error: r.json.error || tl('The AI request failed.') };
    }
    try {
      const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...b, stream: true }), credentials: 'same-origin' });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); return { error: j.error || tl('The AI request failed.') }; }
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await rd.read();
        buf += dec.decode(value, { stream: !done });
        const ls = buf.split('\n'); buf = done ? '' : ls.pop()!;
        for (const l of ls) {
          if (!l.trim()) continue;
          const j = JSON.parse(l);
          if (typeof j.t === 'string') onText(j.t, !!j.fresh);
          else if ('error' in j) return { error: String(j.error) };
          else if ('text' in j) return { text: String(j.text) };
        }
        if (done) break;
      }
    } catch { return { error: tl('Can’t reach the Garage server.') }; }
    return { error: tl('The AI reply was cut off. Try again.') };
  }, []);

  const logout = useCallback(() => {
    setS(cur => cur && { ...cur, me: null });
    if (!DEMO) call('POST', '/api/logout').then(() => { void forget(); return load(); }, () => {}); // the reload tells the other tabs too; the device copy goes, so a shared computer keeps nothing
  }, [load]);

  const solve = useCallback(async (token: string) => {
    const r = await call('POST', '/api/challenge', { token }).catch(() => ({ ok: false, status: 0, json: { error: tl('Can’t reach the Garage server.') } }));
    if (!r.ok) return r.json.error || tl('That didn’t work. Try again.');
    setChallenge(''); await load(); return '';
  }, [load]);

  return { g: s?.garage || null, me: s?.me || null, error, update, login, loginTotp, api, addUser, setup, ai, logout, reload: load, offline, pending: pendingN, challenge, solve };
}

/** Per-device UI state (which screen is open). Optional: a blocked or empty storage just starts at home. */
export function usePersisted<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(() => { try { const x = localStorage.getItem(key); return x ? { ...initial, ...JSON.parse(x) } : initial; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ } }, [key, v]);
  return [v, setV];
}
