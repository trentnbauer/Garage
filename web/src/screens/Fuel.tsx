import { csv, download, drivingName, econSeries, fdate, type Rec } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import { fuelRecord } from '../ui/Dialogs.tsx';
import type { Tab } from './Car.tsx';
import { tl, locale } from '../lib/i18n.ts';

/** Smooth path through points (Catmull-Rom as cubic Béziers). */
function smooth(p: number[][]) {
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export function Fuel({ calc, car, nav, store, narrow }: Tab) {
  const g = calc.g, u = calc.u, vol = u === 'km' ? 'L' : 'gal', eu = u === 'km' ? 'L/100km' : 'mpg';
  const show = (e: number | null) => (e == null ? '—' : (u === 'km' ? 100 / e : e).toFixed(1));
  const fl = g.records.filter(r => r.vid === car.id && r.type === 'Fuel').sort((a, b) => +a.odo - +b.odo || a.date.localeCompare(b.date));
  const eOf: Record<string, number | null> = {};
  const series = econSeries(fl.filter(r => r.gallons));
  series.rows.forEach(x => { eOf[x.r.id] = x.e; });
  const rowsAsc = fl.map((r, i) => ({ r, d: i ? +r.odo - +fl[i - 1].odo : null, e: eOf[r.id] ?? null }));
  const avg = calc.stats(car).econ;
  const spend = fl.reduce((a, r) => a + +(r.cost || 0), 0), gal = fl.reduce((a, r) => a + +(r.gallons || 0), 0);
  const stats = [{ k: `Average ${eu}`, v: show(avg) }, { k: tl('Avg price / {vol}', { vol }), v: gal ? calc.ppu(spend / gal) : '—' }, g.settings.showTotals !== false ? { k: tl('Fuel spend'), v: calc.money(spend) } : { k: tl('Fill-ups'), v: String(fl.length) }];

  const pts = rowsAsc.filter(x => x.e);
  const dv = (e: number) => (u === 'km' ? 100 / e : e);
  let chart: { line: string; dots: { x: string; y: string; tip: string }[] } | null = null;
  if (pts.length >= 2) {
    const vs = pts.map(x => dv(x.e!)), lo = Math.min(...vs) * 0.9, hi = Math.max(...vs) * 1.05;
    const xy = pts.map((x, i) => [i * (600 / (pts.length - 1)), 130 - ((dv(x.e!) - lo) / (hi - lo || 1)) * 115]);
    chart = { line: smooth(xy), dots: xy.map((p, i) => ({ x: (p[0] / 6).toFixed(2) + '%', y: (p[1] / 1.4).toFixed(2) + '%', tip: `${fdate(pts[i].r.date)} · ${show(pts[i].e)} ${eu}` })) };
  }

  const exportCsv = () => {
    const slug = (car.nickname || car.model || 'car').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    download(slug + '-fuel.csv', csv([['Date', `Odometer (${u})`, `Fuel (${vol})`, tl('Cost'), tl('Price per {vol}', { vol }), tl('Partial fill'), eu, tl('Driving'), tl('Notes')],
      ...fl.map(r => [r.date, r.odo, r.gallons || '', r.cost == null ? '' : r.cost, r.gallons ? (+(r.cost || 0) / r.gallons).toFixed(3) : '', r.partial ? 'yes' : '', eOf[r.id] ? show(eOf[r.id]) : '', drivingName(r.driving), [r.title !== 'Fill-up' ? r.title : '', r.notes].filter(Boolean).join(' · ')])]));
  };
  // Delete is in the edit dialog; the row keeps one pencil.
  const rowActions = (r: Rec) => <button type="button" className="plain icon-btn" onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id, edit: true })} title={tl('Edit fill-up')} aria-label={tl('Edit fill-up from {fdate}', { fdate: fdate(r.date) })} style={{ flex: 'none' }}><Icon n="pencil" s={15} /></button>;
  /** Read-only: whether the fill counts as a full tank for economy. Changed in Edit fill-up. */
  const full = (r: Rec) => !r.partial && <span className="pill" style={{ background: 'rgba(63,207,142,.14)', color: 'var(--up)', fontFamily: 'Geist, sans-serif', fontSize: 11, whiteSpace: 'nowrap' }}>{tl('Full')}</span>;
  const grade = (r: Rec) => (r.title !== 'Fill-up' ? r.title.replace(/^Petrol — /, '') : '');
  const cols = '120px 100px 80px 90px 80px minmax(0,1fr) 70px 60px 40px';

  return <>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,150px),1fr))', gap: 12 }}>
      <div className="card" style={{ gridColumn: narrow ? '1 / -1' : 'span 3', gap: 10, minHeight: 230 }}>
        <div className="card-h"><span className="card-t">{tl('Economy per fill-up')}</span><span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{fl.length > 0 && <button className="link" onClick={exportCsv}>{tl('Export CSV')}</button>}<span className="mono mut" style={{ fontSize: 12 }}>{eu}</span></span></div>
        {chart ? <>
          <div style={{ position: 'relative', flex: 1, minHeight: 140 }}>
            <svg viewBox="0 0 600 140" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }} aria-hidden="true">
              <defs><linearGradient id="fuelArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--fuel)', stopOpacity: 0.3 }} /><stop offset="1" style={{ stopColor: 'var(--fuel)', stopOpacity: 0 }} /></linearGradient></defs>
              <path d="M0 35H600M0 70H600M0 105H600" style={{ stroke: 'var(--grid)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />
              <path d={chart.line + ' L600,140 L0,140 Z'} style={{ fill: 'url(#fuelArea)' }} />
              <path d={chart.line} style={{ fill: 'none', stroke: 'var(--fuel)', strokeWidth: 2.5, vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }} />
            </svg>
            {chart.dots.map(d => <div key={d.tip} title={d.tip} style={{ position: 'absolute', left: d.x, top: d.y, width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: '50%', background: 'var(--bg)', border: '2px solid var(--fuel)'}} />)}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--mut)' }}><span>{fdate(pts[0].r.date)}</span><span>{tl('{eu} · {x} is better', { eu, x: u === 'km' ? 'lower' : 'higher' })}</span><span>{fdate(pts[pts.length - 1].r.date)}</span></div>
        </> : <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)', fontSize: 13 }}>{pts.length === 1 ? tl('Log one more full tank to see a trend.') : calc.stats(car).fulls === 1 ? tl('1 of 2 full tanks. Fill the tank once more and Garage can work out your economy.') : tl('Economy needs two full-tank fills. Fill-ups count as a full tank unless you pick Partial.')}</div>}
      </div>
      <div style={{ display: narrow ? 'grid' : 'flex', gridColumn: narrow ? '1 / -1' : undefined, order: narrow ? -1 : undefined, gridTemplateColumns: 'repeat(3,minmax(0,1fr))', flexDirection: 'column', gap: 12 }}>
        <button className="plain fill-big" onClick={() => nav.open({ kind: 'record', vid: car.id, form: fuelRecord(calc, car.id) })} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 16, background: 'var(--fuel)', color: 'var(--fuelfg)', fontWeight: 700, fontSize: 14, gridColumn: '1 / -1' }}><Icon n="plus" s={17} w={2.2} />{tl('Add fill-up')}</button>
        {stats.map(s => <div key={s.k} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', flex: 1 }}><div style={{ fontSize: 12, color: 'var(--mut)' }}>{s.k}</div><div className="mono" style={{ fontWeight: 700, fontSize: narrow ? 18 : 20 }}>{s.v}</div></div>)}
        {fl.some(r => r.driving === 'town' || r.driving === 'highway') && <div style={{ gridColumn: '1 / -1', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('By driving · {eu}', { eu })}</div>
          {(['town', 'combined', 'highway'] as const).map(k => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span>{drivingName(k)}</span><span className="mono" style={{ fontWeight: 700 }}>{show(series.by[k])}</span></div>)}
        </div>}
      </div>
    </div>
    <div className="noscroll" style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, overflowX: 'auto' }}>
      {!narrow && <div className="label" style={{ display: 'grid', gridTemplateColumns: cols, minWidth: 900, gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--line)' }}><span>{tl('Date')}</span><span>{tl('Odometer')}</span><span>{u === 'km' ? tl('Litres') : tl('Gallons')}</span><span>{tl('Cost')}</span><span>{calc.cur}/{vol}</span><span>{tl('Grade and driving')}</span><span>{u === 'km' ? 'L/100' : 'mpg'}</span><span>{tl('Full')}</span><span /></div>}
      {[...rowsAsc].reverse().map(({ r, d, e }) => narrow ? (
        // Phone: date and economy, then the numbers, then the grade and notes.
        <div key={r.id} className="frow" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600 }}><span style={{ whiteSpace: 'nowrap' }}>{fdate(r.date)}{r.gallons ? ` · ${r.gallons} ${vol}` : ''}</span>{full(r)}</span>
            <span className="mut" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[calc.dist(r.odo), grade(r), e ? show(e) + ' ' + eu : '', drivingName(r.driving), r.missed ? tl('Missed fill-up before') : '', r.notes].filter(Boolean).join(' · ')}</span>
          </div>
          <span className="mono" style={{ fontSize: 13, fontWeight: 600, flex: 'none' }}>{calc.money(r.cost, true)}</span>
          {rowActions(r)}
        </div>
      ) : (
        <div key={r.id} className="frow mono" style={{ display: 'grid', gridTemplateColumns: cols, minWidth: 900, gap: 12, padding: '12px 18px', alignItems: 'center', borderBottom: '1px solid var(--line)', fontSize: 12 }}>
          <span style={{ fontFamily: 'Geist, sans-serif', fontSize: 13, color: 'var(--mut)' }}>{fdate(r.date)}</span>
          <span title={d != null ? `+${d.toLocaleString(locale())} ${u}` : undefined}>{Number(r.odo).toLocaleString(locale())}</span><span>{r.gallons || '—'}</span>
          <span>{calc.money(r.cost, true)}</span><span className="mut">{r.gallons ? calc.ppu(+(r.cost || 0) / r.gallons) : '—'}</span>
          <span title={[r.missed ? tl('Missed fill-up before') : '', r.notes].filter(Boolean).join(' · ') || undefined} style={{ fontFamily: 'Geist, sans-serif', fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[grade(r), drivingName(r.driving)].filter(Boolean).join(' · ')}</span>
          <span style={{ color: e && avg ? (e >= avg ? 'var(--up)' : 'var(--down)') : 'var(--fg)', fontWeight: 700 }}>{show(e)}</span>
          <span>{full(r)}</span>
          {rowActions(r)}
        </div>
      ))}
      {!fl.length && <div style={{ padding: '24px 18px', color: 'var(--mut)' }}>{tl('No fill-ups yet.')}</div>}
    </div>
  </>;
}
