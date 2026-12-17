import { useSyncExternalStore } from 'react';
import { clearJob, getJobs, onJobs } from '../lib/background.ts';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

export const useJobs = () => useSyncExternalStore(onJobs, getJobs);

/** Progress of manual uploads and contents builds, on every page but the one that already shows it. */
export function JobPills({ sec, vid }: { sec?: string; vid?: string | null }) {
  const list = [...useJobs()].filter(([, j]) => j.sec !== sec || j.vid !== vid);
  if (!list.length) return null;
  return (
    <div style={{ position: 'fixed', left: '50%', bottom: 'calc(84px + env(safe-area-inset-bottom))', transform: 'translateX(-50%)', zIndex: 45, width: 'min(420px, calc(100% - 32px))', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {list.map(([k, j]) => (
        <div key={k} role={j.ok ? 'status' : 'alert'} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 14, padding: '10px 10px 10px 16px', fontSize: 13, boxShadow: 'var(--shadow)', color: j.ok ? 'var(--fg)' : 'var(--down)' }}>
          <Icon n="upload" s={15} style={{ flex: 'none' }} />
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{j.t}{j.busy && <span style={{ display: 'block', fontSize: 11, color: 'var(--mut)' }}>{tl('You can keep using Garage. Keep this tab open.')}</span>}</span>
          {!j.busy && <button type="button" className="plain icon-btn" onClick={() => clearJob(k)} title={tl('Dismiss')} aria-label={tl('Dismiss')}><Icon n="x" s={14} /></button>}
        </div>
      ))}
    </div>
  );
}
