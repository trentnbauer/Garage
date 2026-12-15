// Turnstile, when the server holds this IP for a captcha (too many failed sign-ins, scanning or a flood): pass it to carry on.
import { useEffect, useRef, useState } from 'react';
import type { Store } from '../lib/store.ts';
import { tl } from '../lib/i18n.ts';

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };
let loading: Promise<TS> | null = null;
const loadTs = () => (loading ||= new Promise<TS>((ok, no) => {
  const w = window as unknown as { turnstile?: TS; garageTs?: () => void };
  w.garageTs = () => ok(w.turnstile!);
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=garageTs'; s.async = true;
  s.onerror = () => { loading = null; s.remove(); no(new Error(tl('Turnstile didn’t load'))); };
  document.head.appendChild(s);
}));

export function Challenge({ store }: { store: Store }) {
  const box = useRef<HTMLDivElement>(null), [err, setErr] = useState('');
  const { challenge, solve } = store;
  useEffect(() => {
    let id = '', ts: TS | null = null, on = true;
    loadTs().then(t => {
      if (!on || !box.current) return;
      ts = t;
      id = t.render(box.current, { sitekey: challenge, theme: 'auto', callback: async (token: string) => { const e = await solve(token); if (e && on) { setErr(e); t.reset(id); } } });
    }).catch(() => { if (on) setErr(tl('Couldn’t load the check from Cloudflare. Check your connection, then reload the page.')); });
    return () => { on = false; if (ts && id) ts.remove(id); };
  }, [challenge, solve]);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Quick check')} style={{ width: 'min(420px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow)' }}>
        <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Quick check')}</div>
        <div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('A lot of failed or unusual requests came from your network, so Garage needs to know you’re a person before you carry on.')}</div>
        <div ref={box} style={{ minHeight: 65 }} />
        {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
      </div>
    </div>
  );
}
