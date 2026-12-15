import { useState } from 'react';
import { track } from '../lib/actions.ts';
import { fdate, sdate, TEMPLATES, templateRem, uid, type Vehicle } from '../lib/model.ts';
import { analyse, depthColor, depthText, depthUnit, depthWord, type DepthUnit, distLeft, dotAge, findingText, type Groove, legalAt, lowAt, lowest, parseDepth, readsOf, setDist, type TreadRead, type Tyres, type TyreSet, type Wheel, WHEELS } from '../lib/tyres.ts';
import { Modal } from '../ui/Dialog.tsx';
import { Icon } from '../ui/icons.tsx';
import { Toggle } from './Settings.tsx';
import type { Tab } from './Car.tsx';
import { tl, tx } from '../lib/i18n.ts';

const T0: Tyres = { sets: [], reads: [] };
// Front axle one hue, rear another; left solid, right dashed, so no wheel is told apart by colour alone.
const SERIES: Record<Wheel, { color: string; dash?: string; short: string }> = {
  fl: { color: 'var(--tyre-front)', short: 'FL' }, fr: { color: 'var(--tyre-front)', dash: '6 4', short: 'FR' },
  rl: { color: 'var(--tyre-rear)', short: 'RL' }, rr: { color: 'var(--tyre-rear)', dash: '6 4', short: 'RR' },
};
const show = (n: number | null | undefined, u: DepthUnit) => (n == null ? '—' : depthText(n));

