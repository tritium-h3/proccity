// Download / open a city as a file: gzipped JSON (`pack.ts`), the most direct "reproducible" save and
// the path to a Blender export later. Opening takes plain JSON too.

import type { CityDoc } from '../doc/types.js';
import { CityDocError, parseCityDoc } from '../doc/validate.js';
import { pack, unpackText } from './pack.js';

export function cityToJson(doc: CityDoc): string {
  return JSON.stringify(doc, null, 2);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'city';

export async function downloadCity(doc: CityDoc): Promise<void> {
  const url = URL.createObjectURL(new Blob([await pack(doc)], { type: 'application/gzip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug(doc.name)}.proccity.json.gz`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Parse and validate; the import becomes a new city. Throws CityDocError. */
export function importCity(text: string, newId: string, now: string): CityDoc {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CityDocError("Not a valid city: the file isn't JSON");
  }
  return { ...parseCityDoc(json), id: newId, modifiedAt: now };
}

/** Import then save; nothing is written unless the file validates. */
export async function importCityAndSave(
  text: string,
  deps: { save: (doc: CityDoc) => Promise<void>; newId: string; now: string },
): Promise<CityDoc> {
  const doc = importCity(text, deps.newId, deps.now);
  await deps.save(doc);
  return doc;
}

/** A city file's text, gzipped or plain. */
export async function readFileText(file: File): Promise<string> {
  return unpackText(new Uint8Array(await file.arrayBuffer()));
}
