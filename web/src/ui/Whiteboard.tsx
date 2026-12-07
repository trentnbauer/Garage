import { useEffect, useRef, useState } from 'react';
import { convertToExcalidrawElements, Excalidraw, serializeAsJSON } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { Store } from '../lib/store.ts';

type Api = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>['excalidrawAPI']>>[0];
type Init = React.ComponentProps<typeof Excalidraw>['initialData'];
type Scene = { elements: Parameters<typeof serializeAsJSON>[0]; appState: Parameters<typeof serializeAsJSON>[1]; files: Parameters<typeof serializeAsJSON>[2] };

const dataUrl = (b: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
const size = (src: string) => new Promise<[number, number]>(ok => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok([800, 600]); i.src = src; });

/** A task's Excalidraw whiteboard, saved on the server a moment after each change. `add` puts photos on it to draw over. */
export default function Whiteboard({ store, vid, taskId, add, onAdded }: { store: Store; vid: string; taskId: string; add: string[]; onAdded: () => void }) {
  const url = `/api/vehicles/${encodeURIComponent(vid)}/tasks/${encodeURIComponent(taskId)}/whiteboard`;
  const [init, setInit] = useState<Init | null>(null), [err, setErr] = useState(''), [api, setApi] = useState<Api | null>(null);
  const last = useRef(''), pending = useRef(''), timer = useRef(0);

  useEffect(() => {
    let live = true;
    store.api('GET', url).then(r => {
      if (!live) return;
      if (!r.ok) { setErr(r.json.error || 'Couldn’t load the whiteboard.'); return; }
      const s = (r.json as { scene?: Scene | null }).scene;
      if (s) last.current = serializeAsJSON(s.elements, s.appState, s.files, 'database');
      setInit(s ? { ...s, scrollToContent: true } : {});
    });
    return () => { live = false; };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (json: string) => { store.api('PUT', url, JSON.parse(json)).then(r => setErr(r.ok ? '' : r.json.error || 'Couldn’t save the whiteboard.')); };
  // Flush a pending save when the tab or dialog closes.
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); save(pending.current); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!api || !add.length) return;
    (async () => {
      let y = Math.max(0, ...api.getSceneElements().map(e => e.y + e.height)) + 40;
      for (const src of add) {
        try {
          const blob = await (await fetch(src)).blob(), id = crypto.randomUUID(), [w, h] = await size(src), k = Math.min(1, 900 / w);
          api.addFiles([{ id: id as never, dataURL: (await dataUrl(blob)) as never, mimeType: blob.type as never, created: Date.now() }]);
          api.updateScene({ elements: [...api.getSceneElements(), ...convertToExcalidrawElements([{ type: 'image', fileId: id as never, x: 0, y, width: w * k, height: h * k }])] });
          y += h * k + 40;
        } catch (e) { setErr('Couldn’t add a photo: ' + (e as Error).message); }
      }
      api.scrollToContent(undefined, { fitToContent: true });
      onAdded();
    })();
  }, [api, add]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!init) return <div style={{ padding: 20, fontSize: 13, color: err ? 'var(--down)' : 'var(--mut)' }}>{err || 'Loading the whiteboard…'}</div>;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minHeight: 420 }}>
    <div style={{ flex: 1, minHeight: 420, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--line2)' }}>
      <Excalidraw theme="dark" initialData={init} excalidrawAPI={setApi} UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
        onChange={(els, st, files) => {
          const json = serializeAsJSON(els, st, files, 'database');
          if (json === last.current) return;
          last.current = pending.current = json;
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => { timer.current = 0; save(json); }, 1200);
        }} />
    </div>
    {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
  </div>;
}
