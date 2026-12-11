// Admin settings → Sign-in → OAuth2 / OpenID Connect: a tab per provider, each with its own settings, secret and switch.
// Fields save when you leave them; the client secret has its own Save.
import { useState } from 'react';
import type { Nav } from '../App.tsx';
import type { Garage, OAuthProvider } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { card, Field, Head, lab, Locked, mono, Secret } from './AdminMail.tsx';
import { Toggle } from './Settings.tsx';

const PRE: Record<string, [string, string, string, string]> = {
  google: ['Google', 'https://accounts.google.com', 'openid email profile', 'Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application).'],
  microsoft: ['Microsoft', 'https://login.microsoftonline.com/common/v2.0', 'openid email profile', 'Entra admin centre → App registrations → New registration. Swap “common” for your tenant ID to keep it to your organisation.'],
  github: ['GitHub', 'https://github.com/login/oauth', 'read:user user:email', 'GitHub → Settings → Developer settings → OAuth Apps. GitHub is plain OAuth2 (no OIDC), so Garage reads the account’s primary verified email.'],
  authentik: ['Authentik', 'https://auth.example.com/application/o/garage/', 'openid email profile', 'Applications → Providers → OAuth2/OpenID Provider, confidential client. The issuer is the provider’s “OpenID Configuration Issuer”.'],
  authelia: ['Authelia', 'https://auth.example.com', 'openid email profile groups', 'Add a client under identity_providers.oidc.clients in configuration.yml, with the redirect URI below.'],
  keycloak: ['Keycloak', 'https://sso.example.com/realms/home', 'openid email profile', 'Clients → Create client (OpenID Connect), Client authentication on. The issuer is the realm URL.'],
  cloudflare: ['Cloudflare', 'https://your-team.cloudflareaccess.com/cdn-cgi/access/sso/oidc/CLIENT_ID', 'openid email profile', 'Zero Trust → Access controls → Applications → Create new application → SaaS application → OIDC. Add the redirect URI below, turn on PKCE, and give it an Access policy for who may sign in. Paste its Client ID and secret here, and its “Base URL for this OIDC integration” as the issuer.'],
  custom: ['SSO', '', 'openid email profile', 'Any OpenID Connect provider. Enter its issuer URL and Garage discovers the endpoints.'],
};
/** Why OAuth2 can't be switched on yet, or ''. */
export const oauthProblem = (g: Garage, myEmail?: string, linked?: boolean) => !(g.auth.sso || []).length ? 'Set up a provider below and switch it on' : !myEmail && !linked ? 'Add your own email in People & roles, or link your account in Settings → Security (it’s how OAuth2 knows you)' : '';
const ready = (k: string, p?: OAuthProvider) => !!(p?.clientId && p.hasSecret && (k === 'github' || p.issuer));

