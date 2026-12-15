import { type Calc, ECON_FULLS, econSeries, type Vehicle } from '../lib/model.ts';
import { usePersisted } from '../lib/store.ts';
import { tl } from '../lib/i18n.ts';

/** Fuel economy, shown only after three full-tank fills (no estimate before then). Used on Costs and Overview. */
export function EconCard({ calc, car, onFuel }: { calc: Calc; car: Vehicle; onFuel?: () => void }) {
  const u = calc.u, st = calc.stats(car), eu = u === 'km' ? 'L/100km' : 'mpg', txt = (e: number) => (u === 'km' ? 100 / e : e).toFixed(1);
  const n = Math.min(st.fulls, ECON_FULLS), ready = st.econ != null;
  // The first time the empty state shows, it carries the tour's "three full tanks" hint once.
  const [hint, setHint] = usePersisted('garage.econHint', { seen: false }), seen = hint.seen;
  const es = ready ? econSeries(st.recs.filter(r => r.type === 'Fuel' && r.gallons).sort((a, b) => +a.odo - +b.odo || a.date.localeCompare(b.date))).rows.map(x => x.e).filter((e): e is number => !!e) : [];
  return (
    <div className="card" style={{ gap: 12 }}>
      <div className="card-h" style={{ alignItems: 'flex-start' }}>
        <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Fuel economy · {x}', { x: car.nickname || car.model })}</span>
        {ready ? onFuel && <button className="link" onClick={onFuel}>{tl('Fuel log')}</button> : <span className="label">{tl('{n} of {ECON_FULLS} full tanks', { n, ECON_FULLS })}</span>}
      </div>
      <span className="mono" style={{ fontWeight: 700, fontSize: 30, lineHeight: 1.1 }}>{ready ? txt(st.econ!) : '—'} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--mut)' }}>{eu}</span></span>
      {ready ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Average over {fulls} full tanks{x}', { fulls: st.fulls, x: es.length > 1 ? tl(' · best {txt} · worst {txt2}', { txt: txt(Math.max(...es)), txt2: txt(Math.min(...es)) }) : '' })}</span> : <>
        <div aria-hidden style={{ display: 'flex', gap: 4 }}>{Array.from({ length: ECON_FULLS }, (_, i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < n ? 'var(--up)' : 'var(--line2)' }} />)}</div>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Tick “Full tank” when you fill to the top. After three full-tank fills Garage works out {eu}. No estimate until then.', { eu })}</span>
        {!seen && <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 12, lineHeight: 1.45 }}>
          <span style={{ flex: 1 }}>{tl('Fuel economy needs three full tanks. Partial fills roll into the next full one, so they never skew the number.')}</span>
          <button type="button" className="plain" onClick={() => setHint({ seen: true })} style={{ fontWeight: 600, color: 'var(--up)' }}>{tl('Got it')}</button>
        </div>}
      </>}
    </div>
  );
}
