import { useState } from 'react';
import { scanOdometer } from '../lib/odoscan.ts';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';

type Props = {
  ai: (req: { prompt: string; json?: boolean; temperature?: number; image?: string }) => Promise<{ text?: string; error?: string }>;
  aiEnabled: boolean;
  onReading: (reading: string) => void;
  disabled?: boolean;
};

/** Camera/photo input shared by odometer fields. The owner always reviews the reading before saving. */
export function OdometerCamera({ ai, aiEnabled, onReading, disabled }: Props) {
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
  return <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    <label className="btn" style={{ height: 34, padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: busy || disabled ? 'progress' : 'pointer', opacity: busy || disabled ? .6 : 1 }}>
      <Icon n="camera" s={15} />{busy ? tl('Reading…') : tl('Photo')}
      <input type="file" accept="image/*" capture="environment" disabled={busy || disabled} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void scan(file); }} style={{ display: 'none' }} />
    </label>
    {message && <span role="status" style={{ flex: '1 1 180px', fontSize: 12, lineHeight: 1.4, color: busy ? 'var(--mut)' : 'var(--mut)' }}>{message}</span>}
  </div>;
}
