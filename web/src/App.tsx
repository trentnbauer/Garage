import { FilePreview } from './ui/FilePreview.tsx';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { JobPills } from './ui/Jobs.tsx';
import { accentTheme, Calc, type FileRef, type Garage, has2fa, type Sec } from './lib/model.ts';
import { cardForm, deletedBy } from './lib/actions.ts';
import { rememberOpened } from './lib/lastjob.ts';
import { tasks } from './lib/mentions.ts';
import { DEMO, usePersisted, useStore } from './lib/store.ts';
import { fromPath, toPath } from './lib/route.ts';
import { AfterSetup, type Bring, Onboarding } from './screens/Onboarding.tsx';
import { Login } from './screens/Login.tsx';
import { Questions } from './screens/FirstVisit.tsx';
import { Tour } from './screens/Tour.tsx';
import { Challenge } from './ui/Challenge.tsx';
import { Home } from './screens/Home.tsx';
import { Car } from './screens/Car.tsx';
import { useManualReading } from './screens/Details.tsx';
import { Settings, TwoFactorGate } from './screens/Settings.tsx';
import { Admin } from './screens/Admin.tsx';
import { Mechanics } from './screens/Mechanics.tsx';
import { type Ask, Confirm } from './ui/Dialog.tsx';
import { type Dlg, Dialogs } from './ui/Dialogs.tsx';
import { Releases } from './ui/Releases.tsx';
import { Search } from './ui/Search.tsx';
import { Lightbox, type Shot } from './ui/Lightbox.tsx';
import { lang, locale, resolveLang, setLang, tl } from './lib/i18n.ts';
import { Crashed, ErrorScreen, Offline, Path } from './ui/ErrorScreen.tsx';

export type Ui = { view: 'home' | 'car' | 'settings' | 'admin' | 'mechanics'; activeId: string; sec: Sec; tplOpen?: boolean; importOpen?: 'book' | 'schedule' | 'file'; welcome?: 'car' | 'import' | 'people'; bring?: Bring; setTab?: 'security'; tour?: boolean; adminTab?: string; task?: string; missing?: 'task' | 'page'; gone?: string }; // gone: the id a missing task link named
export type Theme = 'dark' | 'light' | 'system';
export type Nav = { ui: Ui; theme: Theme; setTheme: (t: Theme) => void; go: (p: Partial<Ui>) => void; soon: () => void; say: (msg: string) => void; ask: (a: Ask) => void; open: (d: Dlg) => void; view: (src: string, video?: boolean, set?: Shot[]) => void; preview: (f: FileRef) => void; search: () => void; sync: { offline: boolean; pending: number } };