export function OAuthCard({ store, g, nav, myEmail, linked, setMsg }: { store: Store; g: Garage; nav: Nav; myEmail?: string; linked?: boolean; setMsg: (m: string) => void }) {
  const a = g.auth, ps = a.providers || {}, keys = Object.keys(PRE);
  const [prov, setProv] = useState(() => keys.find(k => ps[k]?.on) || keys.find(k => ps[k]?.clientId) || 'google');
  const pre = PRE[prov], p = ps[prov], problem = oauthProblem(g, myEmail, linked);
  const put = async (x: Record<string, unknown>) => { const r = await store.api('PUT', '/api/admin/oauth', { key: prov, ...x }); setMsg(r.ok ? '' : r.json.error || 'Couldn’t save.'); return r.ok; };
  const n = (a.sso || []).length, st: [string, string] = a.google ? ['On', '#3fcf8e'] : n ? ['Ready', '#8d9099'] : ['Not set up', '#8d9099'];
  const base = g.tunnel?.appUrl || (/^https?:/.test(location.origin) ? location.origin : 'https://garage.example.com');
  const name = p?.oName || pre[0];
  return (
    <div style={card}>
      <Head title="OAuth2 / OpenID Connect" hint="Sign in with Google, Microsoft, GitHub, Cloudflare Zero Trust, or your own Authentik, Authelia or Keycloak. Switch on as many as you like: each gets its own button." st={st} />
      <Locked g={g} re={/^OAUTH_|^AUTH_OAUTH/} />
      <div role="tablist" aria-label="Providers" className="noscroll drag-x" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card2)', borderRadius: 12, overflowX: 'auto', maxWidth: '100%' }}>
        {keys.map(k => { const on = prov === k, live = !!ps[k]?.on && ready(k, ps[k]); return (
          <button key={k} type="button" role="tab" aria-selected={on} className="plain" onClick={() => setProv(k)} style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, fontSize: 13, background: on ? 'var(--card)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', fontWeight: on ? 600 : 400 }}>
            {live && <span aria-label="on" style={{ width: 7, height: 7, borderRadius: '50%', background: '#3fcf8e' }} />}{k === 'custom' ? 'Other' : PRE[k][0]}
          </button>); })}
      </div>
      <div key={prov} role="tabpanel" aria-label={pre[0]} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>Sign in with {name}</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{pre[3]}</div></div>
          <Toggle on={!!p?.on} label={`Sign in with ${name}`} onClick={() => put({ on: !p?.on })} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,260px),1fr))', gap: 12 }}>
          <label style={lab}><span className="label">Button label</span><Field value={p?.oName || ''} placeholder={pre[0]} style={mono} onSave={v => put({ oName: v })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>Shown as “Continue with …” on the sign-in screen.</span></label>
          {prov !== 'github' && <label style={lab}><span className="label">Issuer / discovery URL</span><Field value={p?.issuer || ''} placeholder={pre[1] || 'https://auth.example.com'} style={mono} onSave={v => put({ issuer: v })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>Garage reads /.well-known/openid-configuration from here.</span></label>}
          <label style={lab}><span className="label">Client ID</span><Field value={p?.clientId || ''} placeholder="From your provider" style={mono} onSave={v => put({ clientId: v })} /></label>
          <Secret label="Client secret" saved={!!p?.hasSecret} ph="From your provider" keep="Kept on this server only, never shown again." onSave={v => put({ secret: v.trim() })}
            onRemove={() => nav.ask({ title: 'Remove the client secret?', body: `${name} sign-in turns off until you add it again.`, label: 'Remove', fn: () => { put({ secret: null }); } })} />
          <label style={lab}><span className="label">Scopes</span><Field value={p?.scopes || ''} placeholder={pre[2]} style={mono} onSave={v => put({ scopes: v })} /></label>
          <label style={lab}><span className="label">New users join as</span><select className="field" style={{ padding: '0 10px' }} value={p?.googleRole || 'member'} onChange={e => put({ googleRole: e.target.value })}><option value="member">Member</option><option value="admin">Admin</option></select></label>
        </div>
        <label style={lab}><span className="label">Allowed accounts</span><Field value={p?.allowed || ''} placeholder="@yourdomain.com, friend@example.com" onSave={v => put({ allowed: v })} />
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{['google', 'microsoft', 'github'].includes(prov) ? `Required for ${name}: emails or @domains, comma separated. Anyone else is refused.` : `Emails or @domains, comma separated. Leave blank to accept everyone ${name} lets sign in.`} People with their email set in People &amp; roles, or who linked their account, can always sign in.</span></label>
        <div style={lab}><span className="label">Redirect URI — add this to your provider</span><div className="mono" style={{ fontSize: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--card2)', overflowWrap: 'anywhere', userSelect: 'all' }}>{base}/api/oauth/callback</div></div>
      </div>
      {problem && !a.google && <span role="status" style={{ fontSize: 13, color: 'var(--warn)' }}>{problem}, then switch OAuth2 on above.</span>}
    </div>
  );
}
