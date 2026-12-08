import { useState } from 'react';
import { type Calc, fdate, fuelPerDist, TCOL, type Vehicle } from '../lib/model.ts';
import { EconCard } from '../ui/EconCard.tsx';
import type { Nav } from '../App.tsx';

const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const CATS: [string, string[]][] = [['Maintenance', ['Service', 'Inspection']], ['Repairs', ['Repair']], ['Mods', ['Upgrade']], ['Insurance', ['Insurance']], ['Rego', ['Registration']], ['Fuel', ['Fuel']], ['Other', ['Other']]];

/** Costs (moved off Overview): a year at a time or all time, from the history and fuel log. */
export function Costs({ calc, car, nav }: { calc: Calc; car: Vehicle; nav: Nav }) {
  const T = calc.TODAY, u = calc.u, cur = calc.cur;
  const st = calc.stats(car), cost = (r: { cost?: unknown }) => +(r.cost as number || 0);
  // Entries marked "not my cost" only appear in the total at the bottom.
  const mine = st.recs.filter(r => !r.notMine), every = st.recs.reduce((a, r) => a + cost(r), 0), others = st.recs.filter(r => r.notMine && cost(r) > 0);
  // Only years since the car was bought: older entries are the previous owners' history.
  const from = (car.purchaseDate || '').slice(0, 4);
  const years = [...new Set(mine.map(r => r.date.slice(0, 4)))].filter(y => y && (!from || y >= from)).sort().reverse();
  const [older, setOlder] = useState(false);
  const [year, setYear] = useState<string>(() => years.includes(T.slice(0, 4)) ? T.slice(0, 4) : years[0] || 'all');
  const all = year === 'all' || !years.includes(year);
  const recs = all ? mine : mine.filter(r => r.date.startsWith(year));
  const spent = recs.reduce((a, r) => a + cost(r), 0), fuel = recs.filter(r => r.type === 'Fuel').reduce((a, r) => a + cost(r), 0);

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
    { k: 'Spent', v: calc.money(spent), sub: `Since ${fdate(since)}` },
    { k: 'Per year', v: calc.money(spent / yrsOwned), sub: 'Average' },
    { k: 'Fuel share', v: spent ? `${Math.round((fuel / spent) * 100)}%` : '—', sub: 'of spend' },
    { k: 'Entries', v: String(recs.length), sub: 'With a cost or not' },
  ] : [
    { k: `Spent ${year}`, v: calc.money(spent), sub: `${recs.length} entries` },
    { k: 'Per month', v: calc.money(spent / monthsIn), sub: 'Average' },
    { k: 'Fuel share', v: spent ? `${Math.round((fuel / spent) * 100)}%` : '—', sub: 'of spend' },
    { k: 'All time', v: calc.money(st.total), sub: `Since ${fdate(since)}` },
  ];

  const bars = all
    ? [...years].reverse().map(y => ({ key: y, label: y, total: mine.filter(r => r.date.startsWith(y)).reduce((a, r) => a + cost(r), 0) }))
    : MON.map((m, i) => { const key = `${year}-${String(i + 1).padStart(2, '0')}`; return { key, label: m, total: recs.filter(r => r.date.startsWith(key)).reduce((a, r) => a + cost(r), 0) }; });
  const max = Math.max(1, ...bars.map(b => b.total));
  const kfmt = (n: number) => (!n ? '' : n >= 1000 ? cur + (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : cur + Math.round(n));
  const latest = all ? bars.length - 1 : year === T.slice(0, 4) ? +T.slice(5, 7) - 1 : 11;

  // Running cost by type, never the purchase price. Fuel also shows its cost per distance.
  const fpk = fuelPerDist(recs), perU = (n: number) => (cur === '$' || cur === '€' || cur === '£' ? Math.round(n * 100) + '¢' : calc.money(n, true)) + '/' + u;
  const cat = CATS.map(([k, ts]) => ({ k, c: TCOL[ts[0]], n: recs.filter(r => ts.includes(r.type)).reduce((a, r) => a + cost(r), 0) })).filter(x => x.n > 0 || ['Maintenance', 'Repairs', 'Insurance', 'Rego', 'Fuel'].includes(x.k));
  const cmax = Math.max(1, ...cat.map(x => x.n));
  const biggest = recs.filter(r => cost(r) > 0).sort((a, b) => cost(b) - cost(a)).slice(0, 5);

  const tot = pp + st.total;
  const tcoRows = [
    { k: 'Purchase price', v: pp ? calc.money(pp) : '—', fg: 'var(--fg)' },
    { k: 'Spent since', v: calc.money(st.total), fg: 'var(--fg)' },
    { k: `Per ${u}`, v: perKm ? calc.money(st.total / drove, true) : 'Add odometer at purchase', fg: perKm ? 'var(--fg)' : 'var(--mut)' },
    { k: 'Estimated value', v: val != null ? calc.money(val) : 'Not set', fg: val != null ? 'var(--fg)' : 'var(--mut)' },
  ];

  const pillB = (y: string, label: string, on: boolean, fn: () => void) => <button key={y} type="button" className="plain" aria-pressed={on} onClick={fn} style={{ flex: 'none', whiteSpace: 'nowrap', height: 30, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: on ? 600 : 500, background: on ? 'var(--fg)' : 'transparent', color: on ? 'var(--bg)' : 'var(--mut)' }}>{label}</button>;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 26 }}>Costs</span>
        <div role="group" aria-label="Period" style={{ position: 'relative', display: 'flex', gap: 2, padding: 3, borderRadius: 999, border: '1px solid var(--line2)' }}>
          {pillB('all', 'All time', all, () => setYear('all'))}
          {years.slice(0, 3).map(y => pillB(y, y, !all && y === year, () => setYear(y)))}
          {years.length > 3 && pillB('older', (!all && years.indexOf(year) > 2 ? year : 'Older') + ' ▾', !all && years.indexOf(year) > 2, () => setOlder(!older))}
          {older && <>
            <div className="scrim" onClick={() => setOlder(false)} />
            <div className="menu" role="dialog" aria-label="Earlier years" style={{ right: 0, top: 42, width: 300, padding: 12 }}>
              <div className="label" style={{ marginBottom: 8 }}>Earlier years · {years[years.length - 1]}–{years[3]}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                {years.slice(3).map(y => <button key={y} type="button" className="plain mono" aria-pressed={y === year} onClick={() => { setYear(y); setOlder(false); }} style={{ height: 30, borderRadius: 8, fontSize: 12, background: y === year ? 'var(--fg)' : 'var(--card2)', color: y === year ? 'var(--bg)' : 'var(--fg)' }}>{y}</button>)}
              </div>
            </div>
          </>}
        </div>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)' }}>From Service history and the Fuel log</span>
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
          <span style={{ fontSize: 13, color: 'var(--mut)' }}>Total cost · {all ? 'all time' : year}</span>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 36, lineHeight: 1 }}>{calc.money(spent)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{all ? 'Since ' + fdate(since) : recs.length + ' entries'}</span>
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
          <div className="card-h"><span className="card-t">{all ? 'Spend by year' : `Spend by month, ${year}`}</span><span className="mono mut" style={{ fontSize: 12 }}>{calc.money(spent)}</span></div>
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
          <div className="card-h"><span className="card-t">Cost of ownership <span className="mut" style={{ fontSize: 12, fontWeight: 400 }}>all time</span></span><button className="link" onClick={() => nav.go({ sec: 'details' })}>Edit</button></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 26 }}>{calc.money(tot)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sale != null ? `Net ${calc.money(tot - sale)} after selling for ${calc.money(sale)}` : val != null ? `Net ${calc.money(tot - val)} after its estimated value` : 'Purchase price plus everything spent since'}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
            {tcoRows.map(t => <div key={t.k} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', fontSize: 13 }}><span className="mut">{t.k}</span><span className="mono" style={{ color: t.fg }}>{t.v}</span></div>)}
          </div>
        </div>

        <div className="card s2" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">Biggest costs{all ? '' : ` · ${year}`}</span><button className="link" onClick={() => nav.go({ sec: 'history' })}>History</button></div>
          {biggest.map(r => (
            <button key={r.id} type="button" className="plain row" onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id })} title="Open entry" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', textAlign: 'left' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: TCOL[r.type] || 'var(--mut)' }} />
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div><div style={{ fontSize: 11, color: 'var(--mut)' }}>{r.type} · {fdate(r.date)}</div></div>
              <span className="mono" style={{ fontSize: 12 }}>{calc.money(r.cost)}</span>
            </button>
          ))}
          {!biggest.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing spent{all ? '' : ` in ${year}`}.</span>}
        </div>
      </div>

      <div className="card" style={{ gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}><span className="card-t">Total recorded <span className="mut" style={{ fontSize: 12, fontWeight: 400 }}>all time</span></span><span className="mono" style={{ fontWeight: 700, fontSize: 22 }}>{calc.money(every)}</span></div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{others.length ? `Includes ${calc.money(every - st.total)} from ${others.length} ${others.length === 1 ? 'entry' : 'entries'} marked not my cost.` : 'Every cost in this car’s history.'} Purchase price isn’t included.</span>
      </div>
    </>
  );
}