export function App() {
  const store = useStore();
  useManualReading(store);
  // The address bar says which screen; history state keeps the rest (dialog flags). The demo leaves its URL alone.
  const here = (st: unknown): Ui => ({ view: 'home', activeId: '', sec: 'overview', ...(st as { garageUi?: Ui } | null)?.garageUi, ...(DEMO ? {} : fromPath(location.pathname)) });
  const [ui, setUi] = useState<Ui>(() => here(window.history.state));
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, garageUi: ui }, '');
    const pop = (e: PopStateEvent) => { setUi(here(e.state)); setPhoto(''); setFile(null); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  // Theme is per device: Light, Dark or System (follows the device's setting).
  const [themePref, setThemePref] = usePersisted<{ mode: Theme }>('garage-theme', { mode: 'dark' });
  const [sysLight, setSysLight] = useState(() => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-color-scheme: light)'); if (!m) return; const h = () => setSysLight(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  const light = themePref.mode === 'light' || (themePref.mode === 'system' && sysLight);
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 760);
  const [toast, setToast] = useState(''), [finding, setFinding] = useState(false);
  // Ctrl+K / ⌘K: search everything, from anywhere.
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinding(true); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  // Back from offline: say what was sent once the edits kept on this device are saved.
  const wasOff = useRef<number | null>(null);
  useEffect(() => {
    if (store.offline) { wasOff.current = Math.max(wasOff.current ?? 0, store.pending); return; }
    if (wasOff.current == null || store.pending) return;
    const n = wasOff.current; wasOff.current = null;
    setToast(n === 0 ? tl('Back online') : n === 1 ? tl('Back online · 1 change saved') : tl('Back online · {n} changes saved', { n }));
  }, [store.offline, store.pending]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [dlg, setDlg] = useState<Dlg | null>(null), [photo, setPhoto] = useState(''), [isVid, setIsVid] = useState(false), [shots, setShots] = useState<Shot[] | undefined>(), [file, setFile] = useState<FileRef | null>(null);
  // A file dropped outside a drop zone would otherwise replace the app or open in a new tab.
  useEffect(() => { const h = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }; window.addEventListener('dragover', h); window.addEventListener('drop', h); return () => { window.removeEventListener('dragover', h); window.removeEventListener('drop', h); }; }, []);
  useEffect(() => { const h = () => setNarrow(window.innerWidth < 760); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t); }, [toast]);

  // A /task/<id> link opens that task on its car; while a saved task is open, the address bar shows its link.
  useEffect(() => {
    const g = store.g;
    if (!ui.task || !g) return;
    const { task, ...rest } = ui;
    const hit = tasks(g).find(x => x.task.id === task);
    const next: Ui = hit ? { ...rest, activeId: hit.vid } : { ...rest, view: 'home', missing: 'task', gone: task };
    window.history.replaceState({ garageUi: next }, '', toPath(next));
    setUi(next);
    if (hit) setDlg({ kind: 'card', vid: hit.vid, form: cardForm(hit.task, hit.col, hit.i) });
  }, [ui.task, !!store.g]);
  useEffect(() => {
    if (DEMO || ui.missing) return; // a not-found screen keeps the address that led there
    const path = dlg?.kind === 'card' && dlg.form.id ? '/task/' + encodeURIComponent(dlg.form.id) : toPath(ui);
    if (location.pathname !== path) window.history.replaceState(window.history.state, '', path);
  }, [dlg, ui]);
  const { g, me } = store;
  // Home's Last job strip leads back to the job opened last.
  const jobId = dlg?.kind === 'card' ? dlg.form.id : undefined;
  useEffect(() => { if (!me || !jobId) return; rememberOpened(me, jobId); if (!DEMO) void fetch('/api/opened', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: jobId }), credentials: 'same-origin' }).catch(() => {}); }, [me, jobId]);
  // Language: the person's choice, else their browser's. A change reloads, so text set up when the page loaded follows it.
  const mine = g?.users.find(u => u.id === me);
  useEffect(() => {
    document.documentElement.lang = lang();
    if (!mine) return;
    const want = resolveLang(mine.lang);
    if (want !== lang()) { setLang(want); location.reload(); return; }
    // The server writes emails and notifications in this language, so it keeps the browser's when nobody chose one.
    if (!DEMO && !mine.lang && navigator.language && mine.locale !== navigator.language) void store.api('POST', '/api/me', { locale: navigator.language });
  }, [mine?.lang, mine?.locale, !!mine]);
  // No custom accent: the theme's own --acc applies (near-white in dark, near-black in light).
  const t = g?.settings.accent ? accentTheme(g.settings.accent, light) : null;
  const rootStyle = { ...(t ? { '--acc': t.acc, '--accs': t.accs, '--accfg': t.fg } : {}), minHeight: '100vh', display: 'flow-root' } as CSSProperties;
  const cls = [narrow ? 'narrow' : '', g?.settings.fullWidth ? 'full' : ''].join(' ');

  if (!g) return <div className={cls} style={rootStyle}>{store.error ? <Offline /> : null}</div>;

  const meU = g.users.find(u => u.id === me && !u.removed);
  const nav: Nav = { ui, theme: themePref.mode, setTheme: mode => setThemePref({ mode }), go: p => { const next = { ...ui, missing: undefined, gone: undefined, ...p }; if (JSON.stringify(next) !== JSON.stringify(ui)) { window.history.pushState({ garageUi: next }, '', DEMO ? undefined : toPath(next)); setUi(next); } }, soon: () => setToast(tl('That part of Garage isn’t built yet.')), say: setToast, ask: setAsk, open: setDlg, view: (src, video, set) => { if (!photo) window.history.pushState({ ...window.history.state, garagePhoto: true }, ''); setPhoto(src); setIsVid(!!video); setShots(set); },
    preview: f => { if (!file) window.history.pushState({ ...window.history.state, garagePhoto: true }, ''); setFile(f); }, search: () => setFinding(true), sync: { offline: store.offline, pending: store.pending } };
  const calc = new Calc(g);
  const home = () => nav.go({ view: 'home', activeId: '' });
  // Two-factor required but not set up: a prompt over the app until it is.
  const nag = !!meU && !g.sessionMfa && (g.auth.tfaTotp !== false || g.auth.tfaPasskey !== false) && !has2fa(meU, g.auth) && (g.auth.tfaRequire === 'all' || (g.auth.tfaRequire === 'admins' && meU.role === 'admin'));
  const car = g.vehicles.find(v => v.id === ui.activeId) || g.vehicles[0];
  // Someone new answers two questions first. The tour only opens from Settings.
  const asking = !!meU && !DEMO && !ui.welcome && !meU.seenTour && meU.role !== 'viewer', tour = !!meU && !DEMO && !ui.welcome && !!ui.tour;

  return (
    <div className={cls} style={rootStyle}>
      {/* inert: the page under the two-factor prompt can't be clicked or tabbed to */}
      <div style={{ display: 'contents' }} {...(nag ? { inert: '' } : {})}>
      {!DEMO && !g.users.some(u => !u.removed) ? <Onboarding store={store} narrow={narrow} onDone={bring => nav.go({ view: 'home', welcome: 'car', bring })} />
        : !meU ? <Login store={store} narrow={narrow} />
        : asking ? <Questions store={store} me={meU} calc={calc} narrow={narrow} />
        : tour ? <Tour nav={nav} narrow={narrow} />
        : ui.welcome ? <AfterSetup store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : ui.view === 'settings' ? <Settings store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : <Crashed where={toPath(ui) + (ui.missing || '')} onHome={home}>{ui.missing || (ui.view === 'car' && ui.activeId && !g.vehicles.some(v => v.id === ui.activeId)) || (ui.view === 'admin' && meU.role !== 'admin') ? <NotFound ui={ui} g={g} admin={meU.role === 'admin'} nav={nav} onHome={home} />
        : ui.view === 'admin' ? <Admin store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : ui.view === 'mechanics' ? <Mechanics store={store} g={calc.g} nav={nav} narrow={narrow} />
        : ui.view === 'car' && car ? <Car store={store} me={meU} calc={calc} car={car} nav={nav} narrow={narrow} />
        : <Home store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />}</Crashed>}
      </div>
      {nag && <TwoFactorGate store={store} me={meU} a={g.auth} nav={nav} />}
      {dlg && meU && <Dialogs dlg={dlg} setDlg={setDlg} calc={calc} store={store} me={meU} nav={nav} narrow={narrow} />}
      {meU && !DEMO && !ui.welcome && !tour && !asking && <Releases />}
      {store.challenge && !DEMO && <Challenge store={store} />}
      {finding && meU && !nag && <Search calc={calc} nav={nav} narrow={narrow} close={() => setFinding(false)} />}
      <JobPills sec={ui.view === 'car' ? ui.sec : undefined} vid={ui.activeId} />
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} />}
      {file && <FilePreview file={file} onClose={() => { if (window.history.state?.garagePhoto) window.history.back(); else setFile(null); }} />}
      {photo && <Lightbox src={photo} video={isVid} set={shots} narrow={narrow} onClose={() => { if (window.history.state?.garagePhoto) window.history.back(); else setPhoto(''); }} />}
      {(toast || store.error) && <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 60, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 999, padding: '10px 18px', fontSize: 13, boxShadow: 'var(--shadow)', color: store.error ? 'var(--down)' : 'var(--fg)' }}>{store.error || toast}</div>}
    </div>
  );
}

