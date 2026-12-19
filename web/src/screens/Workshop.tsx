import { type FormEvent, type ReactNode, useState } from 'react';
import { track } from '../lib/actions.ts';
import { type Consumable, type ShelfItem, type Tool, type ToolSpec, uid } from '../lib/model.ts';
import { askTool, findCode, wantTool, groupSets, listLine, mergeSpecs, ownedAs, parseSpecText, parseTool, parseToolList, specTextPrompt, toolListLines, toolListPrompt } from '../lib/workshop.ts';
import { Modal } from '../ui/Dialog.tsx';
import { Icon } from '../ui/icons.tsx';
import { ScanDialog } from '../ui/Scan.tsx';
import type { Tab } from './Car.tsx';
import { tl, tx } from '../lib/i18n.ts';

type Sec = 'spares' | 'consumables' | 'tools';
type ConF = { id?: string; name: string; qty: string; unit: string; low: string; loc: string; code: string };
type SpareF = { id?: string; name: string; partNo: string; qty: string; fits: string; code: string };
type ToolF = { id?: string; type: string; model: string; name: string; specs: ToolSpec[]; loc: string; lent: string; notes: string; code: string; more: boolean; files?: Tool['files'] };
type D = null | { kind: 'scan' } | { kind: 'con'; f: ConF; note?: string } | { kind: 'spare'; f: SpareF; note?: string } | { kind: 'tool'; f: ToolF; note?: string } | { kind: 'many' };

const conF = (c?: Consumable, code = ''): ConF => ({ id: c?.id, name: c?.name || '', qty: String(c?.qty ?? 1), unit: c?.unit || '', low: c?.low == null ? '' : String(c.low), loc: c?.loc || '', code: c?.code || code });
const spareF = (s?: ShelfItem, code = ''): SpareF => ({ id: s?.id, name: s?.name || '', partNo: s?.partNo || '', qty: String(s?.qty || 1), fits: s?.fits || '', code: s?.code || code });
const toolF = (t?: Tool, code = ''): ToolF => ({ id: t?.id, type: t?.type || '', model: t?.model || '', name: t?.name || '', specs: t?.specs || [], loc: t?.loc || '', lent: t?.lent || '', notes: t?.notes || '', code: t?.code || code, more: !!t, files: t?.files });
const num = (s: string) => (s.trim() === '' || !Number.isFinite(+s) ? null : Math.max(0, +s));
const warnPill = { background: 'color-mix(in srgb, var(--warn) 16%, transparent)', color: 'var(--warn)' };

function F({ label, children, grow }: { label: string; children: ReactNode; grow?: string }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: grow, minWidth: 0 }}><span className="label">{label}</span>{children}</label>;
}

