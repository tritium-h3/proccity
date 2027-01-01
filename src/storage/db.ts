// Cities live in IndexedDB: `cities` holds whole documents, gzipped (`pack.ts`), `index` holds the
// small { id, name, modifiedAt, bytes } rows the city list needs.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CityDoc } from '../doc/types.js';
import { pack, unpackText } from './pack.js';

export interface CityIndexEntry { id: string; name: string; modifiedAt: string; /** as it's stored */ bytes?: number }
/** a stored city: its document as gzipped JSON */
interface Stored { id: string; gz: Uint8Array<ArrayBuffer> }

interface ProccityDB extends DBSchema {
  cities: { key: string; value: Stored };
  index: { key: string; value: CityIndexEntry };
}

let dbPromise: Promise<IDBPDatabase<ProccityDB>> | null = null;
const db = () => (dbPromise ??= openDB<ProccityDB>('proccity', 1, {
  upgrade(d) {
    d.createObjectStore('cities', { keyPath: 'id' });
    d.createObjectStore('index', { keyPath: 'id' });
  },
}));

const entryOf = (doc: CityDoc, bytes: number): CityIndexEntry => ({ id: doc.id, name: doc.name, modifiedAt: doc.modifiedAt, bytes });

export async function listCities(): Promise<CityIndexEntry[]> {
  const all = await (await db()).getAll('index');
  return all.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export async function loadCity(id: string): Promise<CityDoc | undefined> {
  const v = await (await db()).get('cities', id);
  return v && JSON.parse(await unpackText(v.gz)) as CityDoc;
}

export async function saveCity(doc: CityDoc): Promise<void> {
  // Packed before the transaction opens: one left waiting on other work commits itself.
  const gz = await pack(doc);
  const tx = (await db()).transaction(['cities', 'index'], 'readwrite');
  await Promise.all([tx.objectStore('cities').put({ id: doc.id, gz }), tx.objectStore('index').put(entryOf(doc, gz.byteLength)), tx.done]);
}

export async function deleteCity(id: string): Promise<void> {
  const tx = (await db()).transaction(['cities', 'index'], 'readwrite');
  await Promise.all([tx.objectStore('cities').delete(id), tx.objectStore('index').delete(id), tx.done]);
}

const LAST_KEY = 'proccity:lastCity';
export function getLastCityId(): string | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}
export function setLastCityId(id: string): void {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* storage unavailable: just don't remember */ }
}
