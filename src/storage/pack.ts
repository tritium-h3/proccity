// Cities are saved as gzipped JSON, in IndexedDB and as downloads (2026-12-12-buildings-stage-design.md:
// seed 1 is 62 MB of JSON and 6.8 MB gzipped). Packing is no slower than IndexedDB's own structured
// clone of the document (about 0.9 s at seed 1), and unpacking is faster.

import type { CityDoc } from '../doc/types.js';

const pipe = async (bytes: BlobPart, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** The document as gzipped JSON. */
export async function pack(doc: CityDoc): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(JSON.stringify(doc), new CompressionStream('gzip'));
}

/** gzip's magic number */
export const isGzip = (b: Uint8Array) => b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b;

/** The text of a saved city, gzipped or plain. */
export async function unpackText(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return isGzip(bytes) ? new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip'))) : new TextDecoder().decode(bytes);
}
