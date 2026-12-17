// The garage kept on this device, so Garage opens and takes edits with no signal. IndexedDB, since a garage can outgrow localStorage.
import type { Garage } from './model.ts';

/** base: the server's copy last seen; mine: with this device's edits; pending: edits not yet sent. */
export interface Kept { me: string; version: number; base: Garage; mine: Garage; pending: number }

const KEY = 'garage';
const db = () => new Promise<IDBDatabase>((ok, fail) => {
  const r = indexedDB.open('garage-offline', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
});
const tx = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest) => db().then(d => new Promise<T>((ok, fail) => {
  const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result as T); r.onerror = () => fail(r.error);
}));

// Storage can be off (private windows) or full: the app then works as before, online only.
export const readKept = () => tx<Kept | undefined>('readonly', s => s.get(KEY)).catch(() => undefined);
export const keep = (k: Kept) => tx('readwrite', s => s.put(k, KEY)).catch(() => {});
export const forget = () => tx('readwrite', s => s.delete(KEY)).catch(() => {});
