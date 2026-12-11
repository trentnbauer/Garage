// Shown once per person after sign-in (and after first-time setup): their driving defaults, then six quick slides.
// Replay from Settings › App › Help. Finishing or skipping marks it seen (User.seenTour).
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, type User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { Icon } from '../ui/icons.tsx';
import { Chips, Choice, USE } from '../ui/Stepped.tsx';
import { partUnits } from './Onboarding.tsx';

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
// Chrome and Edge offer installing once; keep the offer for the last slide.
let bip: BIP | null = null;
if (typeof window !== 'undefined') window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e as BIP; });

const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
export const installed = () => typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;

/** Opens the browser's install prompt: its outcome, or null when this browser offers none (yet). Also used by the account menu. */
export async function promptInstall() {
  if (!bip) return null;
  await bip.prompt(); const r = await bip.userChoice; bip = null;
  return r.outcome;
}
export const installHint = () => ios() ? 'In Safari, tap Share, then Add to Home Screen.' : 'This browser has no install prompt. Use its menu’s Install or Add to Home Screen option, or open Garage in Chrome or Edge.';

const box: CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, width: '100%', boxSizing: 'border-box' };
const tag = (c: string, t: string) => <span style={{ flex: 'none', minWidth: 72, boxSizing: 'border-box', textAlign: 'center', fontSize: 11, padding: '3px 10px', borderRadius: 999, background: c + '22', color: c, whiteSpace: 'nowrap' }}>{t}</span>;
const line = (a: ReactNode, b: ReactNode) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>{a}<div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>{b}</div></div>;
const sub = (t: ReactNode) => <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4 }}>{t}</span>;

type Slide = { kicker?: string; title: string; body: string; points: string[]; visual: ReactNode };
const SLIDES = (install: ReactNode): Slide[] => [
  { title: 'Everything starts with the +', body: 'Fill-ups, jobs you’ve just done and odometer updates are one tap from anywhere.', points: ['Tap + on Home or any car page', 'Opened inside a car, it uses that car', '“Already done — log it” skips the board'],
    visual: <div style={box}>
      {([['fuel', 'Fill-up', 'Three taps: car, fuel, full or partial'], ['check', 'New task', 'To do, or already done'], ['gauge', 'Update odometer', 'Keeps reminders accurate']] as const).map(([i, t, d]) => line(<span style={{ flex: 'none', color: i === 'fuel' ? 'var(--warn)' : 'var(--mut)', display: 'flex' }}><Icon n={i} s={18} /></span>, <><b style={{ fontWeight: 600 }}>{t}</b>{sub(d)}</>))}
      <span style={{ alignSelf: 'flex-end', width: 52, height: 52, borderRadius: '50%', background: 'var(--warn)', color: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="x" s={20} /></span>
    </div> },
  { title: 'What needs attention, and can you drive it?', body: 'Due rows say what’s wrong and why it’s stuck. Limit tags tell you what the car can safely do.', points: ['Done is one tap on every row', 'Part ordered means a job is waiting on a part', 'Very old records ask for a last service date'],
    visual: <div style={box}>
      {line(tag('#e8b04b', 'Due soon'), <><b style={{ fontWeight: 600 }}>Spark plugs</b>{sub('in 12 days')}</>)}
      {line(tag('#f2685f', 'Overdue'), <><b style={{ fontWeight: 600 }}>Air filter</b>{sub(<>4 days overdue · <span style={{ color: 'var(--warn)' }}>part ordered</span></>)}</>)}
      {line(tag('#f2685f', '~11 yrs'), <><b style={{ fontWeight: 600 }}>Power steering filter</b>{sub('Probably a stale record. Set the last service date.')}</>)}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{[['#e8b04b', 'Around town only'], ['#f2685f', 'Not road-safe']].map(([c, t]) => <span key={t} style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: c, color: '#111', whiteSpace: 'nowrap' }}>⚠ {t}</span>)}</div>
      {sub('Limit tags show on the car card and pin their job to the top of the board.')}
    </div> },
  { title: 'Needed parts, in one list', body: 'Home has one Shopping list for everything Needed across your cars. Each car’s Jobs → Parts tab has the full detail.', points: ['Parts tab opens on Needed and Ordered', 'Labour is its own cost, not a part', 'Receipts can be scanned into the parts list'],
    visual: <div style={box}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{['Needed 5', 'Ordered 3'].map(t => <span key={t} style={{ fontSize: 13, fontWeight: 600, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line2)', background: 'var(--card2)', whiteSpace: 'nowrap' }}>{t}</span>)}<span style={{ fontSize: 13, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--mut)', whiteSpace: 'nowrap' }}>All 66</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1, minWidth: 0 }}>Tie rod ends</span>{tag('#f2685f', 'Needed')}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1, minWidth: 0 }}>Labour · Wheel alignment</span><span className="mono">$120.00</span></div>
      {sub('Labour is its own cost type, not a part.')}
    </div> },
  { title: 'Economy needs three full tanks', body: 'Garage works out L/100km once you’ve logged three full-tank fills. Until then it shows no figure, only your progress.', points: ['Fill-ups default to partial; tick Full tank when you fill up', 'Fix a past fill from the Fuel log (pencil, then Full tank)', 'Fuel cost per km works from day one'],
    visual: <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span className="label">Before three full tanks</span><span className="label">1 of 3</span></div>
      <div><span className="mono" style={{ fontSize: 28 }}>—</span> <span className="mono mut" style={{ fontSize: 12 }}>L/100km</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 4 }}>{[1, 0, 0].map((on, i) => <span key={i} style={{ height: 4, borderRadius: 2, background: on ? 'var(--up)' : 'var(--line2)' }} />)}</div>
      {sub('No estimate shown yet.')}
    </div> },
  { title: 'Work out a fault, one step at a time', body: 'Each job has a Diagnosis feed. Pick the entry type that fits what you’re writing, so you can read the story back later.', points: ['Observation → Test → Result → Repair', 'Note is for everything else', 'Automatic updates are folded away'],
    visual: <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
      {([['#4fc3d9', 'Observation', 'What you notice', 'Smells rich at idle once warm.'], ['#5b84ff', 'Test', 'What you check', 'Vacuum at idle = 17 inHg (17–21). Numbers with a range are flagged.'], ['#b48cff', 'Result', 'What the tests show', 'Fuel pressure regulator is leaking.'], ['#3fcf8e', 'Repair', 'What will fix it', 'Replace the regulator, then re-test.'], ['var(--fg)', 'Note', 'Anything else', 'Ordered the part. @ mentions a person or task.']] as const).map(([c, t, w, q]) => (
        <div key={t} style={{ display: 'flex', gap: 12, padding: '10px 14px', borderRadius: 12, background: 'var(--card)', border: '1px solid var(--line)' }}>
          <span style={{ flex: 'none', width: 3, borderRadius: 2, background: c }} />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}><span className="mono" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: c }}>{t}</span><b style={{ fontWeight: 600, fontSize: 14 }}>{w}</b></div>
            {sub('“' + q + '”')}
          </div>
        </div>))}
    </div> },
  { title: 'Install Garage as an app', body: 'Install it so Garage opens in its own window, one tap from your home screen, dock or taskbar.', points: ['Chrome and Edge show an install prompt', 'iPhone: Share, then Add to Home Screen', 'You can skip this and do it later'], visual: install },
];

