import { type ReactNode, useState } from 'react';
import { scanOdometer } from '../lib/odoscan.ts';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

type Props = {
  ai: (req: { prompt: string; json?: boolean; temperature?: number; image?: string }) => Promise<{ text?: string; error?: string }>;
  aiEnabled: boolean;
  onReading: (reading: string) => void;
  disabled?: boolean;
  /** The odometer input. When given, the camera sits inside its right edge instead of on a row below. */
  children?: ReactNode;
};

/** Camera/photo input shared by odometer fields. The owner always reviews the reading before saving. */
export function OdometerCamera({ ai, aiEnabled, onReading, disabled, children }: Props) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const scan = async (file: File) => {
    setBusy(true); setMessage(tl('Reading odometer…'));
    try {
      const result = await scanOdometer(file, ai, aiEnabled);
      onReading(String(result.reading));
      setMessage(tl('Reading filled by {method}. Check it before saving.', { method: result.method }));
    } catch (e) {
      setMessage((e as Error).message || tl('Couldn’t read the odometer. Enter it manually.'));
    } finally { setBusy(false); }
  };
  const input = <input type="file" accept="image/*" capture="environment" aria-label={tl('Photo')} disabled={busy || disabled} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void scan(file); }} style={{ display: 'none' }} />;
  const look = { cursor: busy || disabled ? 'progress' : 'pointer', opacity: busy || disabled ? .6 : 1 };
  const note = message && <span role="status" style={{ flex: '1 1 180px', fontSize: 12, lineHeight: 1.4, color: 'var(--mut)' }}>{message}</span>;
  if (children) return <>
    <div style={{ position: 'relative' }}>
      {children}
      <label title={tl('Photo')} style={{ ...look, position: 'absolute', top: 0, right: 0, width: 44, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="camera" s={18} />{input}</label>
    </div>
    {note}
  </>;
  return <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    <label className="btn" style={{ ...look, height: 34, padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Icon n="camera" s={15} />{busy ? tl('Reading…') : tl('Photo')}{input}
    </label>
    {note}
  </div>;
}