export function TyresTab({ calc, car, nav, store, me, narrow }: Tab) {
  const g = calc.g, t = car.tyres || T0, odo = calc.stats(car).odo, edit = me.role !== 'viewer';
  const [dlg, setDlg] = useState<null | { kind: 'set'; set?: TyreSet } | { kind: 'read'; read?: TreadRead; fitted?: boolean }>(null);
  const setT = (fn: (t: Tyres) => Tyres, log = '') => store.update(g0 => track({ ...g0, vehicles: g0.vehicles.map(v => (v.id === car.id ? { ...v, tyres: fn(structuredClone(v.tyres || T0)) } : v)) }, me.id, car.id, log));
  const on = t.sets.find(s => s.id === t.on), others = t.sets.filter(s => s !== on);
  const all = on ? readsOf(t, on.id) : [];
  // Wear is judged on this stint only: an earlier stint's readings were on other corners or a different car mileage.
  const reads = all.filter(r => !on?.fitted || r.date >= on.fitted.date);
  const aligned = g.records.filter(r => r.vid === car.id && r.type !== 'Fuel' && /alignment/i.test(r.title)).map(r => r.date).sort().pop() || '';
  const { findings, last, base } = analyse(reads, aligned, calc.u === 'km' ? 1000 : 600, depthUnit(calc.u));
  const unit = depthUnit(calc.u), left = distLeft(reads, unit);
  const alignRem = g.reminders.find(r => r.vid === car.id && !r.done && !r.manual && /alignment/i.test(r.title));
  const alignDue = alignRem && calc.remInfo(alignRem, odo).rank === 0;

  /** Makes the car's wheel alignment reminder due today, adding it from the template if the car has none. */
  const alignNow = (why: string) => store.update(g0 => {
    const note = tl('Suggested from tread wear on {fdate}: {why}.', { fdate: fdate(calc.TODAY), why });
    const ex = g0.reminders.find(r => r.vid === car.id && !r.done && !r.manual && /alignment/i.test(r.title));
    const rem = ex ? { ...ex, dueDate: calc.TODAY, notes: [ex.notes, note].filter(Boolean).join('\n') }
      : { ...templateRem(TEMPLATES.find(x => x[0] === 'Wheel alignment')!, car.id, odo, calc.u, g0.records, calc.TODAY), dueDate: calc.TODAY, notes: note };
    return track({ ...g0, reminders: ex ? g0.reminders.map(r => (r.id === ex.id ? rem : r)) : [...g0.reminders, rem] }, me.id, car.id, tx('made a wheel alignment due from tread wear'));
  });
  const swap = (s: TyreSet) => setT(x => ({ ...x, on: s.id, sets: x.sets.map(y => y.id === s.id ? { ...y, fitted: { date: calc.TODAY, odo } }
    : y.id === x.on ? { ...y, dist: setDist(y, odo), fitted: undefined } : y) }), tx('fitted the {name} tyres', { name: s.name }));
  // Fitting a set asks for its tread straight away, so wear is measured from the day it went on.
  const fit = (s: TyreSet) => { swap(s); setDlg({ kind: 'read', fitted: true }); };

  const align = findings.filter(f => f.fix === 'alignment'), press = findings.filter(f => f.fix === 'pressure');
  const since = base ? ` over ${calc.dist(+last!.odo - +base.odo)} since ${fdate(base.date)}` : tl(' (from one reading, assuming they wore evenly when new)');

  return <>
    {!t.sets.length ? (
      <div className="card" style={{ gap: 10, alignItems: 'flex-start' }}>
        <span className="card-t">{tl('Tyre sets and tread depth')}</span>
        <span className="mut" style={{ fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>{tl('Add the tyres on the car, and any spare sets, such as winter or track tyres. Log the tread depth on each tyre\'s inner, centre and outer groove now and then, and Garage shows how long they have left and spots wear that points at a wheel alignment or wrong pressures.')}</span>
        {edit && <button type="button" className="btn-p" onClick={() => setDlg({ kind: 'set' })}><Icon n="plus" w={2.2} />{tl('Add the tyres on the car')}</button>}
      </div>
    ) : <>
      {align.length > 0 && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '14px 18px', borderRadius: 14, background: 'color-mix(in srgb, var(--warn) 16%, transparent)', color: 'var(--warn)' }}>
          <Icon n="alert" s={20} />
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontWeight: 600 }}>{tl('Wheel alignment check suggested')}</span>
            {align.map(f => <span key={f.wheel || f.axle} style={{ fontSize: 13, color: 'var(--fg)' }}>{findingText(f, unit)}{since}.</span>)}
          </div>
          {edit && (alignDue ? <button type="button" className="btn" onClick={() => nav.go({ sec: 'reminders' })}>{tl('Alignment is due · View')}</button>
            : <button type="button" className="btn" onClick={() => alignNow(align.map(f => findingText(f, unit)).join('; '))}>{tl('Make alignment due now')}</button>)}
        </div>
      )}
      {on && edit && !reads.length && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '14px 18px', borderRadius: 14, background: 'color-mix(in srgb, var(--info) 16%, transparent)', color: 'var(--info)' }}>
          <Icon n="ruler" s={20} />
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontWeight: 600 }}>{tl('Check the tread on the {name} set', { name: on.name })}</span>
            <span style={{ fontSize: 13, color: 'var(--fg)' }}>{tl('{x}Log the depth of each tyre now, so Garage can measure wear from the day they went on.', { x: on.fitted ? tl('Fitted {fdate}. ', { fdate: fdate(on.fitted.date) }) : '' })}</span>
          </div>
          <button type="button" className="btn" onClick={() => setDlg({ kind: 'read', fitted: true })}>{tl('Log tread depth')}</button>
        </div>
      )}
      {press.length > 0 && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', borderRadius: 14, background: 'color-mix(in srgb, var(--info) 16%, transparent)', color: 'var(--info)' }}>
          <Icon n="gauge" s={20} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontWeight: 600 }}>{tl('Check tyre pressures')}</span>
            {press.map(f => <span key={f.wheel} style={{ fontSize: 13, color: 'var(--fg)' }}>{findingText(f, unit)}{since}.</span>)}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {on ? (
            <div className="card" style={{ gap: 10 }}>
              <div className="card-h"><span className="label">{tl('On the car')}</span>
                {edit && <span style={{ display: 'flex', gap: 8 }}><button type="button" className="plain icon-btn" aria-label={tl('Edit the {name} set', { name: on.name })} title={tl('Edit set')} onClick={() => setDlg({ kind: 'set', set: on })}><Icon n="pencil" s={15} /></button></span>}
              </div>
              <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{on.name}{on.tyre ? ' · ' + on.tyre : ''}</span>
              <span className="mut" style={{ fontSize: 13 }}>{[on.size, on.dot && <Age key="d" dot={on.dot} today={calc.TODAY} />, on.fitted && `fitted ${fdate(on.fitted.date)}${+on.fitted.odo ? ' at ' + calc.dist(on.fitted.odo) : ''}`].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))}</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
                {[[`To ${unit === '32' ? '4/32' : '3 mm'}`, left != null ? '≈ ' + calc.dist(left) : '—'], [tl('This set'), calc.dist(setDist(on, odo))], [tl('Measured'), last ? (last.date.slice(0, 4) === calc.TODAY.slice(0, 4) ? sdate : fdate)(last.date) : tl('Never')]].map(([k, v]) => (
                  <div key={k} style={{ background: 'var(--card2)', borderRadius: 10, padding: '10px 12px', minWidth: 0 }}><div className="label">{k}</div><div style={{ fontWeight: 600, fontSize: 14 }}>{v}</div></div>
                ))}
              </div>
              {edit && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="btn-p" onClick={() => setDlg({ kind: 'read' })}><Icon n="plus" w={2.2} />{tl('Log tread depth')}</button></div>}
            </div>
          ) : (
            <div className="card" style={{ gap: 8 }}><span className="card-t">{tl('No set on the car')}</span><span className="mut" style={{ fontSize: 13 }}>{tl('Fit one of your sets below to start logging tread depth.')}</span></div>
          )}

          {on && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span className="label">{tl('Tread, {x} · front at top', { x: unit === '32' ? '32nds' : 'mm' })}{last && <span className="mut" style={{ fontWeight: 400 }}> · {fdate(last.date)}</span>}</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {WHEELS.map(([k, name]) => <WheelTile key={k} name={name} unit={unit} g={last?.w[k]} flag={findings.find(f => f.wheel === k || f.worse === k)?.kind} />)}
            </div>
          </div>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {on && <TreadChart reads={reads} calc={calc} unit={unit} />}
          <div className="card" style={{ gap: 0 }}>
            <div className="card-h" style={{ paddingBottom: 6 }}><span className="card-t">{on ? tl('Other sets') : tl('Sets')}</span>{edit && <button type="button" className="link" onClick={() => setDlg({ kind: 'set' })}>{tl('+ Add a set')}</button>}</div>
            {others.map(s => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span style={{ fontWeight: 600 }}>{s.name}</span>{s.where && <span className="mut" style={{ fontSize: 12 }}>{s.where}</span>}</span>
                  {(s.tyre || s.size) && <span style={{ fontSize: 13, color: 'var(--dim)' }}>{[s.tyre, s.size].filter(Boolean).join(' · ')}</span>}
                  <span className="mut" style={{ fontSize: 12 }}>{[s.dot && <Age key="d" dot={s.dot} today={calc.TODAY} />, setDist(s, odo) ? calc.dist(setDist(s, odo)) + ' done' : ''].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))}</span>
                </div>
                {edit && <>
                  <button type="button" className="btn" onClick={() => fit(s)} title={tl('Fit the {name} set today at {dist}', { name: s.name, dist: calc.dist(odo) })}><Icon n="swap" s={14} />{tl('Fit')}</button>
                  <button type="button" className="plain icon-btn" aria-label={tl('Edit the {name} set', { name: s.name })} title={tl('Edit set')} onClick={() => setDlg({ kind: 'set', set: s })}><Icon n="pencil" s={15} /></button>
                </>}
              </div>
            ))}
            {!others.length && <span className="mut" style={{ fontSize: 13, padding: '10px 0', borderTop: '1px solid var(--line)' }}>{tl('No other sets. Add winter or track tyres to keep track of where they are and how old they are.')}</span>}
          </div>
        </div>
      </div>

      {on && all.length > 0 && (
        <div className="card noscroll" style={{ gap: 0, padding: 0, overflowX: 'auto' }}>
          <div className="card-h" style={{ padding: '16px 20px 10px' }}><span className="card-t">{tl('Readings · {name}', { name: on.name })}</span><span className="mut" style={{ fontSize: 12 }}>{tl('Lowest groove per tyre, {x}', { x: unit === '32' ? '32nds' : 'mm' })}</span></div>
          {[...all].reverse().map(r => (
            <div key={r.id} className="frow" style={{ display: 'grid', gridTemplateColumns: `minmax(${narrow ? 90 : 160}px,1.4fr) repeat(4,minmax(40px,.6fr)) 40px`, gap: 10, alignItems: 'center', padding: '10px 20px', borderTop: '1px solid var(--line)', fontSize: 13 }}>
              <span style={{ minWidth: 0 }}><span style={{ display: 'block' }}>{fdate(r.date)}</span><span className="mut" style={{ fontSize: 12 }}>{[+r.odo ? calc.dist(r.odo) : '', r.rotated ? 'rotated' : ''].filter(Boolean).join(' · ')}</span></span>
              {WHEELS.map(([k]) => { const l = lowest(r.w[k]); return <span key={k} className="mono" title={`${SERIES[k].short}: ${show(r.w[k]?.i, unit)} / ${show(r.w[k]?.c, unit)} / ${show(r.w[k]?.o, unit)}`} style={{ color: depthColor(l, unit) }}><span className="mut" style={{ fontSize: 10 }}>{SERIES[k].short} </span>{show(l, unit)}</span>; })}
              {edit ? <button type="button" className="plain icon-btn" aria-label={tl('Edit the reading from {fdate}', { fdate: fdate(r.date) })} title={tl('Edit reading')} onClick={() => setDlg({ kind: 'read', read: r })}><Icon n="pencil" s={15} /></button> : <span />}
            </div>
          ))}
        </div>
      )}
    </>}

    {dlg?.kind === 'set' && <SetDialog set={dlg.set} first={!t.sets.length} close={() => setDlg(null)}
      save={s => setT(x => { const isNew = !x.sets.some(y => y.id === s.id); return { ...x, sets: isNew ? [...x.sets, s] : x.sets.map(y => (y.id === s.id ? s : y)), on: isNew && !x.sets.length ? s.id : x.on }; }, dlg.set ? '' : tx('added the {name} tyres', { name: s.name }))}
      remove={dlg.set && (() => { const s = dlg.set!; nav.ask({ title: tl('Delete the {name} set?', { name: s.name }), body: tl('Its tread readings are deleted too.'), label: tl('Delete'), fn: () => { setT(x => ({ ...x, sets: x.sets.filter(y => y.id !== s.id), reads: x.reads.filter(r => r.set !== s.id), on: x.on === s.id ? undefined : x.on }), tx('deleted the {name} tyres', { name: s.name })); setDlg(null); } }); })}
      fit={!t.sets.length ? { date: calc.TODAY, odo } : undefined} />}
    {dlg?.kind === 'read' && on && <ReadDialog read={dlg.read} fitted={dlg.fitted} car={car} set={on} odo={odo} today={calc.TODAY} unit={calc.u} depth={unit} prev={reads[reads.length - 1] || all[all.length - 1]} close={() => setDlg(null)}
      save={r => setT(x => ({ ...x, reads: x.reads.some(y => y.id === r.id) ? x.reads.map(y => (y.id === r.id ? r : y)) : [...x.reads, r] }), dlg.read ? '' : tx('logged tread depth'))}
      remove={dlg.read && (() => { const id = dlg.read!.id; setT(x => ({ ...x, reads: x.reads.filter(y => y.id !== id) })); setDlg(null); })} />}
  </>;
}

