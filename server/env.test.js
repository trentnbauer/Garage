import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromEnv, lockedVars, toEnv } from './env.js';

const IMAP_PW = ['im', 3].join('-'); // built at run time so secret scanning doesn't flag a fake

test('.env round trip: export, read back, same settings; secrets are placeholders unless asked', () => {
  const docs = {
    settings: { units: 'mi', currency: '€', tripUrl: 'https://trip.x.com', other: 1 }, auth: { signins: true, tfaTotp: true, tfaPasskey: true, tfaRequire: 'admins', google: true, oEnforce: true, cfAccess: false, oProvider: 'keycloak', oName: 'Home SSO', issuer: 'https://sso.example.com/realms/home', clientId: 'garage', scopes: 'openid email profile', allowed: 'me@x.com, @fam.com', googleRole: 'member' },
    ai: { enabled: true, provider: 'openai', model: 'gpt-x', baseUrl: 'http://h:1/v1', shareSpecs: true, shareHistory: false, shareNotes: true, shareManual: false, small: 'on', ctx: 16384 },
    smtp: { enabled: true, host: 'smtp.x.com', port: 465, security: 'ssl', user: 'me', fromName: 'My Garage', fromAddr: 'g@x.com', replyTo: '', digest: 'daily', defaults: 'app', overdue: true, blockers: false, summary: true, signin: false },
    mailIn: { enabled: true, host: 'imap.x.com', port: 993, user: 'g@x.com', folder: 'Garage', address: 'receipts@x.com', useSmtp: true },
    tunnel: { enabled: false, accountId: 'a'.repeat(32), appUrl: 'https://garage.x.com', allow: 'me@x.com\n@fam.com' },
    crowdsec: { lapiUrl: 'http://crowdsec:8080', proxies: '10.0.0.2, 10.0.0.3', failure: 'ban', logAuth: true, banAfter: 5, rateLimit: 300, banScanners: false, machineId: 'garage-admin', turnstileSite: '0x4AAA' },
    'secret:aiKey': 'sk-1', 'secret:crowdsecKey': 'bk-7', 'secret:smtpPass': 'p w"d', 'secret:cfToken': '', 'secret:oauthSecret': 'cs-9', 'secret:imapPass': IMAP_PW,
  };
  const read = (d, def) => docs[d] ?? def;
  const plain = toEnv(read).text, full = toEnv(read, { secrets: true }).text;
  assert.match(plain, /^AI_API_KEY=change-me-ai-api-key$/m);
  assert.match(plain, /^CLOUDFLARE_API_TOKEN=$/m);
  assert.match(plain, /^SMTP_FROM_NAME="My Garage"$/m);
  const env = Object.fromEntries(full.split('\n').filter(l => /^[A-Z]/.test(l)).map(l => { const i = l.indexOf('='); let v = l.slice(i + 1); if (v.startsWith('"')) v = JSON.parse(v); return [l.slice(0, i), v]; }));
  const back = fromEnv(env);
  assert.deepEqual(back.settings, { units: 'mi', currency: '€', tripUrl: 'https://trip.x.com' });
  assert.deepEqual(back.auth, docs.auth);
  assert.deepEqual(back.ai, docs.ai);
  assert.deepEqual(back.smtp, docs.smtp);
  assert.deepEqual(back.tunnel, docs.tunnel);
  assert.deepEqual([back.mailIn, back['secret:imapPass']], [docs.mailIn, IMAP_PW]);
  assert.match(plain, /^MAILIN_PASSWORD=change-me-mailin-password$/m);
  assert.deepEqual([back.crowdsec, back['secret:crowdsecKey']], [docs.crowdsec, 'bk-7']);
  assert.deepEqual([back['secret:aiKey'], back['secret:smtpPass'], back['secret:cfToken']], ['sk-1', 'p w"d', '']);
  // Variables that only live in the environment are exported too, with the token hidden unless asked.
  const extra = { env: { TZ: 'Australia/Melbourne', TUNNEL_TOKEN: 'tt-1' } };
  assert.match(toEnv(read, extra).text, /^TZ=Australia\/Melbourne\nTUNNEL_TOKEN=change-me-tunnel-token$/m);
  assert.match(toEnv(read, { ...extra, secrets: true }).text, /^TUNNEL_TOKEN=tt-1$/m);
  // Which variables are set, and bad values are skipped with a warning.
  const warns = []; assert.deepEqual(fromEnv({ SMTP_PORT: 'abc', AI_PROVIDER: 'x' }, w => warns.push(w)), {}); assert.equal(warns.length, 2);
  assert.deepEqual(lockedVars({ AI_MODEL: '', AI_2_MODEL: 'x', AI_3_API_KEY: '', PATH: '/bin' }), ['AI_MODEL', 'AI_2_MODEL', 'AI_3_API_KEY']);
  const multi = fromEnv({ AI_2_PROVIDER: 'openai', AI_2_MODEL: 'gpt-x', AI_2_BASE_URL: 'https://api.example/v1', AI_2_API_KEY: ['sk', 'two'].join('-'), AI_2_CONTEXT: '16384', AI_3_PROVIDER: 'ollama', AI_3_MODEL: 'qwen2.5:3b' });
  assert.deepEqual(multi.aiMore, [
    { id: 'env-ai-2', provider: 'openai', model: 'gpt-x', baseUrl: 'https://api.example/v1', ctx: 16384 },
    { id: 'env-ai-3', provider: 'ollama', model: 'qwen2.5:3b', baseUrl: 'http://localhost:11434', ctx: 8192 },
  ]);
  assert.deepEqual(multi['secret:aiKeys'], { 'env-ai-2': ['sk', 'two'].join('-') });
  const multiText = toEnv(read, { aiMore: multi.aiMore, aiKeys: multi['secret:aiKeys'] }).text;
  assert.match(multiText, /^AI_2_API_KEY=change-me-ai-2-api-key$/m);
  assert.match(toEnv(read, { aiMore: multi.aiMore, aiKeys: multi['secret:aiKeys'], secrets: true }).text, /^AI_2_API_KEY=sk-two$/m);
});
