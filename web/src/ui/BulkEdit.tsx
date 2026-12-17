import { useState } from 'react';
import { AREAS, type Lane, type Task, tnum } from '../lib/model.ts';
import { type BulkPatch } from '../lib/actions.ts';
import { Modal } from './Dialog.tsx';
import { tl } from '../lib/i18n.ts';

/** Tick several jobs and change their lane, type, priority or effort in one go. */
export function BulkEdit({ jobs, lanes, onApply, onClose }: { jobs: Task[]; lanes: [Lane, string][]; onApply: (ids: string[], p: BulkPatch) => void; onClose: () => void }) {
  const [ids, setIds] = useState<string[]>([]), [p, setP] = useState<BulkPatch>({});
  const all = jobs.length > 0 && ids.length === jobs.length, ok = ids.length > 0 && Object.keys(p).length > 0;
  const field = (k: keyof BulkPatch, label: string, opts: [string, string][]) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}><span className="label">{label}</span>
      <select className="field" value={p[k] ?? '-'} onChange={e => { const { [k]: _, ...rest } = p; setP(e.target.value === '-' ? rest : { ...rest, [k]: e.target.value }); }} style={{ width: '100%', minWidth: 0 }}>
        <option value="-">{tl('Leave as is')}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></label>
  );
  const same = (l: string[]) => l.map(x => [x, tl(x)] as [string, string]);
  const tick = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, fontSize: 14, cursor: 'pointer', textTransform: 'none' as const, letterSpacing: 0 };
  return (
    <Modal title={tl('Edit several jobs')} sub={tl('Only the jobs showing with your search and filters are listed.')} onClose={onClose} width={520}>
      {jobs.length ? <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: '4px 14px', maxHeight: '38vh', overflow: 'auto', flex: 'none' }}>
        <label style={{ ...tick, fontWeight: 600, borderBottom: '1px solid var(--line)' }}><input type="checkbox" checked={all} onChange={() => setIds(all ? [] : jobs.map(t => t.id))} />{tl('Select all')}</label>
        {jobs.map(t => <label key={t.id} style={tick}><input type="checkbox" checked={ids.includes(t.id)} onChange={() => setIds(ids.includes(t.id) ? ids.filter(x => x !== t.id) : [...ids, t.id])} /><span className="mono mut" style={{ fontSize: 11 }}>{tnum(t)}</span><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t.title}</span></label>)}
      </div> : <span className="mut" style={{ fontSize: 13 }}>{tl('No open jobs to edit.')}</span>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {field('lane', tl('Lane'), lanes)}
        {field('type', tl('Type'), same(AREAS))}
        {field('priority', tl('Priority'), same(['High', 'Medium', 'Low']))}
        {field('effort', tl('Effort'), [['', tl('Unknown')], ...same(['Low', 'Medium', 'High'])])}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>{tl('Cancel')}</button>
        <button type="button" className="btn-p" disabled={!ok} onClick={() => { onApply(ids, p); onClose(); }}>{ids.length ? tl('Apply to {n}', { n: ids.length }) : tl('Apply')}</button>
      </div>
    </Modal>
  );
}
