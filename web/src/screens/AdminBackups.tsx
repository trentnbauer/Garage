import { useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import type { Store } from '../lib/store.ts';
import { card, lab } from './AdminMail.tsx';
import { tl, locale } from '../lib/i18n.ts';

type Backup = { name: string; size: number; createdAt: string };
type BackupSettings = { cron: string; maxCount: number; maxBytes: number };
type BackupList = { files: Backup[]; settings: BackupSettings; timezone: string; next: string; shared?: number };
const endpoint = '/api/admin/backups';
const gb = 1_000_000_000;
const formatSize = (bytes: number) => bytes >= gb ? `${(bytes / gb).toFixed(2)} GB`
  : bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;

export function AdminBackups({ store, nav }: { store: Store; nav: Nav }) {
  const [list, setList] = useState<BackupList | null>(null);
  const [form, setForm] = useState({ cron: '0 0 * * *', maxCount: '14', maxGb: '0' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  function show(data: Record<string, unknown>) {
    const result = data as unknown as BackupList;
    setList(result);
    setForm({ cron: result.settings.cron, maxCount: String(result.settings.maxCount), maxGb: String(result.settings.maxBytes / gb) });
  }

  async function load({ keepForm = false } = {}) {
    try {
      const response = await store.api('GET', endpoint);
      if (response.ok) { if (keepForm) setList(response.json as unknown as BackupList); else show(response.json); setError(''); }
      else setError(response.json.error || tl('Backups are unavailable.'));
    } catch { setError(tl('Backups are unavailable.')); }
  }
  useEffect(() => { void load(); }, []);

  async function save() {
    setBusy(true); setError(''); setStatus('');
    try {
      const response = await store.api('PUT', endpoint, {
        cron: form.cron,
        maxCount: Number(form.maxCount),
        maxBytes: Math.round(Number(form.maxGb) * gb),
      });
      if (!response.ok) setError(response.json.error || tl('Couldn’t save backup settings.'));
      else { show(response.json); setStatus(tl('Backup settings saved.')); }
    } catch { setError(tl('Couldn’t save backup settings.')); }
    finally { setBusy(false); }
  }

  async function runBackupAction(method: 'POST' | 'DELETE', path: string, success: string) {
    setBusy(true); setError(''); setStatus('');
    try {
      const response = await store.api(method, path);
      if (!response.ok) throw Error(response.json.error || tl('Couldn’t complete the backup action.'));
      await load({ keepForm: true });
      setStatus(success);
    } catch (error) {
      setError(error instanceof Error ? error.message : tl('Couldn’t complete the backup action.'));
    } finally { setBusy(false); }
  }

  function remove(backup: Backup) {
    nav.ask({
      title: tl('Delete this backup?'),
      body: tl('“{name}” will be permanently removed from the server.', { name: backup.name }),
      label: tl('Delete backup'),
      fn: () => runBackupAction('DELETE', `${endpoint}/${encodeURIComponent(backup.name)}`, tl('Backup deleted.')),
    });
  }

  function restore(backup: Backup) {
    nav.ask({
      title: tl('Restore this backup?'),
      body: tl('Garage will first back up your current data, then replace it with “{name}” and restart. This restores accounts and settings from the archive and signs everyone out.', { name: backup.name }),
      label: tl('Restore backup'),
      fn: async () => {
        setBusy(true); setError(''); setStatus(tl('Validating the archive and backing up current data…'));
        try {
          const response = await fetch(`${endpoint}/${encodeURIComponent(backup.name)}/restore`, { method: 'POST' });
          const result = await response.json();
          if (!response.ok) throw Error(result.error || tl('Couldn’t restore the backup.'));
          setStatus(tl('Current data backed up to {safety}. Garage is restarting…', { safety: result.safety }));
          for (let n = 0; n < 60; n++) {
            await new Promise(resolve => setTimeout(resolve, 1500));
            const state = await fetch('/api/state', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
            if (state && state.me === null) { window.location.reload(); return; }
          }
          setStatus(tl('Restore accepted. Reload Garage once it is back online.'));
        } catch (error) {
          setError(error instanceof Error ? error.message : tl('Couldn’t restore the backup.'));
          setStatus('');
          setBusy(false);
        }
      },
    });
  }

  const total = (list?.files.reduce((sum, file) => sum + file.size, 0) ?? 0) + (list?.shared ?? 0);
  return <section style={card}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <div className="card-t">{tl('Server backups')}</div>
      {list && <button type="button" className="btn-p" disabled={busy} onClick={() => void runBackupAction('POST', endpoint, tl('Backup created.'))}>{tl('Backup now')}</button>}
    </div>
    {list && <>
      <form onSubmit={e => { e.preventDefault(); void save(); }} style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <label style={lab}><span className="label">{tl('Backup schedule (CRON)')}</span><input className="field mono" value={form.cron} required onChange={e => setForm({ ...form, cron: e.target.value })} /></label>
          <label style={lab}><span className="label">{tl('Maximum backup count')}</span><input className="field" type="number" min="0" step="1" required value={form.maxCount} onChange={e => setForm({ ...form, maxCount: e.target.value })} /></label>
          <label style={lab}><span className="label">{tl('Maximum total size (GB)')}</span><input className="field" type="number" min="0" step="any" required value={form.maxGb} onChange={e => setForm({ ...form, maxGb: e.target.value })} /></label>
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Use five CRON fields. Next backup {toLocaleString} ({timezone}). Set a limit to 0 to disable it. Saving removes the oldest backups if either limit is exceeded. Attachments are stored once and shared between backups; Download gives you a complete archive.', { toLocaleString: new Date(list.next).toLocaleString(undefined, { timeZone: list.timezone }), timezone: list.timezone })}</span>
        <button type="submit" className="btn" disabled={busy} style={{ justifySelf: 'start' }}>{tl('Save backup settings')}</button>
      </form>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <span>{list.files.length} {list.files.length === 1 ? 'backup' : 'backups'} · {formatSize(total)}</span>
        <button type="button" className="btn" disabled={busy} onClick={() => void load()}>{tl('Refresh')}</button>
      </div>
      {list.files.length === 0 && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('No server backups yet.')}</span>}
      {list.files.map(file => <div key={file.name} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
        <div style={{ minWidth: 0 }}><div style={{ overflowWrap: 'anywhere' }}>{file.name}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{new Date(file.createdAt).toLocaleString(locale())} · {formatSize(file.size)}</div></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a className="btn" href={`${endpoint}/${encodeURIComponent(file.name)}`}>{tl('Download')}</a>
          <button type="button" className="btn" disabled={busy} onClick={() => restore(file)}>{tl('Restore')}</button>
          <button type="button" className="btn ghost-del" disabled={busy} onClick={() => remove(file)}>{tl('Delete')}</button>
        </div>
      </div>)}
    </>}
    {status && <span role="status">{status}</span>}
    {error && <span role="alert" style={{ color: 'var(--down)' }}>{error}</span>}
  </section>;
}
