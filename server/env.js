import { hostOf } from './tunnel.js';

// Admin settings as environment variables: read on start (the environment wins), and exported as a .env file.
// Each row: [variable, doc, field, kind, options]. A doc starting "secret:" holds a secret under its own key.
const ON = /^(1|true|yes|on)$/i;
export const VARS = [
  ['GARAGE_UNITS', 'settings', 'units', 'enum', ['km', 'mi']],
  ['GARAGE_CURRENCY', 'settings', 'currency', 'str'],
  ['TRIP_URL', 'settings', 'tripUrl', 'str'],
  ['AUTH_SIGNINS', 'auth', 'signins', 'bool'],
  ['AUTH_TOTP', 'auth', 'tfaTotp', 'bool'],
  ['AUTH_PASSKEYS', 'auth', 'tfaPasskey', 'bool'],
  ['AUTH_2FA_REQUIRED', 'auth', 'tfaRequire', 'enum', ['off', 'admins', 'all', 'settings']],
  ['AUTH_OAUTH', 'auth', 'google', 'bool'],
  ['AUTH_CLOUDFLARE_ACCESS', 'auth', 'cfAccess', 'bool'],
  ['AUTH_OAUTH_ENFORCE', 'auth', 'oEnforce', 'bool'],
  ['OAUTH_PROVIDER', 'auth', 'oProvider', 'enum', ['google', 'microsoft', 'github', 'authentik', 'authelia', 'keycloak', 'cloudflare', 'custom']],
  ['OAUTH_NAME', 'auth', 'oName', 'str'],
  ['OAUTH_ISSUER', 'auth', 'issuer', 'str'],
  ['OAUTH_CLIENT_ID', 'auth', 'clientId', 'str'],
  ['OAUTH_CLIENT_SECRET', 'secret:oauthSecret', null, 'secret'],
  ['OAUTH_SCOPES', 'auth', 'scopes', 'str'],
  ['OAUTH_ALLOWED', 'auth', 'allowed', 'list'],
  ['OAUTH_DEFAULT_ROLE', 'auth', 'googleRole', 'enum', ['member', 'admin']],
  ['AI_ENABLED', 'ai', 'enabled', 'bool'],
  ['AI_PROVIDER', 'ai', 'provider', 'enum', ['anthropic', 'openai', 'ollama']],
  ['AI_MODEL', 'ai', 'model', 'str'],
  ['AI_BASE_URL', 'ai', 'baseUrl', 'str'],
  ['AI_API_KEY', 'secret:aiKey', null, 'secret'],
  ['AI_SHARE', 'ai', 'share', 'share'],
  ['AI_SMALL_MODEL', 'ai', 'small', 'enum', ['auto', 'on', 'off']],
  ['AI_CONTEXT', 'ai', 'ctx', 'num'],
  ['SMTP_ENABLED', 'smtp', 'enabled', 'bool'],
  ['SMTP_HOST', 'smtp', 'host', 'str'],
  ['SMTP_PORT', 'smtp', 'port', 'num'],
  ['SMTP_SECURITY', 'smtp', 'security', 'enum', ['starttls', 'ssl', 'none']],
  ['SMTP_USER', 'smtp', 'user', 'str'],
  ['SMTP_PASSWORD', 'secret:smtpPass', null, 'secret'],
  ['SMTP_FROM_NAME', 'smtp', 'fromName', 'str'],
  ['SMTP_FROM', 'smtp', 'fromAddr', 'str'],
  ['SMTP_REPLY_TO', 'smtp', 'replyTo', 'str'],
  // The EMAIL_ switches set the starting point; each person changes theirs in Settings › Notifications.
  ['EMAIL_DIGEST', 'smtp', 'digest', 'enum', ['off', 'daily', 'weekly']],
  ['EMAIL_DEFAULTS', 'smtp', 'defaults', 'enum', ['app', 'urgent']],
  ['EMAIL_OVERDUE', 'smtp', 'overdue', 'bool'],
  ['EMAIL_BLOCKERS', 'smtp', 'blockers', 'bool'],
  ['EMAIL_SUMMARY', 'smtp', 'summary', 'bool'],
  ['EMAIL_SIGNIN', 'smtp', 'signin', 'bool'],
  ['MAILIN_ENABLED', 'mailIn', 'enabled', 'bool'],
  ['MAILIN_HOST', 'mailIn', 'host', 'str'],
  ['MAILIN_PORT', 'mailIn', 'port', 'num'],
  ['MAILIN_USER', 'mailIn', 'user', 'str'],
  ['MAILIN_PASSWORD', 'secret:imapPass', null, 'secret'],
  ['MAILIN_USE_SMTP_LOGIN', 'mailIn', 'useSmtp', 'bool'],
  ['MAILIN_FOLDER', 'mailIn', 'folder', 'str'],
  ['MAILIN_ADDRESS', 'mailIn', 'address', 'str'],
  ['TUNNEL_ENABLED', 'tunnel', 'enabled', 'bool'],
  ['CLOUDFLARE_ACCOUNT_ID', 'tunnel', 'accountId', 'str'],
  ['CLOUDFLARE_API_TOKEN', 'secret:cfToken', null, 'secret'],
  ['APP_HOSTNAME', 'tunnel', 'appUrl', 'host'],
  ['ACCESS_EMAILS', 'tunnel', 'allow', 'list'],
  ['CROWDSEC_LAPI_URL', 'crowdsec', 'lapiUrl', 'str'],
  ['BOUNCER_KEY_garage', 'secret:crowdsecKey', null, 'secret'],
  ['CROWDSEC_TRUSTED_PROXIES', 'crowdsec', 'proxies', 'list'],
  ['CROWDSEC_FAILURE_ACTION', 'crowdsec', 'failure', 'enum', ['pass', 'ban', 'captcha']],
  ['CROWDSEC_LOG_AUTH', 'crowdsec', 'logAuth', 'bool'],
  ['CROWDSEC_BAN_AFTER', 'crowdsec', 'banAfter', 'num'],
  ['CROWDSEC_RATE_LIMIT', 'crowdsec', 'rateLimit', 'num'],
  ['CROWDSEC_BAN_SCANNERS', 'crowdsec', 'banScanners', 'bool'],
  ['CROWDSEC_MACHINE_ID', 'crowdsec', 'machineId', 'str'],
  ['CROWDSEC_MACHINE_PASSWORD', 'secret:crowdsecMachinePass', null, 'secret'],
  ['TURNSTILE_SITE_KEY', 'crowdsec', 'turnstileSite', 'str'],
  ['TURNSTILE_SECRET_KEY', 'secret:turnstileSecret', null, 'secret'],
];
const GROUPS = { settings: 'General', auth: 'Sign-in', 'secret:oauthSecret': 'Sign-in', ai: 'AI help', 'secret:aiKey': 'AI help', smtp: 'Email (SMTP)', 'secret:smtpPass': 'Email (SMTP)', mailIn: 'Email-in (IMAP)', 'secret:imapPass': 'Email-in (IMAP)', tunnel: 'Cloudflare tunnel', 'secret:cfToken': 'Cloudflare tunnel', crowdsec: 'CrowdSec', 'secret:crowdsecKey': 'CrowdSec', 'secret:crowdsecMachinePass': 'CrowdSec', 'secret:turnstileSecret': 'CrowdSec' };
const SHARE = [['shareManual', 'manual'], ['shareSpecs', 'specs'], ['shareHistory', 'history'], ['shareNotes', 'notes']];

