// Six quick slides, replayed from Settings › App › Help. New people get the getting-started list on Home instead.
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import { Icon } from '../ui/icons.tsx';
import { tl } from '../lib/i18n.ts';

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
export const installHint = () => ios() ? tl('In Safari, tap Share, then Add to Home Screen.') : tl('This browser has no install prompt. Use its menu’s Install or Add to Home Screen option, or open Garage in Chrome or Edge.');

const box: CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, width: '100%', boxSizing: 'border-box' };
const tag = (c: string, t: string) => <span style={{ flex: 'none', minWidth: 72, boxSizing: 'border-box', textAlign: 'center', fontSize: 11, padding: '3px 10px', borderRadius: 999, background: c + '22', color: c, whiteSpace: 'nowrap' }}>{t}</span>;
const line = (a: ReactNode, b: ReactNode) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>{a}<div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>{b}</div></div>;
const sub = (t: ReactNode) => <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4 }}>{t}</span>;

type Slide = { title: string; body: string; points: string[]; visual: ReactNode };
const SLIDES = (install: ReactNode): Slide[] => [
  { title: tl('Everything starts with the +'), body: tl('Fill-ups, jobs you’ve just done and odometer updates are one tap from anywhere.'), points: [tl('Tap + on Home or any car page'), tl('Opened inside a car, it uses that car'), tl('“Already done — log it” skips the board')],
    visual: <div style={box}>
      {([['fuel', tl('Fill-up'), tl('Three taps: car, fuel, full or partial')], ['check', tl('New task'), tl('To do, or already done')], ['gauge', tl('Update odometer'), tl('Keeps reminders accurate')]] as const).map(([i, t, d]) => line(<span style={{ flex: 'none', color: i === 'fuel' ? 'var(--warn)' : 'var(--mut)', display: 'flex' }}><Icon n={i} s={18} /></span>, <><b style={{ fontWeight: 600 }}>{t}</b>{sub(d)}</>))}
      <span style={{ alignSelf: 'flex-end', width: 52, height: 52, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={20} /></span>
    </div> },
  { title: tl('What needs attention, and can you drive it?'), body: tl('Due rows say what’s wrong and why it’s stuck. Limit tags tell you what the car can safely do.'), points: [tl('Done is one tap on every row'), tl('Part ordered means a job is waiting on a part'), tl('Very old records ask for a last service date')],
    visual: <div style={box}>
      {line(tag('#e8b04b', tl('Due soon')), <><b style={{ fontWeight: 600 }}>{tl('Spark plugs')}</b>{sub(tl('in 12 days'))}</>)}
      {line(tag('#f2685f', tl('Overdue')), <><b style={{ fontWeight: 600 }}>{tl('Air filter')}</b>{sub(<>{tl('4 days overdue ·')} <span style={{ color: 'var(--warn)' }}>{tl('part ordered')}</span></>)}</>)}
      {line(tag('#f2685f', tl('~11 yrs')), <><b style={{ fontWeight: 600 }}>{tl('Power steering filter')}</b>{sub(tl('Probably a stale record. Set the last service date.'))}</>)}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{[['#e8b04b', tl('Around town')], ['#f2685f', tl('Not road-safe')]].map(([c, t]) => <span key={t} style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: c, color: '#111', whiteSpace: 'nowrap' }}>⚠ {t}</span>)}</div>
      {sub(tl('Limit tags show on the car card and pin their job to the top of the board.'))}
    </div> },
  { title: tl('Needed parts, in one list'), body: tl('Home has one Shopping list for everything Needed across your cars. Each car’s Jobs → Parts tab has the full detail.'), points: [tl('Parts tab opens on Needed and Ordered'), tl('Labour is its own cost, not a part'), tl('Receipts can be scanned into the parts list')],
    visual: <div style={box}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{[tl('Needed 5'), tl('Ordered 3')].map(t => <span key={t} style={{ fontSize: 13, fontWeight: 600, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line2)', background: 'var(--card2)', whiteSpace: 'nowrap' }}>{t}</span>)}<span style={{ fontSize: 13, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--mut)', whiteSpace: 'nowrap' }}>{tl('All 66')}</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1, minWidth: 0 }}>{tl('Tie rod ends')}</span>{tag('#f2685f', tl('Needed'))}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1, minWidth: 0 }}>{tl('Labour · Wheel alignment')}</span><span className="mono">$120.00</span></div>
      {sub(tl('Labour is its own cost type, not a part.'))}
    </div> },
  { title: tl('Economy needs two full tanks'), body: tl('Garage works out L/100km once you’ve logged two full-tank fills, marked early until the third. Until then it shows no figure, only your progress.'), points: [tl('Fill-ups are a full tank unless you pick Partial'), tl('Fix a past fill from the Fuel log (pencil, then Full tank)'), tl('Fuel cost per km shows from the same point')],
    visual: <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span className="label">{tl('Before two full tanks')}</span><span className="label">{tl('1 of 2')}</span></div>
      <div><span className="mono" style={{ fontSize: 28 }}>—</span> <span className="mono mut" style={{ fontSize: 12 }}>{tl('L/100km')}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 4 }}>{[1, 0].map((on, i) => <span key={i} style={{ height: 4, borderRadius: 2, background: on ? 'var(--up)' : 'var(--line2)' }} />)}</div>
      {sub(tl('No estimate shown yet.'))}
    </div> },
  { title: tl('Work out a fault, one step at a time'), body: tl('Each job has a Diagnosis feed. Pick the entry type that fits what you’re writing, so you can read the story back later.'), points: [tl('Observation → Test → Result → Repair'), tl('Note is for everything else'), tl('Automatic updates are folded away')],
    visual: <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
      {([['#4fc3d9', tl('Observation'), tl('What you notice'), tl('Smells rich at idle once warm.')], ['#5b84ff', tl('Test'), tl('What you check'), tl('Vacuum at idle = 17 inHg (17–21). Numbers with a range are flagged.')], ['#b48cff', tl('Result'), tl('What the tests show'), tl('Fuel pressure regulator is leaking.')], ['#3fcf8e', tl('Repair'), tl('What will fix it'), tl('Replace the regulator, then re-test.')], ['var(--fg)', tl('Note'), tl('Anything else'), tl('Ordered the part. @ mentions a person or task.')]] as const).map(([c, t, w, q]) => (
        <div key={t} style={{ display: 'flex', gap: 12, padding: '10px 14px', borderRadius: 12, background: 'var(--card)', border: '1px solid var(--line)' }}>
          <span style={{ flex: 'none', width: 3, borderRadius: 2, background: c }} />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}><span className="mono" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: c }}>{tl(t)}</span><b style={{ fontWeight: 600, fontSize: 14 }}>{w}</b></div>
            {sub('“' + q + '”')}
          </div>
        </div>))}
    </div> },
  { title: tl('Install Garage as an app'), body: tl('Install it so Garage opens in its own window, one tap from your home screen, dock or taskbar.'), points: [tl('Chrome and Edge show an install prompt'), tl('iPhone: Share, then Add to Home Screen'), tl('You can skip this and do it later')], visual: install },
];

