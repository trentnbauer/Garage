// Search everything: Ctrl+K / ⌘K anywhere, or the Search button on Home and the car pages. Also the Offline pill beside it.
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Nav } from '../App.tsx';
import { cardForm } from '../lib/actions.ts';
import { tasks } from '../lib/mentions.ts';
import type { Calc } from '../lib/model.ts';
import { GROUPS, type Hit, search } from '../lib/search.ts';
import { tl } from '../lib/i18n.ts';
import { Icon, type IconName } from './icons.tsx';

const PER = 5; // per group; typing more narrows the rest
const ICON: Record<Hit['group'], IconName> = { cars: 'car', jobs: 'clipboard', logbook: 'wrench', workshop: 'box', notes: 'notes' };

/** The matching words picked out in a title. */
function marked(text: string, q: string): ReactNode {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return text;
  return text.split(new RegExp(`(${words.join('|')})`, 'gi')).map((s, i) => (i % 2 ? <mark key={i} style={{ background: 'none', color: 'var(--acc)', fontWeight: 700 }}>{s}</mark> : <Fragment key={i}>{s}</Fragment>));
}

export function Search({ calc, nav, narrow, close }: { calc: Calc; nav: Nav; narrow: boolean; close: () => void }) {
  const g = calc.g, [q, setQ] = useState(''), [at, setAt] = useState(0);
  const inp = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const all = useMemo(() => search(g, q), [g, q]);
  const groups = GROUPS.map(([k, label]) => ({ k, label, hits: all.filter(h => h.group === k).slice(0, PER) })).filter(x => x.hits.length);
  const shown = groups.flatMap(x => x.hits);
  useEffect(() => { inp.current?.focus(); }, []);
  useEffect(() => setAt(0), [q]);
  useEffect(() => { list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  // Esc closes this before anything under it.
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [close]);

  const go = (h: Hit) => {
    close();
    const to = h.to, live = g.vehicles.filter(v => !v.sold);
    if (to.t === 'car') nav.go({ view: 'car', activeId: to.vid, sec: 'overview' });
    else if (to.t === 'entry') nav.open({ kind: 'entry', vid: to.vid, id: to.id });
    else if (to.t === 'task') { const x = tasks(g).find(y => y.task.id === to.id); if (x) nav.open({ kind: 'card', vid: x.vid, form: cardForm(x.task, x.col, x.i) }); }
    else nav.go({ view: 'car', activeId: to.vid || (nav.ui.view === 'car' && nav.ui.activeId) || live[0]?.id || g.vehicles[0]?.id || '', sec: to.sec });
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length); }
    else if (e.key === 'Enter' && shown[at]) { e.preventDefault(); go(shown[at]); }
    else if (e.key === 'Enter' && q.trim() && !shown.length) { e.preventDefault(); newTask(); }
  };
  const newTask = () => {
    close();
    const live = g.vehicles.filter(v => !v.sold), here = nav.ui.view === 'car' ? nav.ui.activeId : '';
    nav.open({ kind: 'newtask', vid: here || live[0]?.id || g.vehicles[0]?.id || '', pick: !here && live.length > 1, title: q.trim() });
  };

  let i = -1;
  return <>
    <div className="scrim" onClick={close} style={{ zIndex: 70, background: 'rgba(0,0,0,.55)' }} />
    <div role="dialog" aria-modal="true" aria-label={tl('Search')} style={{ position: 'fixed', zIndex: 71, display: 'flex', flexDirection: 'column', background: narrow ? 'var(--bg)' : 'var(--card)', ...(narrow
      ? { inset: 0, padding: 'calc(12px + env(safe-area-inset-top)) 10px 10px' }
      : { left: '50%', top: '10vh', transform: 'translateX(-50%)', width: 'min(620px, calc(100vw - 32px))', maxHeight: '75vh', border: '1px solid var(--line2)', borderRadius: 20, boxShadow: 'var(--shadow)', overflow: 'hidden' }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: narrow ? '0 12px' : '0 18px', height: narrow ? 48 : 56, flex: 'none', ...(narrow ? { border: '1px solid var(--line2)', borderRadius: 14, background: 'var(--card)' } : { borderBottom: '1px solid var(--line2)' }) }}>
        <Icon n="search" s={18} style={{ color: 'var(--mut)', flex: 'none' }} />
        <input ref={inp} value={q} onChange={e => setQ(e.target.value)} onKeyDown={keys} placeholder={tl('Search jobs, logbook, parts, tools and notes')} aria-label={tl('Search')}
          role="combobox" aria-expanded={shown.length > 0} aria-controls="search-results" aria-activedescendant={shown[at] ? 'search-' + shown[at].key : undefined}
          style={{ all: 'unset', flex: 1, minWidth: 0, fontSize: 16, color: 'var(--fg)' }} />
        {narrow ? <button type="button" className="plain" onClick={close} style={{ fontSize: 14, color: 'var(--mut)' }}>{tl('Cancel')}</button>
          : <kbd className="mono" style={{ fontSize: 11, color: 'var(--mut)', border: '1px solid var(--line2)', borderRadius: 5, padding: '1px 6px' }}>Esc</kbd>}
      </div>
      <div ref={list} id="search-results" role="listbox" aria-label={tl('Results')} style={{ overflowY: 'auto', padding: narrow ? '6px 0' : '4px 6px 6px' }}>
        {q.trim() && !shown.length && <p style={{ margin: 0, padding: '18px', fontSize: 14, color: 'var(--mut)' }}>{tl('Nothing matches “{q}”.', { q: q.trim() })}</p>}
        {q.trim() && !shown.length && g.vehicles.length > 0 && <button type="button" className="btn" onClick={newTask} style={{ margin: '0 18px 18px' }}><Icon n="plus" s={15} />{tl('New task “{q}”', { q: q.trim().slice(0, 60) })}</button>}
        {!q.trim() && <p style={{ margin: 0, padding: '18px', fontSize: 13, color: 'var(--mut)' }}>{tl('Every car’s jobs, logbook, parts, spares, consumables, tools and notes.')}</p>}
        {groups.map(x => <div key={x.k} role="group" aria-label={x.label}>
          <div className="mono" style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--mut)', padding: '10px 12px 4px' }}>{x.label}</div>
          {x.hits.map(h => { i++; const n = i, on = n === at; return (
            <div key={h.key} id={'search-' + h.key} data-i={n} role="option" aria-selected={on} onClick={() => go(h)} onMouseMove={() => !on && setAt(n)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderRadius: 10, cursor: 'pointer', background: on ? 'var(--card2)' : undefined }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 30, height: 30, borderRadius: 8, background: on ? 'var(--line2)' : 'var(--card2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n={ICON[h.group]} s={15} /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{marked(h.title, q)}</span>
                {h.sub && <span style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.sub}</span>}
              </span>
              {on && !narrow && <span aria-hidden="true" style={{ fontSize: 12, color: 'var(--mut)' }}>↵</span>}
            </div>
          ); })}
        </div>)}
      </div>
      {!narrow && shown.length > 0 && <div style={{ flex: 'none', display: 'flex', gap: 16, padding: '10px 18px', borderTop: '1px solid var(--line2)', fontSize: 12, color: 'var(--mut)' }}>
        <span>{tl('↑↓ move')}</span><span>{tl('↵ open')}</span><span>{tl('Esc close')}</span>
        {all.length > shown.length && <span style={{ marginLeft: 'auto' }}>{tl('{n} of {total} · type more to narrow', { n: shown.length, total: all.length })}</span>}
      </div>}
    </div>
  </>;
}

