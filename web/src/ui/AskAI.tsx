// The "Ask AI" panel over a task. It sits above the task dialog; the chat is kept in the task's notes as one AI entry, shown as a summary.
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { type CardForm, jobFromAi } from '../lib/actions.ts';
import { toolFor } from '../lib/workshop.ts';
import { AI0, AI_PROV, AI_QUICK, AI_QUICK_CAR, aiContext, aiData, type AiFetch, aiGuess, type AiAction, type AiJob, aiMenu, aiMessages, type AiMsg, parseActions, parseJobs, withJobs, isSmall, parseFetch, unchecked, badCites } from '../lib/ai.ts';
import { type Calc, DRIVE, type Drive, type Manual, manualName, type Task, type Tool, uid } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { type Excerpt, excerpts, refsLine } from '../lib/manual.ts';
import { dataUrl, shrink, upload } from '../lib/files.ts';
import { placePhoto } from '../lib/photos.ts';
import { laneName } from '../screens/Lanes.tsx';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

const info = <svg className="i" viewBox="0 0 24 24" width={14} height={14} aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>;
const LOOK: Record<Exclude<AiFetch, 'manual'>, string> = { specs: tl('Reading the car’s specs'), history: tl('Reading the service history'), notes: tl('Reading your notes on the car'), workshop: tl('Checking your workshop') };
const chip: CSSProperties = { boxSizing: 'content-box', height: 30, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 12, display: 'flex', alignItems: 'center' };

const MAX_TASK_PHOTOS = 8, MAX_CHARS = 3_800_000; // what /api/ai takes in one go