/** The variables set in env (an empty value counts: it says "blank"). */
export const lockedVars = env => [...VARS.map(v => v[0]).filter(k => env[k] !== undefined), ...Object.keys(env).filter(k => /^AI_\\d+_(PROVIDER|MODEL|BASE_URL|API_KEY|CONTEXT)$/.test(k))];
/** Doc patches for what env sets: { doc: { field: value } } and { 'secret:x': value }. Bad values are skipped with a warning. */
export function fromEnv(env, warn = () => {}) {
  const out = {};
  for (const [k, doc, field, kind, opts] of VARS) {
    const raw = env[k]; if (raw === undefined) continue;
    const s = String(raw).trim();
    if (kind === 'secret') { out[doc] = s; continue; }
    let v;
    if (kind === 'bool') v = ON.test(s);
    else if (kind === 'num') { v = +s; if (!Number.isInteger(v) || v < 0) { warn(`${k} should be a number; ignored.`); continue; } }
    else if (kind === 'enum') { if (!opts.includes(s)) { warn(`${k} should be one of ${opts.join(', ')}; ignored.`); continue; } v = s; }
    else if (kind === 'list') v = s.split(/[\s,]+/).filter(Boolean).join(doc === 'tunnel' ? '\n' : ', ');
    else if (kind === 'host') v = s ? 'https://' + hostOf(s) : '';
    else if (kind === 'share') { const on = s.split(/[\s,]+/); Object.assign(out[doc] ||= {}, Object.fromEntries(SHARE.map(([f, n]) => [f, on.includes(n)]))); continue; }
    else v = s;
    (out[doc] ||= {})[field] = v;
  }
  const more = [], keys = {};
  for (const k of Object.keys(env)) {
    const m = k.match(/^AI_(\\d+)_(PROVIDER|MODEL|BASE_URL|API_KEY|CONTEXT)$/);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isSafeInteger(n) || n < 2 || n > 100) { warn(`${k} must use an AI number from 2 to 100; ignored.`); continue; }
    const h = more[n - 2] ||= { id: `env-ai-${n}` };
    const raw = String(env[k]).trim();
    if (m[2] === 'API_KEY') keys[h.id] = raw;
    else if (m[2] === 'PROVIDER') {
      if (!['anthropic', 'openai', 'ollama'].includes(raw)) { warn(`${k} should be anthropic, openai or ollama; ignored.`); continue; }
      h.provider = raw;
    } else if (m[2] === 'CONTEXT') {
      const v = Number(raw);
      if (!Number.isInteger(v) || v < 2048 || v > 262144) { warn(`${k} should be between 2048 and 262144; ignored.`); continue; }
      h.ctx = v;
    } else if (m[2] === 'MODEL') h.model = raw;
    else h.baseUrl = raw;
  }
  if (more.length) {
    out.aiMore = Array.from({ length: more.length }, (_, i) => ({ id: `env-ai-${i + 2}`, provider: 'ollama', model: 'llama3.1', baseUrl: 'http://localhost:11434', ctx: 8192, ...(more[i] || {}) }));
    out['secret:aiKeys'] = keys;
  }
  return out;
}

