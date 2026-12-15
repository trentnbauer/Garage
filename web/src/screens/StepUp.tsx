// "Confirm it's you": a second factor for this session, asked before Admin settings (two-factor "Admin settings only")
// or the .env export (any two-factor requirement). Success swaps the browser's session for one marked as confirmed.
import { type FormEvent, useEffect, useState } from 'react';
import { passkeySignIn, pkError } from '../lib/passkey.ts';
import type { Store } from '../lib/store.ts';
import { Icon } from '../ui/icons.tsx';
import { card } from './AdminMail.tsx';
import { tl } from '../lib/i18n.ts';

export function StepUp({ store, why, onDone }: { store: Store; why: string; onDone?: () => void }) {
  const [t, setT] = useState<{ ticket: string; totp: boolean; passkey: boolean } | null>(null), [code, setCode] = useState(''), [err, setErr] = useState('');
  const start = async () => { const r = await store.api('POST', '/api/mfa/start'); if (r.ok) setT(r.json as { ticket: string; totp: boolean; passkey: boolean }); else setErr(r.json.error || tl('Couldn’t start.')); };
  useEffect(() => { start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per card
  const done = () => { setErr(''); onDone?.(); };
  const again = (m: string) => { setErr(m); setCode(''); if (/too long/i.test(m)) start(); }; // tickets last a few minutes
  const verify = async (e: FormEvent) => { e.preventDefault(); if (!t) return; const r = await store.loginTotp(t.ticket, code); if (r) again(r); else done(); };
  const passkey = async () => { if (!t) return; setErr(''); try { await passkeySignIn(t.ticket); await store.api('GET', '/api/state'); done(); } catch (e) { again(pkError(e)); start(); } };
  return (
    <form style={{ ...card, border: '1px solid var(--acc)' }} onSubmit={verify}>
      <div><div className="card-t">{tl('Confirm it’s you')}</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{why}</div></div>
      {t?.totp && <div style={{ display: 'flex', gap: 8, maxWidth: 360 }}>
        <input className="field" inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder={tl('6-digit code')} aria-label={tl('Authenticator code')} value={code}
          onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); setErr(''); if (v.length === 6) { const f = e.target.form; setTimeout(() => f?.requestSubmit()); } }}
          style={{ flex: 1, fontFamily: 'var(--mono)', letterSpacing: '.2em' }} />
        <button type="submit" className="btn-p" style={{ height: 40 }}>{tl('Verify')}</button>
      </div>}
      {t?.passkey && <button type="button" className="btn" onClick={passkey} style={{ alignSelf: 'flex-start' }}><Icon n="lock" s={15} />{tl('Use a passkey')}</button>}
      {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
    </form>
  );
}
