import { type Calc, ECON_EARLY, ECON_FULLS, econSeries, type Vehicle } from '../lib/model.ts';
import { usePersisted } from '../lib/store.ts';
import { tl } from '../lib/i18n.ts';

/** Fuel economy from two full-tank fills, marked early until the third (no estimate before two). Used on Costs and Overview. */
export function EconCard({ calc, car, onFuel }: { calc: Calc; car: Vehicle; onFuel?: () => void }) {
  const u = calc.u, st = calc.stats(car), eu = u === 'km' ? 'L/100km' : 'mpg', txt = (e: number) => (u === 'km' ? 100 / e : e).toFixed(1);
  const n = Math.min(st.fulls, ECON_EARLY), ready = st.econ != null, early = ready && st.fulls < ECON_FULLS;
  // The first time the empty state shows, it carries the tour's "two full tanks" hint once.
  const [hint, setHint] = usePersisted('garage.econHint', { seen: false }), seen = hint.seen;
  const es = ready ? econSeries(st.recs.filter(r => r.type === 'Fuel' && r.gallons).sort((a, b) => +a.odo - +b.odo || a.date.localeCompare(b.date))).rows.map(x => x.e).filter((e): e is number => !!e) : [];
  return (
    <div className="card" style={{ gap: 12 }}>
      <div className="card-h" style={{ alignItems: 'flex-start' }}>
        <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Fuel economy · {x}', { x: car.nickname || car.model })}</span>
        {ready ? onFuel && <button className="link" onClick={onFuel}>{tl('Fuel log')}</button> : <span className="label">{tl('{n} of {ECON_EARLY} full tanks', { n, ECON_EARLY })}</span>}
      </div>
      <span className="mono" style={{ fontWeight: 700, fontSize: 30, lineHeight: 1.1 }}>{ready ? txt(st.econ!) : '—'} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--mut)' }}>{eu}</span>{early && <span className="mono" style={{ marginLeft: 8, verticalAlign: 'middle', padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 600, letterSpacing: '.08em', background: 'color-mix(in srgb, var(--info) 14%, transparent)', color: 'var(--info)' }}>{tl('EARLY')}</span>}</span>
      {early ? <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('From one tank’s worth ({dist}), so it may move. Firm after the third full tank.', { dist: calc.dist(st.econDist) })}</span>
        : ready ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Average over {fulls} full tanks{x}', { fulls: st.fulls, x: es.length > 1 ? tl(' · best {txt} · worst {txt2}', { txt: txt(Math.max(...es)), txt2: txt(Math.min(...es)) }) : '' })}</span> : <>
        <div aria-hidden style={{ display: 'flex', gap: 4 }}>{Array.from({ length: ECON_EARLY }, (_, i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < n ? 'var(--up)' : 'var(--line2)' }} />)}</div>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Fill-ups count as a full tank unless you pick Partial. After two full-tank fills Garage works out {eu}. No estimate until then.', { eu })}</span>
        {!seen && <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 12, lineHeight: 1.45 }}>
          <span style={{ flex: 1 }}>{tl('Fuel economy needs two full tanks. Partial fills roll into the next full one, so they never skew the number.')}</span>
          <button type="button" className="plain" onClick={() => setHint({ seen: true })} style={{ fontWeight: 600, color: 'var(--up)' }}>{tl('Got it')}</button>
        </div>}
      </>}
    </div>
  );
}
