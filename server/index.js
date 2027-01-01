import { fileRange } from './file-range.js';
import { fetchTitle } from './linktitle.js';
import { directLink, fileName, openUrl, passPdf } from './remote.js';
import { excalidrawScene, taskWhiteboardKey } from './whiteboards.js';
import { crowdsec, proxyList, shareConfig } from './crowdsec.js';
import { INVALID_TURNSTILE, verifyTurnstile } from './turnstile.js';
import { fail2ban } from './fail2ban.js';
import { ocr } from './ocr.js';
import { createReleases } from './releases.js';
// Garage server: serves the web app and a small JSON API backed by SQLite.
//   GET|PUT|DELETE /api/vehicles/:vehicleId/tasks/:taskId/whiteboard  one Excalidraw scene per task
//   GET  /api/state          the garage (PINs left out) and who this browser is signed in as; signed out, only the sign-in screen's view. ?have=<version>&me=<id>: just { version, me } when that's still current
//   PUT  /api/state          save garage data (only the collections sent); needs a session; users and auth are not taken from here
//   POST /api/login          { userId, pin?, newPin? } → session cookie
//   POST /api/logout
//   POST /api/setup          { name, pin, color, email?, signins?, settings: { units, currency, accent, fuelCents, driverSide }, partUnits? } first admin (only while nobody is set up). signins: false leaves the garage open to anyone who can reach it
//   GET  /api/setup          the data folder and the backups found (only while nobody is set up)
//   POST /api/setup/restore  { name } a backup from the list, or a raw application/gzip body → restores it and restarts (only while nobody is set up)
//   POST /api/invite         { userId, setupCode } → { by, returning } who sent an invite link, while it still works
//   POST /api/users          { name, color, pin? } add a person (only while sign-ins are off)
//   POST /api/files          raw body, X-File-Name header → { id, name, type, size, src, at }; needs a session
//   Shared paperwork packs and jobs: POST /api/shares?vid=…[&task=…] raw HTML → { token }; GET /api/shares → { shares }; DELETE /api/shares/:token (members and admins)
//   GET /p/:token            the shared pack, public, sandboxed: no scripts reach Garage and nothing is fetched
//   GET|HEAD /api/files/:id      the file; needs a session
//   GET /api/manuals/waiting → { ids } of manuals not read yet; POST /api/manuals/:id/claim → { page (0: none free), read, total }; PUT /api/manuals/:id/pages/:n { text, lines } → { read, total, text? (the last page: the pages file) }   a PDF manual still being read,
//                            a page at a time by any signed-in browser; 404 once it's read (or gone)
//   POST /api/manuals/fetch  { url } a download or share link → the PDF (Drive, Dropbox, OneDrive and Nextcloud links are rewritten); public addresses only
//   POST /api/login/totp     { ticket, code } second step when the profile has an authenticator app
//   POST /api/me             { name?, color?, email?, notify? }       POST|DELETE /api/pin { pin }
//   POST /api/totp/start → { secret, uri }; POST /api/totp/verify { code }; DELETE /api/totp
//   Passkeys: POST /api/passkeys/options, POST /api/passkeys { response, name }, DELETE /api/passkeys/:id (your own);
//   POST /api/passkey/login/options { ticket? }, POST /api/passkey/login { response, ticket? }
//   OAuth2: GET /api/oauth/start?p=<provider> → the provider; GET /api/oauth/callback → back to Garage signed in (or to ?tfa= for the second step)
//   Linking (signed in): GET /api/oauth/start?p=<provider>&link=1 → the provider → /settings?oauthLink=…; DELETE /api/oauth/link/:provider
//   PUT  /api/admin/oauth { key (provider), on?, oName?, issuer?, clientId?, scopes?, allowed?, googleRole?, secret?: string|null }   (several providers can be on)
//   PUT  /api/admin/auth { signins?, google? (OAuth2 on), tfaTotp?, tfaPasskey?, tfaRequire? }; POST /api/admin/users { name, role };
//   PATCH /api/admin/users/:id { role?, removed?, resetPin?, setupCode? } → { code? }   (admins only; POST /api/admin/users also → { id, code })
//   A profile with no PIN needs a one-time setup code from an admin to create one (POST /api/login { newPin, setupCode }).
//   PUT  /api/admin/ai {…, apiKey?: string|null}; POST /api/admin/ai/test   (AI 1)
//   POST /api/admin/ai/more; PUT|DELETE /api/admin/ai/more/:id {provider?, model?, baseUrl?, ctx?, apiKey?: string|null, up?: true}; POST /api/admin/ai/more/:id/test   (AI 2 and on)
//   PUT  /api/admin/smtp {…, pass?: string|null}; POST /api/admin/smtp/test { to }
//   POST /api/admin/push { type }; PUT|DELETE /api/admin/push/:id {name?, enabled?, events?, lang?, url?, token?: string|null}; POST /api/admin/push/:id/test
//   PUT  /api/admin/mailin { enabled?, host?, port?, user?, folder?, address?, pass?: string|null }; POST /api/admin/mailin/check → { n } (email-in)
//   GET  /api/releases → { current, releases (newer), all, source }   (anyone signed in)
//   GET  /api/vin/:vin → { year?, make?, model?, engine?, transmission?, fuelSystem? }   (anyone signed in; asks NHTSA's vPIC)
//   GET  /api/recalls?make&model&year → { recalls: [{ id, title, date, summary, consequence, remedy }] }   (anyone signed in; asks NHTSA, US campaigns only)
//   API keys (members and admins, your own): POST /api/apikeys { name, access?: 'full' | 'readings' | 'read' } → { id, key } (shown once), DELETE /api/apikeys/:id
//   API, Authorization: Bearer <key>: GET /api/v1/me (whose key, what it can do, units), GET /api/v1/cars, GET /api/v1/cars/:id (history, reminders, parts, notes, tasks, tyres); GET /api/v1/cars/:id/manuals?q= (search), /manuals/:mid/pages/:n; GET /api/files/:id
//   POST /api/v1/cars/:id/{odometer,fuel,tasks,records,tread}, POST /api/v1/cars/:id/tasks/:taskId/notes, POST /api/v1/cars/:id/reminders/:id/done
//   PATCH (only the fields sent) or DELETE /api/v1/cars/:id/{records,tasks,reminders,parts}/:itemId
//   POST /api/ai { prompt } → { text }   (anyone signed in, while AI help is on)
//   POST /api/admin/import/scan {mode:'volume', path} | {mode:'api', url, key | user+pass} → { token, dump, files: {name: size}, label }
//   POST /api/admin/import/files { token, names } → { name: file }   (copies LubeLogger attachments into Garage's file store)
//   GET  /api/admin/env?secrets=1 → { text, count }   (settings as a .env file; variables set in the environment lock their fields)
//   PUT  /api/admin/crowdsec {enabled?, lapiUrl?, proxies?, failure?, logAuth?, banAfter? (0|5|10|20), rateLimit? (0|300|600|1200), banScanners?, machineId?, key?, machinePass?: string|null}; POST /api/admin/crowdsec/test
//   POST /api/challenge { token } → {} once Turnstile passes (when an IP is held for a captcha, other API calls get 403 { challenge: siteKey })
//   GET|POST /api/admin/crowdsec/decisions {ip, duration, reason?}; DELETE /api/admin/crowdsec/decisions/:id {ip?}
//   GET  /api/admin/tunnel → status and log; PUT /api/admin/tunnel {accountId?, token?: string|null, appUrl?, allow?, enabled?}
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { brotliCompressSync, constants as zc, gzipSync } from 'node:zlib';
import { createWriteStream, existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, open, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPendingRestore, backupManager } from './backups.js';
import { openDb, SESSION_SECONDS } from './db.js';
import { newSecret, verify as totpOk } from './totp.js';
import { askAI, askInOrder } from './ai.js';
import { sendMail } from './smtp.js';
import { filesOf, parse as parseMail, poll as pollMail, senderOf, taskNum } from './inbox.js';
import { applyTunnel, hostOf, runner } from './tunnel.js';
import { fromEnv, lockedVars, toEnv } from './env.js';
import { fromApi, fromVolume } from './lube.js';
import { createMailer } from './mailer.js';
import { createPusher, deliver, PUSH_DEFAULT, PUSH_KEYS, PUSH_TYPES, pushLang } from './push.js';
import { createAccessCheck } from './cfaccess.js';
import { inviteHtml, testHtml } from './emails.js';
import { fromNhtsa, fromVpic, recallModels } from '../web/src/lib/vin.ts';
import { createPasskeys, site } from './passkeys.js';
import { allowedBy, createOAuth, PROVIDER_KEYS, providerKey, providerOf, withProviders } from './oauth.js';
import { NROWS } from '../web/src/lib/notify.ts';
import { cardEvent, cardForm, deleteCard, fileMail, newCardForm, raiseDue, remEditForm, remForm, saveCard, saveRecord, saveReminder, setOdometer, setPartStatus, track } from '../web/src/lib/actions.ts';
import { buildIcs, Calc, emptyBoard, lastGrade, OPEN, realDay, today, uid } from '../web/src/lib/model.ts';
import { inLang, langContext, langOf, LANGS, localeFor, resolveLang, tl, tlog, tx } from '../web/src/lib/i18n.ts';
import { AsyncLocalStorage } from 'node:async_hooks';

// Each request, email and notification runs in its reader's language; this keeps it across awaits.
const langStore = new AsyncLocalStorage();
langContext({ get: () => langStore.getStore(), run: (pair, fn) => langStore.run(pair, fn) });
import { depthUnit, parseDepth, WHEELS } from '../web/src/lib/tyres.ts';
import { aiSummaryPrompt, idleChats, putSummary } from '../web/src/lib/ai.ts';
import { buildToc, queryTerms, searchBooks } from '../web/src/lib/manual.ts';

const NKEYS = NROWS.map(r => r[0]);

const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = +(process.env.PORT || 3000);
const DATA_DIR = resolve(process.env.DATA_DIR || join(here, '..', 'data'));
const STATIC_DIR = resolve(process.env.STATIC_DIR || join(here, '..', 'web', 'dist'));
const MAX_BODY = 5 * 1024 * 1024;
const ROLES = ['admin', 'member', 'viewer'], ROLE_NAME = { admin: tx('an admin'), member: tx('a member'), viewer: tx('view-only') };
const MAX_FILE = 1024 * 1024 * 1024; // workshop manuals run large (one here was 177 MB)
const MAX_RESTORE = 50 * 1024 * 1024 * 1024; // a downloaded backup, which carries every attachment
const MAX_SHARE = 100 * 1024 * 1024; // a shared pack with its receipts and photos inlined
// Served inline; anything else downloads, so an uploaded HTML or SVG file can never run as a page.
const INLINE = /^(image\/(jpeg|png|gif|webp)|application\/pdf|video\/(mp4|webm|quicktime|ogg)|audio\/(mpeg|mp4|x-m4a|aac|webm|ogg|wav))$/; // shown in the browser; video and audio play from range requests
const COOKIE = 'garage_session';
const OAUTH_COOKIE = 'garage_oauth_state';
const TICKET_LIFETIME = 300_000;
const SCAN = /(^|\/)(\.env|\.git|\.aws|\.ssh|\.svn|\.DS_Store|\.htaccess|wp-admin|wp-login|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|cgi-bin|vendor\/phpunit|actuator|HNAP1|boaform)(\/|$|\.)|\.(php\d?|aspx?|jsp|cgi)$/i;
// Collections the browser may save. Users and auth change only through their own routes.
const DATA_KEYS = ['vehicles', 'records', 'reminders', 'parts', 'boards', 'notes', 'shelf', 'consumables', 'tools', 'settings', 'log', 'inbox'];
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
/** Whether a saved collection has the shape everything that reads it expects. One wrong save would break Garage for everyone. */
const shapeOk = (k, v) => v == null || (['boards', 'notes', 'settings'].includes(k) ? isObj(v) && (k !== 'boards' || Object.values(v).every(b => isObj(b) && Object.values(b).every(l => Array.isArray(l) && l.every(isObj)))) : Array.isArray(v) && v.every(isObj));
/** A file's address goes in links, where a javascript: one would run as whoever clicks it: those are blanked. Browsers skip spaces and control characters in the scheme. */
const safeSrc = v => JSON.parse(JSON.stringify(v), (k, x) => (k === 'src' && typeof x === 'string' && /^javascript:/i.test(x.replace(/[\x00-\x20]/g, '')) ? '' : x));
const cleanUnits = a => [...new Set(a.filter(u => typeof u === 'string' && u && u.length <= 8))].slice(0, 30);

export function hashPin(pin) { const salt = randomBytes(16); return salt.toString('hex') + ':' + scryptSync(pin, salt, 32).toString('hex'); }
export function checkPin(pin, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = scryptSync(String(pin), Buffer.from(salt, 'hex'), 32), b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Compresses a response body the browser accepts (brotli, else gzip), skipping small ones. key: cache it, for built files that never change. Brotli 9, not 11: it blocks every other request, and 11 takes 20 times as long to save another 8%. */
const zcache = new Map();
export function squeeze(req, buf, key = '') {
  const a = String(req?.headers?.['accept-encoding'] || ''), e = /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : '';
  if (!e || buf.length < 1024) return [buf, buf.length < 1024 ? {} : { vary: 'accept-encoding' }];
  const k = key && e + ':' + key, hit = k && zcache.get(k);
  const out = hit || (e === 'br' ? brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: key ? 9 : 4, [zc.BROTLI_PARAM_SIZE_HINT]: buf.length } }) : gzipSync(buf, { level: key ? 9 : 6 }));
  if (k && !hit) zcache.set(k, out);
  return [out, { 'content-encoding': e, vary: 'accept-encoding' }];
}
const uri = s => { try { return decodeURIComponent(s); } catch { throw Object.assign(new Error(tx('Bad address.')), { code: 400 }); } };
const validPin = p => typeof p === 'string' && /^\d{4,8}$/.test(p);

