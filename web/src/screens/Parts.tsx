import { useEffect, useState } from 'react';
import { cardForm, setPartStatus } from '../lib/actions.ts';
import { type Col, COLNAME, costKind, COSTNAME, fdate, fmtQty, isCost, type Part, PCOL, PCYCLE, PSTAT, tint, emptyBoard } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import type { PartForm } from '../ui/Dialogs.tsx';
import type { Tab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

export const partForm = (p?: Part, kind: PartForm['kind'] = 'part') => ({ id: p?.id, kind: (p && costKind(p)) || kind, name: p?.name || '', partNo: p?.partNo || '', vendor: p?.vendor || '', qty: String(p?.qty || 1), unit: p?.unit || '', cost: p && p.cost !== '' ? String(p.cost) : '', status: p?.status || 'Needed' as Part['status'], cardId: p?.cardId || '', url: p?.url || '', soldPrice: p?.sold ? String(p.sold.price) : '', soldDate: p?.sold?.date || '' });

export function Parts({ calc, car, nav, store, me, narrow }: Tab) {
  const g = calc.g, board = g.boards[car.id] || emptyBoard();
  // Opens on what still needs buying; several statuses can be on at once.
  const [pf, setPf] = useState<Part['status'][]>(['Needed', 'Ordered']);
  // A search looks across every status, so an installed part can still be found; clearing it brings the status filter back.
  const [q, setQ] = useState('');
  useEffect(() => setQ(''), [car.id]);
  // Older LubeLogger imports added a finished plan's parts twice: on the done task and on its service record. Show the record's copy only.
  const onRec = new Set(g.parts.filter(p => p.vid === car.id && p.recId).map(p => p.name.trim().toLowerCase()));
  const doneIds = new Set(board.done.map(c => c.id));
  const all = g.parts.filter(p => p.vid === car.id && !(p.src?.startsWith('lubelogger:') && !p.recId && p.cardId && doneIds.has(p.cardId) && onRec.has(p.name.trim().toLowerCase())));
  const vParts = all.filter(p => !isCost(p)), labour = all.filter(isCost);
  const where: Record<string, { c: (typeof board.backlog)[0]; k: Col; i: number }> = {};
  (Object.keys(board) as Col[]).forEach(k => board[k].forEach((c, i) => { where[c.id] = { c, k, i }; }));
  // By status; within it, parts for an open task first, then spares with no task, then ones already in service history.
  const grp = (p: Part) => (p.cardId && where[p.cardId] && where[p.cardId].k !== 'done' ? 0 : !p.cardId && !p.recId ? 1 : 2);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (p: Part) => {
    const w = p.cardId ? where[p.cardId] : undefined, rr = !w && p.recId ? g.records.find(x => x.id === p.recId) : undefined;
    const hay = [p.name, p.partNo, p.vendor, p.status, w?.c.title, rr?.title].join(' ').toLowerCase();
    return words.every(x => hay.includes(x));
  };
  const labourRows = labour.filter(p => !words.length || found(p));
  const rows = vParts.filter(p => (words.length ? found(p) : pf.includes(p.status))).sort((x, y) => PSTAT.indexOf(x.status) - PSTAT.indexOf(y.status) || grp(x) - grp(y));
  const cols = 'minmax(0,1.3fr) minmax(0,1fr) 44px 96px 104px 44px';

  return <>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--mut)', flexWrap: 'wrap' }}>
      <label style={{ height: 36, width: narrow ? '100%' : 240, flex: 'none', borderRadius: 999, border: '1px solid var(--line2)', background: 'var(--card2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}>
        <Icon n="search" s={14} style={{ flex: 'none' }} /><input aria-label={tl('Search parts')} placeholder={tl('Search parts')} value={q} onChange={e => setQ(e.target.value)} style={{ all: 'unset', flex: 1, minWidth: 0, color: 'var(--fg)' }} />
        {q && <button type="button" className="plain to-fg" aria-label={tl('Clear search')} title={tl('Clear search')} onClick={e => { e.preventDefault(); setQ(''); }} style={{ flex: 'none', display: 'flex', padding: 2, color: 'var(--mut)' }}><Icon n="x" s={14} /></button>}
      </label>
      {([...PSTAT, 'All'] as const).map(t => {
        const on = t === 'All' ? pf.length === PSTAT.length : pf.includes(t);
        const pick = () => setPf(t === 'All' ? (on ? ['Needed', 'Ordered'] : [...PSTAT]) : on ? pf.filter(x => x !== t) : [...pf, t]);
        return <button key={t} type="button" aria-pressed={on} className="plain" onClick={pick} style={{ flex: 'none', opacity: words.length ? 0.45 : 1, whiteSpace: 'nowrap', padding: '7px 14px', borderRadius: 999, fontSize: 13, border: '1px solid ' + (on ? 'var(--line2)' : 'var(--line)'), background: on ? 'var(--card2)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', fontWeight: on ? 600 : 400 }}>{tl(t)} <span className="mono" style={{ fontSize: 11, opacity: 0.7 }}>{t === 'All' ? vParts.length : vParts.filter(p => p.status === t).length}</span></button>;
      })}
      <button className="btn" onClick={() => nav.open({ kind: 'part', vid: car.id, form: partForm(undefined, 'labour') })} title={tl('Labour or shipping: a cost on a job, not a part')} style={{ marginLeft: narrow ? undefined : 'auto', color: 'var(--fg)' }}><Icon n="plus" s={15} />{tl('Add cost')}</button>
      <button className="btn" onClick={() => nav.open({ kind: 'part', vid: car.id, form: partForm() })} style={{ color: 'var(--fg)' }}><Icon n="plus" s={15} />{tl('Add part')}</button>
    </div>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, overflow: 'hidden' }}>
      {!narrow && <div className="label" style={{ display: 'grid', gridTemplateColumns: cols, gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--line)' }}><span>{tl('Part')}</span><span>{tl('Job')}</span><span>{tl('Qty')}</span><span style={{ textAlign: 'right' }}>{tl('Price')}</span><span>{tl('Status')}</span><span /></div>}
      {!rows.length && <div style={{ padding: '24px 18px', color: 'var(--mut)' }}>{words.length ? tl('No parts match your search.') : pf.length ? tl('No parts with this status.') : tl('Pick a status to see parts.')}</div>}
      {rows.map(p => {
        const w = p.cardId ? where[p.cardId] : undefined, rr = !w && p.recId ? g.records.find(x => x.id === p.recId) : undefined;
        const url = /^https?:\/\//i.test(p.url) ? p.url : '';
        const edit = () => nav.open({ kind: 'part', vid: car.id, form: partForm(p) });
        const status = <button className="plain" onClick={() => (p.status === 'Sold' || p.status === 'Not used' ? edit() : store.update(g2 => setPartStatus(g2, p.id, PCYCLE[(PCYCLE.indexOf(p.status) + 1) % PCYCLE.length], me.id).g))} title={p.status === 'Sold' || p.status === 'Not used' ? tl('Edit part') : tl('Click to change status')} style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: tint(PCOL[p.status], '22'), color: PCOL[p.status] }}>{tl(p.status)}</button>;
        const del = !narrow && <button className="plain ghost-del" onClick={() => nav.ask({ title: tl('Delete this part?'), body: tl('{x} will be removed from the parts list.', { x: p.name || tl('This part') }), label: tl('Delete part'), fn: () => store.update(g2 => ({ ...g2, parts: g2.parts.filter(x => x.id !== p.id) })) })} title={tl('Delete')} aria-label={tl('Delete part')} style={{ width: 30, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="trash" s={15} /></button>;
        // Phone: one tappable row, price and status on the right.
        if (narrow) return (
          <div key={p.id} className="frow" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--line)' }}>
            <button className="plain" onClick={edit} title={tl('Edit part')} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || tl('Untitled part')}</span>
              <span className="mut" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[w ? w.c.title : rr ? rr.title : tl('No task'), tl('Qty {x}', { x: (fmtQty(p).replace(/^×/, '') || 1) })].join(' · ')}</span>
            </button>
            <span className="mono" style={{ flex: 'none', fontSize: 14, fontWeight: 600 }}>{calc.money(+(p.cost || 0) * (p.qty || 1), true)}</span>
            <span style={{ flex: 'none' }}>{status}</span>
          </div>
        );
        return (
          <div key={p.id} className="frow" style={{ display: 'grid', gridTemplateColumns: cols, gap: 12, padding: '12px 18px', alignItems: 'center', borderBottom: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <button className="plain to-acc" onClick={edit} title={tl('Edit part')} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || tl('Untitled part')}</span><span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[p.partNo, p.vendor].filter(Boolean).join(' · ') || '—'}</span></button>
              {url && <a href={url} target="_blank" rel="noopener noreferrer" title={tl('Open link')} aria-label={tl('Open link')} style={{ flex: 'none', color: 'var(--acc)', display: 'flex' }}><Icon n="link" s={14} /></a>}
            </div>
            <button className="plain dim" title={w ? tl('Open task') : rr ? tl('Open service entry') : tl('Edit part to link it')} onClick={() => (w ? nav.open({ kind: 'card', vid: car.id, form: cardForm(w.c, w.k, w.i) }) : rr ? nav.open({ kind: 'entry', vid: car.id, id: rr.id }) : edit())}
              style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, color: w || rr ? 'var(--fg)' : 'var(--mut)' }}>
              <span style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{w ? w.c.title : rr ? rr.title : tl('Link to a task')}</span><span style={{ fontSize: 11, color: 'var(--mut)' }}>{w ? COLNAME[w.k] : rr ? tl('Service history · {fdate}', { fdate: fdate(rr.date) }) : ''}</span>
            </button>
            <span className="mono" style={{ fontSize: 12 }}>{fmtQty(p) || 1}</span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}><span className="mono" style={{ fontSize: 13 }}>{calc.money(+(p.cost || 0) * (p.qty || 1), true)}</span><span className="mono mut" style={{ fontSize: 10 }}>{p.qty > 1 ? tl('{money} each', { money: calc.money(+(p.cost || 0), true) }) : ''}</span></span>
            <span>{status}</span>
            {del}
          </div>
        );
      })}
    </div>
    {labourRows.length > 0 && <>
      <div className="label" style={{ marginTop: 6 }}>{tl('Labour and shipping')}</div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
        {labourRows.map(p => {
          const w = p.cardId ? where[p.cardId] : undefined, rr = !w && p.recId ? g.records.find(x => x.id === p.recId) : undefined;
          return <button key={p.id} type="button" className="plain frow" onClick={() => nav.open({ kind: 'part', vid: car.id, form: partForm(p) })} title={tl('Edit cost')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderBottom: '1px solid var(--line)', textAlign: 'left' }}>
            {narrow && <Icon n="wrench" s={16} />}
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: narrow ? 'flex-start' : 'baseline', gap: narrow ? 3 : 12 }}>
              <b style={{ fontWeight: 600 }}>{p.name}</b>
              <span className="mut" style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{COSTNAME[costKind(p)!] + ' · ' + (w ? w.c.title : rr ? rr.title : tl('No task'))}</span>
            </span>
            <span className="mono" style={{ flex: 'none', fontSize: 14 }}>{calc.money(+(p.cost || 0) * (p.qty || 1), true)}</span>
          </button>;
        })}
      </div>
    </>}
  </>;
}
