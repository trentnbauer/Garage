import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Nav } from '../App.tsx';
import { cardForm, remEditForm } from '../lib/actions.ts';
import { openSchedule } from './Dialogs.tsx';
import { addDays, type Calc, type User } from '../lib/model.ts';
import { type NKey, type Note, notifications, prefsOf } from '../lib/notify.ts';
import { Icon, type IconName } from './icons.tsx';
import { SHOW_UPDATE } from './Releases.tsx';
import { tl } from '../lib/i18n.ts';

const TABS: [string, string, NKey[]][] = [['all', tl('All'), []], ['mentions', tl('Mentions'), ['mention']], ['reminders', tl('Reminders'), ['overdue', 'soon']], ['board', tl('Board'), ['assigned', 'blocker', 'parts', 'done']]];
const ICON: Partial<Record<NKey, [IconName, string]>> = { overdue: ['bell', '#f2685f'], soon: ['bell', '#e8b04b'], blocker: ['alert', '#e8b04b'], parts: ['box', '#5b84ff'], done: ['check', '#3fcf8e'], update: ['sparkle', '#8fa9ff'] };
const load = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
export const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? Math.max(1, m) + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : m < 2880 ? 'yesterday' : Math.round(m / 1440) + 'd ago';
};

/** The bell, replacing the old floating Mentions button: a menu under it, or a full screen on phones. Read state stays on this device. */
export function Bell({ calc, me, nav, big, narrow }: { calc: Calc; me: User; nav: Nav; big?: boolean; narrow: boolean }) {
  const g = calc.g, [open, setOpen] = useState(false), [tab, setTab] = useState('all');
  const bellRef = useRef<HTMLButtonElement>(null);
  const [panelPos, setPanelPos] = useState({ top: 0, right: 8, maxHeight: 320 });

  // Escape closes it and gives focus back to the bell.
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); bellRef.current?.focus(); } };
    window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true);
  }, [open]);

  // The app scrolls inside .frame, so position the desktop dropdown in viewport coordinates.
  // Recalculate when the frame scrolls, the window resizes, or the bell opens.
  useEffect(() => {
    if (!open || narrow) return;
    const update = () => {
      const rect = bellRef.current?.getBoundingClientRect();
      if (!rect) return;
      const margin = 8;
      const top = Math.min(rect.bottom + 8, window.innerHeight - margin);
      setPanelPos({
        top,
        right: Math.max(margin, window.innerWidth - rect.right),
        maxHeight: Math.max(0, Math.min(window.innerHeight * 0.7, window.innerHeight - top - margin)),
      });
    };
    update();
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [open, narrow]);
  const rk = 'garage-notif-read-' + me.id, sk = 'garage-notif-snooze-' + me.id;
  const [read, setRead] = useState<string[]>(() => load(rk) || (load('garage-mentions-read-' + me.id) || []).map((x: string) => 'm-' + x));
  const [snooze, setSnooze] = useState<Record<string, string>>(() => load(sk) || {});
  const prefs = prefsOf(me, g.smtp);
  const all = notifications(g, me.id, calc.TODAY).filter(n => prefs.app[n.key] && !(snooze[n.id] > calc.TODAY));
  const unread = all.filter(n => !read.includes(n.id));
  const mark = (ids: string[]) => { const next = [...new Set([...read, ...ids])].slice(-500); setRead(next); keep(rk, next); };
  const list = all.filter(n => tab === 'all' || TABS.find(t => t[0] === tab)![2].includes(n.key));
  const go = (n: Note) => {
    mark([n.id]); setOpen(false);
    if (n.open.kind === 'update') { window.dispatchEvent(new Event(SHOW_UPDATE)); return; }
    if (n.open.kind === 'rem') { const r = g.reminders.find(x => x.id === (n.open as { remId: string }).remId); if (r) nav.open({ kind: 'reminder', vid: n.vid, form: remEditForm(r) }); return; }
    const id = n.open.taskId, b = g.boards[n.vid] || {};
    for (const [col, l] of Object.entries(b)) { const i = l.findIndex(t => t.id === id); if (i > -1) { nav.go({ view: 'car', activeId: n.vid, sec: 'board' }); nav.open({ kind: 'card', vid: n.vid, form: cardForm(l[i], col as never, i) }); return; } }
  };
  const markDone = (n: Note) => {
    const r = g.reminders.find(x => n.open.kind === 'rem' && x.id === n.open.remId), v = g.vehicles.find(x => x.id === n.vid);
    if (r && v) { mark([n.id]); setOpen(false); openSchedule(g, nav, v.id, r); }
  };
  const doSnooze = (n: Note) => { const next = { ...snooze, [n.id]: addDays(calc.TODAY, 7) }; setSnooze(next); keep(sk, next); };
  const avatar = (n: Note, s: number) => {
    const ic = ICON[n.key], u = g.users.find(x => x.id === n.who);
    return ic ? <span style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: ic[1] + '22', color: ic[1], display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={ic[0]} s={15} w={ic[0] === 'check' ? 2.4 : 2} /></span>
      : <span style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: u?.color || '#8d9099', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{(u?.name || '?')[0].toUpperCase()}</span>;
  };
  const title = (n: Note) => n.title.map(([t, b], i) => (b ? <b key={i} style={{ fontWeight: 600 }}>{t}</b> : <span key={i}>{t}</span>));
  const tabs = (h: number) => (
    <div style={{ display: 'flex', gap: narrow ? 6 : 4, padding: narrow ? '0 16px 12px' : '4px 6px 8px', overflowX: 'auto', flexShrink: 0 }} className="noscroll drag-x">
      {TABS.filter(t => !narrow || t[0] !== 'board').map(([k, l, ks]) => { const on = tab === k, n = k === 'all' ? all.length : all.filter(x => ks.includes(x.key)).length; return (
        <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setTab(k)} style={{ height: h, padding: narrow ? '0 14px' : '0 10px', borderRadius: 999, fontSize: narrow ? 13 : 12, display: 'flex', alignItems: 'center', gap: 6, flex: 'none', background: on && !narrow ? 'var(--accs)' : 'transparent', border: narrow ? `1px solid ${on ? 'var(--fg)' : 'var(--line2)'}` : undefined, color: on ? 'var(--fg)' : 'var(--mut)' }}>
          {l}{!narrow && <span className="mono" style={{ fontSize: 10, color: 'var(--mut)' }}>{n}</span>}
        </button>); })}
    </div>
  );
  const dot = <span style={{ width: 8, height: 8, marginTop: 6, borderRadius: '50%', background: 'var(--acc)', flex: 'none' }} />;
  const empty = <div style={{ padding: '24px 10px', fontSize: 13, color: 'var(--mut)', textAlign: 'center' }}>{all.length ? tl('Nothing here.') : tl('You’re all caught up.')}</div>;

  const button = (
    <button ref={bellRef} type="button" className="plain hov" onClick={() => setOpen(!open)} title={tl('Notifications')} aria-label={tl('Notifications{x}', { x: unread.length ? tl(', {length} unread', { length: unread.length }) : '' })} aria-expanded={open}
      style={{ position: 'relative', width: big ? 44 : 36, height: big ? 44 : 36, flex: 'none', borderRadius: '50%', border: '1px solid var(--line2)', background: open ? 'color-mix(in srgb, var(--fg) 12%, transparent)' : 'transparent', color: 'var(--fg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon n="bell" s={18} />
      {unread.length > 0 && <span className="mono" style={{ position: 'absolute', top: -2, right: -4, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, background: 'var(--down)', color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 2px var(--frame)' }}>{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
  );

  let panel: ReactNode = null;
  // Full screen on phones, outside the sticky header so nothing floats over it.
  if (open && narrow) panel = createPortal(
    <div role="dialog" aria-label={tl('Notifications')} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--bg)', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 16px 16px' }}>
        <button type="button" className="plain icon-btn" onClick={() => setOpen(false)} aria-label={tl('Back')} style={{ color: 'var(--fg)' }}><Icon n="chevron" s={20} style={{ transform: 'rotate(90deg)' }} /></button>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28, flex: 1 }}>{tl('Notifications')}</span>
        <button type="button" className="plain" onClick={() => mark(all.map(n => n.id))} style={{ fontSize: 13, fontWeight: 500, minHeight: 36 }}>{tl('Read all')}</button>
      </div>
      {tabs(32)}
      <div style={{ borderTop: '1px solid var(--line)', padding: '0 16px' }}>
        {list.map(n => { const isRead = read.includes(n.id); return (
          <div key={n.id} role="button" tabIndex={0} onClick={() => go(n)} onKeyDown={e => e.key === 'Enter' && go(n)} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '16px 0', borderTop: '1px solid var(--line)', opacity: isRead ? 0.65 : 1, cursor: 'pointer' }}>
            {avatar(n, 36)}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 14, lineHeight: 1.4 }}>{title(n)}</span>
              {n.excerpt && n.key === 'mention' && <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.4 }}>{n.excerpt}</span>}
              {n.key === 'overdue' && <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="plain" onClick={e => { e.stopPropagation(); markDone(n); }} style={{ height: 36, padding: '0 16px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center' }}>{tl('Open task')}</button>
                <button type="button" className="btn" onClick={e => { e.stopPropagation(); doSnooze(n); }} style={{ boxSizing: 'border-box' }}>{tl('Snooze')}</button>
              </div>}
              <span className="mono" style={{ fontSize: 10, color: 'var(--mut)' }}>{n.car} · {ago(n.at).replace(' ago', '')}</span>
            </div>
            {!isRead && dot}
          </div>); })}
        {!list.length && empty}
      </div>
    </div>, document.getElementById('root')?.firstElementChild || document.body); // inside the app root, which carries the accent
  else if (open) panel = createPortal(<>
    <div className="scrim" onClick={() => setOpen(false)} />
    <div className="menu notifications-menu" style={{ position: 'fixed', right: panelPos.right, top: panelPos.top, width: 'min(420px, calc(100vw - 16px))', maxHeight: panelPos.maxHeight, overflowY: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 10px', borderBottom: '1px solid var(--line)', marginBottom: 4 }}>
        <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{tl('Notifications')}</span>
        <button type="button" className="link" onClick={() => mark(all.map(n => n.id))}>{tl('Mark all read')}</button>
      </div>
      {tabs(26)}
      {list.map((n, i) => { const isRead = read.includes(n.id); return (
        <button key={n.id} type="button" className="plain hov" onClick={() => go(n)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 10, borderRadius: 9, textAlign: 'left', background: i === 0 && !isRead ? 'var(--card2)' : undefined, opacity: isRead ? 0.65 : 1 }}>
          {avatar(n, 30)}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 13, lineHeight: 1.4 }}>{title(n)}</span>
            {n.excerpt && <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{n.excerpt}</span>}
            <span className="mono" style={{ fontSize: 10, color: 'var(--mut)' }}>{n.car} · {ago(n.at)}</span>
          </span>
          {!isRead && dot}
        </button>); })}
      {!list.length && empty}
      <button type="button" className="plain hov" onClick={() => { setOpen(false); nav.go({ view: 'settings' }); }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderTop: '1px solid var(--line)', marginTop: 4, fontSize: 13 }}>
        <Icon n="gear" />{tl('Notification settings')}<span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--mut)' }}>{tl('Older than 30 days are cleared')}</span>
      </button>
    </div>
  </>, document.getElementById('root')?.firstElementChild || document.body);
  return <div style={{ position: 'relative', flex: 'none' }}>{button}{panel}</div>;
}
