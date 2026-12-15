// Uploads go to the server's file store; the demo build keeps them in memory as data URLs.
import type { FileRef } from './model.ts';
import { DEMO } from './store.ts';

/** Downscale an image to at most `max` px on its longest side, as a JPEG. */
export function shrink(file: File, max = 1800, q = 0.82): Promise<Blob> {
  return new Promise((ok, fail) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      cv.toBlob(b => (b ? ok(b) : fail(new Error(tl('Couldn’t read that image.')))), 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error(tl('Couldn’t read that image.'))); };
    img.src = url;
  });
}

export const dataUrl = (b: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(b); });

/** Upload a file (images are resized first). Throws an Error with a message fit to show. */
/** Videos are kept as uploaded (no shrinking) and play in the browser. */
export const isVideo = (type?: string) => /^video\//.test(type || '');
export const isAudio = (type?: string) => /^audio\//.test(type || '');

export async function upload(file: File, maxPx = 1800): Promise<FileRef> {
  const isImg = /^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type);
  const body: Blob = isImg ? await shrink(file, maxPx) : file;
  const type = isImg ? 'image/jpeg' : file.type || 'application/octet-stream';
  const at = new Date().toISOString();
  if (DEMO) return { id: Math.random().toString(36).slice(2), name: file.name, type, size: body.size, src: await dataUrl(body), at };
  const r = await fetch('/api/files', { method: 'POST', headers: { 'content-type': type, 'x-file-name': encodeURIComponent(file.name) }, body, credentials: 'same-origin' }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  // No JSON error means something in front of Garage (a reverse proxy or tunnel) answered, or the connection dropped.
  if (!r) throw new Error(tl('Couldn’t upload {name} ({fmtSize}): the connection dropped. A proxy or tunnel in front of Garage may limit upload size.', { name: file.name, fmtSize: fmtSize(body.size) }));
  if (!r.ok) throw new Error(j.error || (r.status === 413 ? tl('{name} ({fmtSize}) is too large for a proxy or tunnel in front of Garage. Raise its upload limit, or upload a smaller file.', { name: file.name, fmtSize: fmtSize(body.size) }) : tl('Couldn’t upload {name} (error {status}).', { name: file.name, status: r.status })));
  return j as FileRef;
}

import { fmtSize } from './model.ts';
import { tl } from './i18n.ts';

export { fmtSize };