/** Round icon button for car headers, sized like the bell beside it. */
export function SearchBtn({ nav, big }: { nav: Nav; big?: boolean }) {
  const s = big ? 44 : 36;
  return <button type="button" className="plain hov" onClick={nav.search} title={tl('Search everything (Ctrl+K)')} aria-label={tl('Search')} aria-keyshortcuts="Control+K Meta+K"
    style={{ width: s, height: s, flex: 'none', borderRadius: '50%', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="search" s={18} /></button>;
}

/** Shown only with no answer from the server: how many edits are waiting on this device. */
export function OfflinePill({ nav, narrow }: { nav: Nav; narrow: boolean }) {
  if (!nav.sync.offline) return null;
  const n = nav.sync.pending;
  const long = n === 0 ? tl('Offline') : n === 1 ? tl('Offline · 1 change saved on this device') : tl('Offline · {n} changes saved on this device', { n });
  return <span role="status" title={tl('No answer from the Garage server. Changes are kept on this device and sent when it’s back.')} aria-label={long}
    style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, height: narrow ? 26 : 30, padding: narrow ? '0 10px' : '0 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', background: 'color-mix(in srgb, var(--warn) 14%, transparent)', color: 'var(--warn)' }}>
    <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />{narrow ? (n ? tl('Offline · {n}', { n }) : tl('Offline')) : long}
  </span>;
}