/** Load only Garage attachments or inline images from the task, with a bounded upload size. */
async function taskImages(sources: string[]) {
  const images: string[] = [];
  let chars = 0;
  for (const src of sources.slice(0, MAX_TASK_PHOTOS)) {
    try {
      if (!/^data:image\/(jpeg|png|webp|gif);base64,/i.test(src)) {
        const url = new URL(src, window.location.origin);
        if (url.origin !== window.location.origin || !/^\/api\/files\/[a-f0-9]{24}$/.test(url.pathname)) continue;
      }
      const response = await fetch(src, { credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) continue;
      const blob = await response.blob();
      const photo = await shrink(new File([blob], 'task-photo', { type: blob.type }), 1100, 0.75);
      const image = await dataUrl(photo);
      if (chars + image.length >= MAX_CHARS) continue;
      chars += image.length;
      images.push(image);
    } catch { /* The panel reports how many photos could not be included. */ }
  }
  return images;
}

/** form: the task asked about; none when asked about the car, where photos can be added and the AI can suggest a job. onSave keeps the chat on the task. */
/** onPick: lets the owner change the car before the first question. onOpen: opens a job created here. */
/** onApply: adds the changes the owner approved from an answer to the task. */
export function AskAI({ calc, store, vid, form, onSave, onApply, onPick, onOpen, onClose, me }: { calc: Calc; store: Store; vid: string; form?: CardForm; onSave?: (id: string, summary: string, chat: AiMsg[]) => void; onApply?: (acts: AiAction[]) => void; onPick?: (vid: string) => void; onOpen?: (id: string) => void; onClose: () => void; me?: string }) {
  const g = calc.g, cfg = { ...AI0, ...g.ai }, ais = [cfg, ...(cfg.more || [])], v = g.vehicles.find(x => x.id === vid)!;
  const ctx = useMemo(() => aiContext(calc, vid, form), [vid]); // eslint-disable-line react-hooks/exhaustive-deps -- what was sent stays fixed while the panel is open
  const [photoSources] = useState(() => [...new Set([
    ...(form?.photos || []).map(photo => photo.src),
    ...(form?.activity || []).filter(entry => entry.kind === 'note').flatMap(entry => (entry.photos || []).filter(photo => !photo.video && !photo.audio).map(photo => photo.src)),
  ])]);
  const [images, setImages] = useState<string[] | null>(null);
  const [thread, setThread] = useState<AiMsg[]>([]), [sid] = useState(uid);
  const [prompt, setPrompt] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [showCtx, setShowCtx] = useState(false);
  // Photos added to a question about the car: the picked file for a job, and the smaller copy the AI is sent.
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]), [adding, setAdding] = useState(false), pending = shots.filter(s => !thread.some(m => m.imgs?.includes(s.url)));
  const addShots = async (files: File[]) => {
    setAdding(true); setErr('');
    const all = [...shots];
    for (const file of files) {
      try {
        const url = await dataUrl(await shrink(file, 1100, 0.75));
        if (all.some(s => s.url === url)) continue;
        if (all.length >= MAX_TASK_PHOTOS || all.reduce((n, s) => n + s.url.length, url.length) >= MAX_CHARS) { setErr(tl('That’s as many photos as one chat can send. Start a new chat for more.')); break; }
        all.push({ file, url });
      } catch (e) { setErr((e as Error).message); }
    }
    setShots(all); setAdding(false);
  };
  const [making, setMaking] = useState(false);
  const createJob = async (mi: number, ji: number, j: AiJob) => {
    setMaking(true); setErr('');
    try {
      const photos: NonNullable<Task['photos']> = [], id = uid(), at = new Date().toISOString();
      for (const s of shots.filter(x => thread.slice(0, mi).some(m => m.imgs?.includes(x.url)))) { const { photo } = await placePhoto(g, vid, s.file, photos, () => upload(s.file, 1400), at); if (photo) photos.push(photo); }
      store.update(g2 => jobFromAi(g2, vid, id, j, photos, thread.slice(0, mi + 1).map(({ role, text }) => ({ role, text })), me || '', calc.TODAY));
      setThread(t => t.map((m, i) => (i === mi ? { ...m, jobs: m.jobs!.map((x, k) => (k === ji ? { ...x, id } : x)) } : m)));
    } catch (e) { setErr((e as Error).message); }
    setMaking(false);
  };
  // Esc closes this panel only, not the task under it.
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  // What the AI fetched stays for the rest of the chat, so follow-ups don't fetch it again.
  const [data, setData] = useState<[string, string][]>([]), [pages, setPages] = useState<Excerpt[]>([]), [stage, setStage] = useState(''), [live, setLive] = useState('');
  const ask = async (q0?: string) => {
    const q = (q0 ?? prompt).trim() || (pending.length ? tl('What can you see here, and does it need work?') : ''); if (!q || busy || adding) return;
    const before = thread, asked: AiMsg = { role: 'user', text: q, ...(pending.length ? { imgs: pending.map(s => s.url) } : {}) };
    setThread([...before, asked]); setPrompt(''); setBusy(true); setErr(''); setStage('');
    const small = isSmall(cfg), size = small ? 1200 : undefined, d = [...data], seen = (e: Excerpt) => pages.concat(ex).some(x => x.name === e.name && x.page === e.page);
    let photos = form ? images : shots.map(s => s.url); // a chat's photos all go with each question: only the last turn carries images
    if (photos === null && photoSources.length) {
      setStage(tl('Preparing task photos'));
      photos = await taskImages(photoSources);
      setImages(photos);
    }
    // The two best manual pages for the question and task go up front; the AI can search for more.
    let ex: Excerpt[] = [];
    if (cfg.shareManual && v.manuals?.length) { setStage(tl('Checking the workshop manual')); ex = (await excerpts(v, [q, form?.title, form?.note].filter(Boolean).join(' '), size).catch(() => [])).filter(e => !seen(e)).slice(0, 2); }
    // Small models rarely ask for data, so Garage adds what the question plainly needs.
    // A question about tools or consumables always gets the workshop, so the answer is checked against what's owned.
    for (const k of aiGuess(q)) if ((small || k === 'workshop') && k !== 'manual' && !d.some(([dk]) => dk === k) && aiMenu(calc, vid).some(([mk]) => mk === k)) { setStage(LOOK[k]); d.push([k, aiData(calc, vid, k)]); }
    let text = '';
    for (let round = 0; ; round++) {
      const menu = round < 2 ? aiMenu(calc, vid).filter(([k]) => k === 'manual' || !d.some(([dk]) => dk === k)) : [];
      setStage(tl('Thinking')); setLive('');
      let got = '';
      const r = await store.ai({ messages: aiMessages(ctx, withJobs(before), q, [...pages, ...ex], { menu: menu.map(([, l]) => l), data: d, who: g.users.find(u => u.id === me)?.name }), tools: menu.map(([k]) => k), ...(photos?.length ? { images: photos } : {}) }, (t, fresh) => { got = fresh ? t : got + t; setLive(got); });
      setLive('');
      if (r.error) { setBusy(false); setErr(r.error); return; }
      text = (r.text || '').replace(/\*\*/g, '').trim();
      const want = menu.length ? parseFetch(text) : [];
      if (!want.length) break;
      for (const w of want) {
        if (w.k === 'manual') { setStage(tl('Searching the workshop manual for “{q}”', { q: w.q })); ex.push(...(await excerpts(v, w.q, size).catch(() => [])).filter(e => !seen(e)).slice(0, 3)); }
        else if (!d.some(([k]) => k === w.k)) { setStage(LOOK[w.k]); d.push([w.k, aiData(calc, vid, w.k)]); }
      }
    }
    setBusy(false); setStage(''); setData(d); setPages([...pages, ...ex]);
    if (!text || parseFetch(text).length) { setErr(tl('The AI didn’t give an answer. Try asking again.')); return; }
    const pa = parseActions(text), acts = onApply ? pa.acts : [];
    text = pa.text || text;
    const pj = form ? { text, jobs: [] } : parseJobs(text);
    text = pj.text || tl('I’d make this a job:');
    const got = [...new Set(d.map(([k]) => k))].filter(k => !data.some(([dk]) => dk === k));
    // Figures not in anything sent are from the model's memory: marked in the answer to check.
    const flags = [...new Set([...unchecked([text, ...pj.jobs.map(j => j.note)].join('\n'), [ctx, ...d.map(([, t]) => t), ...[...pages, ...ex].map(x => x.text)].join('\n')), ...badCites(text, [...pages, ...ex])])]; // and page citations that don't hold up
    const chat: AiMsg[] = [...before, asked, { role: 'ai' as const, text, pages: ex.map(({ name, page }) => ({ name, page })), refs: got.length ? tl('Looked up: {join}', { join: got.join(', ') }) : '', flags, ...(acts.length ? { acts } : {}), ...(pj.jobs.length ? { jobs: pj.jobs } : {}) }];
    setThread(chat);
    // One entry per chat. The first question stands for it until the server summarises it, an hour after the last message.
    onSave?.(sid, chat[0].text, chat.map(({ role, text: t }) => ({ role, text: t })));
  };
  const ms = v.manuals || [], manual = !cfg.shareManual ? tl('Workshop manual lookup is off in Admin settings') : ms.length ? tl('Checks {join} first', { join: ms.map(manualName).join(', ') }) : tl('No workshop manual for this car yet — add one in Car details and AI will use it first');
  const can = (!!prompt.trim() || pending.length > 0) && !busy && !adding, menuNow = aiMenu(calc, vid).filter(([k]) => k === 'manual' || !data.some(([dk]) => dk === k));

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Ask AI: {x}', { x: (form?.title || tl('about this car')) })} onClick={e => e.stopPropagation()} style={{ width: 'min(660px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
            <span style={{ width: 36, height: 36, flex: 'none', borderRadius: 10, background: 'var(--accs)', color: 'var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="sparkle" s={18} /></span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, lineHeight: 1.15 }}>{form?.title || tl('Ask about this car')}</span>
              {onPick && !thread.length ? <select className="field" aria-label={tl('Which car?')} value={vid} onChange={e => onPick(e.target.value)} style={{ padding: '0 10px', margin: '4px 0' }}>{g.vehicles.filter(x => !x.sold || x.id === vid).map(x => <option key={x.id} value={x.id}>{x.nickname || x.model}</option>)}</select> : null}
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>{v.nickname || v.model} · {ais.map(a => AI_PROV[a.provider].label + (a.model ? ' · ' + a.model : '')).join(' → ')}</span>
              <span style={{ fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}><Icon n="book" s={13} style={{ flex: 'none' }} />{manual}</span>
            </div>
          </div>
          <button type="button" className="plain icon-btn" onClick={onClose} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="plain to-fg" aria-expanded={showCtx} onClick={() => setShowCtx(x => !x)} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 6 }}>{info}{showCtx ? tl('Hide what gets sent') : tl('What gets sent')} <span className="mono" style={{ fontSize: 11 }}>{tl('{length} lines', { length: ctx.split('\n').filter(Boolean).length })}</span></button>
          {photoSources.length > 0 && <span style={{ fontSize: 12, color: 'var(--mut)' }}>
            {images === null ? tl('Up to {min} task photos will be sent to {label} with your question.', { min: Math.min(photoSources.length, MAX_TASK_PHOTOS), label: [...new Set(ais.map(a => AI_PROV[a.provider].label))].join(' / ') })
              : tl('{length} of {length2} task photos included.', { length: images.length, length2: photoSources.length })}
          </span>}
          {!form && shots.length > 0 && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Your photos are sent to {label} with each question in this chat.', { label: [...new Set(ais.map(a => AI_PROV[a.provider].label))].join(' / ') })}</span>}
          {showCtx && <pre style={{ margin: 0, fontFamily: 'var(--mono)', fontSize: 12, lineHeight: 1.55, background: 'var(--card2)', borderRadius: 12, padding: '12px 14px', maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap', color: 'var(--mut)' }}>{[ctx, ...data.map(([k, t]) => `\n${k.toUpperCase()} (fetched by the AI)\n${t}`), pages.length ? '\n' + refsLine(pages).replace('From the manual', 'Manual pages sent') : '', menuNow.length ? tl('\nThe AI can also ask for:\n{join}', { join: menuNow.map(([k]) => '- ' + k).join('\n') }) : ''].filter(Boolean).join('\n')}</pre>}
        </div>
        {thread.map((m, i) => m.role === 'user'
          ? <div key={i} style={{ alignSelf: 'flex-end', maxWidth: '85%', background: 'var(--accs)', borderRadius: '14px 14px 4px 14px', padding: '10px 14px', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{!!m.imgs?.length && <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>{m.imgs.map(u => <img key={u} src={u} alt={tl('Photo you sent')} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 10 }} />)}</span>}{m.text}</div>
          : <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--card2)', border: '1px solid var(--line)', borderRadius: '4px 14px 14px 14px', padding: '12px 14px' }}>
              <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Flagged text={m.text} flags={m.flags || []} /></div>
              {!!m.flags?.length && <span style={{ fontSize: 12, color: 'var(--mut)' }}><span style={flagStyle}>{tl('Underlined')}</span> {tl('figures aren\'t in your manual pages or data: AI gave them from memory, so check them.')}</span>}
              {(!!m.pages?.length || m.refs) && <span className="mono mut" style={{ fontSize: 11, lineHeight: 1.6 }}>{m.pages?.length ? <PageLinks pages={m.pages} manuals={v.manuals || []} /> : null}{m.pages?.length && m.refs ? ' · ' : ''}{m.refs}</span>}
              {!!m.acts?.length && onApply && <Proposals acts={m.acts} onApply={onApply} tools={calc.g.tools} />}
              {m.jobs?.map((j, k) => <JobCard key={k} job={j} flags={m.flags || []} lane={laneName(v, j.lane)} busy={making} onCreate={() => void createJob(i, k, j)} onOpen={onOpen} />)}
              <Wrong store={store} vid={vid} me={me} q={thread[i - 1]?.text || ''} />
            </div>)}
        {busy && (live && !/^\s*`?FETCH/i.test(live)
          ? <div aria-live="off" style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--card2)', border: '1px solid var(--line)', borderRadius: '4px 14px 14px 14px', padding: '12px 14px' }}>
              <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{(form ? live : parseJobs(live).text).replace(/\*\*/g, '')}</div>
              <span className="ai-dots" role="status" aria-label={tl('Still writing')}><i /><i /><i /></span>
            </div>
          : <Thinking stage={stage} />)}
        {thread.length > 0 && !busy && onSave && <span role="status" style={{ fontSize: 12, color: 'var(--up)' }}>{tl('Saved to the task notes · summarised after an hour without questions')}</span>}
        {err && <div role="alert" style={{ fontSize: 13, color: 'var(--down)', padding: '10px 12px', borderRadius: 10, background: 'rgba(242,104,95,.1)' }}>{err}</div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{(form ? AI_QUICK : AI_QUICK_CAR).map(([l, q]) => <button key={l} type="button" className="plain hov" style={chip} onClick={() => ask(q)}>{l}</button>)}</div>
        {!form && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {pending.map(s => <span key={s.url} style={{ position: 'relative', display: 'flex' }}><img src={s.url} alt={tl('Photo to send')} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 10 }} />
            <button type="button" className="plain" aria-label={tl('Remove photo')} title={tl('Remove photo')} onClick={() => setShots(shots.filter(x => x !== s))} style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="x" s={12} /></button></span>)}
          {([['camera', tl('Take photo'), true], ['image', tl('Add photos'), false]] as const).map(([ic, label, cam]) => <label key={ic} className="btn" style={{ boxSizing: 'border-box', cursor: adding || busy ? 'wait' : 'pointer' }}><Icon n={ic} s={15} />{label}
            <input type="file" accept="image/*" disabled={adding || busy} {...(cam ? { capture: 'environment' as const } : { multiple: true })} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) void addShots(fs); }} style={{ display: 'none' }} /></label>)}
          {adding && <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Adding photos…')}</span>}
        </div>}
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea aria-label={tl('Your question')} placeholder={form ? tl('Describe the symptoms, what you\'ve tried, or what you\'re unsure about') : tl('Ask anything about this car, like “Does my suspension bushing need replacing?”')} value={prompt} onChange={e => setPrompt(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask(); } }}
            style={{ flex: 1, minWidth: 0, minHeight: 64, borderRadius: 12, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '10px 12px', fontSize: 14, resize: 'vertical', fontFamily: 'inherit' }} />
          <button type="button" className="plain" onClick={() => ask()} style={{ height: 40, padding: '0 18px', borderRadius: 999, background: can ? 'var(--acc)' : 'var(--card2)', color: can ? 'var(--accfg)' : 'var(--mut)', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center' }}>{tl('Ask')}</button>
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('AI can be wrong. Check torque specs and anything safety-critical against a workshop manual. Ctrl / ⌘ + Enter sends.')}</span>
      </div>
    </div>
  );
}

/** A job the AI recommends. Nothing is created until the owner presses the button. */
function JobCard({ job, flags, lane, busy, onCreate, onOpen }: { job: AiJob; flags: string[]; lane: string; busy: boolean; onCreate: () => void; onOpen?: (id: string) => void }) {
  return (
    <div role="group" aria-label={tl('Job AI suggests')} style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{job.id ? tl('Job created in Backlog, with this chat and its photos') : tl('AI suggests a job')}</span>
      <span style={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{job.title}</span>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{lane} · {tl('{priority} priority', { priority: tl(job.priority) })}</span>
      {job.note && <span style={{ fontSize: 13, lineHeight: 1.5, overflowWrap: 'anywhere' }}><Flagged text={job.note} flags={flags} /></span>}
      {job.id ? onOpen && <button type="button" className="btn" onClick={() => onOpen(job.id!)} style={{ alignSelf: 'flex-start' }}>{tl('Open job')}</button>
        : <button type="button" className="btn-p" disabled={busy} onClick={onCreate} style={{ alignSelf: 'flex-start' }}>{busy ? tl('Creating…') : tl('Create job')}</button>}
    </div>
  );
}

/** The AI's turn while it works: pulsing dots, what it's doing, and a clock after a few seconds so a long answer doesn't look stuck. */
function Thinking({ stage }: { stage: string }) {
  const [t0] = useState(Date.now), [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(i); }, []);
  const s = Math.floor((Date.now() - t0) / 1000);
  return (
    <div role="status" aria-live="polite" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card2)', border: '1px solid var(--line)', borderRadius: '4px 14px 14px 14px', padding: '10px 14px', fontSize: 13, color: 'var(--mut)' }}>
      <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>
      <span>{stage || tl('Thinking')}…{s >= 5 && <span className="mono" style={{ fontSize: 11, marginLeft: 8 }}>{s}s</span>}</span>
    </div>
  );
}

/** "From the manual: Haynes p.4, 11" with each page opening the PDF at that page in a new tab, so the chat stays open. */
function PageLinks({ pages, manuals }: { pages: { name: string; page: number }[]; manuals: Manual[] }) {
  const names = [...new Set(pages.map(x => x.name))];
  return <>{tl('From the manual:')} {names.map((n, i) => {
    const m = manuals.find(x => manualName(x).replace(/\.[a-z0-9]+$/i, '') === n), pdf = !!m && /\.pdf$/i.test(m.name);
    const ps = [...new Set(pages.filter(x => x.name === n).map(x => x.page))].sort((a, b) => a - b);
    return <span key={n}>{i ? ' · ' : ''}{n} p.{ps.map((p, j) => <span key={p}>{j ? ', ' : ''}{pdf ? <a href={`${m!.src}#page=${p}`} target="_blank" rel="noopener noreferrer" title={tl('Open {n} at page {p}', { n, p })} style={{ color: 'var(--acc)', textDecoration: 'underline', textUnderlineOffset: 2 }}>{p}</a> : p}</span>)}</span>;
  })}</>;
}

const flagStyle: CSSProperties = { textDecoration: 'underline dotted var(--down)', textUnderlineOffset: 3, textDecorationThickness: 2 };
/** The answer with its unchecked figures underlined. */
function Flagged({ text, flags }: { text: string; flags: string[] }) {
  if (!flags.length) return <>{text}</>;
  const re = new RegExp('(' + [...flags].sort((a, b) => b.length - a.length).map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g');
  return <>{text.split(re).map((p, i) => (flags.includes(p) ? <span key={i} style={flagStyle} title={tl('Not in your manual pages or data: check it')}>{p}</span> : p))}</>;
}

/** "This was wrong": the owner says what was wrong; it's kept on the car and sent with later questions so the AI doesn't repeat it. */
function Wrong({ store, vid, me, q }: { store: Store; vid: string; me?: string; q: string }) {
  const [open, setOpen] = useState(false), [t, setT] = useState(''), [done, setDone] = useState(false);
  if (done) return <span role="status" style={{ fontSize: 12, color: 'var(--up)' }}>{tl('Thanks. AI will be told this with later questions about this car (see Manual tab to remove it).')}</span>;
  if (!open) return <button type="button" className="plain to-fg" onClick={() => setOpen(true)} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)' }}>{tl('This was wrong')}</button>;
  const save = () => {
    const text = t.trim(); if (!text) return;
    store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === vid ? { ...v, aiFixes: [...(v.aiFixes || []), { id: uid(), text: (q ? `Asked "${q.slice(0, 80)}": ` : '') + text.slice(0, 300), at: new Date().toISOString(), by: me }].slice(-20) } : v)) }));
    setDone(true);
  };
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input className="field" autoFocus aria-label={tl('What was wrong')} placeholder={tl('What was wrong? e.g. The oil capacity is 4.5 L, not 5 L')} value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} style={{ flex: 1, minWidth: 0, height: 34, fontSize: 13 }} />
      <button type="button" className="btn-p" onClick={save} disabled={!t.trim()} style={{ height: 34, padding: '0 14px', fontSize: 13 }}>{tl('Save')}</button>
      <button type="button" className="plain to-fg" onClick={() => setOpen(false)} style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Cancel')}</button>
    </div>
  );
}

