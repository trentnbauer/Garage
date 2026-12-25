import { type ReactNode, useEffect } from 'react';
import { type Driving, drivingName, fdate, type Vehicle } from '../lib/model.ts';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

/** Frame for the stepped dialogs (Add fill-up, New task, Add a car): one fixed height, a kicker with the step,
 *  a progress bar, and Back/Cancel left with Next/primary right in the same place on every step. */
export function Stepped({ kicker, step, steps, title, sub, narrow, fuel, tall, onClose, onBack, next, onNext, nextOff, final, children }: {
  kicker: string; step: number; steps: number; title: string; sub?: string; narrow: boolean; fuel?: boolean; tall?: boolean;
  onClose: () => void; onBack?: () => void; next: string; onNext: () => void; nextOff?: boolean; final?: boolean; children: ReactNode;
}) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const bar = fuel ? 'var(--warn)' : 'var(--up)';
  // Fill-up's primary is amber: on every step on phone, on the save step on desktop.
  const primary = fuel && (narrow || final) ? 'btn-fuel' : 'btn-p';
  const btn = { height: narrow ? 48 : 40, minWidth: narrow ? 0 : 130, flex: narrow ? 1 : 'none', justifyContent: 'center', fontSize: 14 } as const;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
      <form role="dialog" aria-modal="true" aria-label={title} onSubmit={e => { e.preventDefault(); if (!nextOff) onNext(); }}
        style={{ width: narrow ? '100%' : 'min(560px,100%)', height: narrow ? `min(${tall ? 760 : 600}px,94vh)` : `min(${tall ? 760 : 600}px,90vh)`, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '22px 22px 0 0' : 22, display: 'flex', flexDirection: 'column', boxShadow: 'var(--shadow)' }}>
        <div style={{ padding: narrow ? '10px 18px 0' : '22px 22px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {narrow && <span aria-hidden style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)' }} />}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              {steps > 1 && <span className="label">{tl('{kicker} · {step} of {steps}', { kicker, step, steps })}</span>}
              <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, lineHeight: 1.15 }}>{title}</span>
              {sub && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{sub}</span>}
            </div>
            <button type="button" className="plain icon-btn" onClick={onClose} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
          </div>
          {steps > 1 && <div role="progressbar" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step} aria-label={tl('Step {step} of {steps}', { step, steps })} style={{ display: 'flex', gap: 4 }}>
            {Array.from({ length: steps }, (_, i) => <span key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i < step ? bar : 'var(--line2)' }} />)}
          </div>}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: narrow ? '16px 18px' : '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>{children}</div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', padding: narrow ? '12px 18px calc(16px + env(safe-area-inset-bottom))' : '14px 22px 22px' }}>
          <button type="button" className="btn" onClick={onBack || onClose} style={{ ...btn, boxSizing: 'border-box' }}>{onBack ? tl('Back') : tl('Cancel')}</button>
          <button type="submit" className={primary} disabled={nextOff} style={{ ...btn, opacity: nextOff ? 0.45 : 1, cursor: nextOff ? 'not-allowed' : 'pointer' }}>{next}</button>
        </div>
      </form>
    </div>
  );
}

/** Big tappable option used by the stepped dialogs (car, task kind, partial/full). radio: show a radio circle. */
export function Choice({ on, onClick, title, sub, right, radio, color = 'var(--fg)', tintBg }: { on: boolean; onClick: () => void; title: ReactNode; sub?: ReactNode; right?: ReactNode; radio?: boolean; color?: string; tintBg?: string }) {
  return (
    <button type="button" className="plain" role={radio ? 'radio' : undefined} aria-checked={radio ? on : undefined} aria-pressed={radio ? undefined : on} onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', boxSizing: 'border-box', minHeight: 56, padding: '12px 16px', borderRadius: 14, textAlign: 'left', border: `1px solid ${on ? color : 'var(--line2)'}`, background: on ? (tintBg || 'var(--card2)') : 'transparent' }}>
      {radio && <span aria-hidden style={{ flex: 'none', width: 20, height: 20, borderRadius: '50%', border: `2px solid ${on ? color : 'var(--line2)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{on && <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />}</span>}
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
        {sub && <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4 }}>{sub}</span>}
      </span>
      {right}
    </button>
  );
}

/** Pill chips for a short single choice (fuel grade, priority, start column). */
export function Chips<T extends string>({ value, opts, onPick, label }: { value: T; opts: (T | [T, string])[]; onPick: (v: T) => void; label: string }) {
  return <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    {opts.map(o => { const [k, l] = Array.isArray(o) ? o : [o, tl(o)]; const on = k === value; return (
      <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => onPick(k)}
        style={{ height: 36, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: on ? 600 : 400, border: `1px solid ${on ? 'var(--fg)' : 'var(--line2)'}`, background: on ? 'var(--card2)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{l}</button>); })}
  </div>;
}

/** In town, combined or highway, for the fuel a fill-up replaces. */
export function DrivingChips({ value, onPick }: { value?: Driving; onPick: (v: Driving) => void }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <span className="label">{tl('Driving since the last fill-up')}</span>
    <Chips<Driving | ''> label={tl('Driving since the last fill-up')} value={value || ''} onPick={v => v && onPick(v)} opts={(['town', 'combined', 'highway'] as const).map(k => [k, drivingName(k)] as [Driving, string])} />
    <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Used to work out town and highway economy.')}</span>
  </div>;
}

/** A date input that shows the date AU style ("8 Dec 2026") whatever the browser's locale; the native picker still opens. */
export function DateField({ value, onChange, label, placeholder = tl('No date') }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return <span className="field" style={{ position: 'relative', display: 'flex', alignItems: 'center', boxSizing: 'border-box', color: value ? 'var(--fg)' : 'var(--mut)' }}>
    {value ? fdate(value) : placeholder}
    <input type="date" aria-label={label} value={value} onChange={e => onChange(e.target.value)} onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* not allowed here: the native control still works */ } }}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0 }} />
  </span>;
}

/** Which car? cards: name, a line under it, and the plate. */
export function CarList({ cars, vid, onPick, sub }: { cars: Vehicle[]; vid: string; onPick: (id: string) => void; sub: (v: Vehicle) => string }) {
  return <div role="radiogroup" aria-label={tl('Which car?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    {cars.map(x => { const on = x.id === vid; return (
      <button key={x.id} type="button" role="radio" aria-checked={on} className="plain" onClick={() => onPick(x.id)}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14, border: `1px solid ${on ? 'var(--fg)' : 'var(--line2)'}`, background: on ? 'var(--card2)' : 'transparent', textAlign: 'left' }}>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 20, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.nickname || x.model}</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sub(x)}</span>
        </span>
        {x.plate && <span className="rego">{x.plate}</span>}
      </button>); })}
  </div>;
}
export const USE: Record<string, string> = { daily: tl('Daily'), weekend: tl('Weekend'), track: tl('Track'), storage: tl('In storage') };
