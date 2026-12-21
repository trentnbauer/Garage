import { Component, type ReactNode, useEffect, useState } from 'react';
import { Icon, type IconName } from './icons.tsx';
import { tl } from '../lib/i18n.ts';
import { appVersion } from '../lib/store.ts';

type Btn = [string, () => void];
const TONE = { mut: ['var(--card2)', 'var(--mut)'], down: ['rgba(242,104,95,.14)', 'var(--down)'], warn: ['rgba(232,176,75,.14)', 'var(--warn)'] } as const;

/** One look for every dead end: an icon, what happened, and the way out. bar: the slim Garage bar on top, so there's always a way home. */
export function ErrorScreen({ icon, tone = 'mut', title, body, buttons, onHome, children }: { icon: IconName; tone?: keyof typeof TONE; title: string; body: ReactNode; buttons: Btn[]; onHome?: () => void; children?: ReactNode }) {
  const [bg, fg] = TONE[tone];
  return (
    <div className="frame" style={{ display: 'flex', flexDirection: 'column' }}>
      {onHome && <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 24px', borderBottom: '1px solid var(--line)' }}>
        <button type="button" className="plain to-fg" onClick={onHome} style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 20 }}>{tl('Garage')}</button>
      </div>}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '40px 24px', textAlign: 'center' }}>
        <span style={{ width: 56, height: 56, borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={icon} s={24} /></span>
        <h1 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 26 }}>{title}</h1>
        <p style={{ margin: 0, maxWidth: 380, fontSize: 14, color: 'var(--mut)', lineHeight: 1.5 }}>{body}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
          {buttons.map(([label, fn], i) => <button key={label} type="button" className={i ? 'btn' : 'btn-p'} onClick={fn}>{label}</button>)}
        </div>
        {children}
      </main>
    </div>
  );
}

export const Path = ({ p }: { p: string }) => <code style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--fg)', background: 'var(--card2)', padding: '2px 6px', borderRadius: 6 }}>{p}</code>;

/** The first load got no answer and this device has no saved copy. Tries again every 10 seconds. */
export function Offline() {
  const [n, setN] = useState(10);
  useEffect(() => { const t = setInterval(() => setN(x => { if (x <= 1) location.reload(); return x - 1; }), 1000); return () => clearInterval(t); }, []);
  return <ErrorScreen icon="alert" tone="warn" title={tl('Can’t reach the Garage server')} body={tl('Check that the server is running and this device is online. Trying again in {n} s.', { n: Math.max(n, 0) })} buttons={[[tl('Try now'), () => location.reload()]]} />;
}

/** A screen that throws shows this instead of a blank page. Saved data is untouched: only that screen failed. */
export class Crashed extends Component<{ children: ReactNode; where: string; onHome: () => void }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidUpdate(prev: { where: string }) { if (prev.where !== this.props.where && this.state.err) this.setState({ err: null }); } // moving to another screen tries again
  render() {
    const { err } = this.state;
    if (!err) return this.props.children;
    const details = `${err.name}: ${err.message}\n${(err.stack || '').split('\n').slice(1, 4).map(s => s.trim()).join('\n')}\nGarage ${appVersion() || '?'} · ${location.pathname}`;
    return <ErrorScreen icon="alert" tone="down" title={tl('Something went wrong')} body={tl('This screen hit an error. Your saved changes are safe.')} buttons={[[tl('Reload'), () => location.reload()], [tl('Go to Garage'), () => { this.setState({ err: null }); this.props.onHome(); }]]} onHome={() => { this.setState({ err: null }); this.props.onHome(); }}>
      <details style={{ marginTop: 6, fontSize: 12, color: 'var(--mut)', maxWidth: 420, width: '100%', textAlign: 'left' }}>
        <summary style={{ cursor: 'pointer', textAlign: 'center' }}>{tl('Details for a bug report')}</summary>
        <pre style={{ margin: '8px 0 0', padding: 10, borderRadius: 10, background: 'var(--card2)', color: 'var(--fg)', font: '11px/1.5 var(--mono)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{details}</pre>
        <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => void navigator.clipboard?.writeText(details)}>{tl('Copy details')}</button>
      </details>
    </ErrorScreen>;
  }
}