/** "3 yrs old", amber from 5 years (have them checked) and red from 10 (replace). */
function Age({ dot, today }: { dot: string; today: string }) {
  const a = dotAge(dot, today);
  if (a == null) return <span>{tl('DOT {dot}', { dot })}</span>;
  const y = Math.floor(a);
  return <span style={{ color: a >= 10 ? 'var(--down)' : a >= 5 ? 'var(--warn)' : undefined }} title={a >= 10 ? tl('Tyres over 10 years old should be replaced, whatever the tread.') : a >= 5 ? tl('From 5 years old, have the tyres inspected every year.') : undefined}>{tl('DOT {dot} · {x} old', { dot, x: y < 1 ? tl('under a year') : y + (y === 1 ? ' yr' : ' yrs') })}</span>;
}

function WheelTile({ name, g, flag, unit }: { name: string; g?: Groove; flag?: string; unit: DepthUnit }) {
  const warn = flag === 'inner' || flag === 'outer' || flag === 'axle';
  const note = !g ? tl('Not measured') : flag === 'inner' ? tl('Inner edge low') : flag === 'outer' ? tl('Outer edge low') : flag === 'centre' ? tl('Centre low') : flag === 'edges' ? tl('Both edges low') : flag === 'axle' ? tl('Wearing faster') : tl('Even');
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, boxShadow: warn ? 'inset 0 0 0 1px var(--warn)' : undefined, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><span style={{ fontWeight: 600, fontSize: 13 }}>{name}</span><span style={{ fontSize: 11, color: warn ? 'var(--warn)' : flag ? 'var(--info)' : 'var(--mut)', whiteSpace: 'nowrap' }}>{note}</span></div>
      <div style={{ display: 'flex', gap: 6 }}>
        {(['i', 'c', 'o'] as const).map(z => { const v = g?.[z] ?? null; return (
          <div key={z} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{ width: '100%', height: 44, background: 'var(--card2)', borderRadius: 4, display: 'flex', alignItems: 'flex-end' }}><div style={{ width: '100%', height: `${Math.min(100, ((v || 0) / 9) * 100)}%`, background: depthColor(v, unit), borderRadius: 4 }} /></div>
            <span className="mono" style={{ fontSize: 11 }}>{show(v, unit)}</span>
          </div>
        ); })}
      </div>
      <div className="label" style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tl('In')}</span><span>{tl('Ctr')}</span><span>{tl('Out')}</span></div>
    </div>
  );
}