export function createApp(db, dataDir = DATA_DIR, { tunnel = runner(), cfFetch, env = process.env, lubeFetch, mail = true, mailSend, oauthFetch, csFetch = fetch, ghFetch = fetch, vinFetch = fetch, accessFetch = fetch, backups, restartForRestore, linkTitlesAnywhere = false, imap } = {}) {
  const titles = new Map(); // link → page title; pages are public, so one cache serves everyone
  const ocrClaims = new Map(), ocrFinishing = new Set(); // manual pages handed out to a browser to read: ocr:<id>:<n> → when; manuals whose text is being built
  const releases = createReleases(db, ghFetch);
  let latest = null; // the newest release, when newer than this server (checkUpdate)
  const filesDir = join(dataDir, 'files');
  // Lock a profile for a minute after 5 wrong PINs. In memory: a restart clears it.
  const fails = new Map();
  // Each wrong try past 5 doubles the lock (1, 2, 4… minutes, up to an hour), so a 4-digit PIN can't be walked in a day.
  const lockMs = n => 60_000 * Math.min(2 ** (n - 5), 60);
  const locked = id => { const f = fails.get(id); return f && f.n >= 5 && Date.now() - f.at < lockMs(f.n); };
  const failed = id => { const f = fails.get(id); fails.set(id, { n: f && Date.now() - f.at < 24 * 3600_000 ? f.n + 1 : 1, at: Date.now() }); };

  const AUTH0 = { signins: false, tfaTotp: true, tfaPasskey: true, tfaRequire: 'off', google: false, oEnforce: true, cfAccess: false, providers: {} }; // cfAccess: sign in as the person Cloudflare Access let in
  const oauth = createOAuth({ doFetch: oauthFetch });
  const secretOf = k => db.read('secret:oauth:' + k, '');
  const oauthReady = (a, k) => { const p = providerOf(a, k); return !!(p.clientId && secretOf(k) && (k === 'github' || p.issuer)); };
  /** Providers that are switched on and set up, in tab order: one sign-in button each. */
  const live = a => PROVIDER_KEYS.filter(k => providerOf(a, k).on && oauthReady(a, k));
  const sso = a => live(a).map(k => ({ key: k, name: providerOf(a, k).oName }));
  // Admin-set integrations. Their secrets (API key, SMTP password) live under their own keys and are never sent out.
  const AI0 = { enabled: false, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: true, shareHistory: true, shareNotes: false, shareManual: true, small: 'auto', ctx: 8192 };
  const SMTP0 = { enabled: false, host: '', port: 587, security: 'starttls', user: '', fromName: 'Garage', fromAddr: '', replyTo: '', to: '', digest: 'weekly', overdue: true, blockers: true, summary: false, signin: true, defaults: 'urgent' };
  // AI requests and tokens per month, for Admin › AI help. The last 12 months are kept.
  const aiCount = (use, ok = true) => {
    const m = new Date().toISOString().slice(0, 7), all = db.read('aiUsage', {}), x = { req: 0, fail: 0, inTok: 0, outTok: 0, ...all[m] };
    x.req++; if (!ok) x.fail++; x.inTok += use?.in || 0; x.outTok += use?.out || 0;
    db.write({ aiUsage: Object.fromEntries(Object.entries({ ...all, [m]: x }).sort().slice(-12)) });
  };
  const aiCfg = () => ({ ...AI0, ...db.read('ai', {}) }), smtpCfg = () => ({ ...SMTP0, ...db.read('smtp', {}) });
  // The helpers in the order they're asked: AI 1 is the 'ai' settings, the rest are in 'aiMore' with their keys in 'secret:aiKeys' by id.
  // Older or malformed persisted values must not take down every state/API/notification path that reads AI settings.
  const aiMore = () => { const value = db.read('aiMore', []); return Array.isArray(value) ? value.filter(isObj) : []; }, aiKeys = () => db.read('secret:aiKeys', {}) || {};
  const aiHelpers = () => { const keys = aiKeys(); return [{ id: 'main', cfg: aiCfg(), key: db.read('secret:aiKey', '') }, ...aiMore().map(h => ({ id: h.id, cfg: h, key: keys[h.id] || '' }))]; };
  // Why each helper's last request failed, for Admin › AI help, since the next one answering hides it. Kept until a restart.
  const aiErrs = new Map(), aiNote = (id, error) => { if (error) { aiErrs.set(id, error); console.warn('Garage AI:', error); } else aiErrs.delete(id); };
  const askHelpers = (input, opts) => askInOrder(aiHelpers(), input, {}, { ...opts, onHelper: aiNote });
  const mailOut = mailSend || ((to, subject, text, html) => { const c = smtpCfg(); return sendMail({ ...c, pass: db.read('secret:smtpPass', '') }, { fromName: c.fromName, from: c.fromAddr, replyTo: c.replyTo, to, subject, text, html }); });
  // Email-in: the mailbox Garage reads for forwarded receipts. Its password is secret:imapPass.
  const IN0 = { enabled: false, host: '', port: 993, user: '', folder: 'INBOX', address: '', useSmtp: false }; // useSmtp: sign in with the SMTP username and password
  const inCfg = () => ({ ...IN0, ...db.read('mailIn', {}) });
  // Push destinations: settings in 'push', their URLs and tokens in 'secret:push' by id.
  const pushList = () => db.read('push', []) || [], pushSecrets = () => db.read('secret:push', {}) || {};
  const hostOf = u => { try { return new URL(u).host; } catch { return ''; } };
  const pushView = () => { const sec = pushSecrets(); return pushList().map(d => ({ ...d, host: hostOf(sec[d.id]?.url), hasToken: !!sec[d.id]?.token, ...db.read('push:run:' + d.id, {}) })); };
  // The Cloudflare API token and the tunnel's run token are secrets too.
  const TUN0 = { enabled: false, accountId: '', appUrl: '', allow: '', appliedAt: null, error: null };
  const tunCfg = () => ({ ...TUN0, ...db.read('tunnel', {}) });
  // CrowdSec (#49): on whenever a LAPI URL and bouncer key are saved, unless switched off in Admin.
  const CS0 = { enabled: true, lapiUrl: '', proxies: '', failure: 'pass', logAuth: false, banAfter: 10, rateLimit: 600, banScanners: true, machineId: '', turnstileSite: '' };
  // GARAGE_CROWDSEC_LOG_DIR: a directory shared with the CrowdSec container, which reads auth.log from it.
  const csLog = env.GARAGE_CROWDSEC_LOG_DIR ? join(env.GARAGE_CROWDSEC_LOG_DIR, 'auth.log') : '';
  if (env.GARAGE_CROWDSEC_LOG_DIR) shareConfig([join(here, '..', 'crowdsec-config'), join(here, '..', 'docker', 'crowdsec')].find(existsSync) || '', join(env.GARAGE_CROWDSEC_LOG_DIR, 'config'));
  // The bundled CrowdSec stack makes Garage a machine login and leaves it in the shared volume. Anything saved in Admin or the environment wins.
  const machineFile = csLog && join(dirname(csLog), 'machine.json');
  let machineSeen = { at: 0, v: null };
  const autoMachine = () => {
    if (!machineFile || db.read('crowdsec', {}).machineId || db.read('secret:crowdsecMachinePass', '')) return null;
    if (Date.now() - machineSeen.at < 5000) return machineSeen.v;
    machineSeen = { at: Date.now(), v: null };
    try { const j = JSON.parse(readFileSync(machineFile, 'utf8')); if (j.id && j.password) machineSeen.v = { id: String(j.id), password: String(j.password) }; } catch { /* not made yet */ }
    return machineSeen.v;
  };
  const csCfg = () => ({ ...CS0, ...db.read('crowdsec', {}), logFile: csLog, ...(autoMachine() ? { machineId: autoMachine().id } : {}) });
  const machineReady = () => !!(csCfg().machineId && (db.read('secret:crowdsecMachinePass', '') || autoMachine()));
  // Signing in without Enter tells the sign-in screen each PIN's length, so it's only allowed while CrowdSec blocks IPs after failed sign-ins.
  const fail2banDir = env.GARAGE_FAIL2BAN_DIR;
  const localBans = fail2ban(fail2banDir);
  // A ban has to be possible: PIN length is only shown while repeated failures get an IP blocked, which needs the machine login.
  const csGuards = () => { const c = csCfg(); return !!(!fail2banDir && c.enabled && c.lapiUrl && db.read('secret:crowdsecKey', '') && c.banAfter && machineReady()); };
  // OAuth2 is on (a button beside profiles and PINs) or enforced (the only way in). Saved settings from before "on" existed are enforced.
  const oauthOn = a => !!(a.signins && a.google && live(a).length);
  const oauthMode = a => oauthOn(a) && a.oEnforce !== false;
  const pinAutoMode = a => !a.signins && !a.google;
  const pinAuto = () => { const a = auth(); return !!a.pinAuto && pinAutoMode(a) && csGuards(); };
  const savePin = (id, pin) => { db.setPin(id, hashPin(pin)); db.write({ ['pinLen:' + id]: pin.length }); };
  const tunView = () => { const c = tunCfg(), r = tunnel.state(); return { ...c, hasToken: !!db.read('secret:cfToken', ''), service: `http://localhost:${PORT}`, status: r.status, since: r.since, runError: r.error }; };
  const tunSetup = async prevUrl => { // returns '' or the reason it failed
    const c = tunCfg(), tok = db.read('secret:cfToken', '');
    if (!c.accountId || !tok) return '';
    try {
      const r = await applyTunnel({ ...c, prevUrl, service: `http://localhost:${PORT}` }, tok, cfFetch);
      db.write({ tunnel: { ...tunCfg(), appliedAt: new Date().toISOString(), error: null, accessAud: r.access.aud, accessDomain: r.access.authDomain }, 'secret:tunnelRun': r.runToken });
      return '';
    } catch (e) { db.write({ tunnel: { ...tunCfg(), error: e.message } }); return e.message; }
  };
  // People follow the App URL's allowed list: added when an admin adds them or sets their email, taken off when removed.
  // Only while the tunnel runs with a list: a blank list means the App URL is open, and one address would lock everyone else out.
  // An address an @domain entry already covers isn't added, and the domain entry stays when someone leaves. ACCESS_EMAILS wins on restart, so it's left alone.
  const allowSync = async (add, drop) => {
    const c = tunCfg(); if (!c.enabled || !c.allow.trim() || env.ACCESS_EMAILS !== undefined) return;
    let l = c.allow.split('\n').filter(Boolean);
    if (drop) l = l.filter(x => x.toLowerCase() !== drop);
    if (add && !allowedBy(l.join('\n'), add)) l.push(add);
    if (l.join('\n') === c.allow) return;
    db.write({ tunnel: { ...c, allow: l.join('\n') } });
    await tunSetup(c.appUrl); // a failure shows on the Cloudflare tunnel tab, as for any change there
  };
  // Signing in through Cloudflare Access: only while the tunnel runs behind an allowed list, so Access has checked who it is.
  const accessCheck = createAccessCheck({ doFetch: accessFetch });
  const accessReady = () => { const c = tunCfg(); return !!(c.enabled && c.allow.trim() && c.accessAud && c.accessDomain); };
  /** On a page load with no session: the person Cloudflare Access vouches for, as a session cookie, or a redirect to their second step. */
  const accessSignIn = async (req, path) => {
    const t = req.headers['cf-access-jwt-assertion'];
    if (!t || req.method !== 'GET' || req.unverifiedClient || !auth().cfAccess || !accessReady() || userOf(req)) return null;
    if (path === '/' && new URL(req.url, 'http://x').searchParams.has('tfa')) return null; // already on the second step
    const c = tunCfg(), email = await accessCheck(String(t), { authDomain: c.accessDomain, aud: c.accessAud });
    const u = email && db.read('users', []).find(x => !x.removed && ((x.email || '').toLowerCase() === email || Object.values(x.oauthLinks || {}).includes(email)));
    if (!u) return null; // someone Access let in who isn't in People & roles: the usual sign-in screen
    // Access already made them prove who they are (its own login, PIN or identity provider), so it counts as the second factor.
    return { status: 200, headers: startSession(u.id, req, 'Cloudflare Access', true) };
  };
  const tunSync = () => { const c = tunCfg(), run = db.read('secret:tunnelRun', ''); if (c.enabled && run) tunnel.start(run); else tunnel.stop(); };
  // Fields set by environment variables can be changed in the app, but the environment wins again on the next start.
  const envSet = fromEnv(env, w => console.warn('Garage:', w));
  const pick = (b, base) => Object.fromEntries(Object.keys(base).filter(k => k in b && typeof b[k] === typeof base[k]).map(k => [k, typeof b[k] === 'string' ? b[k].slice(0, 500) : b[k]]));
  const aiBad = (c, b) => !['anthropic', 'openai', 'ollama'].includes(c.provider) ? 'Unknown provider.' : 'ctx' in b && (!Number.isInteger(c.ctx) || c.ctx < 2048 || c.ctx > 262144) ? 'Context size should be between 2,048 and 262,144 tokens.' : '';
  const auth = () => withProviders({ ...AUTH0, ...db.read('auth', {}) });
  const saveAuth = a => db.write({ auth: (({ legacy, ...rest }) => rest)(a) });
  // TOTP secrets live under their own keys, never in the state sent to browsers.
  const totpOf = id => db.read('totp:' + id, '');
  // Passkeys too: public keys aren't secret, but they stay out of the garage data like other sign-in details.
  const keysOf = id => db.read('passkeys:' + id, null) || [];
  // API keys are stored as SHA-256 hashes (they're long and random, so no salt is needed); the key itself is shown once.
  const apiKeysOf = id => db.read('apikeys:' + id, null) || [];
  const sha = t => createHash('sha256').update(t).digest('hex');
  /** The member or admin whose API key this request carries, or null. Viewers' and removed people's keys stop working. */
  const apiUser = req => {
    const m = /^Bearer\s+(garage_[0-9a-f]{64})$/i.exec(req.headers.authorization || '');
    if (!m) return null;
    const h = sha(m[1]);
    for (const u of db.read('users', [])) {
      if (u.removed || u.role === 'viewer') continue;
      const ks = apiKeysOf(u.id), k = ks.find(x => timingSafeEqual(Buffer.from(x.hash), Buffer.from(h)));
      if (!k) continue;
      const day = new Date().toISOString().slice(0, 10);
      if (k.used !== day) db.write({ ['apikeys:' + u.id]: ks.map(x => (x === k ? { ...x, used: day } : x)) }); // at most one write a day per key
      return { ...u, keyName: k.name, access: k.access || 'full' }; // keys made before access levels can do everything
    }
    return null;
  };
  const pk = createPasskeys({ keys: keysOf, setKeys: (id, l) => db.write({ ['passkeys:' + id]: l }), allKeys: () => db.read('users', []).filter(u => !u.removed).flatMap(u => keysOf(u.id).map(k => [u.id, k])) });
  // One-time setup codes: 8 letters and digits (no 0/O/1/I), hashed like a PIN, good for a week.
  const newSetupCode = (id, by) => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', c = [...randomBytes(8)].map(x => A[x % 32]).join(''); db.write({ ['setup:' + id]: { hash: hashPin(c), at: Date.now(), by } }); return c.slice(0, 4) + '-' + c.slice(4); };
  const SETUP_LIFE = 7 * 86_400_000;
  const setupOk = (id, code) => { const s = db.read('setup:' + id, null); return !!s && Date.now() - s.at < SETUP_LIFE && checkPin(String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), s.hash); };
  // After a PIN or OAuth2: a second step for an authenticator app, and for a passkey only where two-factor is required (by an admin, or by the person in Settings).
  // Otherwise a passkey is its own way in, so the PIN alone is enough.
  // tfaRequire 'settings': nobody needs a second step to sign in, but admins confirm one before Admin settings open (see adminCheck).
  const must2 = u => { const a = auth(); return !!u.mfa || a.tfaRequire === 'all' || (a.tfaRequire === 'admins' && u.role === 'admin'); };
  const step2 = u => { const a = auth(); return !!((a.tfaTotp && totpOf(u.id)) || (must2(u) && a.tfaPasskey && keysOf(u.id).length)); };
  const state = () => {
    const g = Object.fromEntries(DATA_KEYS.map(k => [k, db.read(k, null)]));
    g.users = db.read('users', []).map(u => ({ ...u, hasPin: db.hasPin(u.id), ...(s => (s && !u.removed ? { inviteUntil: new Date(s.at + SETUP_LIFE).toISOString() } : {}))(db.read('setup:' + u.id, null)), hasTotp: !!totpOf(u.id), passkeys: keysOf(u.id).map(k => ({ id: k.id, name: k.name, at: k.at })), apiKeys: apiKeysOf(u.id).map(k => ({ id: k.id, name: k.name, at: k.at, used: k.used, access: k.access })) }));
    { const a = auth(); g.auth = { ...(({ legacy, ...rest }) => rest)(a), google: oauthOn(a), sso: sso(a), providers: Object.fromEntries(PROVIDER_KEYS.map(k => [k, { ...providerOf(a, k), hasSecret: !!secretOf(k) }])) }; }
    g.ai = { ...aiCfg(), hasKey: !!db.read('secret:aiKey', ''), error: aiErrs.get('main') || '', more: (keys => aiMore().map(h => ({ ...h, hasKey: !!keys[h.id], error: aiErrs.get(h.id) || '' })))(aiKeys()) };
    g.aiUsage = db.read('aiUsage', {});
    g.smtp = { ...smtpCfg(), hasPass: !!db.read('secret:smtpPass', '') };
    g.mailIn = { ...inCfg(), hasPass: !!db.read('secret:imapPass', ''), ...db.read('mailInRun', {}) };
    g.push = pushView();
    g.tunnel = tunView();
    g.crowdsec = { ...csCfg(), fail2ban: !!fail2banDir, hasKey: !!db.read('secret:crowdsecKey', ''), hasMachinePass: !!(db.read('secret:crowdsecMachinePass', '') || autoMachine()), machineAuto: !!autoMachine(), hasTurnstileSecret: !!db.read('secret:turnstileSecret', '') };
    g.envLocked = lockedVars(env);
    if (latest) g.update = latest;
    return g;
  };
  // Signed out: only what the sign-in screen needs. The garage, emails and admin settings wait for a session.
  const signInView = () => ({
    users: db.read('users', []).map(u => ({ id: u.id, name: u.name, color: u.color, role: u.role, removed: u.removed, hasPin: db.hasPin(u.id), hasTotp: !!totpOf(u.id), must2: must2(u), ...(pinAuto() ? { pinLen: db.read('pinLen:' + u.id, 0) || undefined } : {}), passkeys: keysOf(u.id).map(k => ({ id: k.id })) })),
    auth: (a => ({ signins: a.signins, google: oauthOn(a), oEnforce: a.oEnforce, sso: oauthOn(a) ? sso(a) : [], tfaTotp: a.tfaTotp, tfaPasskey: a.tfaPasskey }))(auth()),
    settings: (({ accent = '', fullWidth }) => ({ accent, fullWidth }))(db.read('settings', null) || {}),
  });
  const scans = new Map(); // import token → LubeLogger source, kept for 30 minutes between preview and import
  const tickets = new Map(), pending = new Map(); // second-step tickets and TOTP setups, both short-lived
  const log = (by, text) => db.write({ log: [{ id: randomBytes(5).toString('hex'), at: new Date().toISOString(), by, vid: null, text }, ...db.read('log', []) || []].slice(0, 500), version: version() + 1 });
  const version = () => db.read('version', 0);

  // Error messages go out in the reader's language (see the request handler); the English text is the key.
  // error: saved English or thrown tx() text, put in the reader's language
  const send = (res, code, body, headers = {}) => { if (typeof body?.error === 'string') body = { ...body, error: tlog(body.error) }; const [data, z] = squeeze(res.req, Buffer.from(JSON.stringify(body))); res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...z, ...headers }); res.end(data); };
  const body = req => new Promise((ok, fail) => {
    if (req.headers['content-length'] !== '0' && (req.headers['content-length'] || req.headers['transfer-encoding']) && !/^application\/json\b/i.test(req.headers['content-type'] || '')) { req.resume(); return fail(Object.assign(new Error(tx('Send JSON.')), { code: 415 })); }
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { fail(Object.assign(new Error(tx('Too large')), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { fail(Object.assign(new Error(tx('Bad JSON')), { code: 400 })); } });
    req.on('error', fail);
  });
  // Streamed to disk, so a big manual isn't held in memory. Over the limit, the rest is read and dropped rather than
  // cut off, so the browser gets the 413 and its message.
  const saveTo = (req, dest, limit) => new Promise((ok, fail) => {
    let size = 0, over = false; const out = createWriteStream(dest);
    const drop = e => { out.destroy(); unlink(dest).catch(() => {}); fail(e); };
    out.on('error', drop); req.on('error', drop);
    req.on('data', c => { size += c.length; if (size > limit) over = true; if (!over && !out.write(c)) { req.pause(); out.once('drain', () => req.resume()); } });
    req.on('end', () => out.end(() => (over ? drop(Object.assign(new Error(tx('Files can be up to {max} MB. This one is {size} MB.', { max: limit / 1048576, size: Math.ceil(size / 1048576) })), { code: 413 })) : ok(size))));
  });
  const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === name)?.[1] || '';
  const token = req => cookie(req, COOKIE);
  const secureCookie = req => site(req).origin.startsWith('https://') ? '; Secure' : '';
  const getTicket = key => {
    const t = tickets.get(key);
    if (!t || Date.now() - t.at >= TICKET_LIFETIME || !db.read('users', []).some(user => user.id === t.id && !user.removed)) {
      tickets.delete(key);
      return null;
    }
    return t;
  };
  const issueTicket = (id, method) => {
    const now = Date.now();
    for (const [key, t] of tickets) if (now - t.at >= TICKET_LIFETIME) tickets.delete(key);
    if (tickets.size >= 1_000) tickets.delete(tickets.keys().next().value);
    const key = randomBytes(24).toString('hex');
    tickets.set(key, { id, at: now, method });
    return key;
  };
  const revokeTickets = id => {
    for (const [key, t] of tickets) if (t.id === id) tickets.delete(key);
  };
  /** Why this admin request needs a second factor first, or ''. 'settings' asks it for all of Admin settings; any two-factor requirement asks it for the .env export, which can hold every secret. */
  const adminCheck = (me, req, path) => {
    const r = auth().tfaRequire || 'off', t = token(req);
    if (!(r === 'settings' || (r !== 'off' && path === '/api/admin/env')) || (t && db.sessionMfa(t))) return '';
    return r === 'settings' ? 'Confirm it’s you with your authenticator app or a passkey to open Admin settings.' : 'Confirm it’s you with your authenticator app or a passkey to export settings.';
  };
  const userOf = req => { const t = token(req), id = t && db.session(t), u = id && db.read('users', []).find(x => x.id === id && !x.removed); return u || null; };
  const recordSecurity = details => {
    const entry = { id: randomBytes(12).toString('hex'), at: new Date().toISOString(), by: null, vid: null, ...details };
    try { db.write({ securityLog: [entry, ...db.read('securityLog', [])].slice(0, 500) }); }
    catch (error) { console.error('Garage could not record security activity:', error.message); }
    sayOnce(entry);
  };
  // The same event as a plain line in the container log. A banned address that keeps knocking is said once a minute, not on every request.
  const said = new Map();
  const sayOnce = e => {
    const who = e.by ? db.read('users', []).find(x => x.id === e.by)?.name || e.by : '', key = `${e.ip}|${e.text}`, now = Date.now();
    if (e.source === 'CrowdSec' && !e.by) { if (now - (said.get(key) || 0) < 60_000) return; said.set(key, now); if (said.size > 1000) said.clear(); }
    console.log(`Garage: ${e.source ? e.source + ': ' : ''}${who ? who + ' ' : ''}${e.text}${e.method ? ` (${e.method})` : ''}${e.ip ? ` from ${e.ip}` : ''}`);
  };
  const startSession = (id, req, method, mfa = false) => { // mfa: signed in with a second factor
    const old = token(req); if (old && db.session(old) === id) db.dropSession(old); // confirming a second factor replaces this browser's session
    const t = randomBytes(32).toString('hex'); db.addSession(t, id, mfa);
    const u = db.read('users', []).find(x => x.id === id);
    recordSecurity({
      by: id, text: tx('signed in'), method, ip: req.clientIp || null,
      device: String(req.headers['user-agent'] || '').trim().slice(0, 300) || null,
    });
    if (u) mailer.signedIn(u, req.headers['user-agent'], { ip: req.clientIp || security.ipOf(req), place: security.placeOf(req) }).catch(() => {}); // a new browser may get a sign-in alert
    return { 'set-cookie': `${COOKIE}=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}${secureCookie(req)}` };
  };

  async function api(req, res, path) {
    if (path === '/api/health' && req.method === 'GET') return send(res, reminderHealthError ? 503 : 200, { status: reminderHealthError ? 'unhealthy' : 'ok', ...(reminderHealthError ? { error: reminderHealthError } : {}) });
    if (path === '/api/state' && req.method === 'GET') {
      const me = req.unverifiedClient ? null : userOf(req), q = new URL(req.url, 'http://x').searchParams;
      if (me && q.get('me') === me.id && q.get('have') === String(version())) return send(res, 200, { version: version(), me: me.id }); // this browser already has it
      return send(res, 200, { garage: me ? { ...state(), stepUp: me.role === 'admin' && !!adminCheck(me, req, '/api/admin/'), sessionMfa: !!db.sessionMfa(token(req)) } : signInView(), appVersion: process.env.GARAGE_VERSION || 'dev', version: version(), me: me ? me.id : null, empty: db.read('users', null) == null, ...(req.challenge ? { challenge: req.challenge } : {}) });
    }

    // ---- the API, with an API key: reads, plus odometer readings, fill-ups, history entries, tasks and task notes, tread depth and reminders done ----
    if (path === '/api/v1' || path.startsWith('/api/v1/')) {
      const wm = path.match(/^\/api\/v1\/cars\/([^/]{1,128})\/(odometer|fuel|tasks|records|tread|tasks\/([^/]{1,128})\/notes|reminders\/([^/]{1,128})\/done)$/);
      const em = path.match(/^\/api\/v1\/cars\/([^/]{1,128})\/(records|tasks|reminders|parts)\/([^/]{1,128})$/); // one saved item, to edit or delete
      const ok = wm ? ['POST'] : em ? ['PATCH', 'DELETE'] : ['GET', 'HEAD'];
      if (!ok.includes(req.method)) return send(res, 405, { error: wm ? 'Use POST.' : em ? 'Use PATCH to edit or DELETE to remove it.' : 'This address is read only.' }, { allow: ok.join(', ') });
      const who = apiUser(req);
      if (!who) return send(res, 401, { error: 'Send an API key: Authorization: Bearer <key>. Make one in Settings → API keys.' }, { 'www-authenticate': 'Bearer' });
      if ((wm || em) && who.access !== 'full' && !(who.access === 'readings' && ['odometer', 'fuel'].includes(wm?.[2]))) {
        return send(res, 403, { error: who.access === 'read' ? 'This API key can only read.' : 'This API key can only read, and add odometer readings and fill-ups.' });
      }
      const cars = db.read('vehicles', []) || [];
      if (wm || em) {
        const vid = uri((wm || em)[1]);
        if (!cars.some(c => c?.id === vid)) return send(res, 404, { error: 'No car with that id.' });
        const b = (await body(req)) || {}, g = state(), cur = new Calc(g).stats(g.vehicles.find(c => c.id === vid)).odo, bad = error => send(res, 400, { error });
        const text = (x, n) => String(x ?? '').trim().slice(0, n);
        // Saved as the app saves it, by the key's owner, and then any schedules now due go on the board (and done ones come off it).
        const save = out => { out = raiseDue(out); db.write({ vehicles: out.vehicles, records: out.records, reminders: out.reminders, parts: out.parts, shelf: out.shelf, boards: out.boards, settings: out.settings, log: out.log.slice(0, 500), version: version() + 1 }); return out; };
        const odoOf = () => { const n = Math.round(Number(b.odometer)); return n > 0 && n < 1e8 ? n : null; };
        const dateOf = () => { const d = b.date == null ? today() : String(b.date); return realDay(d) && d <= today() ? d : null; };
        const costOk = b.cost == null || (Number.isFinite(Number(b.cost)) && Number(b.cost) >= 0), cost = b.cost == null ? '' : String(Number(b.cost));
        const DATE = 'Send date as YYYY-MM-DD, not in the future, or leave it out for today.', COST = 'Send cost as a number, or leave it out.';
        if (em) { // edit (PATCH, only the fields sent) or delete (DELETE) a saved item, as the app does
          const kind = em[2], id = uri(em[3]), del = req.method === 'DELETE', has = k => b[k] !== undefined, miss = what => send(res, 404, { error: tl('No {what} with that id on this car.', { what }) });
          const num = (x, max) => x == null || x === '' ? '' : Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) < max ? Number(x) : NaN;
          if (kind === 'records') {
            const r = g.records.find(x => x.id === id && x.vid === vid);
            if (!r) return miss('history entry');
            if (del) { save(track({ ...g, records: g.records.filter(x => x !== r) }, who.id, vid, tx('deleted entry "{title}"', { title: r.title }))); return send(res, 200, {}); }
            const TYPES = ['Service', 'Repair', 'Inspection', 'Upgrade', 'Registration', 'Insurance', 'Other'], type = has('type') ? b.type : r.type, date = has('date') ? dateOf() : r.date, title = has('title') ? text(b.title, 120) : r.title, odo = has('odometer') ? odoOf() : r.odo;
            if (type !== r.type && (r.type === 'Fuel' || !TYPES.includes(type))) return bad('Send type as Service, Repair, Inspection, Upgrade, Registration, Insurance or Other. A fill-up stays a fill-up.');
            if (!title) return bad('Send title: what was done.');
            if (!date) return bad(DATE);
            if (!costOk) return bad(COST);
            if (has('where') && b.where != null && !['diy', 'shop'].includes(b.where)) return bad('Send where as diy or shop, or null to clear it.');
            if (has('odometer') && !odo) return bad('Send odometer as a number.');
            const nr = { ...r, type, date, title, odo, cost: has('cost') ? (b.cost == null || b.cost === '' ? null : Number(b.cost)) : r.cost, notes: has('notes') ? text(b.notes, 2000) : r.notes };
            if (has('where')) { if (b.where) nr.where = b.where; else delete nr.where; }
            const out = save(track({ ...g, records: g.records.map(x => (x === r ? nr : x)) }, who.id, vid, tx('edited entry "{title}"', { title })));
            return send(res, 200, { record: out.records.find(x => x.id === id) });
          }
          if (kind === 'tasks') {
            const hit = Object.entries(g.boards?.[vid] || {}).flatMap(([col, l]) => (Array.isArray(l) ? l : []).map((c, i) => ({ c, col, i }))).find(x => x.c?.id === id);
            if (!hit) return miss('task');
            if (del) { save(track(deleteCard(g, vid, id), who.id, vid, tx('deleted task "{title}"', { title: hit.c.title }))); return send(res, 200, {}); }
            const title = has('title') ? text(b.title, 60) : hit.c.title, col = has('column') ? b.column : hit.col;
            if (!title) return bad('Send title: the task’s name.');
            if (has('priority') && !['High', 'Medium', 'Low'].includes(b.priority)) return bad('Send priority as High, Medium or Low.');
            if (!Object.keys(emptyBoard()).includes(col)) return bad('Send column as backlog, next, parts (on hold), progress or done.');
            const f = { ...cardForm(hit.c, hit.col, hit.i), title, col, ...(has('priority') ? { priority: b.priority } : {}), ...(has('description') || has('note') ? { note: text(b.description ?? b.note, 2000) } : {}) };
            const out = save(saveCard(g, vid, f, who.id));
            return send(res, 200, { task: Object.values(out.boards[vid]).flat().find(t => t.id === id) });
          }
          if (kind === 'reminders') {
            const rem = g.reminders.find(x => x.id === id && x.vid === vid);
            if (!rem) return miss('reminder');
            if (del) { save({ ...g, reminders: g.reminders.filter(x => x !== rem) }); return send(res, 200, {}); }
            const f = remEditForm(rem), dist = k => (b[k] == null || b[k] === '' ? '' : String(Math.round(Number(b[k]))));
            if (has('title') && !text(b.title, 120)) return bad('Send title: the reminder’s name.');
            if (has('dueDate') && b.dueDate && !realDay(b.dueDate)) return bad('Send dueDate as YYYY-MM-DD, or null to clear it.');
            for (const k of ['dueOdo', 'repeatDays', 'repeatDist']) if (has(k) && Number.isNaN(num(b[k], 1e8))) return bad(`Send ${k} as a number, or null to clear it.`);
            const out = save(saveReminder(g, vid, { ...f, ...(has('title') ? { title: text(b.title, 120) } : {}), ...(has('dueDate') ? { dueDate: b.dueDate || '' } : {}), ...(has('notes') ? { notes: text(b.notes, 2000) } : {}),
              ...Object.fromEntries(['dueOdo', 'repeatDays', 'repeatDist'].filter(has).map(k => [k, dist(k)])) }, who.id));
            return send(res, 200, { reminder: out.reminders.find(x => x.id === id) });
          }
          const p = g.parts.find(x => x.id === id && x.vid === vid); // parts
          if (!p) return miss('part');
          if (del) { save(track({ ...g, parts: g.parts.filter(x => x !== p) }, who.id, vid, tx('removed part "{name}"', { name: p.name }))); return send(res, 200, {}); }
          const qty = has('qty') ? Number(b.qty) : p.qty, pc = has('cost') ? num(b.cost, 1e7) : p.cost;
          if (!(qty > 0 && qty < 1e5)) return bad('Send qty as a number above 0.');
          if (Number.isNaN(pc)) return bad('Send cost as a number (per unit), or null to clear it.');
          if (has('status') && !['Needed', 'Ordered', 'In stock', 'Installed', 'Not used'].includes(b.status)) return bad('Send status as Needed, Ordered, In stock, Installed or Not used.');
          if (has('name') && !text(b.name, 120)) return bad('Send name: the part’s name.');
          const np = { ...p, qty, cost: pc, name: has('name') ? text(b.name, 120) : p.name, partNo: has('partNo') ? text(b.partNo, 60) : p.partNo, vendor: has('vendor') ? text(b.vendor, 120) : p.vendor };
          let g2 = { ...g, parts: g.parts.map(x => (x === p ? np : x)) };
          if (has('status') && b.status !== p.status) g2 = setPartStatus(g2, id, b.status, who.id).g;
          const out = save(track(g2, who.id, vid, tx('edited part "{name}"', { name: np.name })));
          return send(res, 200, { part: out.parts.find(x => x.id === id) });
        }
        if (wm[2] === 'odometer') {
          const odo = odoOf();
          if (!odo) return bad('Send odometer: the reading as a number, in the garage’s units.');
          // Odometers only go up: a repeated or lower reading changes nothing, so a device can send every reading it gets.
          if (odo <= cur) return send(res, 200, { updated: false, odometer: cur });
          save(setOdometer(g, vid, cur, String(odo - cur), '', who.id));
          return send(res, 200, { updated: true, odometer: odo });
        }
        if (wm[2] === 'fuel') {
          const odo = odoOf(), date = dateOf(), fill = b.fill == null ? 'full' : b.fill, volume = Number(b.volume);
          if (!odo) return bad('Send odometer: the reading at the pump, in the garage’s units.');
          if (!date) return bad(DATE);
          if (!(volume > 0 && volume < 1e4)) return bad('Send volume: the fuel added, in litres (km garages) or gallons (mile garages).');
          if (!costOk) return bad(COST);
          if (!['full', 'partial', 'missed'].includes(fill)) return bad('Send fill as full, partial or missed, or leave it out for a full tank.');
          const r = saveRecord(g, vid, { type: 'Fuel', fuelMode: true, fuelBy: 'vol', date, odo: String(odo), gallons: String(volume), cost,
            title: text(b.grade, 60) || lastGrade(g, vid) || 'Fill-up', partial: fill === 'partial', missed: fill === 'missed', notes: text(b.notes, 2000) }, who.id);
          if ('odoErr' in r) return bad(r.odoErr);
          const id = r.g.records[0].id;
          return send(res, 200, { record: save(r.g).records.find(x => x.id === id) });
        }
        if (wm[3]) { // a note on a task's timeline, wherever the task sits on the board
          const note = text(b.text ?? b.note, 2000), tid = uri(wm[3]);
          if (!note) return bad('Send text: the note to add.');
          const open = Object.values(g.boards?.[vid] || {}).flat().find(t => t?.id === tid);
          if (!open) return send(res, 404, { error: 'No task with that id on this car.' });
          const out = save(cardEvent(g, vid, tid, note, who.id, 'note'));
          return send(res, 201, { task: Object.values(out.boards[vid]).flat().find(t => t.id === tid) });
        }
        if (wm[2] === 'records') { // a history entry: service, repair, inspection, upgrade, registration, insurance or other
          const type = b.type == null ? 'Service' : b.type, title = text(b.title, 120), date = dateOf(), where = b.where;
          if (!['Service', 'Repair', 'Inspection', 'Upgrade', 'Registration', 'Insurance', 'Other'].includes(type)) return bad('Send type as Service, Repair, Inspection, Upgrade, Registration, Insurance or Other, or leave it out for Service. Fill-ups go to /fuel.');
          if (!title) return bad('Send title: what was done.');
          if (!date) return bad(DATE);
          if (!costOk) return bad(COST);
          if (where != null && !['diy', 'shop'].includes(where)) return bad('Send where as diy or shop, or leave it out.');
          const odo = b.odometer == null ? cur : odoOf();
          if (!odo) return bad('Send odometer as a number, or leave it out for the car’s current reading.');
          const r = saveRecord(g, vid, { type, date, title, odo: String(odo), cost, notes: text(b.notes, 2000), ...(where ? { where } : {}) }, who.id);
          if ('odoErr' in r) return bad(r.odoErr);
          const id = r.g.records[0].id;
          return send(res, 201, { record: save(r.g).records.find(x => x.id === id) });
        }
        if (wm[2] === 'tread') { // tread depth for each tyre on the set that's on the car, in the garage's own unit: mm (km garages) or 32nds of an inch (mile garages), never converted
          const car = g.vehicles.find(c => c.id === vid), set = car.tyres?.sets?.find(s => s.id === car.tyres.on), unit = depthUnit(g.settings.units), max = unit === '32' ? 32 : 20;
          if (!set) return send(res, 409, { error: 'No tyre set is on this car. Add and fit one in the app first.' });
          const date = dateOf();
          if (!date) return bad(DATE);
          const odo = b.odometer == null ? cur : odoOf();
          if (!odo) return bad('Send odometer as a number, or leave it out for the car’s current reading.');
          const depth = x => (x == null || x === '' ? null : parseDepth(String(x))), w = {};
          for (const [k] of WHEELS) {
            const t = b.wheels?.[k];
            if (t == null) continue;
            const gr = { i: depth(t.inner), c: depth(t.centre), o: depth(t.outer), bar: t.pressure == null || t.pressure === '' ? null : Number(t.pressure) };
            if ([gr.i, gr.c, gr.o].some(d => d != null && !(d >= 0 && d <= max)) || (gr.bar != null && !(gr.bar >= 0 && gr.bar < 1e3))) return bad(`Send ${k} depths as numbers from 0 to ${max} in ${unit === '32' ? '32nds of an inch' : 'mm'}, as this garage counts in ${g.settings.units === 'mi' ? 'miles' : 'km'}, and pressure as a number.`);
            if (gr.i != null || gr.c != null || gr.o != null) w[k] = gr;
          }
          if (!Object.keys(w).length) return bad('Send wheels: for fl, fr, rl or rr, an object with inner, centre and outer groove depths.');
          const reading = { id: uid(), set: set.id, date, odo, w, ...(b.rotated === true ? { rotated: true } : {}) };
          const when = new Date().toISOString();
          save({ ...g, vehicles: g.vehicles.map(c => (c.id === vid ? { ...c, tyres: { ...c.tyres, reads: [...(c.tyres.reads || []), reading] } } : c)),
            log: [{ id: uid(), at: when, by: who.id, vid, text: tx('logged tread depth') }, ...g.log] });
          return send(res, 201, { reading });
        }
        if (wm[2] === 'tasks') {
          // A fault code (OBD-II, e.g. P0171) makes a repair task named after it; while one is open, the same code adds a note to it instead of a second task.
          const code = text(b.code, 5).toUpperCase(), desc = text(b.description ?? b.note, 2000), priority = b.priority == null ? (code ? 'High' : 'Medium') : b.priority;
          if (b.code != null && !/^[PBCU][0-9A-F]{4}$/.test(code)) return bad('Send code as an OBD-II fault code such as P0171, or leave it out.');
          if (!['High', 'Medium', 'Low'].includes(priority)) return bad('Send priority as High, Medium or Low, or leave it out.');
          const title = text(b.title, 60) || (code ? text(`${code} ${desc.split('\n')[0]}`, 60) : '');
          if (!title) return bad('Send title, or code for a fault-code task.');
          const board = g.boards?.[vid] || emptyBoard(), open = OPEN.flatMap(k => board[k] || []);
          const same = code && open.find(t => (t.title || '').toUpperCase().match(/^[PBCU][0-9A-F]{4}\b/)?.[0] === code);
          if (same) {
            const out = save(cardEvent(g, vid, same.id, `Fault code ${code} reported again${desc ? ': ' + desc : ''}`, who.id));
            return send(res, 200, { created: false, task: OPEN.flatMap(k => out.boards[vid][k]).find(t => t.id === same.id) });
          }
          const f = { ...newCardForm('backlog'), title, priority, note: desc, ...(code ? { type: 'Repair', lane: 'repairs', fault: { symptoms: desc || `Fault code ${code}`, conditions: [] } } : {}) };
          const out = save(saveCard({ ...g, boards: { ...g.boards, [vid]: board } }, vid, f, who.id));
          return send(res, 201, { created: true, task: out.boards[vid].backlog.find(t => t.id === f.pid) });
        }
        // A reminder done: logged in history like Done in the app, and its next due date or distance worked out.
        const rem = g.reminders.find(r => r.id === uri(wm[4]) && r.vid === vid);
        if (!rem) return send(res, 404, { error: 'No reminder with that id on this car.' });
        if (rem.manual) return bad('That’s a saved job, which is never due. Start it in the app instead.');
        if (rem.done) return send(res, 409, { error: 'That one-off reminder is already done.' });
        const date = dateOf(), odo = b.odometer == null ? cur : odoOf(), result = b.result == null ? 'pass' : b.result;
        if (!date) return bad(DATE);
        if (!odo) return bad('Send odometer as a number, or leave it out for the car’s current reading.');
        if (!costOk) return bad(COST);
        if (!['pass', 'fail'].includes(result) || (result === 'fail' && !rem.isCheck)) return bad('Send result as pass or fail, for a check only.');
        const r = saveRecord(g, vid, { ...remForm(rem, odo, date), date, cost, notes: text(b.notes, 2000), ...(rem.isCheck ? { result } : {}) }, who.id);
        if ('odoErr' in r) return bad(r.odoErr);
        const id = r.g.records[0].id, out = save(r.g);
        return send(res, 200, { record: out.records.find(x => x.id === id), reminder: out.reminders.find(x => x.id === rem.id) });
      }
      const units = state().settings?.units === 'mi' ? 'mi' : 'km', volume = units === 'mi' ? 'gal' : 'L';
      if (path === '/api/v1/me') return send(res, 200, { name: who.name, key: who.keyName, access: who.access, units: { distance: units, volume } });
      if (path === '/api/v1/cars') return send(res, 200, { cars });
      // A car's workshop manuals: search every page and your bookmarks (?q=, "quoted phrases" stay whole), or read one page's text.
      const mm = path.match(/^\/api\/v1\/cars\/([^/]{1,128})\/manuals(?:\/([^/]{1,128})\/pages\/(\d{1,6}))?$/);
      if (mm) {
        const mcar = cars.find(c => c?.id === uri(mm[1]));
        if (!mcar) return send(res, 404, { error: 'No car with that id.' });
        const mans = Array.isArray(mcar.manuals) ? mcar.manuals : [];
        const textOf = async m => { const id = String(m.text || '').match(/\/api\/files\/([0-9a-f]{24})$/)?.[1]; try { const p = id && JSON.parse(await readFile(join(filesDir, id), 'utf8')); return Array.isArray(p) ? p.map(String) : []; } catch { return []; } };
        if (mm[2]) {
          const m = mans.find(x => x.id === uri(mm[2]));
          if (!m) return send(res, 404, { error: 'No manual with that id on this car.' });
          const pages = await textOf(m), n = +mm[3];
          if (n < 1 || n > pages.length) return send(res, 404, { error: tl('Pages run from 1 to {n}.', { n: pages.length }) });
          return send(res, 200, { manual: m.id, page: n, text: pages[n - 1], marks: (m.marks || []).filter(k => k.page === n) });
        }
        const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
        const list = mans.map(m => ({ id: m.id, name: m.title || m.name, file: m.name, pages: m.pages, src: m.src, marks: m.marks || [] }));
        if (!q.trim()) return send(res, 200, { manuals: list });
        const hits = searchBooks(await Promise.all(mans.map(async m => ({ id: m.id, pages: await textOf(m), marks: m.marks }))), queryTerms(q.slice(0, 500)));
        return send(res, 200, { manuals: list, results: hits.slice(0, 200).map(h => ({ manual: h.mid, page: h.page, hits: h.hits, excerpt: h.snip, ...(h.mark ? { bookmark: h.mark } : {}) })), truncated: hits.length > 200 });
      }
      const cm = path.match(/^\/api\/v1\/cars\/([^/]{1,128})$/), car = cm && cars.find(c => c?.id === uri(cm[1]));
      if (!car) return send(res, 404, { error: cm ? 'No car with that id.' : 'Not found. Try /api/v1/cars.' });
      const of = k => (db.read(k, []) || []).filter(x => x?.vid === car.id), parts = of('parts');
      const tasks = Object.entries(db.read('boards', {})?.[car.id] || {}).flatMap(([column, l]) => (Array.isArray(l) ? l : []).map(t => ({
        ...t, column, parts: parts.filter(p => p.cardId === t.id), whiteboard: db.read('whiteboard:' + JSON.stringify([car.id, t.id]), null)?.scene || null,
      })));
      // What Garage works out itself, so another app doesn't have to: when each reminder is due, the car's fuel figures, and where each thing opens.
      const calc = new Calc(state()), st = calc.stats(calc.g.vehicles.find(c => c.id === car.id)), carPath = '/car/' + encodeURIComponent(car.id);
      const reminders = of('reminders').map(r => {
        if (r.done || r.manual) return { ...r, due: null, path: carPath + '/reminders' };
        const i = calc.remInfo(r, st.odo), set = i.dueDate || i.dueOdo != null;
        return { ...r, due: set ? { status: ['overdue', 'soon', 'upcoming'][i.rank], date: i.dueDate, daysLeft: i.daysLeft, odometer: i.dueOdo, distanceLeft: i.distLeft } : null, path: carPath + '/reminders' };
      });
      const prices = {};
      for (const r of of('records').filter(r => r.type === 'Fuel' && +r.gallons > 0 && +r.cost > 0).sort((a, b) => String(b.date).localeCompare(String(a.date)) || +b.odo - +a.odo))
        prices[r.title] ??= { grade: r.title, price: Math.round((+r.cost / +r.gallons) * 10000) / 10000, date: r.date };
      const fuel = { economy: st.econ ? { value: Math.round((units === 'km' ? 100 / st.econ : st.econ) * 100) / 100, unit: units === 'km' ? 'L/100km' : 'mpg', fullTanks: st.fulls, distance: st.econDist } : null, lastPrices: Object.values(prices), usualGrade: lastGrade(calc.g, car.id) || null };
      return send(res, 200, { car, odometer: st.odo, units: { distance: units, volume }, fuel, path: carPath, history: of('records'), reminders, parts, notes: db.read('notes', {})?.[car.id] || '', tasks: tasks.map(t => ({ ...t, path: '/task/' + encodeURIComponent(t.id) })) });
    }

    // Your API keys. Viewers can't make them: the general view-only check below refuses the POST.
    if (path === '/api/apikeys' || path.startsWith('/api/apikeys/')) {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      if (me.role === 'viewer') return send(res, 403, { error: 'You have view-only access, so you can’t make API keys.' });
      const ks = apiKeysOf(me.id), dm = path.match(/^\/api\/apikeys\/([0-9a-f]{12})$/);
      if (path === '/api/apikeys' && req.method === 'POST') {
        const b = await body(req), name = String(b?.name ?? '').trim().slice(0, 60) || 'API key', access = b?.access ?? 'full';
        if (!['full', 'readings', 'read'].includes(access)) return send(res, 400, { error: 'Choose what the key can do: full, readings or read.' });
        if (ks.length >= 10) return send(res, 400, { error: 'You can have up to 10 API keys. Remove one first.' });
        const key = 'garage_' + randomBytes(32).toString('hex'), id = randomBytes(6).toString('hex');
        db.write({ ['apikeys:' + me.id]: [...ks, { id, name, at: new Date().toISOString(), hash: sha(key), access }], version: version() + 1 });
        log(me.id, tx('made an API key ({name})', { name }));
        return send(res, 200, { id, key });
      }
      if (dm && req.method === 'DELETE') {
        const k = ks.find(x => x.id === dm[1]);
        if (!k) return send(res, 404, { error: 'Not found' });
        db.write({ ['apikeys:' + me.id]: ks.filter(x => x !== k), version: version() + 1 });
        log(me.id, tx('removed an API key ({name})', { name: k.name }));
        return send(res, 200, {});
      }
      return send(res, 405, { error: 'Method not allowed.' });
    }

    // View-only people can read everything but change no garage data; their own profile, PIN and sign-in settings stay theirs.
    const own = ['/api/logout', '/api/challenge', '/api/me', '/api/opened', '/api/pin', '/api/totp', '/api/totp/start', '/api/totp/verify'].includes(path) || /^\/api\/(login|passkey\/login|passkeys|oauth\/link)(\/|$)/.test(path);
    if (!['GET', 'HEAD'].includes(req.method) && !own && userOf(req)?.role === 'viewer') return send(res, 403, { error: 'You have view-only access, so changes aren’t saved.' });

    // Turnstile: a held IP sends its token here; passing clears its strikes.
    if (path === '/api/challenge' && req.method === 'POST') { const err = await req.solveChallenge((await body(req)).token); return err ? send(res, 400, { error: err, challenge: req.challenge }) : send(res, 200, {}); }

    if (path === '/api/state' && req.method === 'PUT') {
      const b = await body(req), empty = db.read('users', null) == null;
      if (empty) {
        // First run: the browser sends the starting garage, including its first admin profile.
        const users = (b.garage?.users || []).slice(0, 20).map(u => ({ id: String(u.id), name: String(u.name || 'You').slice(0, 60), color: String(u.color || '#5b84ff'), role: u.role === 'admin' ? 'admin' : 'member' }));
        if (!users.some(u => u.role === 'admin')) return send(res, 400, { error: 'The first profile must be an admin.' });
        db.write({ ...Object.fromEntries(DATA_KEYS.map(k => [k, b.garage?.[k] ?? null])), users, auth: { signins: false, ...envSet.auth }, version: 1 });
        if (envSet.settings) db.write({ settings: { ...(b.garage?.settings || {}), ...envSet.settings } });
        return send(res, 200, { version: 1 });
      }
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      if (b.version !== version()) return send(res, 409, { error: 'Someone else saved changes. Reloading.', version: version() });
      const me = userOf(req), v = version() + 1, patch = { version: v };
      for (const k of DATA_KEYS) if (b.garage && k in b.garage) {
        if (k !== 'log' && !shapeOk(k, b.garage[k])) return send(res, 400, { error: 'That save wasn’t in a form Garage can read, so nothing was changed.' });
        patch[k] = safeSrc(b.garage[k]);
      }
      // The activity log only grows: a save adds its new entries, as the person saving (or the app, for automatic ones),
      // and can't change or drop what's there.
      if ('log' in patch) {
        const old = db.read('log', []) || [], seen = new Set(old.map(e => e.id));
        const add = (Array.isArray(patch.log) ? patch.log : []).filter(e => e && typeof e.id === 'string' && e.id.length <= 40 && !seen.has(e.id)).slice(0, 50);
        patch.log = [...add.map(e => ({ id: e.id, at: new Date().toISOString(), by: e.by == null ? null : me.id, vid: typeof e.vid === 'string' ? e.vid.slice(0, 40) : null, text: String(e.text || '').slice(0, 300), ...(typeof e.ref === 'string' ? { ref: e.ref.slice(0, 40) } : {}) })), ...old].slice(0, 500);
      }
      db.write(patch);
      return send(res, 200, { version: v });
    }

    const whiteboard = path.match(/^\/api\/vehicles\/([^/]+)\/tasks\/([^/]+)\/whiteboard$/);
    if (whiteboard) {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const method = req.method;
      if (!['GET', 'PUT', 'DELETE'].includes(method)) return send(res, 405, { error: 'Method not allowed.' }, { allow: 'GET, PUT, DELETE' });
      const scene = method === 'PUT' ? excalidrawScene(await body(req)) : null;
      const key = taskWhiteboardKey(db, uri(whiteboard[1]), uri(whiteboard[2]));
      if (!key) return send(res, 404, { error: 'Task not found.' });
      if (method === 'GET') return send(res, 200, db.read(key, null) || { scene: null });
      if (method === 'DELETE') { db.write({ [key]: null }); return send(res, 200, { scene: null }); }
      if (!scene) return send(res, 400, { error: 'Send a valid Excalidraw scene.' });
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const saved = { scene, updatedAt: new Date().toISOString(), updatedBy: me.id };
      db.write({ [key]: saved });
      return send(res, 200, saved);
    }

    // First run (#16). Only while nobody is set up: until then whoever reaches the server could make themselves its admin anyway.
    if (path === '/api/setup' || path === '/api/setup/restore') {
      if ((db.read('users', null) || []).some(u => !u.removed)) return send(res, 403, { error: 'This garage is already set up.' });
    }
    if (path === '/api/setup' && req.method === 'GET') return send(res, 200, { dataDir, backups: backups ? (await backups.list()).files : null, canRestore: !!(backups && restartForRestore) });
    if (path === '/api/setup/restore' && req.method === 'POST') {
      if (!backups || !restartForRestore) return send(res, 503, { error: 'This server cannot restart to apply a restore.' });
      if (/^application\/gzip\b/i.test(req.headers['content-type'] || '')) await backups.restoreFile(dest => saveTo(req, dest, MAX_RESTORE));
      else await backups.restore(String((await body(req)).name || ''));
      send(res, 202, {});
      setImmediate(restartForRestore);
      return;
    }
    // The first admin, their PIN and the garage's settings.
    if (path === '/api/setup' && req.method === 'POST') {
      const b = await body(req);
      const users = db.read('users', null) || [];
      if (users.some(u => !u.removed)) return send(res, 403, { error: 'This garage is already set up.' });
      const name = String(b.name || '').trim().slice(0, 60), email = String(b.email || '').trim().toLowerCase(), st = b.settings || {};
      if (!name) return send(res, 400, { error: 'Enter your name.' });
      if (!validPin(b.pin)) return send(res, 400, { error: 'Use 4–8 digits for the PIN.' });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'That email doesn’t look right.' });
      const u = { id: 'u' + randomBytes(5).toString('hex'), name, color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#5b84ff', role: 'admin', start: true, seenTour: true, ...(email ? { email } : {}), ...(Array.isArray(b.partUnits) ? { partUnits: cleanUnits(b.partUnits) } : {}) };
      const settings = { ...(db.read('settings', null) || {}), units: st.units === 'mi' ? 'mi' : 'km', currency: ['$', '€', '£'].includes(st.currency) ? st.currency : '$', accent: /^#[0-9a-f]{6}$/i.test(st.accent || '') ? st.accent : '', fuelCents: st.fuelCents === true, driverSide: st.driverSide === 'left' ? 'left' : 'right', ...envSet.settings };
      const fresh = db.read('users', null) == null ? { vehicles: [], records: [], reminders: [], parts: [], boards: {}, notes: {}, shelf: [], consumables: [], tools: [], log: [] } : {};
      // Everyone signs in unless the admin chose an open garage: with sign-ins off, a profile without a PIN opens for anyone.
      db.write({ ...fresh, auth: { ...db.read('auth', null), signins: b.signins !== false, ...envSet.auth }, settings, users: [...users, u], version: version() + 1 });
      savePin(u.id, b.pin); log(u.id, tx('set up the garage'));
      return send(res, 200, { me: u.id }, startSession(u.id, req, 'PIN setup'));
    }

    // An invite link, before a PIN is chosen: who sent it. A wrong, used or expired code counts as a failed try, like at sign-in.
    if (path === '/api/invite' && req.method === 'POST') {
      const b = await body(req), users = db.read('users', []), u = users.find(x => x.id === b.userId && !x.removed);
      if (u && locked(u.id)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
      if (!u) return send(res, 404, { error: 'No such person.' });
      if (db.hasPin(u.id) || oauthMode(auth())) return send(res, 410, { error: 'This invite has already been used.' }); // 410: opening an old link isn't a failed sign-in
      if (!setupOk(u.id, b.setupCode)) { failed(u.id); return send(res, 401, { error: 'That setup code didn’t match or has expired. Ask an admin for a new one.' }); }
      return send(res, 200, { by: users.find(x => x.id === db.read('setup:' + u.id).by)?.name || '', returning: !!u.seenTour });
    }

    if (path === '/api/login' && req.method === 'POST') {
      const b = await body(req), a = auth();
      if (oauthMode(a)) return send(res, 403, { error: tl('Sign in with {x} instead.', { x: sso(a).map(p => p.name).join(tl(' or ')) || 'OAuth2' }) });
      const users = db.read('users', []);
      const u = users.find(x => x.id === b.userId && !x.removed);
      if (!u) return send(res, 404, { error: 'No such person.' });
      if (locked(u.id)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
      const stored = db.pinHash(u.id), secret = auth().tfaTotp ? totpOf(u.id) : '';
      // An authenticator code can stand in for the PIN, unless two-factor is required: then it's PIN and code.
      if (b.code != null && secret && !must2(u)) {
        if (!totpOk(secret, b.code)) { failed(u.id); return send(res, 401, { error: 'That code didn’t match. Try the newest one.' }); }
        fails.delete(u.id);
        return send(res, 200, { me: u.id }, startSession(u.id, req, 'Authenticator code'));
      }
      if (stored) {
        if (!checkPin(b.pin || '', stored)) {
          // The PIN box also takes an authenticator code, on the same terms as the code-only sign-in above.
          if (secret && !must2(u) && /^\d{6}$/.test(b.pin || '') && totpOk(secret, b.pin)) { fails.delete(u.id); return send(res, 200, { me: u.id }, startSession(u.id, req, 'Authenticator code')); }
          failed(u.id); return send(res, 401, { error: secret && !must2(u) ? 'Wrong PIN or code' : 'Wrong PIN' });
        }
        if (!db.read('pinLen:' + u.id, 0)) db.write({ ['pinLen:' + u.id]: b.pin.length }); // PINs set before lengths were kept
      } else if (u.role === 'admin' || a.signins || b.setupCode) {
        // A profile that needs a PIN and has none sets it with an admin's one-time setup code, so nobody else can claim it.
        // The one exception: while no profile has a PIN at all, the first admin sets theirs.
        if (!validPin(b.newPin)) return send(res, 400, { error: 'Use 4–8 digits' });
        if (db.anyPin()) {
          if (!b.setupCode) return send(res, 400, { error: 'Enter the setup code an admin gave you.', needCode: true });
          if (!setupOk(u.id, b.setupCode)) { failed(u.id); return send(res, 401, { error: 'That setup code didn’t match or has expired. Ask an admin for a new one.', needCode: true }); }
        }
        savePin(u.id, b.newPin); db.write({ ['setup:' + u.id]: null });
      }
      const method = stored || u.role === 'admin' || a.signins || b.setupCode ? 'PIN' : 'Profile selection';
      if (step2(u)) { const t = issueTicket(u.id, method); return send(res, 200, { tfa: true, ticket: t, totp: !!secret, passkey: !!(a.tfaPasskey && keysOf(u.id).length) }); }
      fails.delete(u.id); // only once fully signed in: a known PIN must not wipe the count of wrong codes
      return send(res, 200, { me: u.id }, startSession(u.id, req, method));
    }

    if (path === '/api/login/totp' && req.method === 'POST') {
      const b = await body(req), t = getTicket(String(b.ticket || ''));
      if (!t || !auth().tfaTotp) return send(res, 401, { error: 'That took too long. Sign in again.' });
      if (locked(t.id)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
      if (!totpOk(totpOf(t.id), b.code)) { failed(t.id); return send(res, 401, { error: 'That code didn’t match. Check your phone’s clock and try the newest code.' }); }
      tickets.delete(String(b.ticket)); fails.delete(t.id);
      return send(res, 200, { me: t.id }, startSession(t.id, req, `${t.method} + authenticator code`, true));
    }

    const ulm = path.match(/^\/api\/oauth\/link\/([a-z]{1,20})$/);
    if (ulm && req.method === 'DELETE') {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const links = { ...me.oauthLinks };
      if (!links[ulm[1]]) return send(res, 200, {});
      delete links[ulm[1]];
      if (oauthMode(auth()) && !me.email && !Object.keys(links).length) return send(res, 400, { error: 'This linked account is how you sign in. Ask an admin to set your email in People & roles first.' });
      db.write({ users: db.read('users', []).map(x => (x.id === me.id ? { ...x, oauthLinks: links } : x)), version: version() + 1 });
      log(me.id, tx('unlinked their {oName} account', { oName: providerOf(auth(), ulm[1]).oName }));
      return send(res, 200, {});
    }
    if (path === '/api/oauth/start' && req.method === 'GET') {
      const a = auth(), back = m => ({ location: '/?oauth=' + encodeURIComponent(m) });
      const pk = new URL(req.url, 'http://x').searchParams.get('p') || live(a)[0];
      if (!oauthOn(a) || !live(a).includes(pk)) { res.writeHead(302, back('That sign-in is off.')); return res.end(); }
      const linking = new URL(req.url, 'http://x').searchParams.get('link') === '1', me = linking ? userOf(req) : null;
      if (linking && !me) { res.writeHead(302, back('Sign in first, then link your account in Settings → Security.')); return res.end(); }
      try {
        const location = await oauth.start(providerOf(a, pk), site(req).origin + '/api/oauth/callback', me?.id || null);
        const state = new URL(location).searchParams.get('state');
        res.writeHead(302, { location, 'cache-control': 'no-store', 'set-cookie': `${OAUTH_COOKIE}=${state}; HttpOnly; SameSite=Lax; Path=/api/oauth; Max-Age=600${secureCookie(req)}` });
      }
      catch (e) { res.writeHead(302, back(e.message)); }
      return res.end();
    }
    if (path === '/api/oauth/callback' && req.method === 'GET') {
      const a = auth(), q = Object.fromEntries(new URL(req.url, 'http://x').searchParams), go = (loc, h = {}) => { res.writeHead(302, { location: loc, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...h }); res.end(); };
      if (!oauthOn(a)) return go('/?oauth=' + encodeURIComponent('OAuth2 sign-in is off.'));
      let who; try { who = await oauth.finish(k => (live(a).includes(k) ? { cfg: providerOf(a, k), secret: secretOf(k) } : null), q, cookie(req, OAUTH_COOKIE)); } catch (e) { return go('/?oauth=' + encodeURIComponent(e.message)); }
      const now = auth(), current = providerOf(now, who.key);
      if (!oauthOn(now) || !live(now).includes(who.key) || providerKey(current) !== providerKey(providerOf(a, who.key))) return go('/?oauth=Sign-in%20settings%20changed.%20Try%20again.');
      let users = db.read('users', []);
      // A profile is yours by its email, or by an account you linked in Settings → Security (with any provider).
      const mine = x => (x.email || '').toLowerCase() === who.email || Object.values(x.oauthLinks || {}).includes(who.email);
      if (who.link) {
        // Linking from Settings → Security: the same browser must still be signed in as the person who started it.
        const me = userOf(req), back = m => go('/settings?oauthLink=' + encodeURIComponent(m));
        if (!me || me.id !== who.link) return back('Sign in to Garage first, then link again.');
        const other = users.find(x => !x.removed && x.id !== me.id && mine(x));
        if (other) return back(`${who.email} already signs in as ${other.name}.`);
        db.write({ users: users.map(x => (x.id === me.id ? { ...x, oauthLinks: { ...x.oauthLinks, [who.key]: who.email } } : x)), version: version() + 1 });
        log(me.id, tx('linked their {oName} account ({email})', { oName: current.oName, email: who.email }));
        return back('linked');
      }
      let u = users.find(x => !x.removed && mine(x));
      if (!u) {
        // Your own provider with a blank list: it already decides who's in. Google, Microsoft and GitHub need the list.
        const open = !['google', 'microsoft', 'github'].includes(current.oProvider) && !String(current.allowed || '').trim();
        if (users.some(x => x.removed && mine(x)) || !(open || allowedBy(current.allowed, who.email))) return go('/?oauth=' + encodeURIComponent(`${who.email} isn’t allowed into this garage. Ask an admin to add you.`));
        u = { id: 'u' + randomBytes(5).toString('hex'), name: String(who.name).slice(0, 60), email: who.email, provider: 'oauth', color: ['#5b84ff', '#3fcf8e', '#e8b04b', '#f2685f', '#b48cff', '#4fc3d9'][users.length % 6], role: current.googleRole === 'admin' ? 'admin' : 'member', start: true };
        users = [...users, u]; db.write({ users, version: version() + 1 }); log(u.id, tx('joined through {oName}', { oName: current.oName }));
      }
      const method = `OAuth2 (${current.oName})`;
      if (step2(u)) { const t = issueTicket(u.id, method); return go(`/?tfa=${t}&name=${encodeURIComponent(u.name)}&totp=${a.tfaTotp && totpOf(u.id) ? 1 : 0}&passkey=${a.tfaPasskey && keysOf(u.id).length ? 1 : 0}`); }
      return go('/', startSession(u.id, req, method));
    }

    if (path === '/api/passkey/login/options' && req.method === 'POST') {
      if (!auth().tfaPasskey) return send(res, 400, { error: 'Passkeys are off. Ask an admin.' });
      const b = await body(req), t = b.ticket ? getTicket(String(b.ticket)) : null;
      if (b.ticket && !t) return send(res, 401, { error: 'That took too long. Sign in again.' });
      if (oauthMode(auth()) && !t) return send(res, 403, { error: 'Sign in with your provider first.' });
      return send(res, 200, await pk.loginOptions(req, t?.id));
    }
    if (path === '/api/passkey/login' && req.method === 'POST') {
      if (!auth().tfaPasskey) return send(res, 400, { error: 'Passkeys are off. Ask an admin.' });
      const b = await body(req);
      if (oauthMode(auth()) && !getTicket(String(b.ticket || ''))) return send(res, 403, { error: 'Sign in with your provider first.' });
      let uid; try { uid = await pk.login(b.response, req); } catch (e) { return send(res, 401, { error: e.message }); }
      const now = auth();
      if (!now.tfaPasskey || (oauthMode(now) && !b.ticket) || !db.read('users', []).some(user => user.id === uid && !user.removed)) return send(res, 403, { error: 'Sign in again.' });
      let method = 'Passkey';
      if (b.ticket) {
        const t = getTicket(String(b.ticket));
        if (!t || t.id !== uid) return send(res, 401, { error: 'That passkey is for someone else.' });
        tickets.delete(String(b.ticket));
        method = `${t.method} + passkey`;
      }
      fails.delete(uid);
      return send(res, 200, { me: uid }, startSession(uid, req, method, true)); // a passkey is something you have, unlocked on your device: a full sign-in
    }

    if (path === '/api/logout' && req.method === 'POST') { const t = token(req); if (t) db.dropSession(t); return send(res, 200, {}, { 'set-cookie': `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` }); }

    // ---- your own account ----
    if (['/api/me', '/api/opened', '/api/pin', '/api/totp', '/api/totp/start', '/api/totp/verify', '/api/passkeys', '/api/passkeys/options'].includes(path) || path.startsWith('/api/passkeys/')) {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const b = req.method === 'DELETE' ? {} : await body(req), users = db.read('users', []), a = auth();
      const setMe = patch => db.write({ users: users.map(x => (x.id === me.id ? { ...x, ...patch } : x)), version: version() + 1 });
      const required = a.tfaRequire === 'all' || (['admins', 'settings'].includes(a.tfaRequire) && me.role === 'admin'); // 'settings': an admin's last second factor is what opens Admin settings
      if (path === '/api/me' && req.method === 'POST') {
        const patch = {};
        if (b.name != null) { const n = String(b.name).trim().slice(0, 60); if (!n) return send(res, 400, { error: 'Enter a name.' }); patch.name = n; }
        if (b.color != null && /^#[0-9a-f]{6}$/i.test(b.color)) patch.color = b.color;
        if (typeof b.mfa === 'boolean') patch.mfa = b.mfa; // always ask for the second step, even where admins don't require it
        if (typeof b.email === 'string') {
          const email = b.email.trim().toLowerCase();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'That email doesn’t look right.' });
          if (email && users.some(x => x.id !== me.id && !x.removed && x.email === email)) return send(res, 400, { error: 'Someone else has that email.' });
          if (!email && oauthMode(a) && !Object.keys(me.oauthLinks || {}).length) return send(res, 400, { error: 'You sign in with OAuth2 using your email, so it can’t be blank.' });
          patch.email = email;
        }
        if (b.notify && typeof b.notify === 'object') {
          const n = b.notify, flags = o => Object.fromEntries(NKEYS.filter(k => typeof o?.[k] === 'boolean').map(k => [k, o[k]]));
          const time = t => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : '');
          patch.notify = { app: flags(n.app), email: flags(n.email), ...(['off', 'daily', 'weekly'].includes(n.digest) ? { digest: n.digest } : {}), quiet: [time(n.quiet?.[0]), time(n.quiet?.[1])] };
        }
        // Units offered for parts: short unit names only; absent or null means the default set.
        if (Array.isArray(b.partUnits)) patch.partUnits = cleanUnits(b.partUnits);
        if (typeof b.seenTour === 'boolean') patch.seenTour = b.seenTour; // the quick tour shows once per person
        if (typeof b.start === 'boolean') patch.start = b.start; // the getting-started list on Home, until it's hidden
        if (typeof b.mainCar === 'string') { if (b.mainCar && !(db.read('vehicles', []) || []).some(v => v.id === b.mainCar)) return send(res, 400, { error: 'No car with that id.' }); patch.mainCar = b.mainCar; } // '' asks each time
        if (typeof b.lang === 'string') { if (b.lang && !LANGS[b.lang]) return send(res, 400, { error: 'Garage isn’t in that language yet.' }); patch.lang = b.lang; } // '' follows their browser
        if (typeof b.locale === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/.test(b.locale)) try { patch.locale = Intl.getCanonicalLocales(b.locale)[0]; } catch { /* right shape, but no such locale: dates in their emails would fail */ }
        setMe(patch); return send(res, 200, {});
      }
      // The jobs this person opened last, newest first, for Home's recent jobs on all their devices. Kept apart from the garage so an open doesn't make everyone reload it.
      if (path === '/api/opened') {
        const k = 'opened:' + me.id;
        if (req.method === 'GET') return send(res, 200, { opened: db.read(k, []) });
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
        if (typeof b.id !== 'string' || !/^[\w-]{1,64}$/.test(b.id)) return send(res, 400, { error: 'Bad job.' });
        db.write({ [k]: [{ id: b.id, at: new Date().toISOString() }, ...db.read(k, []).filter(o => o.id !== b.id)].slice(0, 20) });
        return send(res, 200, {});
      }
      if (path === '/api/pin' && oauthMode(a)) return send(res, 403, { error: 'PINs are unavailable while OAuth2 sign-in is enabled.' });
      if (path === '/api/pin' && req.method === 'POST') { if (!validPin(b.pin)) return send(res, 400, { error: 'Use 4–8 digits.' }); savePin(me.id, b.pin); revokeTickets(me.id); db.dropSessions(me.id, token(req)); log(me.id, tx('changed their PIN')); return send(res, 200, {}); }
      if (path === '/api/pin' && req.method === 'DELETE') {
        if (me.role === 'admin' || a.signins) return send(res, 400, { error: me.role === 'admin' ? 'Admins always need a PIN.' : 'Everyone needs a PIN while sign-ins are on.' });
        db.clearPin(me.id); return send(res, 200, {});
      }
      if (path === '/api/totp/start' && req.method === 'POST') {
        if (!a.tfaTotp) return send(res, 400, { error: 'Authenticator apps are off. Ask an admin.' });
        const secret = newSecret(); pending.set(me.id, secret);
        return send(res, 200, { secret, uri: `otpauth://totp/Garage:${encodeURIComponent(me.name)}?secret=${secret}&issuer=Garage` });
      }
      if (path === '/api/totp/verify' && req.method === 'POST') {
        const secret = pending.get(me.id);
        if (!secret) return send(res, 400, { error: 'Start the setup again.' });
        if (!totpOk(secret, b.code)) return send(res, 400, { error: 'That code didn’t match. Try the newest one.' });
        pending.delete(me.id); db.write({ ['totp:' + me.id]: secret }); log(me.id, tx('turned on an authenticator app'));
        return send(res, 200, {});
      }
      if (path === '/api/totp' && req.method === 'DELETE') {
        if (required && !(a.tfaPasskey && keysOf(me.id).length)) return send(res, 400, { error: 'Two-factor is required for you — add a passkey before turning this off.' });
        db.write({ ['totp:' + me.id]: '' }); log(me.id, tx('turned off their authenticator app'));
        return send(res, 200, {});
      }
      if (!a.tfaPasskey && path.startsWith('/api/passkeys') && req.method !== 'DELETE') return send(res, 400, { error: 'Passkeys are off. Ask an admin.' });
      if (path === '/api/passkeys/options' && req.method === 'POST') return send(res, 200, await pk.registerOptions(me, req));
      if (path === '/api/passkeys' && req.method === 'POST') {
        try { const k = await pk.register(me, b.response, b.name, req); log(me.id, tx('added a passkey ({name})', { name: k.name })); return send(res, 200, { id: k.id }); }
        catch (e) { return send(res, 400, { error: e.message }); }
      }
      const km = path.match(/^\/api\/passkeys\/([\w-]{1,512})$/);
      if (km && req.method === 'DELETE') {
        const left = keysOf(me.id).filter(k => k.id !== km[1]);
        if (required && !left.length && !(a.tfaTotp && totpOf(me.id))) return send(res, 400, { error: 'Two-factor is required for you — set up an authenticator app before removing your last passkey.' });
        db.write({ ['passkeys:' + me.id]: left }); log(me.id, tx('removed a passkey'));
        return send(res, 200, {});
      }
    }

    // A second factor for this session, to confirm it's you before Admin settings (or the .env export) open.
    if (path === '/api/mfa/start' && req.method === 'POST') {
      const me = userOf(req); if (!me) return send(res, 401, { error: 'Sign in first.' });
      const a = auth(), totp = !!(a.tfaTotp && totpOf(me.id)), passkey = !!(a.tfaPasskey && keysOf(me.id).length);
      if (!totp && !passkey) return send(res, 400, { error: 'Set up an authenticator app or a passkey first, in Settings → Two-factor sign-in.' });
      return send(res, 200, { ticket: issueTicket(me.id, 'Confirmed for Admin settings'), totp, passkey });
    }

    // ---- admin ----
    if (path.startsWith('/api/admin/')) {
      const me = userOf(req);
      if (!me || me.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
      const why = adminCheck(me, req, path);
      if (why) return send(res, 403, { error: why, stepUp: true });
      if (path === '/api/admin/security-activity' && req.method === 'GET') {
        const entries = [...db.read('securityLog', []), ...await localBans.activity()];
        return send(res, 200, { entries: entries.sort((a, b) => b.at.localeCompare(a.at)) });
      }
      if (path === '/api/admin/backups' || path.startsWith('/api/admin/backups/')) {
        if (!backups) return send(res, 503, { error: 'Garage backups are unavailable on this server.' });
        if (path === '/api/admin/backups' && req.method === 'GET') return send(res, 200, await backups.list());
        if (path === '/api/admin/backups' && req.method === 'POST') {
          const name = await backups.create();
          return send(res, 201, { name });
        }
        if (path === '/api/admin/backups' && req.method === 'PUT') {
          await backups.save(await body(req));
          return send(res, 200, await backups.list());
        }
        const bm = path.match(/^\/api\/admin\/backups\/([a-zA-Z0-9.-]+)(\/restore)?$/);
        if (bm?.[2] && req.method === 'POST') {
          if (!restartForRestore) return send(res, 503, { error: 'This server cannot restart to apply a restore.' });
          const safety = await backups.restore(bm[1]);
          send(res, 202, { safety });
          setImmediate(restartForRestore);
          return;
        }
        if (bm && !bm[2] && req.method === 'DELETE') {
          await backups.delete(bm[1]);
          return send(res, 200, {});
        }
        if (bm && !bm[2] && req.method === 'GET') {
          const handle = await backups.download(bm[1]);
          const info = await handle.stat().catch(async error => { await handle.close(); throw error; });
          const stream = handle.createReadStream();
          res.once('close', () => stream.destroy());
          if (!me.savedBackup) db.write({ users: db.read('users', []).map(x => (x.id === me.id ? { ...x, savedBackup: true } : x)), version: version() + 1 }); // ticks off "Keep a backup somewhere else" on Home
          res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="${bm[1]}"`, 'content-length': info.size, 'cache-control': 'no-store' });
          return stream.on('error', () => res.destroy()).pipe(res);
        }
        return send(res, 404, { error: 'Backup not found.' });
      }
      const b = await body(req), users = db.read('users', []), a = auth();
      if (path === '/api/admin/auth' && req.method === 'PUT') {
        const nx = { ...a };
        if (typeof b.signins === 'boolean') { if (b.signins && !db.hasPin(me.id)) return send(res, 400, { error: 'Set your own PIN first (Settings → Profile), or you’ll be locked out.' }); nx.signins = b.signins; }
        if (typeof b.google === 'boolean') {
          if (b.google && !live(nx).length) return send(res, 400, { error: 'Fill in a provider’s client ID, client secret and issuer below, and switch it on, first.' });
          if (b.google && !me.email && !Object.keys(me.oauthLinks || {}).length) return send(res, 400, { error: 'Add your own email in People & roles first — it’s how OAuth2 knows you, so you don’t lock yourself out.' });
          if (b.google && !nx.signins) return send(res, 400, { error: 'Turn on sign-ins first.' });
          nx.google = b.google;
        }
        if (typeof b.oEnforce === 'boolean') nx.oEnforce = b.oEnforce;
        if (typeof b.cfAccess === 'boolean') { if (b.cfAccess && !accessReady()) return send(res, 400, { error: 'Set up the Cloudflare tunnel first, with an App URL and an allowed list, and let it apply (Admin settings → Cloudflare tunnel).' }); nx.cfAccess = b.cfAccess; }
        if (b.signins === false) nx.google = false;
        if (typeof b.tfaTotp === 'boolean') nx.tfaTotp = b.tfaTotp;
        if (typeof b.tfaPasskey === 'boolean') nx.tfaPasskey = b.tfaPasskey;
        if (typeof b.pinAuto === 'boolean') { if (b.pinAuto && !pinAutoMode(nx)) return send(res, 400, { error: 'Turn off Sign-ins enabled to sign in without Enter.' }); if (b.pinAuto && !csGuards()) return send(res, 400, { error: 'Set up CrowdSec with blocks after failed sign-ins first, including its machine login.' }); nx.pinAuto = b.pinAuto; }
        if (!nx.tfaTotp && !nx.tfaPasskey) nx.tfaRequire = 'off';
        if (['off', 'admins', 'all', 'settings'].includes(b.tfaRequire)) {
          if (b.tfaRequire !== 'off' && !nx.tfaTotp && !nx.tfaPasskey) return send(res, 400, { error: 'Turn on authenticator apps or passkeys first.' });
          if (b.tfaRequire === 'settings' && !((nx.tfaTotp && totpOf(me.id)) || (nx.tfaPasskey && keysOf(me.id).length))) return send(res, 400, { error: 'Set up your own authenticator app or passkey first (Settings → Two-factor sign-in), or you couldn’t open Admin settings again.' });
          nx.tfaRequire = b.tfaRequire;
        }
        saveAuth(nx);
        if (oauthMode(a) !== oauthMode(nx)) tickets.clear();
        const what = Object.keys(b).map(k => k === 'signins' ? `turned ${nx.signins ? 'on' : 'off'} sign-ins` : k === 'tfaTotp' ? `turned ${nx.tfaTotp ? 'on' : 'off'} authenticator apps` : k === 'tfaPasskey' ? `turned ${nx.tfaPasskey ? 'on' : 'off'} passkeys` : k === 'google' ? `turned ${nx.google ? 'on' : 'off'} OAuth2 sign-in` : k === 'oEnforce' ? `${nx.oEnforce ? 'enforced' : 'stopped enforcing'} OAuth2 sign-in` : k === 'pinAuto' ? `turned ${nx.pinAuto ? 'on' : 'off'} signing in without Enter` : k === 'cfAccess' ? `turned ${nx.cfAccess ? 'on' : 'off'} signing in through Cloudflare Access` : `set two-factor to ${({ off: 'optional', admins: 'admins', all: 'everyone', settings: 'Admin settings only' })[nx.tfaRequire]}`).join(', ');
        if (what) log(me.id, what);
        return send(res, 200, { auth: nx });
      }
      if (path === '/api/admin/oauth' && req.method === 'PUT') {
        const key = [b.key, b.oProvider].find(k => PROVIDER_KEYS.includes(k));
        if (!key) return send(res, 400, { error: 'Pick a provider.' });
        const p = { ...providerOf(a, key) };
        for (const k of ['oName', 'issuer', 'clientId', 'scopes', 'allowed']) if (typeof b[k] === 'string') p[k] = b[k].trim().slice(0, k === 'allowed' ? 5000 : 300);
        if (['admin', 'member'].includes(b.googleRole)) p.googleRole = b.googleRole;
        if (p.issuer && !/^https?:\/\//.test(p.issuer)) return send(res, 400, { error: 'The issuer is a full URL, like https://accounts.google.com.' });
        if (typeof b.secret === 'string') db.write({ ['secret:oauth:' + key]: b.secret.trim() });
        if (b.secret === null) { db.write({ ['secret:oauth:' + key]: '' }); p.on = false; }
        if (typeof b.on === 'boolean') p.on = b.on;
        const nx = { ...a, providers: { ...a.providers, [key]: (({ oProvider, ...rest }) => rest)(p) } };
        if (p.on && !oauthReady(nx, key)) return send(res, 400, { error: key === 'github' ? tl('Fill in {x}’s client ID and client secret first.', { x: p.oName }) : tl('Fill in {x}’s client ID, client secret and issuer first.', { x: p.oName }) });
        if (oauthOn(a) && !live(nx).length) nx.google = false; // the last provider went off
        saveAuth(nx);
        if ('secret' in b) log(me.id, b.secret ? tx('saved the {oName} client secret', { oName: p.oName }) : tx('removed the {oName} client secret', { oName: p.oName }));
        if (typeof b.on === 'boolean') log(me.id, (b.on ? tx('turned on {oName} sign-in', { oName: p.oName }) : tx('turned off {oName} sign-in', { oName: p.oName })));
        return send(res, 200, {});
      }
      if (path === '/api/admin/users' && req.method === 'POST') {
        const name = String(b.name || '').trim().slice(0, 60);
        if (!name) return send(res, 400, { error: 'Enter a name.' });
        const email = String(b.email || '').trim().toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'That email doesn’t look right.' });
        if (email && users.some(x => !x.removed && x.email === email)) return send(res, 400, { error: 'Someone already has that email.' });
        const u = { id: 'u' + randomBytes(5).toString('hex'), name, color: ['#5b84ff', '#3fcf8e', '#e8b04b', '#f2685f', '#b48cff', '#4fc3d9'][users.length % 6], role: ROLES.includes(b.role) ? b.role : 'member', start: true, ...(email ? { email } : {}), ...(b.lang && LANGS[b.lang] ? { lang: b.lang } : {}) };
        db.write({ users: [...users, u], version: version() + 1 }); log(me.id, tx('added {name} as {x}', { name, x: ROLE_NAME[u.role] }));
        if (email) await allowSync(email);
        const code = !oauthMode(a) ? newSetupCode(u.id, me.id) : '', s = smtpCfg();
        // With an email and email set up, the invite goes to them too. The link is the one Copy invite link gives.
        const origin = tunCfg().appUrl || (/^https?:\/\/[\w.:[\]-]+$/i.test(req.headers.origin || '') ? req.headers.origin : '');
        let emailed = false;
        if (code && email && s.enabled && s.host && origin) {
          const link = `${origin}/?user=${encodeURIComponent(u.id)}&setup=${encodeURIComponent(code)}`;
          // In the language picked for them, else the inviter's.
          const invite = () => { const subject = tl('{name} invited you to Garage', { name: me.name });
            return mailOut([email], subject,
              tl('{name} invited you to their garage.\n\nOpen this link to choose your PIN:\n{link}\n\nOr enter your invite code on the sign-in screen: {code}\n\nThis invite expires in 7 days and works once. If you weren’t expecting it, ignore this email.', { name: me.name, link, code }),
              inviteHtml({ base: origin, subject, inviter: me.name, code, link })); };
          emailed = await (u.lang ? inLang(...langOf(u), invite) : invite()).then(() => true, e => (console.warn('Garage email: couldn’t send the invite:', e.message), false));
        }
        return send(res, 200, { id: u.id, ...(code ? { code } : {}), ...(emailed ? { emailed: true } : {}) });
      }
      const um = path.match(/^\/api\/admin\/users\/([\w-]+)$/);
      if (um && req.method === 'PATCH') {
        const u = users.find(x => x.id === um[1] && !x.removed);
        if (!u) return send(res, 404, { error: 'No such person.' });
        const admins = users.filter(x => x.role === 'admin' && !x.removed);
        const losesAdmin = u.role === 'admin' && (b.removed || (b.role && b.role !== 'admin'));
        if (losesAdmin && admins.length <= 1) return send(res, 400, { error: 'Garage needs at least one admin.' });
        if (b.removed && u.id === me.id) return send(res, 400, { error: 'You can’t remove yourself.' });
        const patch = {};
        if (ROLES.includes(b.role)) patch.role = b.role;
        if (b.removed) patch.removed = true;
        if (typeof b.email === 'string') {
          const email = b.email.trim().toLowerCase();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'That email doesn’t look right.' });
          if (email && users.some(x => x.id !== u.id && !x.removed && x.email === email)) return send(res, 400, { error: 'Someone else has that email.' });
          if (!email && u.id === me.id && oauthMode(a) && !Object.keys(me.oauthLinks || {}).length) return send(res, 400, { error: 'You sign in with OAuth2 using your email, so it can’t be blank.' });
          patch.email = email;
        }
        if (b.setupCode && oauthMode(a)) return send(res, 403, { error: 'PIN setup codes are unavailable while OAuth2 sign-in is enabled.' });
        if (b.resetPin || b.removed) { revokeTickets(u.id); db.dropSessions(u.id); }
        if (b.resetPin) {
          if (!oauthMode(a)) db.clearPin(u.id);
          // Every other way in goes too, so a reset shuts out whoever got into the account. Enforced OAuth2 keeps linked accounts: they may be the only way in.
          db.write({ ['totp:' + u.id]: '', ['passkeys:' + u.id]: [], ['apikeys:' + u.id]: [], calfeeds: db.read('calfeeds', []).filter(x => x.by !== u.id) });
          if (!oauthMode(a)) patch.oauthLinks = {};
        }
        if (Object.keys(patch).length) db.write({ users: users.map(x => (x.id === u.id ? { ...x, ...patch } : x)), version: version() + 1 });
        if (b.removed) await allowSync('', u.email);
        else if ('email' in patch && patch.email !== (u.email || '')) await allowSync(patch.email, u.email);
        if (b.setupCode && !b.resetPin && db.hasPin(u.id)) return send(res, 400, { error: tl('{x} already has a PIN. Reset their sign-in first.', { x: u.name }) });
        const code = !oauthMode(a) && !b.removed && (b.resetPin || b.setupCode) ? newSetupCode(u.id, me.id) : undefined;
        log(me.id, b.removed ? tx('removed {name}', { name: u.name }) : b.resetPin ? (oauthMode(a) ? tx('reset {name}’s two-factor', { name: u.name }) : tx('reset {name}’s PIN and two-factor', { name: u.name })) : b.setupCode ? tx('made a setup code for {name}', { name: u.name }) : 'email' in patch && !patch.role ? tx('set {name}’s email', { name: u.name }) : tx('made {name} {x}', { name: u.name, x: ROLE_NAME[patch.role || u.role] }));
        return send(res, 200, code ? { code } : {});
      }
      if (path === '/api/admin/ai' && req.method === 'PUT') {
        const nx = { ...aiCfg(), ...pick(b, AI0) };
        const bad = aiBad(nx, b); if (bad) return send(res, 400, { error: bad });
        if ('small' in b && !['auto', 'on', 'off'].includes(nx.small)) return send(res, 400, { error: 'Small model mode is auto, on or off.' });
        db.write({ ai: nx, ...(typeof b.apiKey === 'string' ? { 'secret:aiKey': b.apiKey.trim() } : b.apiKey === null ? { 'secret:aiKey': '' } : {}) });
        if ('enabled' in b) log(me.id, (nx.enabled ? tx('turned on AI help') : tx('turned off AI help')));
        if ('apiKey' in b) log(me.id, b.apiKey ? tx('saved the AI API key') : tx('removed the AI API key'));
        return send(res, 200, {});
      }
      if (path === '/api/admin/ai/more' && req.method === 'POST') {
        const list = aiMore();
        if (list.length >= 99) return send(res, 400, { error: 'Garage supports up to 100 AI helpers.' });
        const { provider, model, baseUrl, ctx } = AI0, h = { id: randomBytes(6).toString('hex'), provider, model, baseUrl, ctx };
        db.write({ aiMore: [...list, h] }); log(me.id, tx('added AI {n}', { n: list.length + 2 }));
        return send(res, 200, { id: h.id });
      }
      const am = path.match(/^\/api\/admin\/ai(?:\/more\/([0-9a-f]{12}))?(\/test)?$/);
      if (am?.[2] && req.method === 'POST') {
        const h = aiHelpers().find(x => x.id === (am[1] || 'main'));
        if (!h) return send(res, 404, { error: 'That AI helper was removed.' });
        try { const text = await askAI(h.cfg, h.key, 'Reply with the single word: ready'); aiNote(h.id, ''); return send(res, 200, { text }); }
        catch (e) { aiNote(h.id, e.message); return send(res, 400, { error: e.message }); }
      }
      if (am?.[1] && !am[2]) {
        const list = aiMore(), i = list.findIndex(x => x.id === am[1]), h = list[i], keys = aiKeys(), n = i + 2;
        if (!h) return send(res, 404, { error: 'That AI helper was removed.' });
        if (req.method === 'DELETE') {
          const { [h.id]: _, ...rest } = keys;
          db.write({ aiMore: list.filter(x => x !== h), 'secret:aiKeys': rest }); aiErrs.delete(h.id);
          log(me.id, tx('removed AI {n}', { n })); return send(res, 200, {});
        }
        if (req.method !== 'PUT') return send(res, 405, { error: 'Use PUT, DELETE or POST /test.' });
        if (b.up === true) {
          if (i > 0) db.write({ aiMore: list.with(i - 1, h).with(i, list[i - 1]) });
          else {
            // Trading places with AI 1, whose settings may come from the environment: a restart would put those back over this one.
            if (lockedVars(env).some(v => /^AI_(PROVIDER|MODEL|BASE_URL|API_KEY|CONTEXT)$/.test(v))) return send(res, 400, { error: 'AI 1 is set in .env, so it stays first. Change it there.' });
            const c = aiCfg(), own = ({ provider, model, baseUrl, ctx }) => ({ provider, model, baseUrl, ctx });
            db.write({ ai: { ...c, ...own(h) }, aiMore: list.with(0, { id: h.id, ...own(c) }), 'secret:aiKey': keys[h.id] || '', 'secret:aiKeys': { ...keys, [h.id]: db.read('secret:aiKey', '') } });
            aiErrs.delete('main'); aiErrs.delete(h.id);
          }
          log(me.id, tx('moved AI {n} up', { n })); return send(res, 200, {});
        }
        const nx = { ...h, ...pick(b, { provider: '', model: '', baseUrl: '', ctx: 0 }) }, bad = aiBad(nx, b);
        if (bad) return send(res, 400, { error: bad });
        db.write({ aiMore: list.with(i, nx), ...('apiKey' in b ? { 'secret:aiKeys': { ...keys, [h.id]: typeof b.apiKey === 'string' ? b.apiKey.trim() : '' } } : {}) });
        if ('apiKey' in b) log(me.id, b.apiKey ? tx('saved the API key for AI {n}', { n }) : tx('removed the API key for AI {n}', { n }));
        return send(res, 200, {});
      }
      if (path === '/api/admin/smtp' && req.method === 'PUT') {
        const nx = { ...smtpCfg(), ...pick(b, SMTP0) };
        if (!['starttls', 'ssl', 'none'].includes(nx.security)) return send(res, 400, { error: 'Unknown security setting.' });
        if (!['app', 'urgent'].includes(nx.defaults)) return send(res, 400, { error: 'Unknown default.' });
        db.write({ smtp: nx, ...(typeof b.pass === 'string' ? { 'secret:smtpPass': b.pass } : b.pass === null ? { 'secret:smtpPass': '' } : {}) });
        if ('enabled' in b) log(me.id, (nx.enabled ? tx('turned on email') : tx('turned off email')));
        if ('pass' in b) log(me.id, b.pass ? tx('saved the SMTP password') : tx('removed the SMTP password'));
        return send(res, 200, {});
      }
      if (path === '/api/admin/smtp/test' && req.method === 'POST') {
        const c = smtpCfg();
        try {
          await sendMail({ ...c, pass: db.read('secret:smtpPass', '') }, { fromName: c.fromName, from: c.fromAddr, replyTo: c.replyTo, to: [String(b.to || '')], subject: tl('Garage test email'), text: tl('This is a test from Garage, sent by {name}.\n\nIf you can read this, email is set up.', { name: me.name }), html: testHtml({ base: tunCfg().appUrl, subject: tl('Garage test email'), name: me.name }) });
          log(me.id, tx('sent a test email')); return send(res, 200, {});
        } catch (e) { return send(res, 400, { error: e.message }); }
      }
      if (path === '/api/admin/mailin' && req.method === 'PUT') {
        const nx = { ...inCfg(), ...pick(b, IN0) };
        if (!Number.isInteger(nx.port) || nx.port < 1 || nx.port > 65535) return send(res, 400, { error: 'The port is a number, usually 993.' });
        if (nx.address && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nx.address)) return send(res, 400, { error: 'That address doesn’t look right.' });
        db.write({ mailIn: nx, ...(typeof b.pass === 'string' ? { 'secret:imapPass': b.pass } : b.pass === null ? { 'secret:imapPass': '' } : {}) });
        if ('enabled' in b) log(me.id, (nx.enabled ? tx('turned on email-in') : tx('turned off email-in')));
        if ('pass' in b) log(me.id, b.pass ? tx('saved the email-in password') : tx('removed the email-in password'));
        return send(res, 200, {});
      }
      // Push notifications: add, change, remove and test a destination. The URL and token are write-only.
      if (path === '/api/admin/push' && req.method === 'POST') {
        const list = pushList();
        if (!PUSH_TYPES.includes(b.type)) return send(res, 400, { error: 'Pick Discord, ntfy, Home Assistant or Webhook.' });
        if (list.length >= 10) return send(res, 400, { error: 'Garage can send to 10 places at most. Remove one first.' });
        const d = { id: randomBytes(6).toString('hex'), type: b.type, name: { discord: 'Discord', ntfy: 'ntfy', homeassistant: 'Home Assistant', webhook: 'Webhook' }[b.type], enabled: true, events: [...PUSH_DEFAULT] };
        db.write({ push: [...list, d] }); log(me.id, tx('added {name} notifications', { name: d.name }));
        return send(res, 200, { id: d.id });
      }
      const pm = path.match(/^\/api\/admin\/push\/([0-9a-f]{12})(\/test)?$/);
      if (pm) {
        const list = pushList(), d = list.find(x => x.id === pm[1]), sec = pushSecrets();
        if (!d) return send(res, 404, { error: 'That destination was removed.' });
        if (pm[2] && req.method === 'POST') {
          if (!sec[d.id]?.url) return send(res, 400, { error: 'Save the URL first.' });
          try { await inLang(...pushLang(d, state()), () => deliver(d.type, sec[d.id], [{ key: 'test', car: '', vid: null, text: tl('Test from Garage'), detail: tl('Sent by {name}. If you can read this, {dest} is set up.', { name: me.name, dest: d.name }), url: tunCfg().appUrl || '' }])); }
          catch (e) { return send(res, 400, { error: e.cause?.message || e.message }); }
          log(me.id, tx('sent a test to {name}', { name: d.name })); return send(res, 200, {});
        }
        if (req.method === 'DELETE') {
          const { [d.id]: _, ...rest } = sec;
          db.write({ push: list.filter(x => x.id !== d.id), 'secret:push': rest, ['push:seen:' + d.id]: null, ['push:run:' + d.id]: null });
          log(me.id, tx('removed {name} notifications', { name: d.name })); return send(res, 200, {});
        }
        if (req.method !== 'PUT') return send(res, 405, { error: 'Use PUT, DELETE or POST /test.' });
        const nx = { ...d, ...pick(b, { name: '', enabled: true }) }, s2 = { ...sec[d.id] };
        nx.name = nx.name.trim().slice(0, 60) || d.name;
        if (Array.isArray(b.events)) nx.events = PUSH_KEYS.filter(k => b.events.includes(k));
        if ('lang' in b) { if (b.lang && !LANGS[b.lang]) return send(res, 400, { error: 'Garage isn’t in that language yet.' }); if (b.lang) nx.lang = b.lang; else delete nx.lang; }
        if (typeof b.url === 'string') {
          const u = b.url.trim();
          let ok = false; try { const x = new URL(u); ok = /^https?:$/.test(x.protocol) && !x.username && !x.password; } catch { /* not a URL */ }
          if (!ok) return send(res, 400, { error: 'Paste the full address, starting with https:// (or http:// on your own network).' });
          if (d.type === 'ntfy' && !new URL(u).pathname.split('/').some(Boolean)) return send(res, 400, { error: 'Add the topic to the address, like https://ntfy.sh/my-garage.' });
          s2.url = u.slice(0, 2000);
        }
        if (typeof b.token === 'string') s2.token = b.token.trim().slice(0, 500); else if (b.token === null) delete s2.token;
        // Switched back on: what happened while it was off isn't sent, only what happens next.
        db.write({ push: list.map(x => (x.id === d.id ? nx : x)), 'secret:push': { ...sec, [d.id]: s2 }, ...(nx.enabled && !d.enabled ? { ['push:seen:' + d.id]: null } : {}) });
        if ('enabled' in b) log(me.id, (nx.enabled ? tx('turned on {name} notifications', { name: nx.name }) : tx('turned off {name} notifications', { name: nx.name })));
        if ('url' in b || 'token' in b) log(me.id, ('url' in b ? tx('saved the {name} address', { name: nx.name }) : tx('saved the {name} token', { name: nx.name })));
        return send(res, 200, {});
      }
      if (path === '/api/admin/mailin/check' && req.method === 'POST') {
        const r = await checkMail(true);
        return r.error ? send(res, 400, { error: r.error }) : send(res, 200, { n: r.n });
      }
      if (path === '/api/admin/crowdsec' && req.method === 'PUT') {
        const nx = { ...csCfg(), ...pick(b, CS0) };
        if (nx.lapiUrl && !/^https?:\/\/[^\s/]+/i.test(nx.lapiUrl)) return send(res, 400, { error: 'The LAPI URL is a full address, like http://crowdsec:8080.' });
        if (!['pass', 'ban', 'captcha'].includes(nx.failure)) return send(res, 400, { error: 'Unknown failure action.' });
        if (![0, 5, 10, 20].includes(nx.banAfter)) return send(res, 400, { error: 'Pick off, 5, 10 or 20 failed sign-ins.' });
        if (![0, 300, 600, 1200].includes(nx.rateLimit)) return send(res, 400, { error: 'Pick off, 300, 600 or 1200 requests a minute.' });
        const bad = String(nx.proxies).split(/[\s,]+/).filter(x => x && !proxyList(x).length);
        if (bad.length) return send(res, 400, { error: tl('{x} isn’t an IP address. List each proxy’s exact IP; ranges and names aren’t trusted.', { x: bad[0] }) });
        nx.proxies = proxyList(nx.proxies).join(', ');
        nx.machineId = nx.machineId.trim(); nx.turnstileSite = nx.turnstileSite.trim();
        if (!/^[\w-]{0,100}$/.test(nx.turnstileSite)) return send(res, 400, { error: 'That Turnstile site key doesn’t look right. Copy it from Cloudflare → Turnstile.' });
        const sec = (f, k) => (typeof b[f] === 'string' ? { [k]: b[f].trim() } : b[f] === null ? { [k]: '' } : {});
        db.write({ crowdsec: nx, ...sec('key', 'secret:crowdsecKey'), ...sec('machinePass', 'secret:crowdsecMachinePass'), ...sec('turnstileSecret', 'secret:turnstileSecret') });
        if ('enabled' in b) log(me.id, (nx.enabled ? tx('turned on CrowdSec') : tx('turned off CrowdSec')));
        if ('rateLimit' in b) log(me.id, nx.rateLimit ? tx('limited each IP to {rateLimit} requests a minute', { rateLimit: nx.rateLimit }) : tx('turned off the request limit'));
        if ('banScanners' in b) log(me.id, (nx.banScanners ? tx('turned on CrowdSec blocks for scanners') : tx('turned off CrowdSec blocks for scanners')));
        if ('banAfter' in b) log(me.id, nx.banAfter ? tx('set CrowdSec to block an IP after {banAfter} failed sign-ins', { banAfter: nx.banAfter }) : tx('turned off CrowdSec blocks for failed sign-ins'));
        if ('failure' in b) log(me.id, tx('set CrowdSec to {x} when it can’t be reached', { x: ({ ban: tx('block everyone'), pass: tx('let traffic through'), captcha: tx('require a captcha') })[nx.failure] }));
        if ('key' in b) log(me.id, b.key ? tx('saved the CrowdSec bouncer key') : tx('removed the CrowdSec bouncer key'));
        if ('turnstileSecret' in b) log(me.id, b.turnstileSecret ? tx('saved the Turnstile secret key') : tx('removed the Turnstile secret key'));
        if ('machinePass' in b) log(me.id, b.machinePass ? tx('saved the CrowdSec machine password') : tx('removed the CrowdSec machine password'));
        return send(res, 200, {});
      }
      if (path === '/api/admin/crowdsec/status' && req.method === 'GET') {
        // What Garage can see of the loop: its own log, the engine answering, and the last ban the engine raised from that log.
        const st = csLog && statSync(csLog, { throwIfNoEntry: false });
        const out = { log: csLog ? { enabled: csCfg().logAuth, exists: !!st, lastEvent: st && st.size ? st.mtime.toISOString() : null } : null, engine: await security.check(), machine: machineReady(), lastBan: null, banError: '' };
        if (out.machine && !out.engine) { try { out.lastBan = await security.lastAlert('garage/auth-bf'); } catch (e) { out.banError = e.message; } }
        return send(res, 200, out);
      }
      if (path === '/api/admin/crowdsec/test' && req.method === 'POST') { const err = await security.check(); return err ? send(res, 400, { error: err }) : send(res, 200, {}); }
      if (path === '/api/admin/crowdsec/decisions' && req.method === 'GET') { try { return send(res, 200, await security.list()); } catch (e) { return send(res, 400, { error: e.message }); } }
      if (path === '/api/admin/crowdsec/decisions' && req.method === 'POST') {
        const ip = String(b.ip || '').trim(), dur = String(b.duration || '');
        if (!isIP(ip)) return send(res, 400, { error: 'Enter a single IPv4 or IPv6 address.' });
        if (!['4h', '24h', '168h', '720h', '8760h'].includes(dur)) return send(res, 400, { error: 'Pick how long to block it.' });
        if (ip === security.ipOf(req)) return send(res, 400, { error: 'That’s the address you’re using right now, so you’d lock yourself out.' });
        try { await security.add(ip, dur, String(b.reason || '').trim().slice(0, 200)); } catch (e) { return send(res, 400, { error: e.message }); }
        recordSecurity({ by: me.id, source: 'CrowdSec', text: tx('blocked address for {dur}', { dur }), ip }); return send(res, 200, {});
      }
      const dm = path.match(/^\/api\/admin\/crowdsec\/decisions\/(\d{1,18})$/);
      if (dm && req.method === 'DELETE') {
        try { await security.remove(dm[1]); } catch (e) { return send(res, 400, { error: e.message }); }
        recordSecurity({ by: me.id, source: 'CrowdSec', text: tx('unblocked address'), ip: isIP(String(b.ip || '')) ? b.ip : null }); return send(res, 200, {});
      }
      if (path === '/api/admin/import/scan' && req.method === 'POST') {
        let src;
        try {
          if (b.mode === 'volume') { const p = String(b.path || '').trim(); if (!p.startsWith('/')) return send(res, 400, { error: 'Enter the folder path inside the container, starting with /.' }); src = fromVolume(p); }
          else if (b.mode === 'api') src = await fromApi(b.url, b.user ? { user: String(b.user), pass: String(b.pass || '') } : { key: String(b.key || '') }, lubeFetch, env.LUBELOGGER_API_URL);
          else return send(res, 400, { error: 'Pick the Docker volume or the API.' });
        } catch (e) { return send(res, 400, { error: e.message }); }
        if (!(src.dump.vehicles || []).length) return send(res, 400, { error: 'No vehicles found in that LubeLogger.' });
        const t = randomBytes(16).toString('hex'); scans.set(t, { ...src, at: Date.now() });
        for (const [k, v] of scans) if (Date.now() - v.at > 30 * 60_000) scans.delete(k);
        return send(res, 200, { token: t, dump: src.dump, files: Object.fromEntries(Object.entries(src.files).map(([n, f]) => [n, f.size])), label: src.label, noFiles: !!src.noFiles, apiReminders: !!src.apiReminders });
      }
      if (path === '/api/admin/import/files' && req.method === 'POST') {
        const sc = scans.get(String(b.token || '')); if (!sc) return send(res, 400, { error: 'That scan has expired. Scan again.' });
        const out = {}; await mkdir(filesDir, { recursive: true });
        for (const n of [...new Set((b.names || []).map(String))].slice(0, 5000)) {
          const f = sc.files[n]; if (!f) continue;
          try {
            const data = await f.read(), ext = (n.split('.').pop() || '').toLowerCase();
            const rec = { id: randomBytes(12).toString('hex'), name: n, type: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', eml: 'message/rfc822' }[ext] || 'application/octet-stream', size: data.length, at: new Date().toISOString(), by: me.id };
            await writeFile(join(filesDir, rec.id), data); db.addFile(rec);
            out[n] = { id: rec.id, type: rec.type, size: rec.size, src: '/api/files/' + rec.id };
          } catch { /* a file that can't be read is left out; its name stays on the entry */ }
        }
        return send(res, 200, out);
      }
      if (path === '/api/admin/env' && req.method === 'GET') {
        const secrets = new URL(req.url, 'http://x').searchParams.get('secrets') === '1';
        const a2 = auth(), pk = live(a2)[0] || PROVIDER_KEYS.find(k => a2.providers[k]?.clientId) || 'google', pp = providerOf(a2, pk); // OAUTH_* describe one provider
        const docs = { settings: () => db.read('settings', null) || {}, auth: () => ({ ...a2, ...pp }), 'secret:oauthSecret': () => secretOf(pk), ai: aiCfg, smtp: smtpCfg, mailIn: inCfg, tunnel: tunCfg, crowdsec: csCfg };
        if (secrets) log(me.id, tx('exported settings as .env (with secrets)'));
        return send(res, 200, toEnv((doc, def) => (docs[doc] ? docs[doc]() : db.read(doc, def)), { secrets, port: PORT, env, aiMore: aiMore(), aiKeys: aiKeys() }));
      }
      if (path === '/api/admin/tunnel' && req.method === 'GET') return send(res, 200, { ...tunView(), logs: tunnel.state().logs });
      if (path === '/api/admin/tunnel' && req.method === 'PUT') {
        const c = tunCfg(), nx = { ...c };
        if (typeof b.accountId === 'string') { if (!/^[0-9a-f]{32}$/i.test(b.accountId.trim())) return send(res, 400, { error: 'That account ID doesn’t look right: it is 32 letters and numbers, from the dashboard address after dash.cloudflare.com/.' }); nx.accountId = b.accountId.trim().toLowerCase(); }
        if (typeof b.token === 'string' && b.token.trim().length < 30) return send(res, 400, { error: 'That API token looks too short. Copy the whole token from Cloudflare.' });
        if (typeof b.appUrl === 'string') {
          let x = b.appUrl.trim().replace(/\/+$/, ''); if (x && !/^https?:\/\//i.test(x)) x = 'https://' + x;
          if (x && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(x)) return send(res, 400, { error: 'Use a full address on a domain in your Cloudflare account, like https://garage.example.com (https, no path).' });
          nx.appUrl = x.toLowerCase();
        }
        if (typeof b.allow === 'string') nx.allow = b.allow.split(/[\s,]+/).filter(Boolean).join('\n').slice(0, 5000);
        if (typeof b.enabled === 'boolean') nx.enabled = b.enabled;
        const tok = typeof b.token === 'string' ? b.token.trim() : b.token === null ? '' : db.read('secret:cfToken', '');
        if (b.token === null) { nx.enabled = false; nx.appliedAt = null; nx.error = null; }
        if (nx.enabled && !(nx.accountId && tok)) return send(res, 400, { error: 'Save your Cloudflare account ID and API token first.' });
        db.write({ tunnel: nx, 'secret:cfToken': tok, ...(b.token === null ? { 'secret:tunnelRun': '' } : {}) });
        // Anything that changes what Cloudflare should hold is applied there straight away.
        const setup = ['accountId', 'token', 'appUrl', 'allow'].some(k => typeof b[k] === 'string') || (nx.enabled && !db.read('secret:tunnelRun', ''));
        const err = setup ? await tunSetup(c.appUrl) : '';
        tunSync();
        if (typeof b.token === 'string') log(me.id, tx('connected a Cloudflare account'));
        if (b.token === null) log(me.id, tx('removed the Cloudflare API token'));
        if (typeof b.appUrl === 'string' && nx.appUrl !== c.appUrl) log(me.id, nx.appUrl ? tx('set the App URL to {hostOf}', { hostOf: hostOf(nx.appUrl) }) : tx('cleared the App URL'));
        if (typeof b.allow === 'string' && nx.allow !== c.allow) { const n = nx.allow ? nx.allow.split('\n').length : 0; log(me.id, n ? (n === 1 ? tx('set {n} allowed user on the App URL', { n }) : tx('set {n} allowed users on the App URL', { n })) : tx('made the App URL public')); }
        if (typeof b.enabled === 'boolean' && b.enabled !== c.enabled) log(me.id, (b.enabled ? tx('started the Cloudflare tunnel') : tx('stopped the Cloudflare tunnel')));
        return err ? send(res, 400, { error: err }) : send(res, 200, {});
      }
      return send(res, 404, { error: 'Not found' });
    }

    // Text in a receipt photo or a scanned manual page, read here rather than in the browser. 501 when tesseract isn't installed: the app then reads it itself.
    if (path === '/api/ocr' && req.method === 'POST') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const b = await body(req), m = typeof b.image === 'string' && b.image.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return send(res, 400, { error: 'Send one JPEG, PNG or WebP image.' });
      try { return send(res, 200, { text: await ocr(Buffer.from(m[2], 'base64')) }); }
      catch (e) { return send(res, e.code === 501 ? 501 : 422, { error: e.message }); }
    }

    if (path === '/api/ai' && req.method === 'POST') {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const c = aiCfg(), b = await body(req);
      if (!c.enabled) return send(res, 400, { error: 'AI help is off. An admin can turn it on in Admin settings → AI help.' });
      // A prompt, or a chat of turns that ends with the owner's.
      const msgs = Array.isArray(b.messages) ? b.messages.filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').map(m => ({ role: m.role, content: m.content })) : [{ role: 'user', content: String(b.prompt || '') }];
      const size = msgs.reduce((a, m) => a + m.content.length, 0);
      if (!msgs.length || msgs.at(-1).role !== 'user' || !msgs.at(-1).content.trim() || size > 60000) return send(res, 400, { error: 'Ask something a bit shorter.' });
      const images = b.images === undefined ? (b.image === undefined ? [] : [b.image]) : b.images;
      if ((b.image !== undefined && b.images !== undefined) || !Array.isArray(images) || images.length > 8 ||
          images.some(image => typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) ||
          images.reduce((total, image) => total + image.length, 0) >= 4_000_000) {
        return send(res, 400, { error: 'Send up to eight JPEG, PNG or WebP photos totalling less than 3 MB.' });
      }
      const opts = { json: b.json === true, ...(images.length ? { images } : {}), ...(typeof b.temperature === 'number' ? { temperature: Math.min(1, Math.max(0, b.temperature)) } : {}), tools: Array.isArray(b.tools) ? [...new Set(b.tools.filter(t => ['specs', 'history', 'notes', 'manual', 'workshop'].includes(t)))] : [] };
      let use; opts.onUsage = u => { use = u; };
      if (!b.stream) {
        try { const text = await askHelpers(msgs, opts); aiCount(use); return send(res, 200, { text }); }
        catch (e) { aiCount(use, false); return send(res, 502, { error: e.message }); }
      }
      // Streamed: one JSON object per line, { t } as the text arrives (fresh: another helper took over, so start again), then { text } or { error }.
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const out = o => res.write(JSON.stringify(o) + '\n');
      try { out({ text: await askHelpers(msgs, { ...opts, onText: (t, fresh) => out(fresh ? { t, fresh } : { t }) }) }); aiCount(use); }
      catch (e) { aiCount(use, false); out({ error: e.message }); }
      return res.end();
    }

    // The title of a page linked in a note, so the note can show it instead of the address.
    if (path === '/api/link-title' && req.method === 'GET') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const url = new URL(req.url, 'http://x').searchParams.get('url') || '';
      if (url.length > 2048 || !/^https?:\/\//i.test(url)) return send(res, 400, { error: 'Not a web address.' });
      // Only titles are kept: a site that refused once (Amazon throttles) gets asked again next time.
      if (!titles.has(url)) { const t = await fetchTitle(url, { allowPrivate: linkTitlesAnywhere }); if (!t) return send(res, 200, { title: '' }); titles.set(url, t); if (titles.size > 500) titles.delete(titles.keys().next().value); }
      return send(res, 200, { title: titles.get(url) });
    }
    // A PDF manual is uploaded unread (no text yet). Every signed-in browser with Garage open asks for a page, reads it and
    // sends its text, so several devices share the work. A page handed out goes back in the pool after 3 minutes, in case
    // that device went away. Pages are kept as ocr:<id>:<n> until the last arrives; then the text file and contents are built here.
    if (path === '/api/manuals/waiting' && req.method === 'GET') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      return send(res, 200, { ids: (db.read('vehicles', []) || []).flatMap(v => v?.manuals || []).filter(m => m?.id && !m.text).map(m => m.id) }, { 'cache-control': 'no-store' });
    }
    const om = path.match(/^\/api\/manuals\/([0-9a-f]{24})\/(?:(claim)|pages\/(\d{1,5}))$/);
    if (om && ((om[2] && req.method === 'POST') || (om[3] && req.method === 'PUT'))) {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const id = om[1], pre = `ocr:${id}:`, b = (await body(req)) || {};
      const m = (db.read('vehicles', []) || []).flatMap(v => v?.manuals || []).find(x => x?.id === id && !x.text);
      if (!m) { db.drop(pre); return send(res, 404, { error: 'That manual isn’t waiting to be read.' }); }
      const total = Math.max(1, Math.min(+m.pages || 1, 99999)), done = new Set(db.keys(pre).map(k => +k.slice(pre.length)));
      if (om[2]) {
        const now = Date.now(); let page = 0;
        for (let n = 1; n <= total && !page; n++) if (!done.has(n) && now - (ocrClaims.get(pre + n) || 0) >= 180_000) page = n;
        if (page) ocrClaims.set(pre + page, now);
        return send(res, 200, { page, read: done.size, total });
      }
      const n = +om[3], text = typeof b.text === 'string' ? b.text.slice(0, 200_000) : null;
      if (n < 1 || n > total || text === null) return send(res, 400, { error: 'Send the page’s text.' });
      const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 3000).filter(l => l && typeof l.text === 'string' && Number.isFinite(l.size)).map(l => ({ page: n, text: l.text.slice(0, 300), size: +l.size }));
      db.write({ [pre + n]: { text, lines } }); ocrClaims.delete(pre + n); done.add(n);
      if (done.size < total || ocrFinishing.has(id)) return send(res, 200, { read: done.size, total });
      ocrFinishing.add(id);
      try {
        const got = Array.from({ length: total }, (_, i) => db.read(pre + (i + 1), { text: '', lines: [] }));
        const pages = got.map(x => String(x.text || '')), toc = buildToc(pages, got.flatMap(x => x.lines || []));
        const fid = randomBytes(12).toString('hex'), json = JSON.stringify(pages), at = new Date().toISOString();
        await mkdir(filesDir, { recursive: true }); await writeFile(join(filesDir, fid), json);
        db.addFile({ id: fid, name: m.name + '.pages.json', type: 'application/json', size: Buffer.byteLength(json), at, by: null });
        // Read again after the await, so a save made meanwhile isn't undone.
        const vs = (db.read('vehicles', []) || []).map(v => (v?.manuals?.some(x => x?.id === id && !x.text) ? { ...v, manuals: v.manuals.map(x => (x?.id === id ? { ...x, text: '/api/files/' + fid, ...(toc.length && !x.toc ? { toc } : {}) } : x)) } : v));
        db.write({ vehicles: vs, version: version() + 1 }); db.drop(pre);
        return send(res, 200, { read: total, total, text: '/api/files/' + fid });
      } finally { ocrFinishing.delete(id); }
    }
    // A workshop manual from a download or share link, passed back to the browser to read and upload like a picked file.
    if (path === '/api/manuals/fetch' && req.method === 'POST') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const url = String((await body(req))?.url || '').slice(0, 4096), direct = directLink(url);
      if (!direct) return send(res, 400, { error: 'Paste a link starting with https://.' });
      try {
        const src = await openUrl(direct, { allowPrivate: linkTitlesAnywhere }), err = await passPdf(src, res, fileName(src, direct), MAX_FILE);
        return err ? send(res, 400, { error: err }) : undefined;
      } catch (e) { return res.headersSent ? res.destroy() : send(res, 400, { error: e.message || 'Couldn’t fetch that file.' }); }
    }
    // Shared paperwork packs: a snapshot of the handover pack at a link anyone can open, until it's revoked.
    // A private calendar feed per person: an unguessable link a calendar app subscribes to (served under /p/ so Cloudflare Access lets it through).
    if (path === '/api/calendar-feed') {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const rest = db.read('calfeeds', []).filter(x => x.by !== me.id);
      if (req.method === 'GET') return send(res, 200, { token: db.read('calfeeds', []).find(x => x.by === me.id)?.token || null });
      if (req.method === 'DELETE') { db.write({ calfeeds: rest }); return send(res, 200, {}); }
      if (req.method === 'POST') { const token = randomBytes(24).toString('base64url'); db.write({ calfeeds: [...rest, { token, by: me.id }] }); return send(res, 200, { token }); }
      return send(res, 405, { error: 'Method not allowed.' });
    }
    if (path === '/api/shares' || path.startsWith('/api/shares/')) {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const shares = db.read('shares', []);
      if (path === '/api/shares' && req.method === 'GET') return send(res, 200, { shares });
      if (path === '/api/shares' && req.method === 'POST') {
        const q = new URL(req.url, 'http://x').searchParams, vid = q.get('vid') || '', task = q.get('task') || '';
        if (!state().vehicles?.some(v => v.id === vid)) { req.resume(); return send(res, 404, { error: 'No such car.' }); }
        if (task && !Object.values(state().boards?.[vid] || {}).flat().some(t => t.id === task)) { req.resume(); return send(res, 404, { error: 'No such job.' }); }
        if (!/^text\/html\b/.test(String(req.headers['content-type'] || ''))) { req.resume(); return send(res, 415, { error: 'Send the pack as text/html.' }); }
        const id = randomBytes(12).toString('hex'), token = randomBytes(24).toString('base64url');
        await mkdir(filesDir, { recursive: true });
        const size = await saveTo(req, join(filesDir, id), MAX_SHARE);
        const at = new Date().toISOString();
        db.addFile({ id, name: 'shared-pack.html', type: 'text/html', size, at, by: me.id });
        db.write({ shares: [...db.read('shares', []), { token, vid, file: id, at, by: me.id, size, ...(task ? { task } : {}) }] });
        return send(res, 200, { token });
      }
      const sm = path.match(/^\/api\/shares\/([\w-]{32})$/);
      if (sm && req.method === 'DELETE') {
        const sh = shares.find(x => x.token === sm[1]);
        if (!sh) return send(res, 404, { error: 'That link is already gone.' });
        db.write({ shares: shares.filter(x => x !== sh) });
        await unlink(join(filesDir, sh.file)).catch(() => {});
        return send(res, 200, {});
      }
      return send(res, 405, { error: 'Method not allowed.' });
    }

    if (path === '/api/files' && req.method === 'POST') {
      const me = userOf(req);
      if (!me) return send(res, 401, { error: 'Sign in first.' });
      const id = randomBytes(12).toString('hex');
      const name = uri(String(req.headers['x-file-name'] || 'file')).replace(/[\\/\0]/g, '_').slice(0, 200) || 'file';
      const type = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim().slice(0, 100);
      await mkdir(filesDir, { recursive: true });
      const size = await saveTo(req, join(filesDir, id), MAX_FILE);
      const f = { id, name, type, size, at: new Date().toISOString(), by: me.id };
      db.addFile(f);
      return send(res, 200, { id: f.id, name, type, size: f.size, at: f.at, src: '/api/files/' + f.id });
    }

    // An emailed .eml, read for the in-app preview: headers, text, the HTML part (the browser shows it sandboxed) and its attachments' names.
    const em = path.match(/^\/api\/files\/([0-9a-f]{24})\/email$/);
    if (em && req.method === 'GET') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const f = db.file(em[1]);
      if (!f || !(f.type === 'message/rfc822' || /\.eml$/i.test(f.name || ''))) return send(res, 404, { error: 'Not found' });
      const info = await stat(join(filesDir, f.id)).catch(() => null);
      if (!info?.isFile()) return send(res, 404, { error: 'Not found' });
      if (info.size > 25 * 1024 * 1024) return send(res, 413, { error: 'This email is too big to preview. Download it instead.' });
      const m = await parseMail(await readFile(join(filesDir, f.id))).catch(() => null);
      if (!m) return send(res, 422, { error: 'Garage couldn’t read this email. Download it instead.' });
      const who = a => (Array.isArray(a) ? a : a ? [a] : []).map(x => x.name && x.address ? `${x.name} <${x.address}>` : x.address || x.name || '').filter(Boolean).join(', ').slice(0, 1000);
      return send(res, 200, { subject: String(m.subject || '').slice(0, 500), from: who(m.from), to: who(m.to), date: String(m.date || '').slice(0, 100),
        text: String(m.text || '').slice(0, 200_000), html: String(m.html || '').slice(0, 1_000_000),
        attachments: (m.attachments || []).filter(a => a.filename || a.disposition === 'attachment').slice(0, 50).map(a => ({ name: String(a.filename || 'attachment').slice(0, 200), type: String(a.mimeType || ''), size: a.content?.byteLength || 0 })) }, { 'cache-control': 'private, no-store' });
    }

    const fm = path.match(/^\/api\/files\/([0-9a-f]{24})$/);
    if (fm && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!userOf(req) && !apiUser(req)) return send(res, 401, { error: 'Sign in first.' });
      const f = db.file(fm[1]);
      const handle = f && await open(join(filesDir, f.id), 'r').catch(() => null);
      if (!handle) return send(res, 404, { error: 'Not found' });
      const info = await handle.stat().catch(async error => { await handle.close(); throw error; });
      if (!info.isFile()) { await handle.close(); return send(res, 404, { error: 'Not found' }); }
      // This endpoint has no representation validators, so If-Range falls back to the complete file.
      const range = req.method === 'GET' && !req.headers['if-range'] ? fileRange(req.headers.range, info.size) : null;
      if (range?.unsatisfiable) {
        await handle.close();
        return send(res, 416, { error: 'Requested range is outside the file.' }, {
          'accept-ranges': 'bytes', 'content-range': `bytes */${info.size}`,
        });
      }
      const inline = INLINE.test(f.type);
      const headers = {
        'content-type': inline ? f.type : 'application/octet-stream',
        'content-length': range ? range.end - range.start + 1 : info.size,
        'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        'accept-ranges': 'bytes',
        'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=31536000, immutable',
      };
      if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${info.size}`;
      if (req.method === 'HEAD') {
        await handle.close();
        res.writeHead(200, headers);
        return res.end();
      }
      const stream = handle.createReadStream(range ?? {});
      res.once('close', () => stream.destroy());
      res.writeHead(range ? 206 : 200, headers);
      return stream.on('error', () => res.destroy()).pipe(res);
    }

    if (path === '/api/users' && req.method === 'POST') {
      const b = await body(req), users = db.read('users', []);
      if (auth().signins) return send(res, 403, { error: 'Ask an admin to add you.' });
      const name = String(b.name || '').trim().slice(0, 60);
      if (!name) return send(res, 400, { error: 'Enter a name.' });
      if (b.pin && !validPin(b.pin)) return send(res, 400, { error: 'PINs need at least 4 digits' });
      const u = { id: 'u' + randomBytes(5).toString('hex'), name, color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#5b84ff', role: users.some(x => x.role === 'admin' && !x.removed) ? 'member' : 'admin', start: true };
      if (u.role === 'admin' && !validPin(b.pin)) return send(res, 400, { error: 'Admins need a PIN.' });
      db.write({ users: [...users, u], version: version() + 1 });
      if (b.pin) savePin(u.id, b.pin);
      return send(res, 200, { me: u.id, version: version() }, startSession(u.id, req, b.pin ? 'PIN setup' : 'Profile selection'));
    }

    const vm = path.match(/^\/api\/vin\/([^/]+)$/);
    if (vm && req.method === 'GET') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const vin = uri(vm[1]).trim().toUpperCase();
      // Inline check (same as vinOk) so CodeQL sees the URL can only get 17 safe characters.
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return send(res, 400, { error: 'A VIN has 17 letters and digits. Older chassis numbers can’t be looked up.' });
      try {
        const r = await vinFetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) throw new Error(String(r.status));
        const info = fromVpic((await r.json())?.Results?.[0] || {});
        return info.make || info.model ? send(res, 200, info) : send(res, 404, { error: 'The VIN lookup didn’t recognise that VIN.' });
      } catch { return send(res, 502, { error: 'Couldn’t reach the VIN lookup. Try again later.' }); }
    }
    if (path === '/api/recalls' && req.method === 'GET') {
      if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' });
      const q = new URL(req.url, 'http://x').searchParams, make = (q.get('make') || '').trim(), model = (q.get('model') || '').trim(), year = q.get('year') || '';
      if (!make || !model || make.length > 40 || model.length > 60 || !/^(19|20)\d\d$/.test(year)) return send(res, 400, { error: 'Recalls need the car’s make, model and year.' });
      try {
        for (const m of recallModels(model)) { // NHTSA's model names differ from ours: the first name with results wins
          const r = await vinFetch(`https://api.nhtsa.gov/recalls/recallsByVehicle?${new URLSearchParams({ make, model: m, modelYear: year })}`, { signal: AbortSignal.timeout(15_000) });
          if (r.status === 400) continue; // NHTSA's answer for a model name it doesn't know
          if (!r.ok) throw new Error(String(r.status));
          const found = ((await r.json())?.results || []).map(fromNhtsa).filter(Boolean);
          if (found.length) return send(res, 200, { recalls: found });
        }
        return send(res, 200, { recalls: [] });
      } catch { return send(res, 502, { error: 'Couldn’t reach the recall lookup. Try again later.' }); }
    }
    if (path === '/api/releases' && req.method === 'GET') { if (!userOf(req)) return send(res, 401, { error: 'Sign in first.' }); return send(res, 200, await releases(process.env.GARAGE_VERSION || 'dev')); }

    return send(res, 404, { error: 'Not found' });
  }

  const TEXT = /^\.(html|js|mjs|css|svg|json|webmanifest)$/;
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  async function file(req, res, path) {
    const cm = path.match(/^\/p\/cal\/([\w-]{32})\.ics$/);
    if (cm) {
      const feed = db.read('calfeeds', []).find(x => x.token === cm[1]);
      if (!feed || !db.read('users', []).some(u => u.id === feed.by && !u.removed)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('This calendar link has been turned off, or never existed.'); }
      res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : buildIcs(new Calc(state())));
    }
    const pm = path.match(/^\/p\/([\w-]{32})$/);
    if (pm) {
      const sh = db.read('shares', []).find(x => x.token === pm[1]), car = sh && state().vehicles?.some(v => v.id === sh.vid);
      const data = car && await readFile(join(filesDir, sh.file)).catch(() => null);
      if (!data) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('This link has been turned off, or never existed.'); }
      // Sandboxed into its own origin: its one script (the print button) can't reach Garage, its cookies or the network.
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': "sandbox allow-scripts allow-modals allow-popups allow-downloads; default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'" });
      return res.end(req.method === 'HEAD' ? undefined : data);
    }
    let p = normalize(join(STATIC_DIR, uri(path)));
    if (p !== STATIC_DIR && !p.startsWith(STATIC_DIR + sep)) { res.writeHead(403); return res.end(); }
    const s = await stat(p).catch(() => null);
    if ((!s || s.isDirectory()) && path.startsWith('/assets/')) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end('Not found'); } // a built file that isn't there must not come back as the shell: a browser would keep it as that file
    if (!s || s.isDirectory()) p = join(STATIC_DIR, 'index.html'); // app routes fall back to the shell
    const signIn = p.endsWith(`${sep}index.html`) ? await accessSignIn(req, path) : null;
    if (signIn?.status === 302) { res.writeHead(302, signIn.headers); return res.end(); }
    const data = await readFile(p).catch(() => null);
    if (!data) { res.writeHead(404, signIn?.headers); return res.end('Build the web app first: cd web && npm run build'); }
    const asset = p.includes(`${sep}assets${sep}`), [body, z] = TEXT.test(extname(p)) ? squeeze(req, data, asset ? p : '') : [data, {}];
    res.writeHead(200, { ...signIn?.headers, 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': asset ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', ...z });
    res.end(body);
  }

  // Reminder digests and alerts: checked a minute after start, then every 15 minutes.
  const mailer = createMailer({
    read: db.read, write: db.write, garage: state, smtp: smtpCfg, users: () => db.read('users', []), log: m => console.warn('Garage email:', m),
    base: () => tunCfg().appUrl, // links in emails need the app's public address
    send: mailOut,
  });
  const pusher = createPusher({ read: db.read, write: db.write, garage: state, list: pushList, secrets: pushSecrets, base: () => tunCfg().appUrl, log: m => console.warn('Garage push:', m) });
  if (mail) { setTimeout(() => pusher.tick().catch(e => console.error(e)), 75_000).unref(); setInterval(() => pusher.tick().catch(e => console.error(e)), 5 * 60_000).unref(); }
  // Due schedules put their card on To-do, whether or not anyone has the app open. The app does the same after each change.
  let reminderHealthError = '';
  const raise = () => {
    try {
      const g = state(), out = raiseDue(g);
      reminderHealthError = '';
      if (out !== g) db.write({ boards: out.boards, parts: out.parts, shelf: out.shelf, ...(out.settings !== g.settings ? { settings: out.settings } : {}), version: version() + 1 }); // parts, shelf: what the new cards need; settings: the task number counter
    } catch (e) { reminderHealthError = e?.stack || e?.message || String(e); console.error('Garage reminders:', e); } // surface failed background work to the container health check
  };
  if (mail) { setTimeout(raise, 30_000).unref(); setInterval(raise, 15 * 60_000).unref(); }
  // Email-in: every 5 minutes, unread mail from people in the garage is filed (see inbox.js). One check at a time.
  const takeMail = async raw => {
    const m = await parseMail(raw), who = senderOf(m, db.read('users', []));
    if (!who.user) return console.warn('Garage inbox: skipped an email:', who.why);
    const { files } = filesOf(m, raw);
    await mkdir(filesDir, { recursive: true });
    const refs = [];
    for (const f of files) {
      const rec = { id: randomBytes(12).toString('hex'), name: f.name.replace(/[\\/\0]/g, '_').slice(0, 200), type: f.type.slice(0, 100), size: f.data.length, at: new Date().toISOString(), by: who.user.id };
      await writeFile(join(filesDir, rec.id), f.data); db.addFile(rec);
      refs.push({ id: rec.id, name: rec.name, type: rec.type, size: rec.size, at: rec.at, src: '/api/files/' + rec.id });
    }
    const subject = String(m.subject || '').replace(/\s+/g, ' ').trim().slice(0, 200), st = state(), g = { ...st, vehicles: st.vehicles || [], records: st.records || [], log: st.log || [] }, out = fileMail(g, { by: who.user.id, subject, files: refs }, taskNum(subject));
    db.write({ boards: out.boards, vehicles: out.vehicles, records: out.records, log: out.log.slice(0, 500), inbox: out.inbox || [], version: version() + 1 }); // tagged paperwork (#rego) goes on the car and in its history
  };
  let mailBusy = false;
  const checkMail = async (force = false) => {
    const c0 = inCfg(), c = c0.useSmtp ? { ...c0, user: smtpCfg().user } : c0, pass = db.read(c0.useSmtp ? 'secret:smtpPass' : 'secret:imapPass', '');
    if (!force && !c.enabled) return {};
    if (!c.host || !c.user || !pass) return { error: c0.useSmtp ? 'Fill in the server here, and the SMTP username and password, first.' : 'Fill in the server, username and password first.' };
    if (mailBusy) return { error: 'Garage is checking the mailbox already. Try again in a minute.' };
    mailBusy = true;
    try { const n = await pollMail(c, pass, takeMail, imap ? { Client: imap } : {}); db.write({ mailInRun: { last: new Date().toISOString(), error: null } }); return { n }; }
    catch (e) { const error = e.responseText || e.message || 'Couldn’t reach the mailbox.'; db.write({ mailInRun: { last: new Date().toISOString(), error } }); return { error }; }
    finally { mailBusy = false; }
  };
  if (mail) { setTimeout(() => checkMail().catch(e => console.error(e)), 45_000).unref(); setInterval(() => checkMail().catch(e => console.error(e)), 5 * 60_000).unref(); }
  // The newest Garage release while this server runs an older one, for the admins' update notification. GitHub is asked at most hourly.
  const checkUpdate = () => releases(process.env.GARAGE_VERSION || 'dev').then(r => { latest = r.releases[0] || null; }, () => {});
  if (mail) { setTimeout(checkUpdate, 20_000).unref(); setInterval(checkUpdate, 60 * 60_000).unref(); }
  // Ask AI chats idle for an hour get their short summary for the task notes, one at a time.
  const summarise = async () => {
    const c = aiCfg();
    if (!c.enabled) return;
    for (const ch of idleChats(state())) {
      let use; const asker = (db.read('users', []) || []).find(u => u.id === ch.by); // the summary is in the asker's language
      const text = await inLang(...langOf(asker), () => askHelpers(aiSummaryPrompt(ch.title, ch.chat, ch.who), { onUsage: u => { use = u; } })).then(t => (aiCount(use), String(t || '').replace(/\*\*/g, '').trim()), e => (aiCount(use, false), console.warn('Garage AI summary:', e.message), ''));
      if (!text) return; // provider trouble: try again next round
      const g = state(), out = putSummary(g, ch, text);
      if (out !== g) db.write({ boards: out.boards, version: version() + 1 });
    }
  };
  if (mail) { setTimeout(() => summarise().catch(e => console.error(e)), 90_000).unref(); setInterval(() => summarise().catch(e => console.error(e)), 15 * 60_000).unref(); }
  if (mail) { setTimeout(() => mailer.tick().catch(e => console.error(e)), 60_000).unref(); setInterval(() => mailer.tick().catch(e => console.error(e)), 15 * 60_000).unref(); }
  // Docker: the CLOUDFLARE_* variables set up and run the tunnel on every start; TUNNEL_TOKEN runs a hand-made one.
  // On start the environment wins over what's saved.
  const prevUrl = tunCfg().appUrl;
  for (const [doc, v] of Object.entries(envSet)) {
    if (doc.startsWith('secret:')) db.write({ [doc]: v });
    else if (doc !== 'settings' || db.read('settings', null)) db.write({ [doc]: { ...(doc === 'settings' ? db.read('settings', {}) : db.read(doc, {})), ...v } });
  }
  // One-provider OAuth2 settings (saved before several providers, or set by OAUTH_*) move under their provider, secret included.
  { const a = auth(), old = db.read('secret:oauthSecret', ''), k = a.legacy || (old && PROVIDER_KEYS.find(x => a.providers[x]?.clientId));
    if (k && old) db.write({ ['secret:oauth:' + k]: old, 'secret:oauthSecret': '' });
    if (a.legacy) saveAuth(a); }
  // A Cloudflare OIDC provider set up before its tab was removed moves to the Other (custom) tab, secret and all, so it keeps signing people in.
  { const raw = db.read('auth', {}) || {}, cfp = raw.providers?.cloudflare;
    if (cfp) {
      const { cloudflare, ...rest } = raw.providers, take = !rest.custom?.clientId;
      db.write({ auth: { ...raw, providers: { ...rest, ...(take ? { custom: { ...cfp, oName: cfp.oName || 'Cloudflare' } } : {}) } }, ...(take ? { 'secret:oauth:custom': db.read('secret:oauth:cloudflare', '') } : {}), 'secret:oauth:cloudflare': '' });
      // Accounts linked through it move too (they sign in by email, whichever tab; this keeps them listed and removable).
      const us = db.read('users', null);
      if (take && us?.some(u => u.oauthLinks?.cloudflare)) db.write({ users: us.map(u => { if (!u.oauthLinks?.cloudflare) return u; const { cloudflare, ...l } = u.oauthLinks; return { ...u, oauthLinks: { custom: cloudflare, ...l } }; }) });
    } }
  if (env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID) {
    if (env.TUNNEL_ENABLED === undefined) db.write({ tunnel: { ...tunCfg(), enabled: true } });
    tunSetup(prevUrl).then(err => { if (err) console.error('Cloudflare tunnel setup failed:', err); tunSync(); });
  } else if (env.TUNNEL_TOKEN) tunnel.start(env.TUNNEL_TOKEN.trim());
  else tunSync(); // resume a tunnel that was running before a restart
  const security = crowdsec(() => ({ ...csCfg(), enabled: !fail2banDir && csCfg().enabled, tunnel: tunnel.state().status !== 'stopped', key: db.read('secret:crowdsecKey', ''), machinePass: db.read('secret:crowdsecMachinePass', '') || autoMachine()?.password || '', turnstileSecret: db.read('secret:turnstileSecret', '') }), csFetch);
  // Says when CrowdSec is first reached, and again whenever that changes. It starts after Garage, so it is retried every 5 seconds until it answers, then once a minute.
  if (mail) {
    let last = null, up = false;
    const watch = async () => {
      const c = csCfg();
      let now;
      if (fail2banDir) now = 'Fail2Ban is the security stack (CrowdSec is not used)';
      else if (!c.enabled) now = 'CrowdSec is off';
      else if (!c.lapiUrl || !db.read('secret:crowdsecKey', '')) now = 'CrowdSec is not set up (no LAPI URL or bouncer key)';
      else {
        const err = await security.check();
        if (err) now = up ? `lost CrowdSec: ${err}` : `waiting for CrowdSec at ${c.lapiUrl} (it starts after Garage): ${err}`;
        else if (!machineReady()) now = `connected to CrowdSec at ${c.lapiUrl}; no machine login, so Garage cannot ban IPs yet`;
        else now = await security.lastAlert('garage/auth-bf').then(() => `connected to CrowdSec at ${c.lapiUrl}; machine login works, so bans are on`, e => `connected to CrowdSec at ${c.lapiUrl}, but the machine login failed: ${e.message}`);
        up = !err;
      }
      if (now !== last) console.log('Garage: ' + now);
      last = now;
      setTimeout(() => watch().catch(() => {}), up || !c.enabled ? 60_000 : 5_000).unref();
    };
    setTimeout(() => watch().catch(() => {}), 3_000).unref();
  }
  // The reader's language: theirs if signed in, else what their browser asks for.
  const langFor = req => { const u = userOf(req); if (u) return langOf(u); const al = String(req.headers['accept-language'] || '').split(',').map(x => x.split(';')[0].trim()).filter(Boolean).slice(0, 10); const l = resolveLang(undefined, al); return [l, localeFor(l, al)]; };
  // An hour per request: Node's own 5 minutes cuts off a 1 GB upload on anything slower than about 29 Mbit/s.
  return createServer({ requestTimeout: 60 * 60_000 }, (req, res) => { const [l, l2] = langFor(req); return inLang(l, l2, () => handle(req, res)); });
  async function handle(req, res) {
    let path;
    try { path = new URL(req.url || '/', 'http://x').pathname; } catch { return send(res, 400, { error: 'Bad address.' }); }
    if (path.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
        ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
      req.resume();
      return send(res, 403, { error: 'Open Garage directly to make changes.' });
    }
    const ip = security.ipOf(req);
    const secret = fail2banDir ? db.read('secret:turnstileSecret', '') : '';
    const turnstileSite = secret && csCfg().turnstileSite;
    const localDecision = fail2banDir ? await localBans.decision(ip, !!turnstileSite) : null;
    if (localDecision?.status === 'blocked') return send(res, 403, { error: 'Access denied.' });
    const decision = await security.banned(ip, result => {
      recordSecurity({ source: 'CrowdSec', text: result === 'ban' ? tx('matched an active ban') : tx('matched a captcha decision'), ip });
    });
    if (decision === 'ban') return send(res, 403, { error: 'Access denied.' });
    const logBan = b => b && recordSecurity({
      source: 'CrowdSec', ip,
      text: b.challenge ? tx('required a captcha: {reason}', { reason: b.reason }) : b.duration === '4h' ? tx('blocked address for 4 hours: {reason}', { reason: b.reason }) : tx('blocked address for a day: {reason}', { reason: b.reason }),
    });
    const ban = kind => security.strike(ip, kind).then(logBan).catch(e => console.warn('Garage CrowdSec:', e.message));
    const lim = security.limited(ip);
    if (lim === 2) ban('flood');
    if (lim) { security.event(ip, 'garage_rate_limited'); return send(res, 429, { error: 'Too many requests. Wait a minute.' }, { 'retry-after': '60' }); }
    // Bots looking for other apps' secrets and admin pages: never a Garage address, so a few of them earn a ban.
    if (SCAN.test(path)) { security.event(ip, 'garage_scan'); ban('scan'); return send(res, 404, { error: 'Not found' }); }
    // Held for a captcha: the page, its state and the answer go through; everything else waits (and too many tries is a ban).
    const localChallenge = localDecision?.status === 'pending' ? localDecision : null;
    const missed = weight => {
      if (localChallenge && (localChallenge.misses += weight) >= 60) localChallenge.status = 'blocked';
    };
    req.clientIp = ip;
    req.challenge = localChallenge ? turnstileSite : security.challenged(ip, decision);
    req.unverifiedClient = !!req.challenge && (!!localChallenge || decision === 'outage');
    req.solveChallenge = async token => {
      if (!localChallenge) return security.solve(ip, token, decision);
      if (localChallenge.busy) return 'A check is already in progress.';
      localChallenge.busy = true;
      const error = await verifyTurnstile(csFetch, secret, ip, token);
      localChallenge.busy = false;
      if (error === INVALID_TURNSTILE) missed(10);
      if (!error && localChallenge.status === 'pending') localChallenge.status = 'passed';
      return localChallenge.status === 'blocked' ? 'Access denied.' : error;
    };
    if (req.challenge && path.startsWith('/api/') && path !== '/api/challenge' && !(path === '/api/state' && req.method === 'GET')) {
      if (localChallenge) missed(1);
      else if (decision !== 'outage') security.stuck(ip).then(logBan).catch(e => console.warn('Garage CrowdSec:', e.message));
      return send(res, 403, { error: 'Confirm you’re a person first.', challenge: req.challenge });
    }
    const authRoute = ['/api/login', '/api/invite', '/api/login/totp', '/api/passkey/login', '/api/oauth/callback'].includes(path);
    if (authRoute && localDecision?.status === 'passed') {
      if (localDecision.busy) return send(res, 429, { error: 'A sign-in request is already in progress.' });
      localDecision.busy = true;
      res.once('close', () => { localDecision.busy = false; });
    }
    res.once('finish', () => {
      const status = res.statusCode;
      const badKey = status === 401 && /^Bearer\s/i.test(req.headers.authorization || '') && !apiUser(req); // a wrong, revoked or viewer's API key counts like a failed sign-in
      if ((authRoute && [400, 401, 403, 404, 429].includes(status)) || badKey) {
        if (localDecision?.status === 'passed') localDecision.status = 'blocked';
        if (fail2banDir && !proxyList(csCfg().proxies).includes(ip)) localBans.failure(ip);
        security.event(ip, 'garage_auth_failed');
        ban('auth');
      }
      else if (status === 429) security.event(ip, 'garage_rate_limited');
      else if (status === 401 || status === 403) security.event(ip, 'garage_access_denied');
      else if (status === 404) security.event(ip, 'garage_not_found');
    });
    try { if (path.startsWith('/api/')) await api(req, res, path); else await file(req, res, path); }
    catch (e) { if (!res.headersSent) send(res, [400, 404, 413, 415].includes(e.code) ? e.code : 500, { error: e.code ? e.message : 'Server error' }); if (!e.code) console.error(e); }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await applyPendingRestore(DATA_DIR);
  const db = openDb(DATA_DIR);
  const backups = process.env.BACKUP_DIR
    ? await backupManager(db, DATA_DIR, resolve(process.env.BACKUP_DIR)).catch(error => {
      console.error('Garage backups unavailable:', error.message);
    })
    : undefined;
  function restartForRestore() {
    const shutdown = () => { db.close(); process.exit(0); };
    server.close(shutdown);
    setTimeout(() => process.exit(0), 5000).unref();
  }
  const server = createApp(db, DATA_DIR, { backups, restartForRestore });
  server.listen(PORT, () => console.log(`Garage on http://localhost:${PORT} (data in ${DATA_DIR})`));
}
