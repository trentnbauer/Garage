// The job's Summary tab (#39): likely cause, evidence, what's ruled out and the next step, filled by AI or by hand.
import { useState } from 'react';
import type { CardForm } from '../lib/actions.ts';
import { linksOf, now } from '../lib/actions.ts';
import { jobSummaryPrompt, parseJobSummary } from '../lib/ai.ts';
import { type Activity, type Garage, isCost, type JobSummary, type SumKey, type SumLine, type User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { locale, tl } from '../lib/i18n.ts';
import { Icon } from './icons.tsx';

const DOT: Record<string, string> = { observation: '#4fc3d9', test: '#5b84ff', result: '#b48cff', repair: '#3fcf8e' };
const KEYS: [SumKey, string][] = [['cause', tl('Likely cause')], ['evidence', tl('Evidence')], ['ruledOut', tl('Ruled out')], ['next', tl('Next step')]];
const asText = (s: JobSummary | undefined, k: SumKey) => (!s ? '' : k === 'cause' || k === 'next' ? s[k] : s[k].map(x => x.text).join('\n'));

export function JobSummaryTab({ f, g, me, store, onPatch, onJump }: { f: CardForm; g: Garage; me: User; store: Store; onPatch: (s: JobSummary | undefined) => void; onJump: (id: string) => void }) {
  const s = f.summary, [draft, setDraft] = useState<Record<SumKey, string> | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const entries = f.activity.filter(a => a.kind === 'note'), byId = new Map<string, Activity>(), linked = f.id ? linksOf(g, f.id) : [];
  [...f.activity, ...linked.flatMap(l => l.other.task.activity || [])].forEach(a => byId.set(a.id, a));
  const aiOn = !!g.ai?.enabled, canEdit = me.role !== 'viewer';
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { month: 'short', day: 'numeric' });

  const fill = async () => {
    setBusy(true); setErr('');
    const parts = g.parts.filter(p => p.cardId === f.id && !isCost(p)).map(p => ({ name: p.name, status: p.status }));
    const { prompt, refs } = jobSummaryPrompt(f, parts, linked.map(l => ({ label: l.label, task: l.other.task })));
    const r = await store.ai({ prompt, json: true, temperature: 0 });
    setBusy(false);
    const got = r.text ? parseJobSummary(r.text, refs) : null;
    if (!got) return setErr(r.error || tl('The AI’s answer couldn’t be read. Try again.'));
    const keep = s?.edited || []; // sections written by hand stay as they are
    onPatch({ ...got, ...Object.fromEntries(keep.map(k => [k, s![k]])), edited: keep.length ? keep : undefined, at: now(), ai: now(), by: me.id });
  };
  const save = () => {
    if (!draft) return;
    const lines = (k: 'evidence' | 'ruledOut') => draft[k].split('\n').map(t => t.trim()).filter(Boolean).map(t => s?.[k].find(x => x.text === t) || { text: t });
    const next: JobSummary = { cause: draft.cause.trim(), evidence: lines('evidence'), ruledOut: lines('ruledOut'), next: draft.next.trim(), at: now(), by: me.id, ai: s?.ai };
    const edited = KEYS.map(([k]) => k).filter(k => s?.edited?.includes(k) || asText(next, k) !== asText(s, k));
    setDraft(null);
    onPatch(next.cause || next.evidence.length || next.ruledOut.length || next.next ? { ...next, edited: edited.length ? edited : undefined } : undefined);
  };

  const aiBtn = (label: string, primary?: boolean) => <button type="button" className={primary ? 'btn-p' : 'btn'} disabled={busy} onClick={fill} style={{ height: primary ? 40 : 32, padding: '0 14px', fontSize: primary ? 14 : 12, display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon n="sparkle" s={14} />{busy ? tl('Filling…') : label}</button>;
  const error = err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{err}</span>;

  if (draft) return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {KEYS.map(([k, l]) => <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="label">{l}{k === 'evidence' || k === 'ruledOut' ? <span className="mut" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}> · {tl('one per line')}</span> : null}</span>
      <textarea rows={k === 'evidence' || k === 'ruledOut' ? 4 : 2} value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 10, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', font: 'inherit', fontSize: 14, lineHeight: 1.5 }} />
    </label>)}
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="button" className="btn-p" onClick={save} style={{ height: 36, padding: '0 14px', fontSize: 13 }}>{tl('Save')}</button>
      <button type="button" className="btn" onClick={() => setDraft(null)} style={{ height: 36, padding: '0 14px', fontSize: 13 }}>{tl('Cancel')}</button>
    </div>
  </div>;

  // A suspect from What's wrong (no longer shown there) starts the likely cause.
  const edit = () => setDraft(Object.fromEntries(KEYS.map(([k]) => [k, asText(s, k) || (k === 'cause' && f.fault?.suspect) || ''])) as Record<SumKey, string>);
  if (!s) return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12, padding: '14px 0' }}>
    <span style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{tl('No summary yet')}</span>
    <span style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--mut)' }}>{tl('Likely cause, evidence, what’s ruled out and the next step, in one place.')}{aiOn ? ' ' + tl('AI reads this job’s notes, What’s wrong, steps and parts, and any linked jobs.') : ''}</span>
    {f.fault?.suspect && <span style={{ fontSize: 14 }}><span className="label" style={{ marginRight: 8 }}>{tl('First guess')}</span>{f.fault.suspect}</span>}
    {canEdit && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{aiOn && aiBtn(tl('Fill with AI'), true)}<button type="button" className="btn" onClick={edit} style={{ height: 40, padding: '0 14px', fontSize: 14 }}>{tl('Write it myself')}</button></div>}
    {error}
  </div>;

  const cite = (x: SumLine) => { const a = x.ref ? byId.get(x.ref) : undefined; return a ? <button type="button" className="plain" onClick={() => onJump(a.id)} title={tl('Show the entry')} style={{ color: 'var(--acc)', fontSize: 12, whiteSpace: 'nowrap', marginLeft: 6 }}>{day(a.at)}</button> : null; };
  const list = (xs: SumLine[], k: 'evidence' | 'ruledOut') => xs.length ? <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{xs.map((x, i) => { const a = x.ref ? byId.get(x.ref) : undefined, ph = k === 'evidence' ? (a?.photos || []).filter(p => !p.audio && !p.video).slice(0, 3) : []; return (
    <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><span aria-hidden style={{ width: 7, height: 7, flex: 'none', borderRadius: '50%', background: (a && DOT[a.dtype || '']) || (k === 'ruledOut' ? 'var(--up)' : 'var(--mut)'), transform: 'translateY(-1px)' }} /><span>{x.text}{cite(x)}</span></span>
      {ph.length > 0 && <span style={{ display: 'flex', gap: 4, paddingLeft: 15 }}>{ph.map(p => <img key={p.id} src={p.src} alt="" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 6 }} />)}</span>}
    </div>); })}</div> : <span className="mut">{tl('Nothing yet')}</span>;
  const sec = (k: SumKey, l: string) => <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 0', borderTop: '1px solid var(--line)', fontSize: 14, lineHeight: 1.5 }}>
    <span className="label">{l}</span>
    {k === 'cause' || k === 'next' ? <span className={s[k] ? undefined : 'mut'}>{s[k] || tl('Nothing yet')}</span> : list(s[k], k)}
  </div>;
  return <div style={{ display: 'flex', flexDirection: 'column' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingBottom: 10 }}>
      {s.ai && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontSize: 12 }}><Icon n="sparkle" s={12} />{s.edited?.length ? tl('Filled by AI · {date} · edited', { date: day(s.ai) }) : tl('Filled by AI · {date}', { date: day(s.ai) })}</span>}
      {s.ai && <span className="mut" style={{ fontSize: 12 }}>{tl('From {n} entries{x}', { n: entries.length, x: linked.length ? tl(' and {n} linked jobs', { n: linked.length }) : '' })}</span>}
      <span style={{ flex: 1 }} />
      {canEdit && aiOn && aiBtn(tl('Refill with AI'))}
      {canEdit && <button type="button" className="plain to-fg" onClick={edit} style={{ height: 32, padding: '0 8px', fontSize: 13, color: 'var(--mut)' }}>{tl('Edit')}</button>}
    </div>
    {error}
    {KEYS.map(([k, l]) => sec(k, l))}
    {s.ai && <span className="mut" style={{ fontSize: 12, lineHeight: 1.5, paddingTop: 8 }}>{tl('AI can get this wrong: each line links to the entry it came from. Sections you edit are kept when you refill.')}</span>}
  </div>;
}