/** Lowest groove on each tyre over distance, all four wheels, with the 3 mm and legal lines. */
function TreadChart({ reads, calc, unit }: { reads: TreadRead[]; calc: Tab['calc']; unit: DepthUnit }) {
  const pts = reads.filter(r => +r.odo > 0);
  const W = 600, H = 160;
  const body = pts.length < 2 ? null : (() => {
    const x0 = +pts[0].odo, x1 = +pts[pts.length - 1].odo;
    const top = Math.max(9, ...pts.flatMap(r => WHEELS.map(([k]) => lowest(r.w[k]) ?? 0))) + 0.5;
    const X = (o: number) => ((o - x0) / (x1 - x0 || 1)) * W, Y = (v: number) => H - (v / top) * H;
    const lines = WHEELS.map(([k, name]) => ({ k, name, p: pts.map(r => ({ r, v: lowest(r.w[k]) })).filter((q): q is { r: TreadRead; v: number } => q.v != null) }));
    return { X, Y, lines, x0, x1 };
  })();
  return (
    <div className="card" style={{ gap: 10 }}>
      <div className="card-h"><span className="card-t">{tl('Tread over distance')}</span><span className="mut mono" style={{ fontSize: 12 }}>{tl('lowest groove, {x}', { x: unit === '32' ? '32nds' : 'mm' })}</span></div>
      {/* Legend: front blue, rear pink; dashed is the right side. */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--dim)' }}>
        {WHEELS.map(([k, name]) => <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><svg aria-hidden="true" width="22" height="6"><line x1="1" y1="3" x2="21" y2="3" style={{ stroke: SERIES[k].color, strokeWidth: 2, strokeDasharray: SERIES[k].dash, strokeLinecap: 'round' }} /></svg>{name}</span>)}
      </div>
      {body ? <>
        <div style={{ position: 'relative', height: 170 }}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }} role="img" aria-label={tl('Tread depth of each tyre over distance. The readings are listed below.')}>
            {[lowAt(unit), legalAt(unit)].map(v => <line key={v} x1="0" x2={W} y1={body.Y(v)} y2={body.Y(v)} style={{ stroke: v === legalAt(unit) ? 'var(--down)' : 'var(--mut)', strokeWidth: 1, strokeDasharray: '3 4', vectorEffect: 'non-scaling-stroke' }} />)}
            {body.lines.map(l => l.p.length > 1 && <polyline key={l.k} points={l.p.map(q => `${body.X(+q.r.odo)},${body.Y(q.v)}`).join(' ')} style={{ fill: 'none', stroke: SERIES[l.k].color, strokeWidth: 2, strokeDasharray: SERIES[l.k].dash, strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' }} />)}
          </svg>
          {[[lowAt(unit), unit === '32' ? '4/32' : '3 mm'], [legalAt(unit), unit === '32' ? '2/32 legal' : 'legal']].map(([v, t]) => <span key={t} className="mono" style={{ position: 'absolute', right: 0, top: `calc(${(body.Y(+v) / H) * 100}% - 16px)`, fontSize: 10, color: v === legalAt(unit) ? 'var(--down)' : 'var(--mut)' }}>{t}</span>)}
          {body.lines.flatMap(l => l.p.map(q => (
            <div key={l.k + q.r.id} title={`${l.name} · ${fdate(q.r.date)} · ${calc.dist(q.r.odo)} · ${show(q.v, unit)} ${unit === '32' ? '/32' : 'mm'}`}
              style={{ position: 'absolute', left: `${(body.X(+q.r.odo) / W) * 100}%`, top: `${(body.Y(q.v) / H) * 100}%`, width: 9, height: 9, margin: '-4.5px 0 0 -4.5px', borderRadius: '50%', background: SERIES[l.k].dash ? 'var(--card)' : SERIES[l.k].color, border: `2px solid ${SERIES[l.k].color}`, boxSizing: 'border-box' }} />
          )))}
        </div>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--mut)' }}><span>{calc.dist(body.x0)}</span><span>{calc.dist(body.x1)}</span></div>
      </> : <div style={{ minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)', fontSize: 13, textAlign: 'center' }}>{pts.length ? tl('Log one more reading, with the odometer, to see a trend.') : tl('Log tread depth with the odometer to see a trend.')}</div>}
    </div>
  );
}

function SetDialog({ set, first, fit, close, save, remove }: { set?: TyreSet; first: boolean; fit?: TyreSet['fitted']; close: () => void; save: (s: TyreSet) => void; remove?: () => void }) {
  const [f, setF] = useState<TyreSet>(set || { id: uid(), name: first ? tl('Summer') : '', ...(fit ? { fitted: fit } : {}) });
  const fld = (k: 'name' | 'tyre' | 'size' | 'dot' | 'where' | 'notes', label: string, ph: string) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}><span className="label">{label}</span><input className="field" value={f[k] || ''} placeholder={ph} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <Modal title={set ? tl('Edit tyre set') : first ? tl('Add the tyres on the car') : tl('Add a tyre set')} sub={first ? tl('You can add spare sets, such as winter or track tyres, afterwards.') : undefined} onClose={close} width={520}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {fld('name', tl('Name'), tl('Summer, Winter, Track…'))}{fld('tyre', tl('Tyre'), tl('e.g. Michelin Pilot Sport 4'))}
        {fld('size', tl('Size'), 'e.g. 205/55 R16')}{fld('dot', tl('DOT date'), tl('Week and year, e.g. 2423'))}
        <div style={{ gridColumn: '1 / -1' }}>{fld('where', tl('Stored at'), tl('When off the car, e.g. Shelf B'))}</div>
        <div style={{ gridColumn: '1 / -1' }}>{fld('notes', tl('Notes'), '')}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {remove && <button type="button" className="btn" onClick={remove} style={{ marginRight: 'auto', color: 'var(--down)' }}>{tl('Delete set')}</button>}
        <button type="button" className="btn" onClick={close}>{tl('Cancel')}</button>
        <button type="button" className="btn-p" disabled={!f.name.trim()} onClick={() => { save({ ...f, name: f.name.trim() }); close(); }} style={{ opacity: f.name.trim() ? 1 : 0.5 }}>{tl('Save')}</button>
      </div>
    </Modal>
  );
}

function ReadDialog({ read, fitted, car, set, odo, today, unit, depth, prev, close, save, remove }: { read?: TreadRead; fitted?: boolean; car: Vehicle; set: TyreSet; odo: number; today: string; unit: string; depth: DepthUnit; prev?: TreadRead; close: () => void; save: (r: TreadRead) => void; remove?: () => void }) {
  type Txt = Record<Wheel, Record<'i' | 'c' | 'o' | 'bar', string>>;
  const s = (n?: number | null) => (n == null ? '' : depthText(n)), sp = (n?: number | null) => (n == null ? '' : String(n));
  const [d, setD] = useState({ date: read?.date || today, odo: String(read ? read.odo : odo || ''), rotated: !!read?.rotated });
  // Pressures carry over from the last reading, since they rarely change.
  const [w, setW] = useState<Txt>(() => Object.fromEntries(WHEELS.map(([k]) => { const x = read?.w[k]; return [k, { i: s(x?.i), c: s(x?.c), o: s(x?.o), bar: sp(x?.bar ?? (read ? null : prev?.w[k]?.bar)) }]; })) as Txt);
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return isNaN(n) ? null : n; };
  const maxD = depth === '32' ? 32 : 20, mmOf = parseDepth;
  const bad = (v: string) => v !== '' && (mmOf(v) == null || mmOf(v)! < 0 || mmOf(v)! > maxD);
  const anyBad = WHEELS.some(([k]) => (['i', 'c', 'o'] as const).some(z => bad(w[k][z])));
  const any = WHEELS.some(([k]) => (['i', 'c', 'o'] as const).some(z => mmOf(w[k][z]) != null));
  const go = () => {
    save({ id: read?.id || uid(), set: set.id, date: d.date || today, odo: num(d.odo) ?? '', ...(d.rotated ? { rotated: true } : {}),
      w: Object.fromEntries(WHEELS.map(([k]) => [k, { i: mmOf(w[k].i), c: mmOf(w[k].c), o: mmOf(w[k].o), bar: num(w[k].bar) }])) });
    close();
  };
  return (
    <Modal title={read ? tl('Edit tread reading') : tl('Log tread depth')} sub={tl('{x}Measure each tyre in its inner, centre and outer grooves, in {depthWord}. Inner is the side facing the engine.', { x: fitted ? tl('You\'ve fitted the {name} set. Check the tread now, so wear is measured from today. ', { name: set.name }) : tl('{name} set on the {x}. ', { name: set.name, x: car.nickname || car.model }), depthWord: depthWord(depth) })} onClose={close} width={640}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Date')}</span><input className="field" type="date" value={d.date} onChange={e => setD({ ...d, date: e.target.value })} /></label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Odometer ({unit})', { unit })}</span><input className="field" inputMode="numeric" value={d.odo} onChange={e => setD({ ...d, odo: e.target.value })} /></label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,250px),1fr))', gap: 10 }}>
        {WHEELS.map(([k, name]) => (
          <fieldset key={k} style={{ margin: 0, minWidth: 0, border: 0, background: 'var(--card2)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <legend style={{ float: 'left', padding: 0, fontWeight: 600, fontSize: 13 }}>{name}</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, clear: 'both' }}>
              {([['i', tl('Inner')], ['c', tl('Centre')], ['o', tl('Outer')]] as const).map(([z, l]) => (
                <label key={z} style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}><span style={{ fontSize: 11, color: 'var(--mut)' }}>{tl(l)}</span>
                  <input className="field mono" inputMode="decimal" aria-label={tl('{name} {toLowerCase} groove, {depthWord}', { name, toLowerCase: l.toLowerCase(), depthWord: depthWord(depth) })} aria-invalid={bad(w[k][z]) || undefined} value={w[k][z]} onChange={e => setW({ ...w, [k]: { ...w[k], [z]: e.target.value } })} style={{ textAlign: 'center', padding: '0 4px', borderColor: bad(w[k][z]) ? 'var(--down)' : undefined }} /></label>
              ))}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 11, color: 'var(--mut)', flex: 1 }}>{tl('Pressure, cold (optional)')}</span><input className="field mono" inputMode="decimal" value={w[k].bar} onChange={e => setW({ ...w, [k]: { ...w[k], bar: e.target.value } })} style={{ width: 76, height: 36, textAlign: 'center' }} /></label>
          </fieldset>
        ))}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontWeight: 600, fontSize: 14 }}>{tl('Rotated the tyres today')}</span><span className="mut" style={{ fontSize: 12 }}>{tl('Log this after rotating, with the tyres in their new places. Wear is judged afresh from this reading.')}</span></span>
        <Toggle on={d.rotated} label={tl('Rotated the tyres today')} onClick={() => setD({ ...d, rotated: !d.rotated })} />
      </label>
      {anyBad && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{tl('Depths are in {x}, between 0 and {maxD}.', { x: depth === '32' ? '32nds of an inch' : 'mm', maxD })}</span>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {remove && <button type="button" className="btn" onClick={remove} style={{ marginRight: 'auto', color: 'var(--down)' }}>{tl('Delete reading')}</button>}
        <button type="button" className="btn" onClick={close}>{tl('Cancel')}</button>
        <button type="button" className="btn-p" disabled={anyBad || !any} onClick={go} style={{ opacity: anyBad || !any ? 0.5 : 1 }}>{tl('Save reading')}</button>
      </div>
    </Modal>
  );
}

