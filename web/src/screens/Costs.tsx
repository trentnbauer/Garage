import { useState } from 'react';
import { type Calc, ECON_EARLY, fdate, fuelPerDist, fullTanks, TCOL, type Vehicle } from '../lib/model.ts';
import { EconCard } from '../ui/EconCard.tsx';
import type { Nav } from '../App.tsx';
import { tl } from '../lib/i18n.ts';

const SOLD_COLS = 'minmax(0,1fr) 80px 80px 80px 80px';
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const CATS: [string, string[]][] = [['Maintenance', ['Service', 'Inspection']], ['Repairs', ['Repair']], ['Mods', ['Upgrade']], ['Insurance', ['Insurance']], ['Rego', ['Registration']], ['Fuel', ['Fuel']], ['Other', ['Other']]];

/** Costs (moved off Overview): a year at a time or all time, from the history and fuel log. */
export function Costs({ calc, car, nav }: { calc: Calc; car: Vehicle; nav: Nav }) {
  const T = calc.TODAY, u = calc.u, cur = calc.cur;
  const st = calc.stats(car), cost = (r: { cost?: unknown }) => +(r.cost as number || 0);
  // Entries marked "not my cost" only appear in the total at the bottom.
  // A sold part's loss (or the sale, when its cost is already in a service entry) counts on the day it was sold.
  const soldBy = (pre: string) => [...st.sold, ...st.unused].filter(x => x.date.startsWith(pre)).reduce((a, x) => a + x.spend, 0);
  const mine = st.recs.filter(r => !r.notMine), every = st.recs.reduce((a, r) => a + cost(r), 0) + soldBy(''), others = st.recs.filter(r => r.notMine && cost(r) > 0);
  // Only years since the car was bought: older entries are the previous owners' history.
  const from = (car.purchaseDate || '').slice(0, 4);
  const years = [...new Set([...mine, ...st.sold, ...st.unused].map(r => r.date.slice(0, 4)))].filter(y => y && (!from || y >= from)).sort().reverse();
  const [older, setOlder] = useState(false);
  const [year, setYear] = useState<string>(() => years.includes(T.slice(0, 4)) ? T.slice(0, 4) : years[0] || 'all');
  const all = year === 'all' || !years.includes(year);
  const recs = all ? mine : mine.filter(r => r.date.startsWith(year));
  const sold = all ? st.sold : st.sold.filter(x => x.date.startsWith(year));
  const unused = all ? st.unused : st.unused.filter(x => x.date.startsWith(year));
  const spent = recs.reduce((a, r) => a + cost(r), 0) + soldBy(all ? '' : year), fuel = recs.filter(r => r.type === 'Fuel').reduce((a, r) => a + cost(r), 0);

  // Cost of ownership, as Overview had it
  const pp = +(car.purchasePrice || 0), val = car.estValue === '' || car.estValue == null ? null : +car.estValue;
  const recO = st.recs.filter(r => +r.odo > 0).map(r => +r.odo);
  const startO = car.purchaseOdo !== '' && car.purchaseOdo != null && +car.purchaseOdo > 0 ? +car.purchaseOdo : recO.length ? Math.min(...recO) : null;
  const drove = startO != null ? st.odo - startO : 0, perKm = !!car.purchaseOdo && drove > 0;
  const sale = car.sold && car.sold.price != null ? +car.sold.price : null;
  const since = car.purchaseDate || mine.map(r => r.date).sort()[0] || T;
  const yrsOwned = Math.max(1 / 12, (new Date((car.sold?.date || T) + 'T00:00').getTime() - new Date(since + 'T00:00').getTime()) / 31_557_600_000);
  const monthsIn = year === T.slice(0, 4) ? +T.slice(5, 7) : 12;

  const tiles = all ? [
    { k: tl('Spent'), v: calc.money(spent), sub: tl('Since {fdate}', { fdate: fdate(since) }) },
    { k: tl('Per year'), v: calc.money(spent / yrsOwned), sub: tl('Average') },
    { k: tl('Fuel share'), v: spent ? `${Math.round((fuel / spent) * 100)}%` : '—', sub: tl('of spend') },
    { k: tl('Entries'), v: String(recs.length), sub: tl('With a cost or not') },
  ] : [
    { k: `Spent ${year}`, v: calc.money(spent), sub: tl('{length} entries', { length: recs.length }) },
    { k: tl('Per month'), v: calc.money(spent / monthsIn), sub: tl('Average') },
    { k: tl('Fuel share'), v: spent ? `${Math.round((fuel / spent) * 100)}%` : '—', sub: tl('of spend') },
    { k: tl('All time'), v: calc.money(st.total), sub: tl('Since {fdate}', { fdate: fdate(since) }) },
  ];

  const bars = all
    ? [...years].reverse().map(y => ({ key: y, label: y, total: mine.filter(r => r.date.startsWith(y)).reduce((a, r) => a + cost(r), 0) + soldBy(y) }))
    : MON.map((m, i) => { const key = `${year}-${String(i + 1).padStart(2, '0')}`; return { key, label: m, total: recs.filter(r => r.date.startsWith(key)).reduce((a, r) => a + cost(r), 0) + soldBy(key) }; });
  const max = Math.max(1, ...bars.map(b => b.total));
  const kfmt = (n: number) => (!n ? '' : n >= 1000 ? cur + (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : cur + Math.round(n));
  const latest = all ? bars.length - 1 : year === T.slice(0, 4) ? +T.slice(5, 7) - 1 : 11;

  // Running cost by type, never the purchase price. Fuel also shows its cost per distance.
  const fpk = fullTanks(recs) >= ECON_EARLY ? fuelPerDist(recs) : null, perU = (n: number) => (cur === '$' || cur === '€' || cur === '£' ? Math.round(n * 100) + '¢' : calc.money(n, true)) + '/' + u;
  const cat = CATS.map(([k, ts]) => ({ k, c: TCOL[ts[0]], n: recs.filter(r => ts.includes(r.type)).reduce((a, r) => a + cost(r), 0) })).filter(x => x.n > 0 || ['Maintenance', 'Repairs', 'Insurance', 'Rego', 'Fuel'].includes(x.k));
  const cmax = Math.max(1, ...cat.map(x => x.n));
  const biggest = recs.filter(r => cost(r) > 0).sort((a, b) => cost(b) - cost(a)).slice(0, 5);

  const tot = pp + st.total;
  const tcoRows = [
    { k: tl('Purchase price'), v: pp ? calc.money(pp) : '—', fg: 'var(--fg)' },
    { k: tl('Spent since'), v: calc.money(st.total), fg: 'var(--fg)' },
    { k: `Per ${u}`, v: perKm ? calc.money(st.total / drove, true) : tl('Add odometer at purchase'), fg: perKm ? 'var(--fg)' : 'var(--mut)' },
    { k: tl('Estimated value'), v: val != null ? calc.money(val) : tl('Not set'), fg: val != null ? 'var(--fg)' : 'var(--mut)' },
  ];

  const pillB = (y: string, label: string, on: boolean, fn: () => void) => <button key={y} type="button" className="plain" aria-pressed={on} onClick={fn} style={{ flex: 'none', whiteSpace: 'nowrap', height: 30, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: on ? 600 : 500, background: on ? 'var(--fg)' : 'transparent', color: on ? 'var(--bg)' : 'var(--mut)' }}>{label}</button>;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 26 }}>{tl('Costs')}</span>
        <div role="group" aria-label={tl('Period')} style={{ position: 'relative', display: 'flex', gap: 2, padding: 3, borderRadius: 999, border: '1px solid var(--line2)' }}>
          {pillB('all', tl('All time'), all, () => setYear('all'))}
          {years.slice(0, 3).map(y => pillB(y, y, !all && y === year, () => setYear(y)))}
          {years.length > 3 && pillB('older', (!all && years.indexOf(year) > 2 ? year : tl('Older')) + ' ▾', !all && years.indexOf(year) > 2, () => setOlder(!older))}
          {older && <>
            <div className="scrim" onClick={() => setOlder(false)} />
            <div className="menu" role="dialog" aria-label={tl('Earlier years')} style={{ right: 0, top: 42, width: 300, padding: 12 }}>
              <div className="label" style={{ marginBottom: 8 }}>{tl('Earlier years · {x}–{x2}', { x: years[years.length - 1], x2: years[3] })}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                {years.slice(3).map(y => <button key={y} type="button" className="plain mono" aria-pressed={y === year} onClick={() => { setYear(y); setOlder(false); }} style={{ height: 30, borderRadius: 8, fontSize: 12, background: y === year ? 'var(--fg)' : 'var(--card2)', color: y === year ? 'var(--bg)' : 'var(--fg)' }}>{y}</button>)}
              </div>
            </div>
          </>}
        </div>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)' }}>{tl('From Service history and the Fuel log')}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,420px),1fr))', gap: 12, alignItems: 'stretch' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <EconCard calc={calc} car={car} onFuel={() => nav.go({ sec: 'fuel' })} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12, flex: 1 }}>
            {tiles.map(s => (
              <div key={s.k} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <span style={{ fontSize: 12, color: 'var(--mut)' }}>{s.k}</span>
                <div className="mono" style={{ fontWeight: 700, fontSize: 20, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.v}</div>
                <div style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ gap: 14 }}>
          <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Total cost · {x}', { x: all ? 'all time' : year })}</span>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 36, lineHeight: 1 }}>{calc.money(spent)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{all ? tl('Since {fdate}', { fdate: fdate(since) }) : tl('{length} entries', { length: recs.length })}</span>
          </div>
          {cat.map(c => (
            <div key={c.k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
                <span className="mut">{c.k}{c.k === 'Fuel' && fpk != null ? ' · ' + perU(fpk) : ''}</span>
                <span className="mono">{calc.money(c.n)} <span className="mut" style={{ fontSize: 11 }}>{spent ? Math.round((c.n / spent) * 100) : 0}%</span></span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--card2)' }}><div style={{ height: '100%', borderRadius: 4, width: ((c.n / cmax) * 100).toFixed(1) + '%', background: c.c }} /></div>
            </div>
          ))}
        </div>
      </div>

      <div className="ov-grid">
        <div className="card" style={{ gap: 10, minHeight: 280, gridColumn: '1 / -1' }}>
          <div className="card-h"><span className="card-t">{all ? tl('Spend by year') : tl('Spend by month, {year}', { year })}</span><span className="mono mut" style={{ fontSize: 12 }}>{calc.money(spent)}</span></div>
          <div style={{ flex: 1, minHeight: 170, display: 'grid', gridTemplateColumns: `repeat(${bars.length || 1},minmax(0,1fr))`, gap: 6, alignItems: 'end', borderBottom: '1px solid var(--line)' }}>
            {bars.map((m, i) => (
              <div key={m.key} className="bar" title={`${m.label}: ${calc.money(m.total)}`} style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                <span className="mono" style={{ fontSize: 9.5, color: m.total === max ? 'var(--fg)' : 'var(--mut)', whiteSpace: 'nowrap' }}>{kfmt(m.total)}</span>
                <div style={{ width: '100%', maxWidth: 34, height: m.total ? Math.max(3, (m.total / max) * 100) + '%' : 2, borderRadius: '5px 5px 0 0', background: !m.total ? 'var(--line2)' : i === latest ? 'var(--acc)' : '#5a5a5a' }} />
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${bars.length || 1},minmax(0,1fr))`, gap: 6 }}>
            {bars.map((m, i) => <span key={m.key} style={{ fontSize: 10, color: i === latest ? 'var(--fg)' : 'var(--mut)', fontWeight: i === latest ? 600 : 400, textAlign: 'center' }}>{m.label}</span>)}
          </div>
        </div>

        <div className="card s2" style={{ gap: 12 }}>
          <div className="card-h"><span className="card-t">{tl('Cost of ownership')} <span className="mut" style={{ fontSize: 12, fontWeight: 400 }}>{tl('all time')}</span></span><button className="link" onClick={() => nav.go({ sec: 'details' })}>{tl('Edit')}</button></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 26 }}>{calc.money(tot)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sale != null ? tl('Net {money} after selling for {money2}', { money: calc.money(tot - sale), money2: calc.money(sale) }) : val != null ? tl('Net {money} after its estimated value', { money: calc.money(tot - val) }) : tl('Purchase price plus everything spent since')}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
            {tcoRows.map(t => <div key={t.k} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', fontSize: 13 }}><span className="mut">{t.k}</span><span className="mono" style={{ color: t.fg }}>{t.v}</span></div>)}
          </div>
        </div>

        <div className="card s2" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">{tl('Biggest costs{x}', { x: all ? '' : ` · ${year}` })}</span><button className="link" onClick={() => nav.go({ sec: 'history' })}>{tl('History')}</button></div>
          {biggest.map(r => (
            <button key={r.id} type="button" className="plain row" onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id })} title={tl('Open entry')} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', textAlign: 'left' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: TCOL[r.type] || 'var(--mut)' }} />
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div><div style={{ fontSize: 11, color: 'var(--mut)' }}>{tl(r.type)} · {fdate(r.date)}</div></div>
              <span className="mono" style={{ fontSize: 12 }}>{calc.money(r.cost)}</span>
            </button>
          ))}
          {!biggest.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Nothing spent{x}.', { x: all ? '' : tl(' in {year}', { year }) })}</span>}
        </div>
      </div>

      {unused.length > 0 && <div className="card" style={{ gap: 4 }}>
        <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">{tl('Bought, not used{x}', { x: all ? '' : ` · ${year}` })}</span><button className="link" onClick={() => nav.go({ sec: 'parts' })}>{tl('Parts')}</button></div>
        {unused.map(x => <div key={x.p.id} className="row" style={{ display: 'flex', gap: 10, padding: '7px 0', fontSize: 13, alignItems: 'baseline' }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.p.name || tl('Untitled part')}<span className="mut" style={{ fontSize: 11, marginLeft: 8 }}>{fdate(x.date)}</span></span>
          <span className="mono">{calc.money(x.spend, true)}</span>
        </div>)}
        <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: 4 }}>{tl('Included in the costs above. These aren’t in any service history entry.')}</span>
      </div>}

      {sold.length > 0 && <div className="card" style={{ gap: 4 }}>
        <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">{tl('Sold parts{x}', { x: all ? '' : ` · ${year}` })}</span><button className="link" onClick={() => nav.go({ sec: 'parts' })}>{tl('Parts')}</button></div>
        <div className="label" style={{ display: 'grid', gridTemplateColumns: SOLD_COLS, gap: 10, padding: '4px 0' }}><span>{tl('Part')}</span><span style={{ textAlign: 'right' }}>{tl('Paid')}</span><span style={{ textAlign: 'right' }}>{tl('Sold for')}</span><span style={{ textAlign: 'right' }}>{tl('Profit')}</span><span style={{ textAlign: 'right' }}>{tl('Loss')}</span></div>
        {[...sold.map(x => ({ k: x.p.id, name: x.p.name || tl('Untitled part'), sub: fdate(x.date), paid: x.paid, got: x.got, net: x.net })),
          ...(sold.length > 1 ? [{ k: 'tot', name: tl('Total'), sub: '', paid: sold.reduce((a, x) => a + x.paid, 0), got: sold.reduce((a, x) => a + x.got, 0), net: NaN }] : [])].map(r => {
          const pr = r.k === 'tot' ? sold.reduce((a, x) => a + Math.max(0, x.net), 0) : Math.max(0, r.net), ls = r.k === 'tot' ? sold.reduce((a, x) => a + Math.max(0, -x.net), 0) : Math.max(0, -r.net);
          return <div key={r.k} className="row" style={{ display: 'grid', gridTemplateColumns: SOLD_COLS, gap: 10, padding: '7px 0', fontSize: 13, alignItems: 'baseline', fontWeight: r.k === 'tot' ? 600 : 400 }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}{r.sub && <span className="mut" style={{ fontSize: 11, marginLeft: 8 }}>{r.sub}</span>}</span>
            <span className="mono" style={{ textAlign: 'right' }}>{calc.money(r.paid, true)}</span><span className="mono" style={{ textAlign: 'right' }}>{calc.money(r.got, true)}</span>
            <span className="mono" style={{ textAlign: 'right', color: pr ? 'var(--up)' : 'var(--mut)' }}>{pr ? calc.money(pr, true) : '—'}</span><span className="mono" style={{ textAlign: 'right', color: ls ? 'var(--down)' : 'var(--mut)' }}>{ls ? calc.money(ls, true) : '—'}</span>
          </div>;
        })}
        <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: 4 }}>{tl('Losses are added to the costs above, and profits taken off.')}</span>
      </div>}

      <div className="card" style={{ gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}><span className="card-t">{tl('Total recorded')} <span className="mut" style={{ fontSize: 12, fontWeight: 400 }}>{tl('all time')}</span></span><span className="mono" style={{ fontWeight: 700, fontSize: 22 }}>{calc.money(every)}</span></div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('{x} Purchase price isn’t included.', { x: others.length ? tl('Includes {money} from {length} {x} marked not my cost.', { money: calc.money(every - st.total), length: others.length, x: others.length === 1 ? 'entry' : 'entries' }) : tl('Every cost in this car’s history.') })}</span>
      </div>
    </>
  );
}