export function Tour({ nav, narrow }: { nav: Nav; narrow: boolean }) {
  const [i, setI] = useState(0);
  const [canPrompt, setCanPrompt] = useState(!!bip), [msg, setMsg] = useState('');
  useEffect(() => { const h = () => setCanPrompt(true); window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);

  const done = () => nav.go({ tour: false });
  const install = async () => {
    const r = await promptInstall(); setCanPrompt(false);
    if (r === 'accepted') done(); else setMsg(tl('No problem. You can install it later from the browser menu.'));
  };

  const installVisual = <div style={box}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <span style={{ flex: 'none', width: 56, height: 56, borderRadius: 14, background: 'var(--fg)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>G</span>
      <div style={{ minWidth: 0 }}><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{tl('Garage')}</div>{sub(location.host)}</div>
    </div>
    <div style={{ padding: 14, borderRadius: 12, background: 'var(--card2)', fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>
      {installed() ? tl('Garage is already installed on this device.')
        : canPrompt ? tl('Install Garage opens your browser’s install prompt.')
        : ios() ? <>{tl('On iPhone or iPad (Safari): tap Share')} <Icon n="upload" s={13} />{tl(', then')} <b style={{ color: 'var(--fg)' }}>{tl('Add to Home Screen')}</b>.</>
        : <>{tl('This browser has no install prompt. Bookmark Garage with')} <span className="mono" style={{ color: 'var(--fg)' }}>{tl('Ctrl + D')}</span> (<span className="mono" style={{ color: 'var(--fg)' }}>⌘ + D</span> {tl('on a Mac), or open it in Chrome or Edge to install.')}</>}
    </div>
    {msg && <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{msg}</span>}
  </div>;

  const slides = SLIDES(installVisual), last = i === slides.length - 1;
  const s = slides[i];

  const next = last ? (canPrompt && !installed() ? install : done) : () => setI(i + 1);
  const nextLabel = last ? (canPrompt && !installed() ? tl('Install Garage') : tl('Finish')) : tl('Next');
  const skipLabel = last ? tl('Not now') : tl('Skip tour');
  const dots = <div aria-label={tl('Slide {x} of {length}', { x: i + 1, length: slides.length })} style={{ display: 'flex', gap: 6 }}>{slides.map((_, k) => <span key={k} style={{ width: k === i ? 22 : 7, height: 7, borderRadius: 4, background: k === i ? 'var(--fg)' : 'var(--line2)' }} />)}</div>;
  const logo = <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><span style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--fg)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</span><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Garage')}</span></div>;
  const copy = <>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span className="label" style={{ letterSpacing: '.14em' }}>{tl('Quick tour · {x} of {length}', { x: i + 1, length: slides.length })}</span>
      <h1 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 30 : 40, lineHeight: 1.1, textWrap: 'balance' } as CSSProperties}>{s.title}</h1>
      <p style={{ margin: 0, fontSize: 15, color: 'var(--mut)', lineHeight: 1.6 }}>{s.body}</p>
    </div>
  </>;
  const points = <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
    {s.points.map(p => <li key={p} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45 }}><Icon n="check" s={14} style={{ flex: 'none', marginTop: 3, color: 'var(--up)' }} /><span>{p}</span></li>)}
  </ul>;
  const btns = <>
    <button type="button" className={narrow ? 'btn' : 'plain to-fg'} onClick={done} style={narrow ? { height: 44, flex: 1, justifyContent: 'center' } : { fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{skipLabel}</button>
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
