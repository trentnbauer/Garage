// Shared parts of the setup, invite and first-visit screens: the page frame, PIN fields, profile colours and an invite link.
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { UCOLORS } from '../lib/model.ts';
import { inviteUrl } from '../lib/setup.ts';
import { tl } from '../lib/i18n.ts';
import { Icon, type IconName } from './icons.tsx';

export const lab: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 };
export const two: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 };
export const Err = ({ t }: { t: string }) => (t ? <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{t}</span> : null);
const STEPS = () => [tl('Garage'), tl('Access'), tl('You'), tl('First car'), tl('People')];

/** One screen: logo and steps on top, the content, and Back / Skip / the main button at the bottom. */
export function SetupPage({ step, note, title, sub, narrow, wide, onBack, onSkip, next, onNext, nextOff, foot, children }: {
  step?: number; note?: string; title: string; sub?: string; narrow: boolean; wide?: boolean; onBack?: () => void; onSkip?: () => void;
  next?: string; onNext?: () => void; nextOff?: boolean; foot?: string; children?: ReactNode;
}) {
  const head = useRef<HTMLHeadingElement>(null), steps = STEPS();
  // A new screen starts at its heading, for the keyboard and for screen readers.
  useEffect(() => { head.current?.focus({ preventScroll: true }); head.current?.closest('.frame')?.scrollTo(0, 0); }, [title]);
  const big: CSSProperties = narrow ? { height: 44, flex: 1, justifyContent: 'center', boxSizing: 'border-box' } : { height: 40, padding: '0 20px', boxSizing: 'border-box', fontSize: 14 };
  const skip = onSkip && <button type="button" className="plain to-fg" onClick={onSkip} style={{ minHeight: 36, fontSize: 13, color: 'var(--mut)', textAlign: 'center' }}>{tl('Skip for now')}</button>;
  return (
    <form className="frame" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!nextOff) onNext?.(); }} style={{ display: 'flex', flexDirection: 'column', ...(narrow ? { minHeight: '100dvh', height: '100dvh' } : {}) }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: narrow ? '16px 16px 12px' : '20px 32px' }}>
        <span aria-hidden style={{ width: 32, height: 32, flex: 'none', borderRadius: 10, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</span>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{tl('Garage')}</span>
        {step == null ? note && <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--mut)' }}>{note}</span>
          : narrow ? <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--mut)' }}>{tl('{name} · {step} of {steps}', { name: steps[step], step: step + 1, steps: steps.length })}</span>
          : <ol aria-label={tl('Setup steps')} style={{ margin: '0 0 0 auto', padding: 0, listStyle: 'none', display: 'flex', gap: 20 }}>{steps.map((s, i) => (
            <li key={s} aria-current={i === step ? 'step' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: i === step ? 600 : 400, color: i === step ? 'var(--fg)' : 'var(--mut)' }}>
              <span className="mono" style={{ width: 24, height: 24, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, ...(i < step ? { background: 'color-mix(in srgb, var(--up) 16%, transparent)', color: 'var(--up)' } : i === step ? { background: 'var(--acc)', color: 'var(--accfg)' } : { border: '1px solid var(--line2)' }) }}>{i < step ? <Icon n="check" s={13} w={2.6} /> : i + 1}</span>{s}
            </li>))}</ol>}
      </header>
      {narrow && step != null && <div aria-hidden style={{ display: 'flex', gap: 4, padding: '0 16px' }}>{steps.map((s, i) => <span key={s} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= step ? 'var(--acc)' : 'var(--line2)' }} />)}</div>}
      <main style={{ flex: '1 0 auto', width: '100%', maxWidth: wide ? 1000 : 624, margin: '0 auto', padding: narrow ? '24px 16px' : '32px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h1 ref={head} tabIndex={-1} className="title" style={{ margin: 0, outline: 'none' }}>{title}</h1>
          {sub && <p style={{ margin: 0, fontSize: 15, color: 'var(--mut)', lineHeight: 1.55 }}>{sub}</p>}
        </div>
        {children}
      </main>
      {(next || onBack || foot) && <footer style={{ position: 'sticky', bottom: 0, zIndex: 5, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8, padding: narrow ? '12px 16px calc(12px + env(safe-area-inset-bottom))' : '16px 32px', borderTop: '1px solid var(--line)', background: narrow ? 'var(--bg)' : 'var(--frame)' }}>
        {foot && <span style={{ fontSize: 13, color: 'var(--mut)', textAlign: 'center' }}>{foot}</span>}
        {narrow && skip}
        {(next || onBack) && <div style={{ display: 'flex', alignItems: 'center', gap: narrow ? 10 : 20 }}>
          {onBack && <button type="button" className="btn" onClick={onBack} style={big}>{tl('Back')}</button>}
          {!narrow && <span style={{ flex: 1 }} />}
          {!narrow && skip}
          {next && <button type="submit" className="btn-p" disabled={nextOff} style={{ ...big, opacity: nextOff ? 0.45 : 1, cursor: nextOff ? 'not-allowed' : 'pointer' }}>{next}</button>}
        </div>}
      </footer>}
    </form>
  );
}