const FIELD_LABEL = { priority: tl('Priority'), effort: tl('Effort'), drive: tl('Driving') };
const ACT_LABEL: Record<AiAction['k'], string> = { field: tl('Change'), note: tl('Diagnosis note'), step: tl('Add step'), set: tl('New steps'), part: tl('Part (Needed)'), tool: tl('Tool (Wishlist)') };
/** What the AI proposes to add to the task. Nothing changes until the owner ticks and applies (#153). */
function Proposals({ acts, onApply, tools }: { acts: AiAction[]; onApply: (acts: AiAction[]) => void; tools?: Tool[] }) {
  // A tool you already have, or have on the wishlist, starts unticked and says so.
  const known = acts.map(a => { if (a.k !== 'tool') return ''; const t = toolFor(tools, a.text); return t ? tl('You have: {x}', { x: (t.name || t.type) }) : toolFor(tools, a.text, true) ? tl('Already on the wishlist') : ''; });
  const [on, setOn] = useState(() => acts.map((_, i) => !known[i])), [done, setDone] = useState(''), n = on.filter(Boolean).length;
  if (done) return <span role="status" style={{ fontSize: 12, color: 'var(--up)' }}>{done}</span>;
  const apply = () => {
    const pick = acts.filter((_, i) => on[i]), nt = pick.filter(a => a.k === 'tool').length, nk = pick.length - nt;
    onApply(pick);
    setDone(`${[nk && `Applied ${nk} to the task`, nt && `added ${nt} tool${nt === 1 ? '' : 's'} to the wishlist on the Shopping list`].filter(Boolean).join(' and ').replace(/^a/, 'A')}.`);
  };
  return (
    <div role="group" aria-label={tl('Changes AI suggests')} style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('AI suggests changes to this task')}{acts.some(a => a.k === 'set') ? tl(' (New steps replace its steps)') : ''}{tl('. Nothing changes until you choose:')}</span>
      {acts.map((a, i) => <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, cursor: 'pointer' }}>
        <input type="checkbox" checked={on[i]} onChange={e => setOn(on.map((x, j) => (j === i ? e.target.checked : x)))} style={{ marginTop: 3 }} />
        <span><span className="mono mut" style={{ fontSize: 11, marginRight: 8 }}>{ACT_LABEL[a.k]}</span>{a.field && `${FIELD_LABEL[a.field]} → ${a.field === 'drive' ? (a.text === 'N/A' ? tl('No driving limits') : DRIVE[a.text as Drive].label) : tl(a.text)}`}{a.qty && a.qty > 1 ? `${a.qty} × ` : ''}{!a.field && a.text}{a.spec && <span className="mono" style={{ marginLeft: 8, color: 'var(--acc)' }}>{a.spec}</span>}{known[i] && <span className="mut" style={{ fontSize: 12 }}> · {known[i]}</span>}</span>
      </label>)}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn-p" disabled={!n} onClick={apply} style={{ height: 34, padding: '0 14px', fontSize: 13 }}>{tl('Apply {n}', { n })}</button>
      </div>
    </div>
  );
}