/** A link that leads nowhere: an unknown page, a car or task that isn't in this garage (saying who deleted it, when the log knows), or Admin for someone who isn't an admin. */
function NotFound({ ui, g, admin, nav, onHome }: { ui: Ui; g: Garage; admin: boolean; nav: Nav; onHome: () => void }) {
  const home: [string, () => void] = [tl('Go to Garage'), onHome];
  if (ui.view === 'admin' && !admin) return <ErrorScreen icon="lock" title={tl('Admins only')} body={tl('Only a garage admin can open Admin settings. Ask an admin if you need something changed here.')} buttons={[home]} onHome={onHome} />;
  if (ui.missing === 'page') {
    const v = ui.view === 'car' ? g.vehicles.find(x => x.id === ui.activeId) : undefined;
    const near: [string, () => void] | null = v ? [tl('Go to {name}', { name: v.nickname || v.model }), () => nav.go({ view: 'car', activeId: v.id, sec: ui.sec })] : ui.view === 'admin' ? [tl('Go to Admin settings'), () => nav.go({ view: 'admin' })] : ui.view === 'settings' ? [tl('Go to Settings'), () => nav.go({ view: 'settings' })] : ui.view === 'mechanics' ? [tl('Go to Mechanics'), () => nav.go({ view: 'mechanics' })] : null;
    return <ErrorScreen icon="search" title={tl('Page not found')} body={<>{tl('Garage has no page at')} <Path p={location.pathname} />. {tl('The link may be mistyped or from an older version of Garage.')}</>} buttons={near ? [near, home] : [home]} onHome={onHome} />;
  }
  if (ui.missing === 'task') {
    const d = ui.gone ? deletedBy(g, ui.gone) : undefined, v = d?.vid ? g.vehicles.find(x => x.id === d.vid) : undefined, who = d?.by ? g.users.find(u => u.id === d.by)?.name : '';
    const title = d ? d.text.match(/"(.*)"/)?.[1] : '';
    if (d) return <ErrorScreen icon="trash" title={tl('Job deleted')} body={tl('“{title}”{car} was deleted{who} on {when}.', { title, car: v ? ' ' + tl('on {name}', { name: v.nickname || v.model }) : '', who: who ? ' ' + tl('by {name}', { name: who }) : '', when: new Date(d.at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })} buttons={v ? [[tl('Go to {name}', { name: v.nickname || v.model }), () => nav.go({ view: 'car', activeId: v.id, sec: 'board' })], home] : [home]} onHome={onHome} />;
    return <ErrorScreen icon="search" title={tl('Task not found')} body={tl('This link is for a task that isn’t in this garage. It may have been deleted, or the link is from another garage.')} buttons={[home]} onHome={onHome} />;
  }
  return <ErrorScreen icon="search" title={tl('Car not found')} body={tl('This link is for a car that isn’t in this garage. It may have been deleted, or the link is from another garage.')} buttons={[home]} onHome={onHome} />;
}
