import { useState } from 'react';
import type { Nav } from '../App.tsx';
import { odoForm } from '../ui/Dialogs.tsx';
import { Icon } from '../ui/icons.tsx';
import { type Calc, COLS, ownedFor, days, fdate, type User, type Vehicle, emptyBoard, taskCounts } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { DueRows } from '../ui/DueRows.tsx';
import { EconCard } from '../ui/EconCard.tsx';

export function Overview({ calc, car, nav, narrow, store, me }: { calc: Calc; car: Vehicle; nav: Nav; narrow?: boolean; store: Store; me: User }) {
  const g = calc.g, T = calc.TODAY, u = calc.u;
  const st = calc.stats(car);
  const board = g.boards[car.id] || emptyBoard();

  const old = st.recs.filter(r => days(r.date, T) > 30).map(r => +r.odo);
  const moved = old.length ? st.odo - Math.max(...old) : 0;
  const [more, setMore] = useState(false);
  const tc = taskCounts(board), total = tc.total, pct = total ? tc.done / total : 0;
  const upcoming = calc.dueFor([car], true).slice(0, 8);
  const recent = [...st.recs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const owned = car.purchaseDate ? ownedFor(car.purchaseDate, car.sold?.date || T) : '';
  const toDetails = () => nav.go({ sec: 'details' });
  const fr = car.photoFrame || { x: 50, y: 50, zoom: 1 };

  const cell = { flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '16px 0', minHeight: 0 } as const;
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ flex: '2 1 320px', minHeight: narrow ? 220 : 400, borderRadius: 20, overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--line)', position: 'relative' }}>
          {car.photo
            ? <button type="button" className="plain" onClick={() => nav.view(car.photo!)} aria-label="View car photo" style={{ width: '100%', height: '100%', cursor: 'zoom-in', overflow: 'hidden', display: 'block' }}>
                <div role="img" aria-label="Car photo" style={{ width: '100%', height: '100%', backgroundImage: `url("${car.photo}")`, backgroundSize: 'cover', backgroundPosition: `${fr.x}% ${fr.y}%`, transform: `scale(${fr.zoom})`, transformOrigin: `${fr.x}% ${fr.y}%` }} />
              </button>
            : <button type="button" className="plain to-fg" onClick={toDetails} style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--mut)', fontSize: 13 }}><Icon n="camera" s={22} />Add a photo in Car details</button>}
        </div>
        <div style={{ flex: '1 1 240px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: '4px 22px', display: 'flex', flexDirection: 'column' }}>
          <div style={cell}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 12, color: 'var(--mut)' }}>Odometer</span>
              <button className="plain" onClick={() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id) })} title="Update the odometer" style={{ height: 22, padding: '0 8px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontSize: 11, fontWeight: 600 }}>+ {u}</button>
            </div>
            <span className="mono" style={{ fontWeight: 700, fontSize: 30, lineHeight: 1.1 }}>{Number(st.odo).toLocaleString()} {u}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{moved > 0 ? `${moved.toLocaleString()} ${u} in 30 days · ` : ''}≈ {Math.round(moved > 0 ? (moved / 30) * 7 : calc.kmPerDay(car.id) * 7).toLocaleString()} {u} a week</span>
          </div>
          <div style={{ ...cell, borderTop: '1px solid var(--line)' }}>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>Owned for</span>
          {owned ? <>
            <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 32, lineHeight: 1.1 }}>{owned}</span>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>Since {fdate(car.purchaseDate!)}{car.sold ? ` · sold ${fdate(car.sold.date)}` : ''}</span>
          </> : <button type="button" className="link" onClick={toDetails} style={{ fontSize: 14, alignSelf: 'flex-start' }}>Add the purchase date in Car details</button>}
          </div>
          <div style={{ ...cell, borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 12, color: 'var(--mut)' }}>VIN</span>
              {car.vin && <button className="plain" onClick={() => navigator.clipboard?.writeText(car.vin!).then(() => nav.say('VIN copied'), () => nav.say('Couldn’t copy the VIN'))} title="Copy the VIN" style={{ height: 22, padding: '0 8px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontSize: 11, fontWeight: 600 }}>Copy</button>}
            </div>
            {car.vin ? <span className="mono" style={{ fontWeight: 600, fontSize: 17, letterSpacing: '.04em', overflowWrap: 'anywhere' }}>{car.vin}</span>
              : <button type="button" className="link" onClick={toDetails} style={{ fontSize: 14, alignSelf: 'flex-start' }}>Add the VIN in Car details</button>}
          </div>
        </div>
      </div>

      <div className="ov-grid">
        <div className="card s2" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">Due</span><button className="link" onClick={() => nav.go({ sec: 'reminders' })}>All</button></div>
          <DueRows items={upcoming} calc={calc} nav={nav} store={store} me={me} narrow={!!narrow} />
          {!upcoming.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing scheduled.</span>}
        </div>

        <div className="s2" style={{ display: 'flex', flexDirection: 'column' }}><EconCard calc={calc} car={car} onFuel={() => nav.go({ sec: 'fuel' })} /></div>
        <div className="card s2" style={{ gap: 4 }}>
          <div className="card-h" style={{ marginBottom: 6 }}><span className="card-t">Recent</span><button className="link" onClick={() => nav.go({ sec: 'history' })}>History</button></div>
          {recent.map(r => (
            <button key={r.id} type="button" className="plain row" onClick={() => nav.open({ kind: 'entry', vid: car.id, id: r.id })} title="Open entry" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', textAlign: 'left' }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div><div style={{ fontSize: 11, color: 'var(--mut)' }}>{r.type} · {fdate(r.date)}</div></div>
              <span className="mono" style={{ fontSize: 12 }}>{calc.money(r.cost)}</span>
            </button>
          ))}
        </div>

      </div>
      {more ? <>
        <div className="ov-grid">
        <div className="card s2" style={{ gap: 14 }}>
          <div className="card-h"><span className="card-t">Build progress</span><button className="link" onClick={() => nav.go({ sec: 'board' })}>Board</button></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 8 }}>
            <div style={{ position: 'relative', width: 116, height: 116, flex: 'none' }}>
              <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
                <circle cx="50" cy="50" r="42" style={{ fill: 'none', stroke: '#262626', strokeWidth: 10 }} />
                <circle cx="50" cy="50" r="42" style={{ fill: 'none', stroke: '#e0e0e0', strokeWidth: 10, strokeLinecap: 'round', strokeDasharray: `${(pct * 263.9).toFixed(1)} 300` }} />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span className="mono" style={{ fontWeight: 700, fontSize: 22 }}>{Math.round(pct * 100)}%</span>
                <span style={{ fontSize: 11, color: 'var(--mut)' }}>{tc.done} of {total} done</span>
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

        </div>
        <button type="button" className="plain" onClick={() => setMore(false)} style={{ alignSelf: 'flex-start', fontSize: 14, color: 'var(--acc)' }}>Fewer numbers</button>
      </> : <button type="button" className="plain" onClick={() => setMore(true)} style={{ alignSelf: 'flex-start', textAlign: 'left', fontSize: 14, lineHeight: 1.45, color: 'var(--acc)' }}>+ More numbers<span style={{ fontSize: 12, color: 'var(--mut)' }}> · build progress</span></button>}
    </>
  );
}
