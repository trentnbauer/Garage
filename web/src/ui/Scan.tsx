import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Modal } from './Dialog.tsx';
import { tl } from '../lib/i18n.ts';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'data_matrix'];
type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** The browser's own barcode reader where it has one (Chrome, Edge, Android); otherwise a WebAssembly one, loaded only when needed. */
async function detector(): Promise<Detector> {
  const N = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> } }).BarcodeDetector;
  if (N) { const ok = await N.getSupportedFormats().catch(() => [] as string[]); const f = FORMATS.filter(x => ok.includes(x)); if (f.length) return new N({ formats: f }); }
  const url = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.6/dist/es/ponyfill.js/+esm';
  const mod = await import(/* @vite-ignore */ url);
  return new mod.BarcodeDetector({ formats: FORMATS });
}

/** Reads one barcode with the camera, or takes one typed in (or from a USB or Bluetooth scanner, which types it). */
export function ScanDialog({ onCode, onClose, sub }: { onCode: (code: string) => void; onClose: () => void; sub?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState(tl('Starting the camera…')), [typed, setTyped] = useState('');
  const done = useRef(onCode); done.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false, t = 0;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(tl('This browser can’t use the camera here. Camera access needs the page open over HTTPS.'));
        const [s, det] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), detector()]);
        stream = s; if (stop) return;
        const v = video.current!; v.srcObject = s; await v.play();
        setMsg(tl('Point the camera at the barcode.'));
        const tick = async () => {
          if (stop) return;
          const hit = v.readyState >= 2 ? (await det.detect(v).catch(() => []))[0]?.rawValue?.trim() : '';
          if (hit && !stop) { stop = true; done.current(hit); return; }
          t = window.setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        const m = e instanceof Error ? e.message : '';
        setMsg(/denied|NotAllowed/i.test(m + (e as { name?: string })?.name) ? tl('Camera access was blocked. Allow it in the browser, or type the number below.') : m || tl('Couldn’t start the camera. Type the number below.'));
      }
    })();
    return () => { stop = true; clearTimeout(t); stream?.getTracks().forEach(x => x.stop()); };
  }, []);
  const submit = (e: FormEvent) => { e.preventDefault(); if (typed.trim()) onCode(typed.trim()); };
  return (
    <Modal title={tl('Scan a barcode')} sub={sub} onClose={onClose} width={480}>
      <video ref={video} muted playsInline aria-label={tl('Camera')} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 14, background: 'var(--card2)' }} />
      <span role="status" className="mut" style={{ fontSize: 13 }}>{msg}</span>
      <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
        <input className="field mono" aria-label={tl('Barcode number')} placeholder={tl('Or type the number')} inputMode="numeric" value={typed} onChange={e => setTyped(e.target.value)} />
        <button type="submit" className="btn" disabled={!typed.trim()}>{tl('Use')}</button>
      </form>
    </Modal>
  );
}
