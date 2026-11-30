import type { CSSProperties } from 'react';
import type { Nav } from '../App.tsx';
import { cardForm, remEditForm } from '../lib/actions.ts';
import { odoForm } from '../ui/Dialogs.tsx';
import { Icon } from '../ui/icons.tsx';
import { type Calc, COLS, ownedFor, days, econSeries, fdate, RTYPES, TCOL, type Vehicle } from '../lib/model.ts';

const sDate = (d: string) => fdate(d).replace(/,? \d{4}$/, '');

export function Overview({ calc, car, nav }: { calc: Calc; car: Vehicle; nav: Nav }) {
  const g = calc.g, T = calc.TODAY, u = calc.u, cur = calc.cur, showTotals = g.settings.showTotals !== false;
  const st = calc.stats(car), rems = calc.activeRems(car, st.odo);
  const board = g.boards[car.id] || { backlog: [], parts: [], progress: [], done: [] };

  // Stat tiles
  const last = st.recs.filter(r => r.type === 'Service').sort((a, b) => b.date.localeCompare(a.date))[0];
  const nx = rems[0];
  const yr = st.recs.filter(r => r.date.startsWith(T.slice(0, 4)));
  const old = st.recs.filter(r => days(r.date, T) > 30).map(r => +r.odo);
  const moved = old.length ? st.odo - Math.max(...old) : 0;
  const toGet = g.parts.filter(p => p.vid === car.id && (p.status === 'Needed' || p.status === 'Ordered')).length;
  const stats = [
    { k: 'Last service', v: last ? sDate(last.date) : '—', sub: last ? `${last.title} · ${(st.odo - +last.odo).toLocaleString()} ${u} ago` : 'No service logged', tag: last ? `${days(last.date, T)}d` : '', tagFg: 'var(--mut)' },
    { k: 'Next due', txt: true, go: nx ? () => nav.open({ kind: 'reminder', vid: car.id, form: remEditForm(nx.r) }) : undefined, v: nx ? nx.r.title : 'All clear', sub: nx ? nx.i.short : 'No reminders', tag: nx ? nx.i.status.toUpperCase() : '', tagFg: nx ? nx.i.color : 'var(--up)' },
    // The reading itself is in the header; this tile shows recent driving.
    { k: 'Driven, 30 days', v: moved > 0 ? `${moved.toLocaleString()} ${u}` : '—', sub: `≈ ${Math.round(calc.kmPerDay(car.id) * 7).toLocaleString()} ${u} a week`, tag: '', tagFg: 'var(--up)', act: true },
    showTotals
      ? { k: `Spent ${T.slice(0, 4)}`, v: calc.money(yr.reduce((a, r) => a + +(r.cost || 0), 0)), sub: `${yr.length} entries · ${calc.money(st.total)} all time`, tag: '', tagFg: 'var(--mut)' }
      : { k: 'Build board', v: `${st.open} open`, sub: `${st.doneN} done · ${toGet} parts to get`, tag: '', tagFg: 'var(--mut)' },
  ];

  // Spend over the last 12 months
  const end = new Date(T + 'T00:00');
  const months = Array.from({ length: 12 }, (_, j) => {
    const d = new Date(end.getFullYear(), end.getMonth() - 11 + j, 1), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { key, label: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()], total: st.recs.filter(r => r.date.startsWith(key)).reduce((a, r) => a + +(r.cost || 0), 0) };
  });
  const max = Math.max(1, ...months.map(m => m.total));
  const kfmt = (n: number) => (!n ? '' : n >= 1000 ? cur + (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : cur + Math.round(n));

  // Cost of ownership
  const pp = +(car.purchasePrice || 0), tot = pp + st.total, val = car.estValue === '' || car.estValue == null ? null : +car.estValue;
  const recO = st.recs.filter(r => +r.odo > 0).map(r => +r.odo);
  const startO = car.purchaseOdo !== '' && car.purchaseOdo != null && +car.purchaseOdo > 0 ? +car.purchaseOdo : recO.length ? Math.min(...recO) : null;
  const drove = startO != null ? st.odo - startO : 0, perKm = !!car.purchaseOdo && drove > 0;
  const sale = car.sold && car.sold.price != null ? +car.sold.price : null;
  const tcoRows = [
    { k: 'Purchase price', v: pp ? calc.money(pp) : '—', fg: 'var(--fg)' },
    { k: 'Spent since', v: calc.money(st.total), fg: 'var(--fg)' },
    { k: `Per ${u}`, v: perKm ? calc.money(st.total / drove, true) : 'Add odometer at purchase', fg: perKm ? 'var(--fg)' : 'var(--mut)' },
    { k: 'Estimated value', v: val != null ? calc.money(val) : 'Not set', fg: val != null ? 'var(--fg)' : 'var(--mut)' },
  ];
  // Fuel economy per fill-up (distance per volume, so higher is better in both units), as on the Fuel screen.
  const fuelN = st.recs.filter(r => r.type === 'Fuel').length;
  const econ = econSeries(st.recs.filter(r => r.type === 'Fuel' && r.gallons).sort((a, b) => +a.odo - +b.odo || a.date.localeCompare(b.date))).rows.map(x => x.e).filter((e): e is number => !!e);
  const eu = u === 'km' ? 'L/100km' : 'mpg', econTxt = (e: number) => (u === 'km' ? 100 / e : e).toFixed(1);
  const fuelRows = econ.length ? [
    { k: `Best ${eu}`, v: econTxt(Math.max(...econ)), fg: 'var(--up)' },
    { k: `Worst ${eu}`, v: econTxt(Math.min(...econ)), fg: 'var(--down)' },
    { k: 'Fill-ups', v: String(fuelN), fg: 'var(--fg)' },
  ] : [];

  // Build progress
  const total = st.open + st.doneN, pct = total ? st.doneN / total : 0;
  // Where the money goes
  const cat = RTYPES.map(t => ({ k: t, n: st.recs.filter(r => r.type === t).reduce((a, r) => a + +(r.cost || 0), 0) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  const cmax = Math.max(1, ...cat.map(x => x.n));
  const upcoming = calc.dueFor([car], true).slice(0, 8);
  const recent = [...st.recs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const owned = car.purchaseDate ? ownedFor(car.purchaseDate, car.sold?.date || T) : '';
  const toDetails = () => nav.go({ sec: 'details' });
  const fr = car.photoFrame || { x: 50, y: 50, zoom: 1 };

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ flex: '2 1 320px', height: 220, borderRadius: 20, overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--line)', position: 'relative' }}>
          {car.photo
            ? <button type="button" className="plain" onClick={() => nav.view(car.photo!)} aria-label="View car photo" style={{ width: '100%', height: '100%', cursor: 'zoom-in', overflow: 'hidden', display: 'block' }}>
                <div role="img" aria-label="Car photo" style={{ width: '100%', height: '100%', backgroundImage: `url("${car.photo}")`, backgroundSize: 'cover', backgroundPosition: `${fr.x}% ${fr.y}%`, transform: `scale(${fr.zoom})`, transformOrigin: `${fr.x}% ${fr.y}%` }} />
              </button>
            : <button type="button" className="plain to-fg" onClick={toDetails} style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--mut)', fontSize: 13 }}><Icon n="camera" s={22} />Add a photo in Car details</button>}
        </div>
        <div style={{ flex: '1 1 200px', minHeight: 120, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>Owned for</span>
          {owned ? <>
            <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 34, lineHeight: 1.1 }}>{owned}</span>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>Since {fdate(car.purchaseDate!)}{car.sold ? ` · sold ${fdate(car.sold.date)}` : ''}</span>
          </> : <button type="button" className="link" onClick={toDetails} style={{ fontSize: 14, alignSelf: 'flex-start' }}>Add the purchase date in Car details</button>}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,150px),1fr))', gap: 12 }}>
        {stats.map(s => (
          <div key={s.k} {...('go' in s && s.go ? { role: 'button', tabIndex: 0, title: 'Open reminder', onClick: s.go, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') s.go!(); } } : {})} className={'go' in s && s.go ? 'hov' : undefined} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, cursor: 'go' in s && s.go ? 'pointer' : undefined }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>{s.k}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="mono" style={{ fontSize: 11, color: s.tagFg }}>{s.tag}</span>
                {s.act && <button className="plain" onClick={() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id) })} title="Add distance driven" style={{ height: 22, padding: '0 8px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                  <svg className="i" viewBox="0 0 24 24" width={11} height={11} style={{ strokeWidth: 2.6 }} aria-hidden="true"><path d="M5 12h14" /><path d="M12 5v14" /></svg>{u}
                </button>}
              </span>
            </div>
            <div className={'txt' in s ? undefined : 'mono'} title={String(s.v)} style={{ fontWeight: 700, fontSize: 20, letterSpacing: '-.01em', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as CSSProperties}>{s.v}</div>
            <div style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</div>
          </div>
        ))}
      </div>

      <div className="ov-grid">
        {fuelN > 0 && <div className="card" style={{ gap: 12 }}>
          <div className="card-h"><span className="card-t">Fuel economy</span><button className="link" onClick={() => nav.go({ sec: 'fuel' })}>Fuel</button></div>
          {econ.length && st.econ ? <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="mono" style={{ fontWeight: 700, fontSize: 26 }}>{econTxt(st.econ)} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--mut)' }}>{eu}</span></span>
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>Average over {econ.length} full tank{econ.length > 1 ? 's' : ''}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
              {fuelRows.map(t => <div key={t.k} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', fontSize: 13 }}><span className="mut">{t.k}</span><span className="mono" style={{ color: t.fg }}>{t.v}</span></div>)}
            </div>
          </> : <span style={{ fontSize: 13, color: 'var(--mut)' }}>Log two full fill-ups to see economy.</span>}
        </div>}
        <div className="card s2" style={{ gap: 10, minHeight: 280 }}>
          <div className="card-h"><span className="card-t">Spend, 12 months</span>{showTotals && <span className="mono mut" style={{ fontSize: 12 }}>{calc.money(months.reduce((a, m) => a + m.total, 0))}</span>}</div>
          <div style={{ flex: 1, minHeight: 170, display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 6, alignItems: 'end', borderBottom: '1px solid var(--line)' }}>
            {months.map((m, i) => (
              <div key={m.key} className="bar" title={`${m.label}: ${calc.money(m.total)}`} style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                <span className="mono" style={{ fontSize: 9.5, color: m.total === max ? 'var(--fg)' : 'var(--mut)', whiteSpace: 'nowrap' }}>{kfmt(m.total)}</span>
                <div style={{ width: '100%', maxWidth: 34, height: m.total ? Math.max(3, (m.total / max) * 100) + '%' : 2, borderRadius: '5px 5px 0 0', background: !m.total ? 'var(--line2)' : i === 11 ? 'var(--acc)' : '#5a5a5a' }} />
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 6 }}>
            {months.map((m, i) => <span key={m.key} style={{ fontSize: 10, color: i === 11 ? 'var(--fg)' : 'var(--mut)', textAlign: 'center' }}>{m.label}</span>)}
          </div>
        </div>

        <div className="card" style={{ gap: 12 }}>
          <div className="card-h"><span className="card-t">Cost of ownership</span><button className="link" onClick={() => nav.go({ sec: 'details' })}>Edit</button></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 26 }}>{calc.money(tot)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sale != null ? `Net ${calc.money(tot - sale)} after selling for ${calc.money(sale)}` : val != null ? `Net ${calc.money(tot - val)} after its estimated value` : 'Purchase price plus everything spent since'}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
            {tcoRows.map(t => <div key={t.k} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', fontSize: 13 }}><span className="mut">{t.k}</span><span className="mono" style={{ color: t.fg }}>{t.v}</span></div>)}
          </div>
        </div>

        <div className="card r2" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">Due</span><button className="link" onClick={() => nav.go({ sec: 'reminders' })}>All</button></div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {upcoming.map(x => {
              const r = x.kind === 'rem' ? { key: x.r.id, title: x.r.title, short: x.i.short, color: x.i.color, go: () => nav.open({ kind: 'reminder', vid: car.id, form: remEditForm(x.r) }) }
                : { key: x.c.id, title: x.c.title, short: 'Task · ' + x.short, color: x.color, go: () => nav.open({ kind: 'card', vid: car.id, form: cardForm(x.c, x.k, board[x.k].findIndex(c => c.id === x.c.id)) }) };
              return (
                <button key={r.key} className="plain row" onClick={r.go} title="Edit reminder" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: r.color }} />
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 500 }}>{r.title}</div><div style={{ fontSize: 11, color: 'var(--mut)' }}>{r.short}</div></div>
                </button>
              );
            })}
          </div>
          {!upcoming.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing scheduled.</span>}
        </div>

        <div className="card" style={{ gap: 14 }}>
          <div className="card-h"><span className="card-t">Build progress</span><button className="link" onClick={() => nav.go({ sec: 'board' })}>Board</button></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 8 }}>
            <div style={{ position: 'relative', width: 116, height: 116, flex: 'none' }}>
              <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
                <circle cx="50" cy="50" r="42" style={{ fill: 'none', stroke: '#262626', strokeWidth: 10 }} />
                <circle cx="50" cy="50" r="42" style={{ fill: 'none', stroke: '#e0e0e0', strokeWidth: 10, strokeLinecap: 'round', strokeDasharray: `${(pct * 263.9).toFixed(1)} 300` }} />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span className="mono" style={{ fontWeight: 700, fontSize: 22 }}>{Math.round(pct * 100)}%</span>
                <span style={{ fontSize: 11, color: 'var(--mut)' }}>{st.doneN} of {total}</span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {COLS.map(([k, label, color]) => (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, flex: 'none', background: color }} />
                  <span className="mut" style={{ flex: 1, minWidth: 0 }}>{label}</span>
                  <span className="mono">{board[k].length}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card" style={{ gap: 14 }}>
          <span className="card-t">Where it goes</span>
          {cat.map(c => (
            <div key={c.k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12 }}><span className="mut">{c.k}</span><span className="mono">{calc.money(c.n)}</span></div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--card2)' }}><div style={{ height: '100%', borderRadius: 4, width: ((c.n / cmax) * 100).toFixed(1) + '%', background: TCOL[c.k] }} /></div>
            </div>
          ))}
        </div>

        <div className="card" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">Recent</span><button className="link" onClick={() => nav.go({ sec: 'history' })}>History</button></div>
          {recent.map(r => (
            <button key={r.id} type="button" className="plain row" onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id })} title="Open entry" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', textAlign: 'left' }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div><div style={{ fontSize: 11, color: 'var(--mut)' }}>{r.type} · {fdate(r.date)}</div></div>
              <span className="mono" style={{ fontSize: 12 }}>{calc.money(r.cost)}</span>
            </button>
          ))}
        </div>

      </div>
    </>
  );
}
