// New task as short steps: done or to do, kind, which maintenance, then the few fields that path needs. Desktop is a centred dialog, phone a bottom sheet (see Stepped).
import { type ReactNode, useState } from 'react';
import type { Nav } from '../App.tsx';
import { partsToSettle, applyJob, cardForm, logForm, newCardForm, saveCard, saveRecord } from '../lib/actions.ts';
import { people, AREAS, type Calc, type Col, COLS, DRIVE, type Drive, type FileRef, type Garage, type Lane, type Part, PCOL, PCYCLE, type Task, TEMPLATES, tint, type User, OPEN, uid, fdate } from '../lib/model.ts';
import { PartPrice, PartStatus } from './PartStatus.tsx';
import { type Store, usePersisted } from '../lib/store.ts';
import { upload } from '../lib/files.ts';
import { LANES, laneName } from '../screens/Lanes.tsx';
import { Icon, type IconName } from './icons.tsx';
import { OdometerCamera } from './OdometerCamera.tsx';
import { CarList, Chips, Choice, DateField, Stepped, USE } from './Stepped.tsx';
import { DupNotes, PhotoGrid } from './PhotoGrid.tsx';
import { placePhoto, sideLabel } from '../lib/photos.ts';
import { NotMine } from './Dialog.tsx';
import { tl, locale } from '../lib/i18n.ts';

const EX: Record<Lane, string> = { maintenance: tl('Oil, fluids, tyres, checks'), repairs: tl('Leaks, noises, faults'), mods: tl('Wheels, suspension, interior') };
const PH: Record<Lane, string> = { maintenance: tl('Oil and filter change'), repairs: tl('Clutch slipping in 3rd'), mods: tl('Lowering springs') };
const PAST: Record<Lane, string> = { maintenance: tl('Replaced air filter'), repairs: tl('Fixed the clutch slave cylinder'), mods: tl('Fitted lowering springs') };
const DRV: [Drive, string, string][] = [['N/A', 'Yes', tl('No limits')], ['Around the block', DRIVE['Around the block'].label!, tl('Short trips, no highway')], ['Moving in garage', DRIVE['Moving in garage'].label!, tl('Moving in the garage only')]];
const START = COLS.filter(c => c[0] !== 'done' && c[0] !== 'progress').map(([k, t]) => [k, t] as [Col, string]);
const PRI: [Task['priority'], string][] = [['High', 'High'], ['Medium', tl('Med')], ['Low', 'Low']];

type Step = 'car' | 'done' | 'kind' | 'which' | 'what' | 'parts' | 'photo' | 'issue' | 'idea' | 'budget' | 'todo' | 'plan';
const TITLE: Record<Step, string> = { car: tl('Which car?'), done: tl('Is the job done?'), kind: tl('What kind of task?'), which: tl('Which maintenance?'), what: tl('What did you do?'), parts: tl('Parts used'), photo: tl('Photo of the issue'), issue: tl('What’s happening?'), idea: tl('The idea'), budget: tl('Budget & timing'), todo: tl('What needs doing?'), plan: tl('Priority & timing') };
type NP = { id: string; name: string; qty: string; cost: string; status: Part['status'] };
type Photo = NonNullable<Task['photos']>[number];
type W = { vid: string; lane: Lane; done: boolean; title: string; area: string; scheduleId?: string; jobId?: string; newItem?: boolean; symptom: string; budget: string; drive: Drive;
  priority: Task['priority']; col: Col; assignee: string; due: string; doneDate: string; odo: string; links: string[]; notMine?: boolean };