const q = v => { v = v == null ? '' : String(v); return /[\s#"'$=\\]/.test(v) ? '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' : v; };
/** The .env text for the running config: saved settings, including changes made in the app. Secrets are placeholders unless asked for. */
export function toEnv(read, { secrets = false, port = 3000, env = {}, aiMore = [], aiKeys = {} } = {}) {
  const lines = ['# Garage settings — exported ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', '', '# General', `PORT=${port}`];
  let n = 1, group = 'General';
  // Set only in the environment, never saved in the app.
  for (const [k, secret] of [['TZ'], ['TUNNEL_TOKEN', true]]) if (env[k]) { lines.push(`${k}=${q(secret && !secrets ? 'change-me-' + k.toLowerCase().replace(/_/g, '-') : env[k])}`); n++; }
  for (const [k, doc, field, kind] of VARS) {
    if (GROUPS[doc] !== group) { group = GROUPS[doc]; lines.push('', '# ' + group); }
    let v;
    if (kind === 'secret') { const s = read(doc, ''); v = !s ? '' : secrets ? s : 'change-me-' + k.toLowerCase().replace(/_/g, '-'); }
    else if (kind === 'share') { const d = read(doc); v = SHARE.filter(([f]) => d[f]).map(([, x]) => x).join(','); }
    else { v = read(doc)[field]; if (kind === 'list') v = String(v || '').split(/[\s,]+/).filter(Boolean).join(','); if (kind === 'host') v = String(v || '').replace(/^https?:\/\//, ''); }
    lines.push(`${k}=${q(typeof v === 'boolean' ? String(v) : v ?? '')}`); n++;
    if (k === 'AI_CONTEXT') {
      for (let i = 0; i < aiMore.length; i++) {
        const h = aiMore[i] || {}, no = i + 2, key = aiKeys[h.id] || '';
        lines.push(`AI_${no}_PROVIDER=${q(h.provider || '')}`);
        lines.push(`AI_${no}_MODEL=${q(h.model || '')}`);
        lines.push(`AI_${no}_BASE_URL=${q(h.baseUrl || '')}`);
        lines.push(`AI_${no}_API_KEY=${q(!key ? '' : secrets ? key : 'change-me-ai-' + no + '-api-key')}`);
        lines.push(`AI_${no}_CONTEXT=${q(h.ctx ?? '')}`);
        n += 5;
      }
    }
  }
  return { text: lines.join('\n') + '\n', count: n };
}