/** Spares, consumables and tools: kept for the whole garage, shown on every car's Workshop tab. */
export function Workshop({ sec, calc, car, nav, store, me, narrow }: Tab & { sec: Sec }) {
  const g = calc.g, edit = me.role !== 'viewer', live = g.vehicles.filter(v => !v.sold);
  const [dlg, setDlg] = useState<D>(null), [q, setQ] = useState(''), [msg, setMsg] = useState(''), [wish, setWish] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (...xs: (string | undefined)[]) => { const h = xs.join(' ').toLowerCase(); return words.every(w => h.includes(w)); };
  const up = (fn: Parameters<typeof store.update>[0]) => store.update(fn);

  // A known barcode opens its item, wherever it is; a new one starts an item of this tab's kind.
  const scanned = (code: string) => {
    const hit = findCode(g, code);
    if (hit) {
      const s: Sec = hit.kind === 'consumable' ? 'consumables' : hit.kind === 'spare' ? 'spares' : 'tools';
      if (s !== sec) nav.go({ sec: s });
      setDlg(hit.kind === 'consumable' ? { kind: 'con', f: conF(hit.item) } : hit.kind === 'spare' ? { kind: 'spare', f: spareF(hit.item) } : { kind: 'tool', f: toolF(hit.item) });
      return;
    }
    const note = tl('Barcode {code} isn’t in your workshop yet.', { code });
    setDlg(sec === 'consumables' ? { kind: 'con', f: conF(undefined, code), note } : sec === 'spares' ? { kind: 'spare', f: spareF(undefined, code), note } : { kind: 'tool', f: toolF(undefined, code), note });
  };

  const bar = (label: string, add: () => void, more?: ReactNode) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <label style={{ height: 36, width: narrow ? '100%' : 260, flex: 'none', borderRadius: 999, border: '1px solid var(--line2)', background: 'var(--card2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}>
        <Icon n="search" s={14} style={{ flex: 'none' }} /><input aria-label={tl('Search {label}', { label })} placeholder={tl('Search {label}', { label })} value={q} onChange={e => setQ(e.target.value)} style={{ all: 'unset', flex: 1, minWidth: 0, color: 'var(--fg)' }} />
      </label>
      <span className="mut" style={{ fontSize: 12, flex: narrow ? '1 1 100%' : 1 }}>{tl('Kept for the whole garage, not just this car.')}</span>
      {edit && <>
        {more}
        <button type="button" className="btn" onClick={() => setDlg({ kind: 'scan' })} title={tl('Scan a barcode to find an item, or to add a new one')}><Icon n="scan" s={15} />{tl('Scan')}</button>
        <button type="button" className="btn-p" onClick={add}><Icon n="plus" w={2.2} />{tl('Add {x}', { x: label === 'tools' ? 'tool' : label === 'spares' ? 'spare' : 'item' })}</button>
      </>}
    </div>
  );
  const empty = (t: string) => <div className="card mut" style={{ fontSize: 14, lineHeight: 1.5 }}>{t}</div>;

  // ---------- Spares ----------
  const spares = () => {
    const rows = g.shelf.filter(p => match(p.name, p.partNo, p.fits, p.code));
    const use = (p: ShelfItem, vid: string) => {
      const v = g.vehicles.find(x => x.id === vid); if (!v) return;
      up(g2 => track({ ...g2, shelf: g2.shelf.flatMap(x => (x.id !== p.id ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])),
        parts: [...g2.parts, { id: uid(), vid, cardId: null, name: p.name, partNo: p.partNo || '', vendor: 'From the shelf', qty: 1, cost: '', status: 'In stock', url: '', at: new Date().toISOString() }] }, me.id, vid, tx('took “{name}” from the shelf', { name: p.name })));
      setMsg(tl('Moved one “{name}” to {x}’s parts list.', { name: p.name, x: v.nickname || v.model }));
    };
    return <>
      {bar('spares', () => setDlg({ kind: 'spare', f: { ...spareF(), name: q.trim() } }))}
      {msg && <span role="status" style={{ fontSize: 13, color: 'var(--up)' }}>{msg}</span>}
      {!g.shelf.length ? empty(tl('No spares yet. Add the parts you keep for any car: oil, filters, bulbs, fuses. Use one on a car and it moves to that car’s parts list as In stock.'))
        : <div className="card" style={{ padding: '4px 18px' }}>
          {!rows.length && <div className="mut" style={{ padding: '18px 0' }}>{tl('No spares match your search.')}</div>}
          {rows.map(p => (
            <div key={p.id} className="frow" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
              <button type="button" className="plain to-acc" disabled={!edit} onClick={() => setDlg({ kind: 'spare', f: spareF(p) })} style={{ flex: 1, minWidth: 180, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 14 }}>{p.name} <span className="mono mut" style={{ fontSize: 12 }}>×{p.qty || 1}</span></span>
                <span className="mut" style={{ fontSize: 12 }}>{[p.partNo, p.fits ? tl('Fits {fits}', { fits: p.fits }) : tl('Any car')].filter(Boolean).join(' · ')}</span>
              </button>
              {edit && <select className="field" aria-label={tl('Use {name} on a car', { name: p.name })} value="" onChange={e => e.target.value && use(p, e.target.value)} title={tl('Move one to a car’s parts list')} style={{ height: 32, width: 'auto', fontSize: 12, padding: '0 8px', flex: 'none' }}>
                <option value="">{tl('Use on…')}</option>{live.map(v => <option key={v.id} value={v.id}>{v.nickname || v.model}{v.id === car.id ? tl(' (this car)') : ''}</option>)}
              </select>}
            </div>
          ))}
        </div>}
    </>;
  };

  // ---------- Consumables ----------
  const consumables = () => {
    const all = g.consumables, rows = all.filter(c => match(c.name, c.loc, c.unit, c.code));
    const nLow = all.filter(c => c.low != null && c.qty <= c.low).length;
    const bump = (c: Consumable, d: number) => up(g2 => ({ ...g2, consumables: g2.consumables.map(x => (x.id === c.id ? { ...x, qty: Math.max(0, +(x.qty + d).toFixed(2)) } : x)) }));
    return <>
      {bar('consumables', () => setDlg({ kind: 'con', f: { ...conF(), name: q.trim() } }))}
      {nLow > 0 && <button type="button" className="plain" onClick={() => nav.open({ kind: 'shop' })} style={{ padding: '12px 16px', borderRadius: 14, fontSize: 13, textAlign: 'left', ...warnPill }}>{tl('{x} at or below the low mark, so on the Shopping list.', { x: nLow === 1 ? '1 item is' : tl('{nLow} items are', { nLow }) })}</button>}
      {!all.length ? empty(tl('Nothing here yet. Add the things that get used up: WD-40, brake cleaner, gloves, rags, oil by the litre. Set “Low at” and they go on the Shopping list when they run low.'))
        : <div className="card" style={{ padding: '4px 18px' }}>
          {!rows.length && <div className="mut" style={{ padding: '18px 0' }}>{tl('Nothing matches your search.')}</div>}
          {rows.map(c => {
            const low = c.low != null && c.qty <= c.low;
            return (
              <div key={c.id} className="frow" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
                <button type="button" className="plain to-acc" disabled={!edit} onClick={() => setDlg({ kind: 'con', f: conF(c) })} style={{ flex: '1 1 180px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 14 }}>{c.name}</span>
                  {c.loc && <span className="mut" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="pin" s={12} />{c.loc}</span>}
                </button>
                {low && <span className="pill" style={warnPill}>{tl('Low · on list')}</span>}
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
                  {edit && <button type="button" className="btn" aria-label={tl('One less {name}', { name: c.name })} onClick={() => bump(c, -1)} disabled={c.qty <= 0} style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}>−</button>}
                  <span style={{ minWidth: 64, textAlign: 'center' }}><b className="mono">{c.qty}</b> <span className="mut" style={{ fontSize: 12 }}>{c.unit}</span></span>
                  {edit && <button type="button" className="btn" aria-label={tl('One more {name}', { name: c.name })} onClick={() => bump(c, 1)} style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}>+</button>}
                </span>
              </div>
            );
          })}
        </div>}
    </>;
  };

  // ---------- Tools ----------
  const tools = () => {
    const owned = g.tools.filter(t => !t.want), rows = owned.filter(t => match(t.type, t.name, t.model, t.loc, t.lent, t.notes, t.code, ...t.specs.map(s => s.k + ' ' + s.v)));
    const types = [...new Set(rows.map(t => t.type.trim() || 'Other'))].sort((a, b) => Number(a === 'Other') - Number(b === 'Other') || a.localeCompare(b));
    return <>
      {bar('tools', () => setDlg({ kind: 'tool', f: { ...toolF(), type: q.trim() } }), <button type="button" className="btn" onClick={() => setDlg({ kind: 'many' })} title={tl('Paste a list, such as the contents of a tool kit')}>{tl('Add several')}</button>)}
      {!owned.length ? empty(tl('No tools yet. Add one with just its type and model number, and AI help can fill in its specs, such as an impact wrench’s torque.'))
        : !rows.length ? empty(tl('No tools match your search.'))
        : types.map(ty => (
          <div key={ty} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="label">{ty}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 12 }}>
              {rows.filter(t => (t.type.trim() || 'Other') === ty).map(t => (
                <button key={t.id} type="button" className="plain card hov" disabled={!edit} onClick={() => setDlg({ kind: 'tool', f: toolF(t) })} style={{ gap: 8, textAlign: 'left', alignItems: 'flex-start' }}>
                  <span className="card-t">{t.name || t.model || t.type || tl('Untitled tool')}</span>
                  {t.model && t.name && <span className="mono mut" style={{ fontSize: 12 }}>{t.model}</span>}
                  {t.specs.length > 0 && <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{t.specs.map((s, i) => (
                    <span key={i} className="mono" title={s.ai ? tl('From the AI’s memory. Check it before relying on it.') : undefined} style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: 'var(--card2)', border: '1px solid var(--line)', display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                      <span className="mut">{s.k}</span><b style={{ fontWeight: 600, ...(s.ai ? { textDecoration: 'underline dotted', textUnderlineOffset: 3 } : {}) }}>{s.v}</b>{s.ai && <Icon n="sparkle" s={11} />}
                    </span>))}</span>}
                  {t.lent ? <span className="pill" style={warnPill}>{tl('Lent to {lent}{x}', { lent: t.lent, x: t.lentAt ? ' · since ' + new Date(t.lentAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '' })}</span>
                    : t.loc && <span className="mut" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="pin" s={12} />{t.loc}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      {wishlist()}
    </>;
  };

  // ---------- Tool wishlist: the same list as the Shopping list's Tool wishlist tab ----------
  const wishlist = () => {
    const wants = g.tools.filter(t => t.want), rows = wants.filter(t => match(t.name, t.type, t.notes));
    const add = (e: FormEvent) => { e.preventDefault(); const n = wish.trim(); if (!n) return; up(g2 => track({ ...g2, tools: [...g2.tools, wantTool(n, '', new Date().toISOString(), uid())] }, me.id, null, tx('added the {n} to the tool wishlist', { n }))); setWish(''); };
    const gotIt = (t: Tool) => up(g2 => track({ ...g2, tools: g2.tools.map(x => (x.id === t.id ? { ...x, want: undefined, at: new Date().toISOString() } : x)) }, me.id, null, tx('got the {x}', { x: t.name || t.type })));
    if (!edit && !wants.length) return null;
    return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span className="label">{tl('Tool wishlist')}</span>
      <div className="card" style={{ padding: '4px 18px' }}>
        {!wants.length && <div className="mut" style={{ padding: '14px 0', fontSize: 14 }}>{tl('No tools on the wishlist yet.')}</div>}
        {wants.length > 0 && !rows.length && <div className="mut" style={{ padding: '14px 0', fontSize: 14 }}>{tl('No tools match your search.')}</div>}
        {rows.map(t => (
          <div key={t.id} className="frow" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{t.name || t.type}</div>{t.notes && <div className="mut" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{t.notes}</div>}</div>
            {edit && <>
              <button type="button" className="plain ghost-del" onClick={() => up(g2 => ({ ...g2, tools: g2.tools.filter(x => x.id !== t.id) }))} style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>{tl('Remove')}</button>
              <button type="button" className="btn" onClick={() => gotIt(t)} title={tl('Move it to your Tools in the Workshop')} style={{ flex: 'none', height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Got it')}</button>
            </>}
          </div>
        ))}
        {edit && <form onSubmit={add} style={{ display: 'flex', gap: 8, padding: '12px 0' }}>
          <input className="field" aria-label={tl('Tool you want')} placeholder={tl('A tool you want, e.g. Ball joint separator')} value={wish} onChange={e => setWish(e.target.value)} />
          <button type="submit" className="btn-p" disabled={!wish.trim()}>{tl('Add')}</button>
        </form>}
      </div>
    </div>;
  };

  return <>
    {sec === 'spares' ? spares() : sec === 'consumables' ? consumables() : tools()}
    {dlg?.kind === 'many' && <ManyDialog owned={g.tools} ai={g.ai?.enabled ? r => store.ai(r) : undefined} close={() => setDlg(null)} save={(list, loc) => {
      const at = new Date().toISOString();
      up(g2 => track({ ...g2, tools: [...g2.tools, ...list.map(t => ({ id: uid(), type: t.type, name: t.name, model: t.model, specs: t.specs, loc, lent: '', notes: '', at }))] }, me.id, null, (list.length === 1 ? tx('added {length} tool to the workshop', { length: list.length }) : tx('added {length} tools to the workshop', { length: list.length }))));
      setDlg(null); nav.go({ sec: 'tools' });
    }} />}
    {dlg?.kind === 'scan' && <ScanDialog sub={tl('Finds the item it belongs to, or starts a new one.')} onClose={() => setDlg(null)} onCode={scanned} />}
    {dlg?.kind === 'con' && <ConDialog d={dlg} set={f => setDlg({ ...dlg, f })} close={() => setDlg(null)} save={f => {
      const c: Consumable = { id: f.id || uid(), name: f.name.trim(), qty: num(f.qty) ?? 0, unit: f.unit.trim(), low: num(f.low), loc: f.loc.trim(), code: f.code.trim() || undefined, at: g.consumables.find(x => x.id === f.id)?.at || new Date().toISOString() };
      up(g2 => track({ ...g2, consumables: f.id ? g2.consumables.map(x => (x.id === f.id ? c : x)) : [...g2.consumables, c] }, me.id, null, f.id ? '' : tx('added “{name}” to the workshop', { name: c.name })));
      setDlg(null);
    }} remove={dlg.f.id ? () => nav.ask({ title: tl('Remove this item?'), body: tl('{x} will be removed from the workshop.', { x: dlg.f.name || tl('It') }), label: tl('Remove'), fn: () => { up(g2 => ({ ...g2, consumables: g2.consumables.filter(x => x.id !== dlg.f.id) })); setDlg(null); } }) : undefined} />}
    {dlg?.kind === 'spare' && <SpareDialog d={dlg} set={f => setDlg({ ...dlg, f })} close={() => setDlg(null)} save={f => {
      const s: ShelfItem = { ...(g.shelf.find(x => x.id === f.id) || { at: new Date().toISOString() }), id: f.id || uid(), name: f.name.trim(), partNo: f.partNo.trim(), qty: Math.max(1, Math.round(num(f.qty) || 1)), fits: f.fits.trim(), code: f.code.trim() || undefined };
      up(g2 => track({ ...g2, shelf: f.id ? g2.shelf.map(x => (x.id === f.id ? s : x)) : [...g2.shelf, s] }, me.id, null, f.id ? '' : tx('put “{name}” on the shelf', { name: s.name })));
      setDlg(null);
    }} remove={dlg.f.id ? () => nav.ask({ title: tl('Remove this spare?'), body: tl('{x} will be taken off the shelf.', { x: dlg.f.name || tl('It') }), label: tl('Remove'), fn: () => { up(g2 => ({ ...g2, shelf: g2.shelf.filter(x => x.id !== dlg.f.id) })); setDlg(null); } }) : undefined} />}
    {dlg?.kind === 'tool' && <ToolDialog d={dlg} set={f => setDlg({ ...dlg, f })} close={() => setDlg(null)} types={[...new Set(g.tools.filter(t => !t.want).map(t => t.type.trim()).filter(Boolean))]}
      ai={g.ai?.enabled ? r => store.ai(r) : undefined}
      save={f => {
        const old = g.tools.find(x => x.id === f.id), lent = f.lent.trim();
        const t: Tool = { id: f.id || uid(), type: f.type.trim(), model: f.model.trim(), name: f.name.trim(), specs: f.specs.filter(s => s.k.trim() && s.v.trim()), loc: f.loc.trim(), lent, lentAt: lent ? (old?.lent === lent ? old.lentAt : new Date().toISOString()) : undefined, notes: f.notes.trim(), code: f.code.trim() || undefined, at: old?.at || new Date().toISOString(), ...(old?.want ? { want: true } : {}), ...(old?.files ? { files: old.files } : {}) };
        up(g2 => track({ ...g2, tools: f.id ? g2.tools.map(x => (x.id === f.id ? t : x)) : [...g2.tools, t] }, me.id, null, !f.id ? tx('added the {x} to the workshop', { x: t.name || t.model || t.type || 'tool' }) : lent && lent !== old?.lent ? tx('lent the {x} to {lent}', { x: t.name || t.model, lent }) : ''));
        setDlg(null);
      }}
      remove={dlg.f.id ? () => nav.ask({ title: tl('Remove this tool?'), body: tl('{x} will be removed from the workshop.', { x: dlg.f.name || dlg.f.model || tl('It') }), label: tl('Remove'), fn: () => { up(g2 => ({ ...g2, tools: g2.tools.filter(x => x.id !== dlg.f.id) })); setDlg(null); } }) : undefined} />}
  </>;
}

type DP<T> = { d: { f: T; note?: string }; set: (f: T) => void; save: (f: T) => void; close: () => void; remove?: () => void };
const foot = (close: () => void, remove: (() => void) | undefined, label: string) => (
  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
    {remove && <button type="button" className="plain ghost-del" onClick={remove} style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Remove')}</button>}
    <span style={{ flex: 1 }} />
    <button type="button" className="btn" onClick={close}>{tl('Cancel')}</button><button type="submit" className="btn-p">{label}</button>
  </div>
);
const note = (t?: string) => t && <span role="status" style={{ fontSize: 13, padding: '10px 12px', borderRadius: 10, background: 'var(--card2)' }}>{t}</span>;
const codeField = (v: string, set: (v: string) => void) => <F label={tl('Barcode')}><input className="field mono" placeholder={tl('Optional. Scan or type it')} value={v} onChange={e => set(e.target.value)} /></F>;

function ConDialog({ d, set, save, close, remove }: DP<ConF>) {
  const f = d.f, up = (p: Partial<ConF>) => set({ ...f, ...p });
  const sub = (e: FormEvent) => { e.preventDefault(); if (f.name.trim()) save(f); };
  const step = (n: number) => up({ qty: String(Math.max(0, +((num(f.qty) ?? 0) + n).toFixed(2))) });
  return (
    <Modal title={f.id ? f.name || tl('Consumable') : tl('Add a consumable')} sub={f.id ? undefined : tl('Shop supplies that get used up: WD-40, brake cleaner, gloves, rags, wax. Oil and fluids for a car go in Spares.')} onClose={close} width={480}>
      <form onSubmit={sub} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {note(d.note)}
        <F label={tl('Name')}><input className="field" autoFocus={!f.id} placeholder={tl('e.g. WD-40 300 g')} value={f.name} onChange={e => up({ name: e.target.value })} /></F>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <F label={tl('In stock')} grow="1 1 150px"><span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn" aria-label={tl('One less')} onClick={() => step(-1)} style={{ width: 36, padding: 0, justifyContent: 'center', flex: 'none' }}>−</button>
            <input className="field mono" inputMode="decimal" value={f.qty} onChange={e => up({ qty: e.target.value })} style={{ textAlign: 'center' }} />
            <button type="button" className="btn" aria-label={tl('One more')} onClick={() => step(1)} style={{ width: 36, padding: 0, justifyContent: 'center', flex: 'none' }}>+</button>
          </span></F>
          <F label={tl('Unit')} grow="1 1 90px"><input className="field" placeholder={tl('cans, L, pairs')} value={f.unit} onChange={e => up({ unit: e.target.value })} /></F>
          <F label={tl('Low at')} grow="1 1 80px"><input className="field mono" inputMode="decimal" placeholder={tl('Never')} value={f.low} onChange={e => up({ low: e.target.value })} /></F>
        </div>
        <F label={tl('Location')}><input className="field" placeholder={tl('e.g. Shelf 1')} value={f.loc} onChange={e => up({ loc: e.target.value })} /></F>
        {codeField(f.code, code => up({ code }))}
        <span className="mut" style={{ fontSize: 12, lineHeight: 1.5 }}>{tl('At or below “Low at”, it goes on the Shopping list by itself. Leave it blank to never add it.')}</span>
        {foot(close, remove, tl('Save'))}
      </form>
    </Modal>
  );
}

function SpareDialog({ d, set, save, close, remove }: DP<SpareF>) {
  const f = d.f, up = (p: Partial<SpareF>) => set({ ...f, ...p });
  const sub = (e: FormEvent) => { e.preventDefault(); if (f.name.trim()) save(f); };
  return (
    <Modal title={f.id ? f.name || tl('Spare') : tl('Add a spare part')} sub={tl('Kept for any car. Use one and it moves to that car’s parts list as In stock.')} onClose={close} width={480}>
      <form onSubmit={sub} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {note(d.note)}
        <F label={tl('Part')}><input className="field" autoFocus={!f.id} placeholder={tl('e.g. Oil filter Z418')} value={f.name} onChange={e => up({ name: e.target.value })} /></F>
        <div style={{ display: 'flex', gap: 10 }}>
          <F label={tl('Part no.')} grow="2 1 0"><input className="field mono" value={f.partNo} onChange={e => up({ partNo: e.target.value })} /></F>
          <F label={tl('Qty')} grow="1 1 0"><input className="field mono" type="number" min="1" value={f.qty} onChange={e => up({ qty: e.target.value })} /></F>
        </div>
        <F label={tl('Fits')}><input className="field" placeholder={tl('Optional, e.g. Mercedes. Any car if blank')} value={f.fits} onChange={e => up({ fits: e.target.value })} /></F>
        {codeField(f.code, code => up({ code }))}
        {foot(close, remove, tl('Save'))}
      </form>
    </Modal>
  );
}

function ToolDialog({ d, set, save, close, remove, types, ai }: DP<ToolF> & { types: string[]; ai?: (r: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }> }) {
  const f = d.f, up = (p: Partial<ToolF>) => set({ ...f, ...p });
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const sub = (e: FormEvent) => { e.preventDefault(); if (f.type.trim() || f.model.trim() || f.name.trim()) save(f); };
  const look = async () => {
    if (!ai || !f.model.trim()) return;
    setBusy(true); setErr('');
    try {
      const r = await askTool(ai, f.type.trim(), f.model.trim());
      if (!r.specs.length) setErr(tl('The AI didn’t know this model. Check the model number, or add the specs yourself.'));
      // AI rows replace earlier AI rows; the ones you typed or checked stay.
      const mine = f.specs.filter(s => !s.ai), have = new Set(mine.map(s => s.k.toLowerCase()));
      set({ ...f, name: f.name || r.name, specs: [...mine, ...r.specs.filter(s => !have.has(s.k.toLowerCase()))], more: true });
    } catch (e) { setErr(e instanceof Error ? e.message : tl('The lookup failed.')); }
    setBusy(false);
  };
  const spec = (i: number, p: Partial<ToolSpec>) => up({ specs: f.specs.map((s, j) => (j === i ? { ...s, ...p, ai: false } : s)) });
  // Paste specs: a page's spec table goes in as rows; text without a clear layout goes to AI, which takes only what the text says.
  const [paste, setPaste] = useState<string | null>(null);
  const addPasted = async () => {
    const t = (paste || '').trim(); if (!t) return;
    let rows = parseSpecText(t);
    if (!rows.length && ai) {
      setBusy(true); setErr('');
      const r = await ai({ prompt: specTextPrompt(t), json: true, temperature: 0 }).catch(e => ({ text: '', error: String((e as Error)?.message || e) }));
      setBusy(false);
      if (r.error) return setErr(r.error);
      rows = parseTool(r.text || '').specs.map(x => ({ k: x.k, v: x.v })); // from the pasted page, not the AI's memory
    }
    if (!rows.length) return setErr(ai ? tl('No specs found in that text.') : tl('No specs found. Put each on its own line, as Name: value.'));
    setErr(''); setPaste(null); up({ specs: mergeSpecs(f.specs, rows), more: true });
  };
  return (
    <Modal title={f.id ? f.name || f.model || tl('Tool') : tl('Add a tool')} sub={f.id ? [f.type, f.model].filter(Boolean).join(' · ') : tl('Type and model number are enough. AI help can fill in the specs.')} onClose={close} width={560}>
      <form onSubmit={sub} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {note(d.note)}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <F label={tl('Type')} grow="1 1 180px"><input className="field" list="tool-types" autoFocus={!f.id} placeholder={tl('e.g. Impact wrench')} value={f.type} onChange={e => up({ type: e.target.value })} /></F>
          <F label={tl('Make and model number')} grow="1 1 200px"><input className="field" placeholder={tl('e.g. Ryobi R18IW7')} value={f.model} onChange={e => up({ model: e.target.value })} /></F>
        </div>
        <datalist id="tool-types">{types.map(t => <option key={t} value={t} />)}</datalist>
        {!f.more && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={() => up({ more: true })}>{tl('Add details myself')}</button>
          {ai && <button type="button" className="btn-p" onClick={look} disabled={busy || !f.model.trim()}><Icon n="sparkle" s={15} />{busy ? tl('Looking up…') : tl('Look up specs')}</button>}
          {!ai && <button type="submit" className="btn-p">{tl('Save tool')}</button>}
        </div>}
        {err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{err}</span>}
        {f.more && <>
          <F label={tl('Name')}><input className="field" placeholder={[f.model, f.type].filter(Boolean).join(' ') || tl('e.g. Ryobi 18V impact wrench')} value={f.name} onChange={e => up({ name: e.target.value })} /></F>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span className="label">{tl('Specs')}</span>
            {ai && <button type="button" className="plain" onClick={look} disabled={busy || !f.model.trim()} style={{ fontSize: 13, color: 'var(--acc)', display: 'flex', gap: 5, alignItems: 'center' }}><Icon n="sparkle" s={13} />{busy ? tl('Looking up…') : f.specs.some(s => s.ai) ? tl('Look up again') : tl('Look up specs')}</button>}
          </div>
          {paste !== null ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 14, background: 'var(--card2)' }}>
            <textarea className="field" aria-label={tl('Pasted specs')} rows={5} autoFocus value={paste} onChange={e => setPaste(e.target.value)} placeholder={tl('Paste the specs from the maker’s or shop’s page, e.g.\nPiece Count	5 Piece\nSpanner Sizes	9×11mm, 10×12mm')} style={{ height: 'auto', padding: '10px 12px', resize: 'vertical', background: 'var(--card)' }} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setPaste(null)}>{tl('Cancel')}</button>
              <button type="button" className="btn-p" onClick={addPasted} disabled={busy || !paste.trim()}>{busy ? tl('Reading…') : tl('Add specs')}</button>
            </div>
          </div> : <button type="button" className="plain" onClick={() => setPaste('')} style={{ alignSelf: 'flex-start', fontSize: 13, color: 'var(--acc)', marginTop: -6 }}>{tl('Paste specs from a web page')}</button>}
          {f.specs.some(s => s.ai) && <span className="mut" style={{ fontSize: 12, lineHeight: 1.5, marginTop: -6 }}><Icon n="sparkle" s={11} /> {tl('From the AI’s memory, not a web search. Check them against the maker’s page before relying on them; editing a value marks it as yours.')}</span>}
          {f.specs.map((s, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) 32px', gap: 8, alignItems: 'center' }}>
              <input className="field" aria-label={tl('Spec')} placeholder={tl('e.g. Max torque')} value={s.k} onChange={e => spec(i, { k: e.target.value })} />
              <input className="field" aria-label={s.k || tl('Value')} placeholder={tl('e.g. 270 Nm')} value={s.v} onChange={e => spec(i, { v: e.target.value })} style={s.ai ? { textDecoration: 'underline dotted', textUnderlineOffset: 3 } : undefined} />
              <button type="button" className="plain icon-btn" aria-label={tl('Remove {x}', { x: s.k || 'spec' })} onClick={() => up({ specs: f.specs.filter((_, j) => j !== i) })} style={{ color: 'var(--mut)' }}><Icon n="x" s={16} /></button>
            </div>
          ))}
          <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => up({ specs: [...f.specs, { k: '', v: '' }] })}><Icon n="plus" s={14} />{tl('Add spec')}</button>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <F label={tl('Location')} grow="1 1 180px"><input className="field" placeholder={tl('e.g. Wall cabinet, shelf 2')} value={f.loc} onChange={e => up({ loc: e.target.value })} /></F>
            <F label={tl('Lent to')} grow="1 1 180px"><input className="field" placeholder={tl('Nobody')} value={f.lent} onChange={e => up({ lent: e.target.value })} /></F>
          </div>
          <F label={tl('Notes')}><textarea className="field" rows={2} value={f.notes} onChange={e => up({ notes: e.target.value })} style={{ height: 'auto', padding: '10px 12px', resize: 'vertical' }} /></F>
          {!!f.files?.length && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 13 }}><span className="mut">{tl('Receipt')}</span>{f.files.map(x => <a key={x.id} href={x.src} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--acc)' }}>{x.name}</a>)}</div>}
          {codeField(f.code, code => up({ code }))}
          {foot(close, remove, tl('Save tool'))}
        </>}
      </form>
    </Modal>
  );
}

/** Adds a pasted list of tools at once, such as everything in a tool kit. */
type Row = ReturnType<typeof parseToolList>[0] & { on: boolean; open?: boolean; have?: boolean };
// Add several: paste a list (or raw page text for AI to sort), then check each tool on the Review tab before adding.
function ManyDialog({ save, close, ai, owned }: { save: (list: ReturnType<typeof parseToolList>, loc: string) => void; close: () => void; owned: Tool[]; ai?: (r: { prompt: string; temperature?: number }) => Promise<{ text?: string; error?: string }> }) {
  const [text, setText] = useState(''), [loc, setLoc] = useState(''), [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const review = (t: string) => { const l = parseToolList(t); if (!l.length) return setMsg(tl('Nothing in the Type: Name format to review yet.')); setMsg(''); setRows(l.map(x => { const have = !!ownedAs(owned, x); return { ...x, have, on: !have }; })); };
  const toText = () => { if (rows) setText(rows.map(listLine).join('\n')); setRows(null); };
  const tidy = async () => {
    if (!ai || !text.trim()) return;
    setBusy(true); setMsg('');
    const r = await ai({ prompt: toolListPrompt(text), temperature: 0 }).catch(e => ({ text: '', error: String(e?.message || e) }));
    const lines = r.error ? '' : groupSets(toolListLines(r.text || ''));
    if (r.error) setMsg(r.error);
    else if (!parseToolList(lines).length) setMsg(tl('The AI didn’t find any tools in that text.'));
    else { setText(lines); review(lines); }
    setBusy(false);
  };
  const row = (i: number, p: Partial<Row>) => setRows(rows!.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const pick = rows?.filter(x => x.on && x.name.trim()) || [], textN = rows ? 0 : parseToolList(text).length;
  const sub = (e: FormEvent) => { e.preventDefault(); if (rows) { if (pick.length) save(pick.map(({ type, name, model, specs }) => ({ type: type.trim(), name: name.trim(), model: model.trim(), specs: specs.filter(x => x.k.trim() && x.v.trim()) })), loc.trim()); } else if (textN) review(text); };
  const groups = rows ? [...new Set(rows.map(x => x.type.trim() || 'Other'))] : [];
  const tab = (on: boolean, label: string, fn: () => void, n?: number) => <button type="button" role="tab" aria-selected={on} className="plain" onClick={fn} style={{ height: 38, padding: '0 2px', fontSize: 14, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? 'inset 0 -2px 0 var(--fg)' : undefined, display: 'flex', gap: 6, alignItems: 'center' }}>{label}{!!n && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{n}</span>}</button>;
  return (
    <Modal title={tl('Add several tools')} sub={rows ? tl('Check each tool, untick any you don’t want, then add them.') : tl('Paste a list, such as the contents of a tool kit. One tool a line.')} onClose={close} width={640}>
      <form onSubmit={sub} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div role="tablist" aria-label={tl('Add several tools')} style={{ display: 'flex', gap: 18, borderBottom: '1px solid var(--line)', marginTop: -6 }}>{tab(!!rows, tl('Review'), () => !rows && review(text), rows?.length || textN)}{tab(!rows, tl('Text'), toText)}</div>
        {rows ? <div style={{ display: 'flex', flexDirection: 'column' }}>
          {groups.map(gr => <div key={gr} style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="label" style={{ margin: '10px 0 2px' }}>{gr}</span>
            {rows.map((t, i) => (t.type.trim() || 'Other') !== gr ? null : (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '11px 0', borderBottom: '1px solid var(--line)' }}>
                <input type="checkbox" aria-label={tl('Add {x}', { x: t.name || 'this tool' })} checked={t.on} onChange={e => row(i, { on: e.target.checked })} style={{ marginTop: 3 }} />
                <div style={{ flex: 1, minWidth: 0, opacity: t.on ? 1 : 0.55 }}>
                  <button type="button" className="plain" aria-expanded={!!t.open} onClick={() => row(i, { open: !t.open })} style={{ display: 'flex', gap: 10, width: '100%', textAlign: 'left', alignItems: 'flex-start', color: 'var(--fg)' }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' }}>{t.name || tl('Untitled tool')}</span>
                      {/^.+ set$/i.test(t.type) && /\(\d+\)$/.test(t.name) && <span style={{ fontSize: 11, color: 'var(--up)', marginLeft: 8 }}>{tl('Set kept together')}</span>}
                      {(t.model || t.have) && <span className="mono" style={{ display: 'block', fontSize: 12, color: 'var(--mut)', marginTop: 2 }}>{t.model}{t.model && t.have ? ' · ' : ''}{t.have && <span style={{ color: 'var(--warn)' }}>{tl('already in your tools')}</span>}</span>}
                    </span>
                    <Icon n="chevron" s={16} style={{ flex: 'none', color: 'var(--mut)', transform: t.open ? 'rotate(180deg)' : undefined }} />
                  </button>
                  {!t.open && !!t.specs.length && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>{t.specs.map((x, k) => <span key={k} className="mono" style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)', overflowWrap: 'anywhere' }}>{x.k} <span style={{ color: 'var(--fg)' }}>{x.v}</span></span>)}</div>}
                  {t.open && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10, padding: 14, borderRadius: 14, background: 'var(--card2)' }}>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <F label={tl('Type')} grow="1 1 160px"><input className="field" value={t.type} onChange={e => row(i, { type: e.target.value })} /></F>
                      <F label={tl('Make and model number')} grow="1 1 160px"><input className="field" placeholder={tl('e.g. Ryobi R18IW7')} value={t.model} onChange={e => row(i, { model: e.target.value })} /></F>
                    </div>
                    <F label={tl('Name')}><input className="field" value={t.name} onChange={e => row(i, { name: e.target.value })} /></F>
                    <span className="label">{tl('Specs')}</span>
                    {t.specs.map((x, k) => (
                      <div key={k} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) 32px', gap: 8, alignItems: 'center' }}>
                        <input className="field" aria-label={tl('Spec')} value={x.k} onChange={e => row(i, { specs: t.specs.map((y, m) => (m === k ? { ...y, k: e.target.value } : y)) })} />
                        <input className="field" aria-label={x.k || tl('Value')} value={x.v} onChange={e => row(i, { specs: t.specs.map((y, m) => (m === k ? { ...y, v: e.target.value } : y)) })} />
                        <button type="button" className="plain icon-btn" aria-label={tl('Remove {x}', { x: x.k || 'spec' })} onClick={() => row(i, { specs: t.specs.filter((_, m) => m !== k) })} style={{ color: 'var(--mut)' }}><Icon n="x" s={16} /></button>
                      </div>
                    ))}
                    <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => row(i, { specs: [...t.specs, { k: '', v: '' }] })}><Icon n="plus" s={14} />{tl('Add spec')}</button>
                  </div>}
                </div>
              </div>
            ))}
          </div>)}
        </div> : <>
          <F label={tl('Tools')}><textarea className="field mono" rows={12} autoFocus value={text} onChange={e => setText(e.target.value)} style={{ height: 'auto', padding: '10px 12px', fontSize: 12, resize: 'vertical' }}
            placeholder={tl('Ratchet: 1/2" drive ratchet | Drive: 1/2" | Teeth: 72\nSocket set: 1/2" drive metric sockets | Sizes: 10–24mm\nHammer: 16oz ball pein hammer')} /></F>
          {ai && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={tidy} disabled={busy || !text.trim()} title={tl('Paste text from a shop’s page or a kit’s contents card, and AI sorts it into tools')}><Icon n="sparkle" s={15} />{busy ? tl('Sorting it out…') : tl('Sort it out with AI')}</button>
            <span role="status" className="mut" style={{ fontSize: 12, flex: 1, minWidth: 200 }}>{msg || tl('Or paste raw text from a shop’s page, and AI sorts it into tools for you to check.')}</span>
          </div>}
          {!ai && msg && <span role="status" className="mut" style={{ fontSize: 12 }}>{msg}</span>}
          <span className="mut" style={{ fontSize: 12, lineHeight: 1.5 }}>{tl('Each line is')} <span className="mono">{tl('Type: Name')}</span>{tl(', then any specs as')} <span className="mono">{tl('| Spec: value')}</span>{tl('. Type and specs are optional. Lines starting with # are skipped.')}</span>
        </>}
        <F label={tl('Location for all of them')}><input className="field" placeholder={tl('Optional, e.g. HRD tool chest')} value={loc} onChange={e => setLoc(e.target.value)} /></F>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="mut" style={{ fontSize: 13, flex: 1 }}>{rows ? tl('{length} of {length2} ticked', { length: pick.length, length2: rows.length }) : textN ? tl('{textN} tool{x} to review', { textN, x: textN === 1 ? '' : 's' }) : tl('Nothing to add yet')}</span>
          <button type="button" className="btn" onClick={close}>{tl('Cancel')}</button>
          {rows ? <button type="submit" className="btn-p" disabled={!pick.length}>{tl('Add {x} tool{x2}', { x: pick.length || '', x2: pick.length === 1 ? '' : 's' })}</button> : <button type="submit" className="btn-p" disabled={!textN}>{tl('Review {x}', { x: textN || '' })}</button>}
        </div>
      </form>
    </Modal>
  );
}
