import { type KeyboardEvent, useId, useState } from 'react';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

type Who = { id: string; name: string; color: string };

const dot = (p: Who | undefined, s: number) => (
  <span aria-hidden="true" style={{ width: s, height: s, borderRadius: '50%', flex: 'none', background: p?.color || 'transparent', border: p ? undefined : '1px dashed var(--line2)', color: p ? '#fff' : 'var(--mut)', fontWeight: 600, fontSize: Math.round(s * 0.42), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    {p ? p.name[0].toUpperCase() : '?'}
  </span>
);

/** Who's on a task: the avatar opens a searchable list with "Assign to me" first and Unassign last. */
export function Assignee({ users, me, value, onChange, size = 40 }: { users: Who[]; me: string; value: string; onChange: (id: string) => void; size?: number }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0), lid = useId();
  const cur = users.find(x => x.id === value), self = users.find(x => x.id === me);
  const t = q.trim().toLowerCase();
  // With a search, every match is listed; without one, you're the shortcut on top and everyone else follows.
  const rows: [string, string, Who | undefined][] = [
    ...(!t && self ? [[self.id, tl('Assign to me'), self] as [string, string, Who]] : []),
    ...users.filter(x => (t ? x.name.toLowerCase().includes(t) : x.id !== me)).sort((a, b) => +!a.name.toLowerCase().startsWith(t) - +!b.name.toLowerCase().startsWith(t)).map(x => [x.id, x.name, x] as [string, string, Who]),
    ...(value && !t ? [['', 'Unassign', undefined] as [string, string, undefined]] : []),
  ];
  const everyone = !t && self ? 1 : -1; // where the "Everyone" heading goes
  const close = () => { setOpen(false); setQ(''); setAt(0); };
  const pick = (id: string) => { if (id !== value) onChange(id); close(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[at]) pick(rows[at][0]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };

  return (
    <div style={{ position: 'relative', flex: 'none' }}>
      <button type="button" className="plain hov" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="listbox" aria-expanded={open} aria-label={cur ? tl('Assigned to {name}. Change', { name: cur.name }) : tl('Assign someone')} title={cur ? tl('Assigned to {name}', { name: cur.name }) : tl('Assign someone')}
        style={{ width: 40, height: 40, borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{dot(cur, size)}</button>
      {open && <>
        <div className="scrim" onClick={close} />
        <div className="menu" style={{ right: 0, top: 48, width: 240, maxHeight: 360, overflowY: 'auto' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, margin: '2px 2px 6px', padding: '0 10px', borderRadius: 10, background: 'var(--card2)', border: '1px solid var(--line2)', color: 'var(--mut)', flex: 'none' }}>
            <Icon n="search" s={14} />
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={key} placeholder={tl('Find a person')} aria-label={tl('Find a person')}
              role="combobox" aria-expanded="true" aria-controls={lid} aria-activedescendant={rows[at] ? `${lid}-${at}` : undefined}
              style={{ all: 'unset', flex: 1, minWidth: 0, fontSize: 13, color: 'var(--fg)' }} />
          </label>
          <div role="listbox" id={lid} aria-label={tl('Assign to')}>
            {rows.map(([id, label, p], i) => <div key={id || 'none'}>
              {(i === everyone || (id === '' && i > 0)) && <div aria-hidden="true" style={{ height: 1, background: 'var(--line)', margin: '5px 4px' }} />}
              {i === everyone && <div className="label" aria-hidden="true" style={{ padding: '6px 10px 4px' }}>{tl('Everyone')}</div>}
              <div id={`${lid}-${i}`} role="option" aria-selected={id === value} onMouseEnter={() => setAt(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(id)} className="menu-i"
                style={{ padding: '7px 10px', background: i === at ? 'var(--card2)' : id === value && id ? 'var(--accs)' : undefined, color: id ? undefined : 'var(--mut)' }}>
                {id ? dot(p, i === 0 && everyone === 1 ? 28 : 22) : null}
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                {id === value && id && <Icon n="check" s={15} w={2.4} />}
              </div>
            </div>)}
            {!rows.length && <div style={{ padding: '8px 10px', fontSize: 13, color: 'var(--mut)' }}>{tl('No one called “{trim}”', { trim: q.trim() })}</div>}
          </div>
        </div>
      </>}
    </div>
  );
}
