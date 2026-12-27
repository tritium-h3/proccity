// Cities are saved as gzipped JSON, in IndexedDB and as downloads (2026-12-12-buildings-stage-design.md:
// seed 1 is 62 MB of JSON and 6.8 MB gzipped). Packing is no slower than IndexedDB's own structured
// clone of the document (about 0.9 s at seed 1), and unpacking is faster.

import type { CityDoc, RegionNode } from '../doc/types.js';

const pipe = async (bytes: BlobPart, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** The document's JSON in pieces, together exactly `JSON.stringify(doc)`: a region's children are written
 *  one by one, so no piece takes long however large the city. */
export function* jsonPieces(doc: CityDoc): Generator<string> {
  function* region(n: RegionNode): Generator<string> {
    // a lot and what's on it at once: the walk down to every fence would cost more than it saves
    if (n.kind === 'lot' || !n.children.length) { yield JSON.stringify(n); return; }
    yield* object(n, 'children', function* () {
      yield '[';
      for (let i = 0; i < n.children.length; i++) { if (i) yield ','; yield* region(n.children[i]); }
      yield ']';
    });
  }
  /** An object's fields in order, one of them written by `inner`. */
  function* object<T extends object>(o: T, field: keyof T & string, inner: () => Generator<string>): Generator<string> {
    let sep = '{';
    for (const [k, v] of Object.entries(o)) {
      if (k !== field) { const text = JSON.stringify(v); if (text !== undefined) { yield `${sep}${JSON.stringify(k)}:${text}`; sep = ','; } continue; }
      yield `${sep}${JSON.stringify(k)}:`;
      yield* inner();
      sep = ',';
    }
    yield sep === '{' ? '{}' : '}';
  }
  yield* object(doc, 'tree', () => region(doc.tree));
}

/** How long packing holds the page at a time, ms (a share of a frame, where frames are slow), and how much text is gathered before it's compressed. */
const SLICE = 6, SHARE = 0.25, CHUNK = 1 << 17;
const breathe = () => new Promise<void>(r => setTimeout(r, 0));

/** The document as gzipped JSON, worked at in slices so the page stays responsive (a city is changed by
 *  replacing its parts, never in place, so this one stays as it was). A hidden page doesn't wait. */
export async function pack(doc: CityDoc): Promise<Uint8Array<ArrayBuffer>> {
  const gzip = new CompressionStream('gzip'), out = new Response(gzip.readable).arrayBuffer();
  const writer = gzip.writable.getWriter(), encoder = new TextEncoder();
  let text = '', since = performance.now(), slice = SLICE;
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  for (const piece of jsonPieces(doc)) {
    text += piece;
    if (text.length >= CHUNK) { await writer.write(encoder.encode(text)); text = ''; }
    const now = performance.now();
    if (now - since > slice && !hidden()) { await breathe(); since = performance.now(); slice = Math.max(SLICE, SHARE * (since - now)); }
  }
  await writer.write(encoder.encode(text));
  await writer.close();
  return new Uint8Array(await out);
}

/** gzip's magic number */
export const isGzip = (b: Uint8Array) => b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b;

/** The text of a saved city, gzipped or plain. */
export async function unpackText(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return isGzip(bytes) ? new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip'))) : new TextDecoder().decode(bytes);
}