/** A choice that leads straight on: icon, what it is, and an arrow. */
export const Go = ({ icon, title, sub, onClick, main }: { icon: IconName; title: string; sub: string; onClick: () => void; main?: boolean }) => (
  <button type="button" className="plain hov" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 14, border: `1px solid ${main ? 'var(--acc)' : 'var(--line2)'}`, background: main ? 'var(--accs)' : 'var(--card)' }}>
    <span style={{ width: 44, height: 44, flex: 'none', borderRadius: 10, background: main ? 'var(--acc)' : 'var(--card2)', color: main ? 'var(--accfg)' : 'var(--fg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={icon} s={20} /></span>
    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span><span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{sub}</span></span>
    <Icon n="arrow" s={18} style={{ flex: 'none' }} />
  </button>
);

export type Pins = { pin: string; pin2: string };
export const pinsOk = (p: Pins) => p.pin.length >= 4 && p.pin === p.pin2;
/** PIN, and the same again, with how it's going. */
export function PinFields({ v, set }: { v: Pins; set: (p: Partial<Pins>) => void }) {
  const digits = (x: string) => x.replace(/\D/g, '').slice(0, 8), style = { fontFamily: 'var(--mono)', letterSpacing: '.3em' };
  const bad = !pinsOk(v) && v.pin2.length > 0 && v.pin2.length >= v.pin.length;
  const field = (label: string, k: keyof Pins) => <label style={lab}><span className="label">{label}</span><input className="field" type="password" inputMode="numeric" autoComplete="new-password" aria-describedby="pin-help" value={v[k]} onChange={e => set({ [k]: digits(e.target.value) })} style={style} /></label>;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <div style={two}>{field(tl('PIN'), 'pin')}{field(tl('PIN again'), 'pin2')}</div>
    <span id="pin-help" role="status" style={{ fontSize: 12, color: pinsOk(v) ? 'var(--up)' : bad ? 'var(--down)' : 'var(--mut)' }}>{pinsOk(v) ? tl('PINs match · {length} digits', { length: v.pin.length }) : bad && v.pin.length >= 4 ? tl('PINs don’t match') : tl('4–8 digits')}</span>
  </div>;
}

const CNAMES = () => [tl('Blue'), tl('Green'), tl('Amber'), tl('Red'), tl('Violet'), tl('Teal')];
export const Colours = ({ value, onPick }: { value: string; onPick: (c: string) => void }) => (
  <div role="radiogroup" aria-label={tl('Colour')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <span className="label">{tl('Colour')}</span>
    <span style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: 4 }}>{UCOLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={CNAMES()[i]} className="plain" onClick={() => onPick(c)} style={{ width: 32, height: 32, borderRadius: '50%', background: c, boxShadow: value === c ? '0 0 0 2px var(--frame), 0 0 0 4px var(--fg)' : 'none' }} />)}</span>
  </div>
);
/** How someone will look in Garage. */
export const Who = ({ name, color, sub }: { name: string; color: string; sub: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, borderRadius: 14, background: 'var(--card2)' }}>
    <span aria-hidden style={{ width: 56, height: 56, flex: 'none', borderRadius: '50%', background: color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700 }}>{(name.trim() || '?')[0].toUpperCase()}</span>
    <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontWeight: 600, fontSize: 15 }}>{name.trim() || tl('Your name')}</span><span style={{ fontSize: 13, color: 'var(--mut)' }}>{sub}</span></span>
  </div>
);

export type Invite = { id: string; name: string; code: string };
/** The link to send someone, ready to copy. Shown once: the server keeps only a hash of the code. */
export function InviteLink({ x, sub }: { x: Invite; sub?: string }) {
  const box = useRef<HTMLInputElement>(null), [copied, setCopied] = useState(false);
  const copy = async () => {
    // The clipboard API only works over HTTPS; on a home network's plain http, copy the selected text instead.
    box.current?.select();
    const ok = await (navigator.clipboard?.writeText(inviteUrl(x)).then(() => true, () => false) ?? false) || document.execCommand('copy');
    setCopied(ok);
  };
  return <div className="box" style={{ width: '100%' }}>
    <span style={{ fontSize: 14 }}><b>{x.name}</b>{sub && <span className="mut"> · {sub}</span>}</span>
    <span style={{ display: 'flex', gap: 8 }}>
      <input ref={box} className="field mono" readOnly aria-label={tl('Invite link for {name}', { name: x.name })} value={inviteUrl(x)} onFocus={e => e.currentTarget.select()} style={{ flex: 1, fontSize: 12 }} />
      <button type="button" className="btn" onClick={copy} style={{ flex: 'none' }}><span aria-live="polite">{copied ? tl('Copied') : tl('Copy link')}</span></button>
    </span>
    <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Send it only to them: whoever opens it first sets the PIN. It works once, for 7 days. You can make a new one in Admin settings.')}</span>
  </div>;
}
