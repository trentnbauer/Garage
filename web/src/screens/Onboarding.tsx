// First-run setup (#16): shown while the garage has no people. Steps 1–2 sit in the sign-in frame; step 3 hands off.
import { type CSSProperties, type FormEvent, useState } from 'react';
import type { Nav } from '../App.tsx';
import { accentTheme, type Calc, UCOLORS, UNITS, type User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { Icon } from '../ui/icons.tsx';
import { Migrate } from '../ui/Migrate.tsx';
import { vehicleForm } from '../ui/Dialogs.tsx';
import { ACC, Seg } from './Settings.tsx';
import { tl } from '../lib/i18n.ts';

// Part units for the chosen system, plus the count units (each, pair, set, kit).
export const partUnits = (sys: string) => UNITS.filter(x => x.u && (x.sys === 'count' || sys === 'both' || x.sys === sys)).map(x => x.u);

const STEPS: [string, string][] = [[tl('Admin account'), tl('You, with a PIN. Admins manage people and settings.')], [tl('Your garage'), tl('Units, currency, fuel price, driver’s side and accent colour.')], [tl('First car'), tl('Add one now, or import from LubeLogger.')]];
const vars = (hex: string) => { const t = accentTheme(hex); return { '--acc': t.acc, '--accs': t.accs, '--accfg': t.fg } as CSSProperties; };

export function Onboarding({ store, onDone }: { store: Store; onDone: () => void }) {
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', pin: '', pin2: '', color: UCOLORS[0], email: '', units: 'km', currency: '$', accent: '', fuelCents: false, driverSide: 'right' as 'left' | 'right', parts: '' });
  const up = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setErr(''); };
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8);
  const match = f.pin.length >= 4 && f.pin === f.pin2;
  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr(tl('Enter your name.'));
    if (f.pin.length < 4) return setErr(tl('Use 4–8 digits for the PIN.'));
    if (!match) return setErr(tl('The PINs don’t match.'));
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr(tl('That email doesn’t look right.'));
    setStep(1);
  };
  const finish = async () => {
    setBusy(true); onDone();
    const r = await store.setup({ name: f.name.trim(), pin: f.pin, color: f.color, email: f.email.trim(), settings: { units: f.units, currency: f.currency, accent: f.accent, fuelCents: f.fuelCents, driverSide: f.driverSide }, partUnits: partUnits(f.parts || (f.units === 'mi' ? 'imperial' : 'metric')) });
    setBusy(false); if (r) setErr(r);
  };
  const lab = { display: 'flex', flexDirection: 'column' as const, gap: 6 };
  const pinStyle = { fontFamily: 'var(--mono)', letterSpacing: '.3em' };

  return (
    <div className="frame" style={{ display: 'flex', flexWrap: 'wrap-reverse', alignContent: 'stretch', ...(step ? vars(f.accent) : {}) }}>
      <div style={{ flex: '1 1 440px', minWidth: 0, padding: '48px clamp(24px,5vw,64px)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 32, background: 'radial-gradient(90% 60% at 0% 0%, var(--accs), transparent 70%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 20 }}>G</span>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>{tl('Garage')}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 520 }}>
          <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 'clamp(32px,3.4vw,44px)', lineHeight: 1.08, textWrap: 'balance' } as CSSProperties}>{tl('Every car you keep, and everything you’ve done to it.')}</div>
          <div style={{ fontSize: 15, color: 'var(--mut)', lineHeight: 1.6 }}>{tl('Let’s set up your garage. It takes about a minute, and you can change all of it later in Settings.')}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 420 }}>
          {STEPS.map(([t, d], i) => (
            <div key={t} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '12px 0' }}>
              <span className="mono" style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, ...(i < step ? { background: 'color-mix(in srgb, var(--up) 13%, transparent)', color: 'var(--up)' } : i === step ? { background: 'var(--acc)', color: 'var(--accfg)' } : { background: 'var(--accs)', color: 'var(--mut)' }) }}>{i < step ? <Icon n="check" s={16} w={2.4} /> : i + 1}</span>
              <div><div style={{ fontSize: 14, fontWeight: 600, color: i > step ? 'var(--mut)' : undefined }}>{t}</div><div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{i === 0 && step > 0 ? tl('{trim} · PIN set', { trim: f.name.trim() }) : d}</div></div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="label" style={{ letterSpacing: '.14em' }}>{tl('Your data')}</span>
          <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Runs on your own server. Nothing leaves it unless you turn on AI help or email.')}</span>
        </div>
      </div>

      <div style={{ flex: '1 1 440px', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 32px', background: 'var(--card)', borderLeft: '1px solid var(--line)' }}>
        {step === 0 ? (
          <form onSubmit={next} style={{ width: 'min(480px,100%)', display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div><div className="kicker">{tl('Set up · Step 1 of 3')}</div><div className="title" style={{ marginTop: 6 }}>{tl('Create the admin account')}</div></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, borderRadius: 14, background: 'var(--card2)' }}>
              <span style={{ width: 64, height: 64, flex: 'none', borderRadius: '50%', background: f.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 700 }}>{(f.name.trim() || '?')[0].toUpperCase()}</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><span style={{ fontWeight: 600, fontSize: 15 }}>{f.name.trim() || tl('Your name')}</span><span style={{ fontSize: 11, color: 'var(--mut)' }}>{tl('Admin · PIN')}</span></div>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--mut)' }}>{tl('How you’ll appear')}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={lab}><span className="label">{tl('Name')}</span><input className="field" autoFocus autoComplete="name" value={f.name} onChange={e => up({ name: e.target.value })} /></label>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
                <label style={lab}><span className="label">{tl('PIN')}</span><input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={f.pin} onChange={e => up({ pin: digits(e.target.value) })} style={pinStyle} /></label>
                <label style={lab}><span className="label">{tl('Confirm PIN')}</span><input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={f.pin2} onChange={e => up({ pin2: digits(e.target.value) })} style={pinStyle} /></label>
              </div>
              {f.pin2 && <span role="status" style={{ fontSize: 12, color: match ? 'var(--up)' : f.pin2.length >= f.pin.length ? 'var(--down)' : 'var(--mut)' }}>{match ? tl('PINs match · {length} digits', { length: f.pin.length }) : f.pin2.length >= f.pin.length ? tl('PINs don’t match') : tl('4–8 digits')}</span>}
              <div role="radiogroup" aria-label={tl('Colour')} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="label">{tl('Colour')}</span>
                {UCOLORS.map(c => <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={c} className="plain" onClick={() => up({ color: c })} style={{ width: 24, height: 24, borderRadius: '50%', background: c, boxShadow: f.color === c ? '0 0 0 2px var(--fg)' : 'none' }} />)}
              </div>
              <label style={lab}><span className="label">{tl('Email (optional)')}</span><input className="field" type="email" autoComplete="email" placeholder={tl('For reminder emails and OAuth2 sign-in later')} value={f.email} onChange={e => up({ email: e.target.value })} /></label>
            </div>
            {err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{err}</span>}
            <div><button type="submit" className="btn-p" style={{ padding: '0 20px' }}>{tl('Continue')}<Icon n="arrow" s={14} /></button></div>
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('Shown only while the garage has no people. Authenticator apps and passkeys can be added later in Settings › Two-factor sign-in.')}</span>
          </form>
        ) : (
          <div style={{ width: 'min(480px,100%)', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div><div className="kicker">{tl('Set up · Step 2 of 3')}</div><div className="title" style={{ marginTop: 6 }}>{tl('Your garage')}</div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {([['Distance', tl('Odometer, intervals and economy'), <Seg mono value={f.units} opts={[['mi', 'mi'], ['km', 'km']]} onPick={v => up({ units: v })} />],
                ['Currency', tl('Costs and totals'), <Seg mono value={f.currency} opts={[['$', '$'], ['€', '€'], ['£', '£']]} onPick={v => up({ currency: v })} />],
                [tl('Fuel price'), tl('Per {x}, in dollars or cents', { x: f.units === 'mi' ? 'gallon' : 'litre' }), <Seg mono value={f.fuelCents ? 'c' : 'd'} opts={[['d', f.currency + '1.899'], ['c', '189.9¢']]} onPick={v => up({ fuelCents: v === 'c' })} />],
                [tl('Part units'), tl('For quantities on parts lists. Change per person in Settings'), <Seg value={f.parts || (f.units === 'mi' ? 'imperial' : 'metric')} opts={[['metric', tl('Metric')], ['imperial', tl('Imperial')], ['both', tl('Both')]]} onPick={v => up({ parts: v })} />],
                [tl('The driver sits on the'), tl('For most of your cars. Each car can set its own'), <Seg value={f.driverSide} opts={[['right', tl('Right')], ['left', tl('Left')]]} onPick={v => up({ driverSide: v })} />],
                [tl('Accent colour'), tl('Previewed on this page'), <div role="radiogroup" aria-label={tl('Accent colour')} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{ACC.map(([n, c]) => <button key={n} type="button" role="radio" aria-checked={f.accent === c} aria-label={n} title={n} className="plain" onClick={() => up({ accent: c })} style={{ width: 26, height: 26, borderRadius: '50%', background: c || '#ececec', boxShadow: f.accent === c ? '0 0 0 2px var(--card), 0 0 0 4px var(--fg)' : 'none' }} />)}</div>]] as [string, string, JSX.Element][]).map(([t, h, ctl]) => (
                <div key={t} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><div style={{ fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{h}</div></div>{ctl}</div>
              ))}
            </div>
            {err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{err}</span>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn-p" disabled={busy} onClick={finish} style={{ padding: '0 20px' }}>{busy ? tl('Setting up…') : tl('Continue')}<Icon n="arrow" s={14} /></button>
              <button type="button" className="btn" onClick={() => setStep(0)} style={{ boxSizing: 'border-box', height: 40, padding: '0 18px', fontSize: 14 }}>{tl('Back')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const CUR: Record<string, string> = { $: 'dollars', '€': 'euros', '£': 'pounds' };

/** Step 3: the garage is ready. Add a car, import from LubeLogger, or skip to an empty Home. */
export function Welcome({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const [mig, setMig] = useState(false), s = calc.g.settings;
  const accent = (ACC.find(a => a[1] === (s.accent || ''))?.[0] || 'custom').toLowerCase();
  const home = { view: 'home' as const, welcome: false };
  const choice = (primary: boolean, icon: 'car' | 'download', t: string, d: string, go: () => void) => (
    <button type="button" className="plain" onClick={go} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 18, borderRadius: 18, border: `2px solid ${primary ? 'var(--acc)' : 'var(--line)'}`, background: primary ? 'color-mix(in srgb, var(--acc) 8%, transparent)' : 'var(--card)' }}>
      <span style={{ width: 44, height: 44, flex: 'none', borderRadius: 12, background: primary ? 'var(--acc)' : 'var(--card2)', color: primary ? 'var(--accfg)' : 'var(--fg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={icon} s={primary ? 22 : 20} /></span>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{t}</span><span style={{ display: 'block', fontSize: 13, color: 'var(--mut)' }}>{d}</span></span>
      <Icon n="arrow" s={18} style={{ opacity: primary ? 1 : 0.6, flex: 'none' }} />
    </button>
  );
  return (
    <div className="frame" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: narrow ? '20px 16px' : '28px 40px' }}>
        <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 16 }}>G</span>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{tl('Garage')}</span>
        <span className="mono" style={{ marginLeft: 'auto', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)' }}>{tl('First-time setup')}</span>
      </div>
      <div style={{ width: 'min(560px, 100% - 32px)', display: 'flex', flexDirection: 'column', gap: 28, marginTop: 24, paddingBottom: 48 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {['1 · You ✓', '2 · Garage ✓', '3 · First car'].map((t, i) => <div key={t} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span style={{ height: 4, borderRadius: 2, background: 'var(--acc)' }} /><span className="label" style={{ color: i === 2 ? 'var(--fg)' : undefined }}>{t}</span></div>)}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 34 : 44, lineHeight: 1.08 }}>{tl('Your garage is ready, {name}.', { name: me.name })}</div>
          <div style={{ fontSize: 15, color: 'var(--mut)', lineHeight: 1.6 }}>{tl('{x}, {x2}, {accent} accent. Now park something in it.', { x: s.units === 'mi' ? tl('Miles') : tl('Kilometres'), x2: CUR[s.currency] || s.currency, accent })}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {choice(true, 'car', tl('Add your first car'), tl('Make, model, rego and odometer. About 30 seconds.'), () => { nav.go(home); nav.open({ kind: 'vehicle', form: vehicleForm() }); })}
          {choice(false, 'download', tl('Import from LubeLogger'), tl('Bring vehicles, service records, fuel and reminders across.'), () => setMig(true))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingTop: 6, flexWrap: 'wrap' }}>
          <button type="button" className="plain to-fg" onClick={() => nav.go(home)} style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Skip for now, go to an empty garage')}</button>
          <button type="button" className="plain dim" onClick={() => nav.go({ view: 'admin', adminTab: 'people', welcome: false })} style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--acc)' }}>{tl('Invite people in Admin settings')}</button>
        </div>
      </div>
      {mig && <Migrate calc={calc} store={store} me={me} onClose={() => { setMig(false); if (calc.g.vehicles.length) nav.go(home); }} />}
    </div>
  );
}