/** rem: a reminder ticked off from a Due row: starts at "What did you do?" with it picked. pick: ask which car first (opened from Home). */
export function NewTask({ vid, pick, rem, title, calc, store, me, nav, narrow, close }: { vid: string; pick?: boolean; rem?: string; title?: string; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean; close: () => void }) {
  const g = calc.g;
  const [views] = usePersisted<Record<string, { tab?: Lane | 'all' }>>('garage-todo-view', {});
  const t0 = views[vid]?.tab, r0 = rem ? g.reminders.find(r => r.id === rem) : undefined;
  const [w, setW] = useState<W>({ vid, lane: r0 ? 'maintenance' : t0 && t0 !== 'all' ? t0 : 'maintenance', done: !!r0, title: (r0?.title || title || '').slice(0, 60), area: r0 ? areaFor(r0.title) : 'General', scheduleId: r0?.id, symptom: '', budget: '', drive: 'N/A', priority: 'Medium', col: 'backlog', assignee: me.id, due: '', doneDate: calc.TODAY, odo: '', links: [] });
  const up = (p: Partial<W>) => setW(x => ({ ...x, ...p }));
  const car = g.vehicles.find(v => v.id === w.vid)!, odoNow = calc.stats(car).odo;
  const [photos, setPhotos] = useState<Photo[]>([]), [files, setFiles] = useState<FileRef[]>([]), [busy, setBusy] = useState(''), [dups, setDups] = useState<string[]>([]);
  const [nps, setNps] = useState<NP[]>([]), [q, setQ] = useState(r0 ? '' : title || ''), [link, setLink] = useState<string | null>(null);
  const [pid] = useState(uid);

  // Saved jobs: reminders that are never due, offered in every lane when the job isn't already done.
  const jobs = g.reminders.filter(r => r.vid === w.vid && r.manual), offerJobs = !w.done && jobs.length > 0;
  const flow: Step[] = [...(pick ? ['car' as const] : []), 'done', 'kind', ...(w.lane === 'maintenance' || offerJobs ? ['which' as const] : []),
    ...(w.done ? ['what', 'parts'] as const : w.lane === 'repairs' ? ['photo', 'issue'] as const : w.lane === 'mods' ? ['idea', 'budget'] as const : ['todo', 'plan'] as const)];
  const [si, setSi] = useState(r0 ? flow.indexOf('what') : 0);
  const step = flow[Math.min(si, flow.length - 1)], last = si >= flow.length - 1;

  const addFiles = async (fs: File[], asFile = false) => {
    if (!fs.length || busy) return;
    setBusy(tl('Uploading…'));
    const errs: string[] = [], notes: string[] = [];
    let here = photos;
    for (const fl of fs) {
      try {
        if (!asFile && /^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(fl.type)) {
          const { photo, note } = await placePhoto(g, w.vid, fl, here, () => upload(fl, 1400), new Date().toISOString());
          if (photo) { here = [...here, photo]; setPhotos(a => [...a, photo]); }
          if (note) notes.push(note);
          continue;
        }
        const ref = await upload(fl, 1400); if (!asFile && /^image\/(jpeg|png|webp|gif)$/.test(ref.type)) setPhotos(a => [...a, { id: ref.id, src: ref.src }]); else setFiles(a => [...a, ref]); }
      catch (e) { errs.push(fl.name + ': ' + (e as Error).message); }
    }
    setDups(notes); setBusy(errs.join(' · '));
  };
  const scanReceipt = async (fl: File) => {
    setBusy(tl('Reading receipt…'));
    try {
      const { receiptItems } = await import('../lib/receipt.ts');
      const ref = await upload(fl); setFiles(a => [...a, ref]);
      const items = await receiptItems(fl, g.ai?.enabled ? store.ai : undefined);
      const ok = items.filter(x => x.name.trim() && Number.isFinite(x.cost) && x.cost >= 0 && Number.isFinite(x.qty) && x.qty >= 1);
      setNps(a => [...a, ...ok.map(x => ({ id: uid(), name: x.name.trim(), qty: String(x.qty), cost: String(x.cost), status: 'Installed' as const }))]);
      setBusy(ok.length ? tl('Added {length} part{x} from the receipt. Check them, then Log it.', { length: ok.length, x: ok.length === 1 ? '' : 's' }) : tl('Couldn’t read any parts from that receipt. Add them by hand.'));
    } catch (e) { setBusy((e as Error).message); }
  };

  const b = g.boards[w.vid];
  const hit = w.scheduleId && b ? OPEN.flatMap(k => b[k].map((c, i) => ({ c, k, i }))).find(x => x.c.scheduleId === w.scheduleId) : undefined;
  const oldParts = hit ? g.parts.filter(p => p.cardId === hit.c.id && !p.recId) : [];
  const partSum = [...oldParts.map(p => +(p.cost || 0) * (p.qty || 1)), ...nps.map(p => (+p.cost || 0) * (+p.qty || 1))].reduce((a, x) => a + x, 0);

  const submit = () => {
    if (!w.title.trim() || busy === 'Uploading…') return;
    const T = calc.TODAY, vid = w.vid;
    const note = [w.symptom.trim(), w.lane === 'mods' && w.budget.trim() ? tl('Budget {money}', { money: calc.money(+w.budget.replace(/[^\d.]/g, '') || 0) }) : '', ...w.links].filter(Boolean).join('\n');
    const fields = { photos, files, title: w.title.trim(), lane: w.lane, type: w.area, priority: w.priority, drive: w.lane === 'repairs' && !w.done ? w.drive : 'N/A' as Drive, assignee: w.done ? '' : w.assignee, due: w.done ? '' : w.due, labour: '', notMine: w.notMine };
    const hf = hit && cardForm(hit.c, hit.k, hit.i);
    const base = hf ? { ...hf, ...fields, photos: [...(hf.photos || []), ...photos], files: [...(hf.files || []), ...files], note: note || hf.note } : { ...newCardForm('backlog'), pid, ...fields, note };
    const col: Col = w.done ? hit?.k || 'backlog' : w.col;
    let g2: Garage = saveCard(g, vid, { ...base, col }, me.id, T);
    const id = base.id || base.pid!;
    if (w.scheduleId && !hit) g2 = { ...g2, boards: { ...g2.boards, [vid]: { ...g2.boards[vid], [col]: g2.boards[vid][col].map(c => (c.id === id ? { ...c, scheduleId: w.scheduleId } : c)) } } };
    // A saved job, or a schedule started before it raised its card, brings its description, checklist, parts and labour.
    const from = w.done ? undefined : w.jobId ? jobs.find(r => r.id === w.jobId) : w.scheduleId && !hit ? g.reminders.find(r => r.id === w.scheduleId) : undefined;
    if (from) g2 = applyJob(g2, vid, id, from);
    if (nps.length) g2 = { ...g2, parts: [...g2.parts, ...nps.filter(p => p.name.trim()).map(p => ({ id: p.id, vid, cardId: id, partNo: '', vendor: '', by: me.id, at: new Date().toISOString(), name: p.name.trim(), url: '', cost: +p.cost || ('' as const), qty: +p.qty || 1, status: p.status }))] };
    if (w.done) {
      // Logging through History moves the card to Done and rolls a linked reminder forward. The entry costs what its parts cost.
      const t = g2.boards[vid][col].find(c => c.id === id)!;
      const lf = logForm(g2, vid, t, odoNow, T);
      const form = { ...lf, title: w.title.trim(), cost: partSum ? String(Math.round(partSum * 100) / 100) : '', checks: lf.checks?.map(x => ({ ...x, done: true, state: x.state === 'fail' ? x.state : undefined })), result: undefined, date: w.doneDate || T, odo: w.odo || String(odoNow) };
      // Parts that aren't installed yet: finish in Log service, which asks what happened to them.
      if (partsToSettle(g2, vid, form).length) { store.update(() => g2); nav.open({ kind: 'record', vid, form }); return; }
      const r = saveRecord(g2, vid, form, me.id, T);
      if ('g' in r) g2 = r.g;
    }
    store.update(() => g2);
    close();
  };
  const next = () => (last ? submit() : setSi(si + 1));
  const need = (['what', 'todo', 'issue', 'idea'] as Step[]).includes(step) && !w.title.trim();
  const nextOff = need || (step === 'which' && !w.scheduleId && !w.newItem && !w.jobId) || busy === 'Uploading…';

  // ---------- bits ----------
  const fld = (label: string, input: ReactNode) => <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}><span className="label">{label}</span>{input}</label>;
  const help = (t: string, c = 'var(--mut)') => <span style={{ fontSize: 12, lineHeight: 1.45, color: c }}>{t}</span>;
  const status = busy && <span role="status" style={{ fontSize: 12, color: /^(Uploading|Reading)/.test(busy) ? 'var(--mut)' : /^Added/.test(busy) ? 'var(--up)' : 'var(--down)' }}>{busy}</span>;
  const fileBtn = (icon: IconName, label: string, accept: string, onPick: (fs: File[]) => void, opts: { capture?: boolean; big?: boolean; primary?: boolean } = {}) => (
    <label className={opts.primary ? 'btn-p' : 'btn'} style={{ boxSizing: 'border-box', justifyContent: 'center', fontWeight: 600, height: opts.big ? 48 : 40, flex: opts.big ? 1 : undefined, cursor: busy ? 'wait' : 'pointer' }}>
      <Icon n={icon} s={15} />{label}
      <input type="file" accept={accept} multiple={!opts.capture} {...(opts.capture ? { capture: 'environment' as const } : {})} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; onPick(fs); }} style={{ display: 'none' }} />
    </label>);
  const grid = <><DupNotes notes={dups} onDismiss={() => setDups([])} /><PhotoGrid three photos={photos} files={files} set={setPhotos} setFiles={setFiles} sideName={s => sideLabel(g.settings, s, car)} onView={nav.view} onOpen={nav.preview} onAdd={fs => void addFiles(fs)} busy={busy === 'Uploading…' ? busy : ''} /></>;
  const titleIn = (label: string, ph: string) => fld(label, <input className="field" aria-label={label} autoFocus placeholder={ph} maxLength={60} value={w.title} onChange={e => up({ title: e.target.value })} style={{ height: 44, fontSize: 15 }} />);
  const prio = fld(tl('Priority'), <Chips label={tl('Priority')} value={w.priority} opts={PRI} onPick={x => up({ priority: x })} />);
  const due = fld(tl('Due by'), <DateField label={tl('Due by')} value={w.due} onChange={x => up({ due: x })} />);
  const startIn = fld(tl('Start it in'), <Chips label={tl('Start it in')} value={w.col} opts={START} onPick={x => up({ col: x })} />);
  const two = (a: ReactNode, c: ReactNode) => <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 14, alignItems: 'start' }}>{a}{c}</div>;

  // Which maintenance: Due items first, then every other schedule and the usual jobs not yet scheduled.
  const rems = calc.activeRems(car, odoNow), qq = q.trim().toLowerCase(), hasQ = (t: string) => !qq || t.toLowerCase().includes(qq);
  const dueL = rems.filter(x => x.i.rank < 2 && hasQ(x.r.title)), restL = rems.filter(x => x.i.rank === 2 && hasQ(x.r.title));
  const tpls = TEMPLATES.map(t => t[0]).filter(t => !rems.some(x => x.r.title.toLowerCase() === t.toLowerCase()) && hasQ(t));
  const picked = w.scheduleId ? g.reminders.find(r => r.id === w.scheduleId) : undefined;
  const remRow = (key: string, title: string, color: string, meta: string, on: boolean, fn: () => void) => (
    <button key={key} type="button" role="radio" aria-checked={on} className="plain hov" onClick={fn} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '0 14px', textAlign: 'left', borderTop: '1px solid var(--line)', background: on ? 'var(--card2)' : 'transparent' }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none' }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
      {meta && <span style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{meta}</span>}
      {on && <Icon n="check" s={14} style={{ color: 'var(--up)', flex: 'none' }} />}
    </button>);
  const sect = (t: string) => <span className="label" style={{ padding: '10px 14px 8px', borderTop: '1px solid var(--line)', background: 'var(--card)' }}>{t}</span>;
  const pickRem = (id: string, title: string) => up(w.scheduleId === id ? { scheduleId: undefined, title: '' } : { scheduleId: id, jobId: undefined, newItem: false, title: title.slice(0, 60), area: AREAS.includes(title) ? title : areaFor(title) });
  const pickTpl = (t: string) => up({ scheduleId: undefined, jobId: undefined, newItem: true, title: t, area: areaFor(t) });
  const pickJob = (id: string, title: string, priority: W['priority']) => up(w.jobId === id ? { jobId: undefined, title: '' } : { jobId: id, scheduleId: undefined, newItem: false, title: title.slice(0, 60), priority, area: AREAS.includes(title) ? title : areaFor(title) });
  const jobL = jobs.filter(r => hasQ(r.title)), maint = w.lane === 'maintenance';
  const jobRows = jobL.map(r => remRow('j' + r.id, r.title, 'var(--acc)', [[(r.checklist || []).length, 'step'], [(r.parts || []).length, 'part']].filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(' · '), w.jobId === r.id, () => pickJob(r.id, r.title, r.priority || 'Medium')));

  const kicker = tl('New task') + (w.lane !== 'maintenance' && flow.indexOf('kind') < si ? ' · ' + laneName(car, w.lane) : '');
  return (
    <Stepped kicker={kicker} step={si + 1} steps={flow.length} title={step === 'which' && w.lane !== 'maintenance' ? tl('Start from a saved job?') : TITLE[step]} narrow={narrow} onClose={close} onBack={si > 0 ? () => setSi(si - 1) : undefined}
      next={last ? (w.done ? tl('Log it') : tl('Add task')) : tl('Next')} final={last} onNext={next} nextOff={nextOff}>
      {step === 'car' && <CarList cars={g.vehicles.filter(x => !x.sold)} vid={w.vid} onPick={id => up({ vid: id, scheduleId: undefined, jobId: undefined, newItem: false })} sub={x => [USE[x.usage || 'weekend'], calc.dist(calc.stats(x).odo)].join(' · ')} />}

      {step === 'done' && <div role="radiogroup" aria-label={tl('Is the job done?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Choice radio on={!w.done} onClick={() => up({ done: false })} color="var(--up)" tintBg="rgba(63,207,142,.1)" title={tl('Still to do')} sub={tl('Goes on the To-do board. You can log it as done later.')} />
        <Choice radio on={w.done} onClick={() => up({ done: true })} color="var(--up)" tintBg="rgba(63,207,142,.1)" title={tl('Already done — log it')} sub={tl('Skips the board. Saves straight to service history.')} />
      </div>}

      {step === 'kind' && <div role="radiogroup" aria-label={tl('What kind of task?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {LANES.filter(([k]) => !car.lanes?.[k]?.hidden).map(([k, , , c]) => <Choice key={k} radio on={w.lane === k} onClick={() => up({ lane: k, ...(w.lane !== k ? { scheduleId: undefined, jobId: undefined, newItem: false } : {}) })} color={c} tintBg={tint(c, '1f')} title={laneName(car, k)} sub={EX[k]} />)}
      </div>}

      {step === 'which' && <>
        <input className="field" aria-label={maint ? tl('Search maintenance') : tl('Search saved jobs')} placeholder={maint ? tl('Search maintenance') : tl('Search saved jobs')} value={q} onChange={e => setQ(e.target.value)} style={{ borderRadius: 999, height: 48, flex: 'none', padding: '0 16px' }} />
        <div role="radiogroup" aria-label={maint ? tl('Maintenance items') : tl('Saved jobs')} style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', flex: 'none' }}>
          {maint && dueL.length > 0 && <>{sect(`Due · ${dueL.length}`)}{dueL.map(({ r, i }) => { const s = calc.stuck(w.vid, r.id); return remRow(r.id, r.title, i.color, [i.rank === 0 ? tl('Overdue') : i.short, s?.text].filter(Boolean).join(' · '), w.scheduleId === r.id, () => pickRem(r.id, r.title)); })}</>}
          {offerJobs && jobL.length > 0 && <>{sect(tl('Saved jobs · {length}', { length: jobL.length }))}{jobRows}</>}
          {maint && <>{sect(tl('All items · {x}', { x: restL.length + tpls.length }))}
          {restL.map(({ r, i }) => remRow(r.id, r.title, i.color, i.short, w.scheduleId === r.id, () => pickRem(r.id, r.title)))}
          {tpls.map(t => remRow('t' + t, t, 'var(--line2)', '', !w.scheduleId && !!w.newItem && w.title === t, () => pickTpl(t)))}</>}
          {!maint && !jobL.length && <span style={{ padding: '14px', fontSize: 13, color: 'var(--mut)' }}>{tl('No saved jobs match.')}</span>}
        </div>
        {w.jobId ? help(tl('Starts with the job’s description, checklist, parts and labour.'), 'var(--up)') : !maint ? help(tl('Pick a saved job, or start from scratch.')) : picked ? help(w.done ? tl('Saving clears the {title} reminder and rolls it forward.', { title: picked.title }) : tl('Finishing the task clears the {title} reminder and rolls it forward.', { title: picked.title }), 'var(--up)') : help(tl('Pick one to link its reminder, or log a new item.'))}
        <button type="button" className="btn-p" onClick={() => { up({ scheduleId: undefined, jobId: undefined, newItem: true, title: q.trim().slice(0, 60) }); setSi(si + 1); }} style={{ height: 48, flex: 'none', position: 'sticky', bottom: 0, zIndex: 1, boxShadow: '0 -12px 16px var(--card)', justifyContent: 'space-between', padding: '0 16px', fontSize: 14 }}>{maint ? tl('+ Log a new item') : tl('+ Start from scratch')}<span style={{ fontSize: 12, fontWeight: 400, opacity: 0.7 }}>{maint ? tl('not in the list') : tl('no saved job')}</span></button>
      </>}

      {step === 'what' && <>
        {titleIn(tl('What did you do?'), PAST[w.lane])}
        {two(fld(tl('Date done'), <DateField label={tl('Date done')} value={w.doneDate} onChange={x => up({ doneDate: x > calc.TODAY ? calc.TODAY : x })} />),
          fld(tl('Odometer ({u})', { u: calc.u }), <><input className="field mono" type="number" inputMode="numeric" aria-label={tl('Odometer ({u})', { u: calc.u })} placeholder={odoNow.toLocaleString(locale())} value={w.odo} onChange={e => up({ odo: e.target.value })} /><OdometerCamera ai={store.ai} aiEnabled={!!calc.g.ai?.enabled} onReading={reading => up({ odo: reading })} /></>))}
        <span className="label">{tl('Photos & files')}</span>{grid}
        <div style={{ display: 'flex', gap: 8 }}>{fileBtn('plus', tl('Add photos'), 'image/*,video/*', fs => void addFiles(fs))}{fileBtn('camera', tl('Take photo'), 'image/*', fs => void addFiles(fs), { capture: true })}</div>{status}
      </>}

      {step === 'parts' && <>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
          <span className="label">{tl('Parts')}</span>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', fontSize: 12, color: 'var(--mut)' }}>{tl('Entry cost')}<b className="mono" style={{ fontSize: 15, color: 'var(--fg)' }}>{calc.money(partSum, true)}</b></span>
        </div>
        {(oldParts.length > 0 || nps.length > 0) && <div style={{ borderRadius: 14, background: 'var(--card2)', overflow: 'auto', maxHeight: 240, flex: 'none' }}>
          {oldParts.map((p, i) => <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined }}>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{p.name}</span><span className="mono mut" style={{ fontSize: 11 }}>{tl('Qty {x} · on the job', { x: p.qty || 1 })}</span></span>
            <PartPrice p={p} money={calc.money} style={{ fontSize: 14, fontWeight: 600 }} />
            <span className="pill" style={{ background: tint(PCOL.Installed, '22'), color: PCOL.Installed }}>{tl('Installed')}</span>
          </div>)}
          {nps.map((p, i) => { const set = (x: Partial<NP>) => setNps(a => a.map(y => (y.id === p.id ? { ...y, ...x } : y))); return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px 8px 14px', borderTop: i || oldParts.length ? '1px solid var(--line)' : undefined }}>
              <input className="field" aria-label={tl('Part name')} placeholder={tl('Part name')} value={p.name} onChange={e => set({ name: e.target.value })} style={{ flex: 1, height: 36, background: 'var(--card)' }} />
              <input className="field mono" aria-label={tl('Quantity')} type="number" min={1} value={p.qty} onChange={e => set({ qty: e.target.value })} style={{ width: 52, height: 36, background: 'var(--card)', padding: '0 8px' }} />
              <input className="field mono" aria-label={tl('Price')} type="number" step="0.01" min={0} placeholder="$0" value={p.cost} onChange={e => set({ cost: e.target.value })} style={{ width: 80, height: 36, background: 'var(--card)', padding: '0 8px', textAlign: 'right' }} />
              <PartStatus value={p.status} opts={PCYCLE} onPick={status => set({ status })} />
              <button type="button" className="plain ghost-del" aria-label={tl('Remove part')} onClick={() => setNps(a => a.filter(y => y.id !== p.id))} style={{ width: 26, height: 26, color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
            </div>); })}
        </div>}
        <button type="button" className="plain" onClick={() => setNps(a => [...a, { id: uid(), name: '', qty: '1', cost: '', status: 'Installed' }])} style={{ minHeight: 44, borderRadius: 12, border: '1px dashed var(--line2)', color: 'var(--mut)', fontSize: 14 }}>{tl('+ Add part')}</button>
        <div style={{ display: 'flex', gap: 8 }}>
          {fileBtn('camera', tl('Scan receipt'), 'image/*', fs => fs[0] && void scanReceipt(fs[0]), { big: true })}
          {fileBtn('upload', tl('Upload file'), '*/*', fs => void addFiles(fs, true), { big: true })}
        </div>
        {status || help(tl('Scan reads parts and prices from the receipt into the list above; the receipt is attached to the entry.'))}
        {files.length > 0 && help(tl('Attached: {join}', { join: files.map(x => x.name).join(', ') }))}
        <NotMine on={w.notMine} set={v => up({ notMine: v })} />
      </>}

      {step === 'photo' && <>
        {grid}
        <div style={{ display: 'flex', gap: 8 }}>{fileBtn('camera', tl('Take photo'), 'image/*', fs => void addFiles(fs), { capture: true, big: true, primary: true })}{fileBtn('plus', tl('Choose from library'), 'image/*,video/*', fs => void addFiles(fs), { big: true })}</div>
        {status || help(tl('Tag a photo Before or After, or draw on it later in the whiteboard. Photos help diagnose it.'))}
        <button type="button" className="plain" onClick={() => setSi(si + 1)} style={{ alignSelf: 'flex-start', fontSize: 14, fontWeight: 600 }}>{tl('Skip for now')}</button>
      </>}

      {step === 'issue' && <>
        {titleIn(tl('What needs doing?'), PH.repairs)}
        {fld(tl('What’s happening?'), <textarea className="field" placeholder={tl('When it happens, noises, warning lights…')} value={w.symptom} onChange={e => up({ symptom: e.target.value })} style={{ minHeight: 72, padding: '10px 12px', lineHeight: 1.5, resize: 'vertical' }} />)}
        <span className="label">{tl('Can it still be driven?')}</span>
        <div role="radiogroup" aria-label={tl('Can it still be driven?')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {DRV.map(([d, t, sub]) => { const on = w.drive === d, c = d === 'N/A' ? 'var(--up)' : DRIVE[d].color; return (
            <button key={d} type="button" role="radio" aria-checked={on} className="plain" onClick={() => up({ drive: d })} style={{ minHeight: 56, padding: '8px 10px', borderRadius: 12, textAlign: 'left', border: `1px solid ${on ? c : 'var(--line2)'}`, background: on ? (d === 'N/A' ? 'rgba(63,207,142,.12)' : tint(DRIVE[d].color, '22')) : 'transparent', display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: c, flex: 'none' }} />{t}</span>
              <span style={{ fontSize: 11, color: 'var(--mut)', lineHeight: 1.3 }}>{sub}</span>
            </button>); })}
        </div>
        {two(prio, due)}
      </>}

      {step === 'idea' && <>
        {titleIn(tl('What do you want to do?'), PH.mods)}
        {fld(tl('The idea'), <textarea className="field" placeholder={tl('Look you’re after, links, inspiration')} value={w.symptom} onChange={e => up({ symptom: e.target.value })} style={{ minHeight: 72, padding: '10px 12px', lineHeight: 1.5, resize: 'vertical' }} />)}
        {grid}{status}
        {w.links.map(l => <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}><Icon n="link" s={14} /><a href={l} target="_blank" rel="noopener noreferrer" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l}</a><button type="button" className="plain" aria-label={tl('Remove link')} onClick={() => up({ links: w.links.filter(x => x !== l) })}><Icon n="x" s={12} /></button></span>)}
        {link == null ? <button type="button" className="btn" onClick={() => setLink('')} style={{ alignSelf: 'flex-start' }}>{tl('Paste a link')}</button>
          : <input className="field" autoFocus aria-label={tl('Link')} placeholder={tl('https://… then Enter')} value={link} onChange={e => setLink(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const l = link.trim(); if (/^https?:\/\/\S+$/i.test(l) && !w.links.includes(l)) up({ links: [...w.links, l] }); setLink(null); } if (e.key === 'Escape') { e.stopPropagation(); setLink(null); } }} />}
      </>}

      {step === 'budget' && <>
        {fld(tl('Budget'), <input className="field mono" inputMode="decimal" placeholder={calc.cur + ' 0'} value={w.budget} onChange={e => up({ budget: e.target.value })} />)}
        {prio}{due}{startIn}
      </>}

      {step === 'todo' && <>
        {titleIn(tl('What needs doing?'), PH[w.lane])}
        <span className="label">{tl('Photos & files')}</span>{grid}
        <div style={{ display: 'flex', gap: 8 }}>{fileBtn('plus', tl('Add photos'), 'image/*,video/*', fs => void addFiles(fs))}{fileBtn('camera', tl('Take photo'), 'image/*', fs => void addFiles(fs), { capture: true })}</div>{status}
      </>}

      {step === 'plan' && <>
        {two(prio, due)}
        {startIn}
        {fld(tl('Assign to'), <select className="field" value={w.assignee} onChange={e => up({ assignee: e.target.value })} style={{ padding: '0 10px' }}><option value="">{tl('Nobody')}</option>{people(g).map(u => <option key={u.id} value={u.id}>{u.id === me.id ? tl('You') : u.name}</option>)}</select>)}
        {w.due && help(tl('Shows in the Due list from {fdate}.', { fdate: fdate(w.due) }))}
      </>}
    </Stepped>
  );
}

// shortcut: keyword match from a schedule's title to an area; falls back to General.
const AREA_KW: [RegExp, string][] = [[/brake/i, 'Brakes'], [/tyre|tire|wheel|rotat|align/i, 'Wheels & tyres'], [/coolant|radiator|thermostat/i, 'Cooling'], [/oil|filter|spark|belt|engine/i, 'Engine'], [/fuel|intake|air filter/i, 'Fuel & intake'], [/clutch|gearbox|diff|transmission/i, 'Drivetrain'], [/batter|light|electr/i, 'Electrical'], [/exhaust/i, 'Exhaust'], [/suspension|steer|shock/i, 'Suspension & steering']];
const areaFor = (t: string) => AREA_KW.find(([re]) => re.test(t))?.[1] || 'General';
