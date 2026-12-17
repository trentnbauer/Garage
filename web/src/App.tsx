import { FilePreview } from './ui/FilePreview.tsx';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { JobPills } from './ui/Jobs.tsx';
import { accentTheme, Calc, type FileRef, has2fa, type Sec } from './lib/model.ts';
import { cardForm } from './lib/actions.ts';
import { rememberOpened } from './lib/lastjob.ts';
import { tasks } from './lib/mentions.ts';
import { DEMO, usePersisted, useStore } from './lib/store.ts';
import { fromPath, toPath } from './lib/route.ts';
import { Onboarding, Welcome } from './screens/Onboarding.tsx';
import { Login } from './screens/Login.tsx';
import { Tour } from './screens/Tour.tsx';
import { Challenge } from './ui/Challenge.tsx';
import { Home } from './screens/Home.tsx';
import { Car } from './screens/Car.tsx';
import { Settings, TwoFactorGate } from './screens/Settings.tsx';
import { Admin } from './screens/Admin.tsx';
import { Mechanics } from './screens/Mechanics.tsx';
import { type Ask, Confirm } from './ui/Dialog.tsx';
import { type Dlg, Dialogs } from './ui/Dialogs.tsx';
import { Releases } from './ui/Releases.tsx';
import { Search } from './ui/Search.tsx';
import { lang, resolveLang, setLang, tl } from './lib/i18n.ts';

export type Ui = { view: 'home' | 'car' | 'settings' | 'admin' | 'mechanics'; activeId: string; sec: Sec; tplOpen?: boolean; importOpen?: 'book' | 'schedule' | 'file'; welcome?: boolean; tour?: boolean; adminTab?: string; task?: string };
export type Theme = 'dark' | 'light' | 'system';
export type Nav = { ui: Ui; theme: Theme; setTheme: (t: Theme) => void; go: (p: Partial<Ui>) => void; soon: () => void; say: (msg: string) => void; ask: (a: Ask) => void; open: (d: Dlg) => void; view: (src: string, video?: boolean) => void; preview: (f: FileRef) => void; search: () => void; sync: { offline: boolean; pending: number } };

export function App() {
  const store = useStore();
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
  const [dlg, setDlg] = useState<Dlg | null>(null), [photo, setPhoto] = useState(''), [isVid, setIsVid] = useState(false), [file, setFile] = useState<FileRef | null>(null);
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
    const next: Ui = hit ? { ...rest, activeId: hit.vid } : { ...rest, view: 'home' };
    window.history.replaceState({ garageUi: next }, '', toPath(next));
    setUi(next);
    if (hit) setDlg({ kind: 'card', vid: hit.vid, form: cardForm(hit.task, hit.col, hit.i) }); else setToast(tl('That task isn’t here any more.'));
  }, [ui.task, !!store.g]);
  useEffect(() => {
    if (DEMO) return;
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

  if (!g) return <div className={cls} style={rootStyle}><div className="frame" style={{ display: 'grid', placeItems: 'center', color: 'var(--mut)' }}>{store.error || ''}</div></div>;

  const meU = g.users.find(u => u.id === me && !u.removed);
  const nav: Nav = { ui, theme: themePref.mode, setTheme: mode => setThemePref({ mode }), go: p => { const next = { ...ui, ...p }; if (JSON.stringify(next) !== JSON.stringify(ui)) { window.history.pushState({ garageUi: next }, '', DEMO ? undefined : toPath(next)); setUi(next); } }, soon: () => setToast(tl('That part of Garage isn’t built yet.')), say: setToast, ask: setAsk, open: setDlg, view: (src, video) => { if (!photo) window.history.pushState({ ...window.history.state, garagePhoto: true }, ''); setPhoto(src); setIsVid(!!video); },
    preview: f => { if (!file) window.history.pushState({ ...window.history.state, garagePhoto: true }, ''); setFile(f); }, search: () => setFinding(true), sync: { offline: store.offline, pending: store.pending } };
  const calc = new Calc(g);
  // Two-factor required but not set up: a prompt over the app until it is.
  const nag = !!meU && !g.sessionMfa && (g.auth.tfaTotp !== false || g.auth.tfaPasskey !== false) && !has2fa(meU, g.auth) && (g.auth.tfaRequire === 'all' || (g.auth.tfaRequire === 'admins' && meU.role === 'admin'));
  const car = g.vehicles.find(v => v.id === ui.activeId) || g.vehicles[0];
  // The tour waits for setup's first-car screen and any open dialog (Add a car) to finish.
  const tour = !!meU && !DEMO && !ui.welcome && (!!ui.tour || (!meU.seenTour && !dlg));

  return (
    <div className={cls} style={rootStyle}>
      {/* inert: the page under the two-factor prompt can't be clicked or tabbed to */}
      <div style={{ display: 'contents' }} {...(nag ? { inert: '' } : {})}>
      {!DEMO && !g.users.some(u => !u.removed) ? <Onboarding store={store} onDone={() => nav.go({ view: 'home', welcome: true })} />
        : !meU ? <Login store={store} />
        : tour ? <Tour store={store} me={meU} calc={calc} nav={nav} narrow={narrow} replay={!!meU.seenTour} />
        : ui.welcome ? <Welcome store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : ui.view === 'settings' ? <Settings store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : ui.view === 'admin' && meU.role === 'admin' ? <Admin store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />
        : ui.view === 'mechanics' ? <Mechanics store={store} g={calc.g} nav={nav} narrow={narrow} />
        : ui.view === 'car' && car ? <Car store={store} me={meU} calc={calc} car={car} nav={nav} narrow={narrow} />
        : <Home store={store} me={meU} calc={calc} nav={nav} narrow={narrow} />}
      </div>
      {nag && <TwoFactorGate store={store} me={meU} a={g.auth} nav={nav} />}
      {dlg && meU && <Dialogs dlg={dlg} setDlg={setDlg} calc={calc} store={store} me={meU} nav={nav} narrow={narrow} />}
      {meU && !DEMO && !ui.welcome && !tour && <Releases admin={meU.role === 'admin'} />}
      {store.challenge && !DEMO && <Challenge store={store} />}
      {finding && meU && !nag && <Search calc={calc} nav={nav} narrow={narrow} close={() => setFinding(false)} />}
      <JobPills sec={ui.view === 'car' ? ui.sec : undefined} vid={ui.activeId} />
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} />}
      {file && <FilePreview file={file} onClose={() => { if (window.history.state?.garagePhoto) window.history.back(); else setFile(null); }} />}
      {photo && <Lightbox src={photo} video={isVid} onClose={() => { if (window.history.state?.garagePhoto) window.history.back(); else setPhoto(''); }} />}
      {(toast || store.error) && <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 60, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 999, padding: '10px 18px', fontSize: 13, boxShadow: 'var(--shadow)', color: store.error ? 'var(--down)' : 'var(--fg)' }}>{store.error || toast}</div>}
    </div>
  );
}

/** A photo or video full screen. Click outside a video (anywhere on a photo) or Esc closes it, before anything under it. */
function Lightbox({ src, video, onClose }: { src: string; video?: boolean; onClose: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  return <div role="dialog" aria-label={tl('Photo')} onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32, cursor: 'zoom-out' }}>{video ? <video src={src} controls autoPlay playsInline aria-label={tl('Video')} onClick={e => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 8, cursor: 'auto' }} /> : <div role="img" aria-label={tl('Photo')} style={{ width: '100%', height: '100%', backgroundImage: `url("${src}")`, backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }} />}</div>;
}