export function Tour({ store, me, calc, nav, narrow, replay }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean; replay: boolean }) {
  const g = calc.g, live = g.vehicles.filter(v => !v.sold);
  // Replaying skips the defaults step: those live in Settings.
  const [i, setI] = useState(replay ? 0 : -1);
  const [daily, setDaily] = useState(() => (live.find(v => v.usage === 'daily') || live[0])?.id || '');
  const units0 = me.partUnits ? (me.partUnits.includes('qt') ? (me.partUnits.includes('L') ? 'both' : 'imperial') : 'metric') : g.settings.units === 'mi' ? 'imperial' : 'metric';
  const [units, setUnits] = useState<'metric' | 'imperial' | 'both'>(units0);
  const [canPrompt, setCanPrompt] = useState(!!bip), [msg, setMsg] = useState('');
  useEffect(() => { const h = () => setCanPrompt(true); window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);

  const done = () => { if (!me.seenTour) void store.api('POST', '/api/me', { seenTour: true }); nav.go({ tour: false }); };
  const pickCar = live.length > 0 && me.role !== 'viewer'; // a view-only person can't change which car is the daily
  const saveDefaults = () => {
    if (pickCar && daily && live.find(v => v.id === daily)?.usage !== 'daily')
      store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(v => (v.id === daily ? { ...v, usage: 'daily' } : v.usage === 'daily' && !v.sold ? { ...v, usage: 'weekend' } : v)) }));
    if (units !== units0 || !me.partUnits) void store.api('POST', '/api/me', { partUnits: partUnits(units) });
    setI(0);
  };
  const install = async () => {
    const r = await promptInstall(); setCanPrompt(false);
    if (r === 'accepted') done(); else setMsg('No problem. You can install it later from the browser menu.');
  };

  const installVisual = <div style={box}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <span style={{ flex: 'none', width: 56, height: 56, borderRadius: 14, background: 'var(--fg)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>G</span>
      <div style={{ minWidth: 0 }}><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>Garage</div>{sub(location.host)}</div>
    </div>
    <div style={{ padding: 14, borderRadius: 12, background: 'var(--card2)', fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>
      {installed() ? 'Garage is already installed on this device.'
        : canPrompt ? 'Install Garage opens your browser’s install prompt.'
        : ios() ? <>On iPhone or iPad (Safari): tap Share <Icon n="upload" s={13} />, then <b style={{ color: 'var(--fg)' }}>Add to Home Screen</b>.</>
        : <>This browser has no install prompt. Bookmark Garage with <span className="mono" style={{ color: 'var(--fg)' }}>Ctrl + D</span> (<span className="mono" style={{ color: 'var(--fg)' }}>⌘ + D</span> on a Mac), or open it in Chrome or Edge to install.</>}
    </div>
    {msg && <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{msg}</span>}
  </div>;

  const slides = SLIDES(installVisual), last = i === slides.length - 1;
  const s: Slide = i < 0 ? {
    kicker: 'Your preferences', ...(pickCar ? { title: live.length > 1 ? 'Which car do you drive most?' : 'Your driving defaults', body: 'Sets which car Fill-up and quick-log start on when you’re on Home, and your part units.' } : { title: 'Your part units', body: 'How part sizes and quantities are shown to you.' }), points: ['Change any time in Settings', 'Asked of every new person, admin or invited', 'Cars you add later can be set as daily'],
    visual: <div style={box}>
      {pickCar && <>
        <span className="label">Which car do you drive most?</span>
        <div role="radiogroup" aria-label="Car you drive most" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {live.map(v => <Choice key={v.id} on={daily === v.id} onClick={() => setDaily(v.id)} title={<span style={{ fontFamily: 'var(--serif)', fontSize: 18 }}>{v.nickname || v.model}</span>} sub={daily === v.id ? 'Daily' : USE[v.usage || 'weekend'] || 'Weekend'} right={daily === v.id ? <Icon n="check" s={16} style={{ color: 'var(--up)' }} /> : undefined} />)}
        </div>
        {sub('Fill-up and quick-log start on this car when you’re on Home.')}
      </>}
      <span className="label">Part units</span>
      <Chips label="Part units" value={units} opts={[['metric', 'Metric'], ['imperial', 'Imperial'], ['both', 'Both']]} onPick={setUnits} />
    </div>,
  } : slides[i];

  const next = i < 0 ? saveDefaults : last ? (canPrompt && !installed() ? install : done) : () => setI(i + 1);
  const nextLabel = i < 0 ? 'Continue' : last ? (canPrompt && !installed() ? 'Install Garage' : 'Finish') : 'Next';
  const skipLabel = i < 0 ? '' : last ? 'Not now' : 'Skip tour';
  const dots = i >= 0 && <div aria-label={`Slide ${i + 1} of ${slides.length}`} style={{ display: 'flex', gap: 6 }}>{slides.map((_, k) => <span key={k} style={{ width: k === i ? 22 : 7, height: 7, borderRadius: 4, background: k === i ? 'var(--fg)' : 'var(--line2)' }} />)}</div>;
  const logo = <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><span style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--fg)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</span><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>Garage</span></div>;
  const copy = <>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span className="label" style={{ letterSpacing: '.14em' }}>{s.kicker || `Quick tour · ${i + 1} of ${slides.length}`}</span>
      <h1 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 30 : 40, lineHeight: 1.1, textWrap: 'balance' } as CSSProperties}>{s.title}</h1>
      <p style={{ margin: 0, fontSize: 15, color: 'var(--mut)', lineHeight: 1.6 }}>{s.body}</p>
    </div>
  </>;
  const points = <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
    {s.points.map(p => <li key={p} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45 }}><Icon n="check" s={14} style={{ flex: 'none', marginTop: 3, color: 'var(--up)' }} /><span>{p}</span></li>)}
  </ul>;
  const btns = <>
    {skipLabel ? <button type="button" className={narrow ? 'btn' : 'plain to-fg'} onClick={done} style={narrow ? { height: 44, flex: 1, justifyContent: 'center' } : { fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{skipLabel}</button> : null}
    <button type="button" className="btn-p" onClick={next} style={{ height: 44, padding: '0 22px', flex: narrow ? 1 : 'none', justifyContent: 'center', whiteSpace: 'nowrap', marginLeft: narrow ? undefined : 'auto' }}>{nextLabel}</button>
  </>;

  if (narrow) return (
    <div className="frame" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, padding: '20px 16px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {logo}{copy}{s.visual}{points}{dots}
      </div>
      <div style={{ position: 'sticky', bottom: 0, display: 'flex', gap: 10, padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', background: 'var(--bg)', borderTop: '1px solid var(--line)' }}>{btns}</div>
    </div>
  );
  return (
    <div className="frame" style={{ display: 'flex', minHeight: '100vh' }}>
      <div style={{ flex: '1 1 50%', minWidth: 0, padding: '48px clamp(32px,5vw,64px)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 24, maxWidth: 620, marginLeft: 'auto' }}>
        {logo}{copy}{points}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>{dots}<div style={{ display: 'flex', alignItems: 'center', gap: 16, marginLeft: 'auto' }}>{btns}</div></div>
      </div>
      <div style={{ flex: '1 1 50%', minWidth: 0, display: 'flex', alignItems: 'center', padding: '48px clamp(32px,4vw,56px)', background: 'var(--card)', borderLeft: '1px solid var(--line)' }}>
        <div style={{ width: '100%', maxWidth: 440 }}>{s.visual}</div>
      </div>
    </div>
  );
}
