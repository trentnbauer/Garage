// Admin settings → CrowdSec (#49): the bouncer that blocks banned IPs, and the sign-in failure log CrowdSec reads.
import { useState } from 'react';
import type { Nav } from '../App.tsx';
import type { CsCfg, Garage } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { card, Field, Head, lab, Line, Locked, mono, Secret } from './AdminMail.tsx';
import { Seg } from './Settings.tsx';

const CS0: CsCfg = { enabled: true, lapiUrl: '', proxies: '', failure: 'pass', logAuth: false, hasKey: false };
export const csStatus = (g: Garage): [string, string] => { const c = { ...CS0, ...g.crowdsec }; return !c.enabled || (!c.lapiUrl && !c.hasKey) ? ['Off', '#8d9099'] : c.lapiUrl && c.hasKey ? ['On', '#3fcf8e'] : ['Needs setup', '#e8b04b']; };

export function CrowdSecTab({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const c = { ...CS0, ...g.crowdsec };
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const put = async (p: Partial<CsCfg> & { key?: string | null }) => { setRes(null); const r = await store.api('PUT', '/api/admin/crowdsec', p); if (!r.ok) setRes({ ok: false, text: r.json.error || 'Couldn’t save.' }); return r.ok; };
  const test = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', '/api/admin/crowdsec/test');
    setBusy(false); setRes(r.ok ? { ok: true, text: 'Connected · CrowdSec accepted the bouncer key.' } : { ok: false, text: r.json.error || 'Couldn’t reach CrowdSec.' });
  };
  return (
    <div style={card}>
      <Head title="CrowdSec" hint="Blocks IP addresses your CrowdSec Security Engine has banned, and logs failed sign-ins for it to act on." st={csStatus(g)} />
      <Locked g={g} re={/^CROWDSEC_/} />
      <Line label="Block banned IPs" hint="Every request is checked against CrowdSec's live decisions (cached for a second)" on={c.enabled} flip={() => put({ enabled: !c.enabled })} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
        <label style={lab}><span className="label">LAPI URL</span><Field value={c.lapiUrl} placeholder="http://crowdsec:8080" style={mono} onSave={v => put({ lapiUrl: v.trim() })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>Use TLS or a trusted private network.</span></label>
        <Secret label="Bouncer key" saved={c.hasKey} ph="cscli bouncers add garage" keep="Kept on this server only, never shown again." onSave={v => put({ key: v.trim() })}
          onRemove={() => nav.ask({ title: 'Remove the bouncer key?', body: 'Garage stops checking CrowdSec until you add it again.', label: 'Remove key', fn: () => { put({ key: null }); } })} />
      </div>
      <label style={lab}><span className="label">Trusted proxies</span><Field value={c.proxies} placeholder="Only if Garage sits behind a reverse proxy, e.g. 172.18.0.2" style={mono} onSave={v => put({ proxies: v })} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>Exact proxy IPs, comma separated. Garage reads X-Forwarded-For only from these, so never list an address anyone else can connect from.</span></label>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>If CrowdSec can't be reached</div><div style={{ fontSize: 12, color: c.failure === 'ban' ? 'var(--warn)' : 'var(--mut)' }}>{c.failure === 'ban' ? 'Everyone is blocked, you included, until it answers again.' : 'Requests are let through. Safer for staying signed in.'}</div></div>
        <Seg value={c.failure} opts={[['pass', 'Let through'], ['ban', 'Block']]} onPick={v => put({ failure: v })} />
      </div>
      <Line label="Log failed sign-ins" hint="JSON lines on stdout for CrowdSec's garage parser: only the IP, the event and the time" on={c.logAuth} flip={() => put({ logAuth: !c.logAuth })} />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <button type="button" className="plain hov" onClick={test} style={{ boxSizing: 'content-box', height: 36, padding: '0 16px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center' }}>{busy ? 'Testing…' : 'Test connection'}</button>
        {res && <span role={res.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: res.ok ? 'var(--up)' : 'var(--down)' }}>{res.text}</span>}
      </div>
    </div>
  );
}
