import { useState } from 'react';
import { BookImport } from '../ui/BookImport.tsx';
import { FileImport } from '../ui/FileImport.tsx';
import { ScheduleImport } from '../ui/ScheduleImport.tsx';
import { counted, costKind, COSTNAME, people, recMatch, person, csv, download, econSeries, fdate, fmtQty, recRems, RTYPES, TCOL, tint } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import type { Tab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

const typeLabel = (t: string) => (t === 'Upgrade' ? tl('Update / Modification') : t);

export function History({ calc, car, nav, store, me, narrow }: Tab) {
  // Opened straight away when the new-car steps asked for an import.
  const [open, setOpen0] = useState<'' | 'book' | 'schedule' | 'file'>(nav.ui.importOpen || '');
  const setOpen = (v: '' | 'book' | 'schedule' | 'file') => { setOpen0(v); if (!v && nav.ui.importOpen) nav.go({ importOpen: undefined }); };
  const g = calc.g, u = calc.u, vol = u === 'km' ? 'L' : 'gal', eu = u === 'km' ? 'L/100km' : 'mpg';
  const [filter, setFilter] = useState('All'), [year, setYear] = useState(''), [q, setQ] = useState('');
  const recs = g.records.filter(r => r.vid === car.id);
  const econ: Record<string, string> = {};
  econSeries(recs.filter(r => r.type === 'Fuel' && r.gallons).sort((a, b) => +a.odo - +b.odo)).rows.forEach(x => { if (x.e) econ[x.r.id] = (u === 'km' ? 100 / x.e : x.e).toFixed(1); });
  // Year filter is "last N years" (counting this year), offered only where it narrows the list.
  const thisY = +calc.TODAY.slice(0, 4), oldest = Math.min(thisY, ...recs.map(r => +r.date.slice(0, 4) || thisY));
  const yRecs = recs.filter(r => !year || +r.date.slice(0, 4) > thisY - +year);
  const ql = q.trim().toLowerCase();
  // Same type, date and odometer: probably logged twice (often an import plus a hand entry).
  const seen = new Map<string, number>(); recs.forEach(r => { const k = [r.type, r.date, r.odo, r.title.trim().toLowerCase()].join('|'); seen.set(k, (seen.get(k) || 0) + 1); });
  const dup = (r: (typeof recs)[0]) => r.type !== 'Fuel' && (seen.get([r.type, r.date, r.odo, r.title.trim().toLowerCase()].join('|')) || 0) > 1;
  const dupTag = <span title={tl('Another entry has the same type, date and odometer. Delete one if it was logged twice.')} style={{ flex: 'none', fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 999, background: 'rgba(232,176,75,.14)', color: 'var(--warn)', whiteSpace: 'nowrap' }}>{tl('Possible duplicate')}</span>;
  const hits = new Map(yRecs.map(r => [r.id, recMatch(g, r, ql)])); // parts that matched the search, shown under the entry
  const rows = yRecs.filter(r => (filter === 'All' || r.type === filter) && hits.get(r.id)).sort((a, b) => b.date.localeCompare(a.date) || +b.odo - +a.odo);
  const spans = [1, 2, 5, 10, 20].filter(n => n <= thisY - oldest);
  const types = RTYPES.map(t => [t, yRecs.filter(r => r.type === t).length] as const).filter(([t, n]) => n || t === filter).sort((a, b) => b[1] - a[1]);
  const multi = people(g).length > 1;
  const partHit = (id: string) => { const ps = hits.get(id) || []; return ps.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
    {ps.map(p => <span key={p.id} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 12, minWidth: 0 }}><Icon n="box" s={12} style={{ flex: 'none', alignSelf: 'center', color: 'var(--mut)' }} /><span style={{ overflowWrap: 'anywhere' }}>{p.name}</span>{p.partNo && <span className="mono" style={{ color: 'var(--mut)', overflowWrap: 'anywhere' }}>{p.partNo}</span>}</span>)}
  </div>; };
  const by = (id?: string | null) => person(g, id)?.name || 'Someone';

  const exportCsv = () => {
    const rs = recs.filter(r => r.type !== 'Fuel').sort((a, b) => a.date.localeCompare(b.date));
    const slug = (car.nickname || car.model || 'car').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    download(slug + '-history.csv', csv([['Date', tl('Type'), tl('Title'), `Odometer (${u})`, tl('Cost'), tl('Done by'), tl('Notes'), tl('Parts')],
      ...rs.map(r => [r.date, typeLabel(r.type), r.title, r.odo || '', r.cost == null ? '' : r.cost, r.where === 'shop' ? tl('Workshop') : 'DIY', r.notes || '', g.parts.filter(p => p.recId === r.id).map(p => p.name + (costKind(p) ? ' (' + COSTNAME[costKind(p)!].toLowerCase() + ')' : fmtQty(p) ? ' ' + fmtQty(p) : '')).join('; ')])]));
  };
  const cols = '110px 130px minmax(0,1fr) 130px 100px';

  return <>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <div role="tablist" className="noscroll drag-x" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, flexWrap: narrow ? 'nowrap' : 'wrap', overflowX: 'auto', maxWidth: '100%' }}>
        {[['All', yRecs.length] as const, ...types].map(([t, n]) => (
          <button key={t} role="tab" aria-selected={filter === t} className="plain" onClick={() => setFilter(t)} style={{ flex: 'none', padding: '6px 12px', borderRadius: 9, fontSize: 13, background: filter === t ? 'var(--card2)' : 'transparent', color: filter === t ? 'var(--fg)' : 'var(--mut)' }}>
            {tl(t)} <span className="mono" style={{ fontSize: 11, opacity: 0.6 }}>{n}</span>
          </button>
        ))}
      </div>
      {spans.length > 0 && <select value={year} onChange={e => setYear(e.target.value)} title={tl('Filter by date')} aria-label={tl('Date range')} className="mono" style={{ height: 36, minWidth: 0, borderRadius: 999, border: '1px solid var(--line2)', background: 'var(--card)', color: 'var(--fg)', padding: '0 12px', fontSize: 13 }}>
        <option value="">{tl('All time')}</option>
        {spans.map(n => <option key={n} value={n}>{n === 1 ? tl('This year ({thisY})', { thisY }) : tl('Last {n} years', { n })} · {recs.filter(r => +r.date.slice(0, 4) > thisY - n).length}</option>)}
      </select>}
      <button className="btn" onClick={exportCsv} title={tl('Download service history as CSV')} style={{ height: 40 }}>{tl('Export CSV')}</button>
      <span style={{ position: 'relative', width: narrow ? '100%' : 240, order: narrow ? 1 : undefined }}>
        <input placeholder={tl('Search history')} aria-label={tl('Search history')} value={q} onChange={e => setQ(e.target.value)} style={{ boxSizing: 'border-box', height: 40, width: '100%', borderRadius: 12, border: '1px solid var(--line2)', background: 'var(--card)', color: 'var(--fg)', padding: '0 34px 0 14px', fontSize: 14 }} />
        {q && <button type="button" className="plain to-fg" aria-label={tl('Clear search')} title={tl('Clear search')} onClick={() => setQ('')} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', display: 'flex', padding: 2, color: 'var(--mut)' }}><Icon n="x" s={14} /></button>}
      </span>
      {g.settings.showTotals !== false && <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--mut)' }}>{tl('Total')} <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{calc.money(rows.reduce((a, r) => a + counted(r), 0), true)}</b></span>}
    </div>
    {!recs.some(r => r.type !== 'Fuel') && <div style={{ background: 'var(--card)', border: '1px dashed var(--line2)', borderRadius: 20, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="card-t">{tl('No service history yet')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Got the car\'s service book? Photograph the stamped pages and AI adds the entries, after you check them. Moving from another app? Import its CSV export. Import the maker\'s service schedule to set up its reminders.')}</div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn-p" onClick={() => setOpen('book')}><Icon n="camera" s={15} />{tl('Import from service book')}</button>
        <button className="btn" onClick={() => setOpen('file')}><Icon n="file" s={15} />{tl('Import from a file')}</button>
        <button className="btn" onClick={() => setOpen('schedule')}><Icon n="file" s={15} />{tl('Import service schedule')}</button>
      </div>
    </div>}
    {open === 'book' && <BookImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setOpen('')} />}
    {open === 'file' && <FileImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setOpen('')} />}
    {open === 'schedule' && <ScheduleImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setOpen('')} />}
    <div className="noscroll" style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, overflowX: 'auto' }}>
      {!narrow && <div className="label" style={{ display: 'grid', gridTemplateColumns: cols, minWidth: 660, gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--line)' }}><span>{tl('Date')}</span><span>{tl('Type')}</span><span>{tl('Description')}</span><span>{tl('Odometer')}</span><span style={{ textAlign: 'right' }}>{tl('Cost')}</span><span />{/* wraps to a second row, as in the design */}</div>}
      {rows.map(r => {
        const extra = [r.type === 'Fuel' && r.gallons ? `${r.gallons} ${vol}` + (econ[r.id] ? ` · ${econ[r.id]} ${eu}` : '') : '', r.where === 'shop' ? tl('Workshop') : '', r.checks ? `${r.checks.filter(x => x.done).length}/${r.checks.length} checks` : '', (rem => (rem ? tl('Ticked off ') + rem : ''))(recRems(r).map(id => g.reminders.find(x => x.id === id)?.title).filter(Boolean).join(', ')), r.notes, multi && r.by ? 'by ' + (r.by === me.id ? tl('You') : by(r.by)) : ''].filter(Boolean).join(' · ');
        const open = () => nav.open({ kind: 'entry', vid: car.id, id: r.id });
        if (narrow) return (
          <div key={r.id} className="trow" role="button" tabIndex={0} onClick={open} onKeyDown={e => e.key === 'Enter' && open()} title={tl('Open entry')} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '14px 16px', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--mut)' }}>{fdate(r.date)}</span>
              <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: tint(TCOL[r.type], '22'), color: TCOL[r.type] }}>{tl(r.type)}</span>
              {dup(r) && dupTag}
              <span className="mono" title={r.notMine ? tl('Not in your totals') : undefined} style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 600, color: r.notMine ? 'var(--mut)' : undefined }}>{calc.money(r.cost, true)}{r.notMine && tl(' · not mine')}</span>
            </div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>{r.title}{!!r.files?.length && <span title={tl('Attachments')} className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 400, color: 'var(--mut)' }}><Icon n="clip" s={12} />{r.files.length}</span>}</div>
            {extra && <div style={{ fontSize: 12, color: 'var(--mut)' }}>{extra}</div>}
            {partHit(r.id)}
            {+r.odo > 0 && <span className="mono" style={{ fontSize: 11, color: 'var(--mut)', marginTop: 4 }}>{calc.dist(r.odo)}</span>}
          </div>
        );
        return (
          <div key={r.id} className="trow" role="button" tabIndex={0} onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id })} onKeyDown={e => e.key === 'Enter' && nav.open({ kind: 'entry', vid: car.id, id: r.id })} title={tl('Open entry')} style={{ display: 'grid', gridTemplateColumns: cols, minWidth: 660, gap: 12, padding: '12px 18px', alignItems: 'center', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>{fdate(r.date)}</span>
            <span><span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: tint(TCOL[r.type], '22'), color: TCOL[r.type] }}>{tl(r.type)}</span></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>{r.title}{!!r.files?.length && <span title={tl('Attachments')} className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 400, color: 'var(--mut)' }}><Icon n="clip" s={12} />{r.files.length}</span>}{dup(r) && dupTag}</div>
              <div style={{ fontSize: 12, color: 'var(--mut)' }}>{extra}</div>
              {partHit(r.id)}
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--mut)' }}>{+r.odo > 0 ? calc.dist(r.odo) : '—'}</span>
            <span className="mono" title={r.notMine ? tl('Not in your totals') : undefined} style={{ fontSize: 13, textAlign: 'right', color: r.notMine ? 'var(--mut)' : undefined, textDecoration: r.notMine ? 'line-through' : undefined }}>{calc.money(r.cost, true)}</span>
          </div>
        );
      })}
      {!rows.length && <div style={{ padding: '24px 18px', color: 'var(--mut)' }}>{tl('No entries match.')}</div>}
    </div>
  </>;
}
