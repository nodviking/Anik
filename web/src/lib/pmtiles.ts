// A small PMTiles v3 reader for the offline basemap. Reads the archive by byte ranges from the unit server
// (never from the internet), walks the root and leaf directories, and returns one tile's bytes.
// Spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md (read at build time, not fetched at run time).

export interface RangeSource { get(offset: number, length: number): Promise<Uint8Array> }
export interface Header {
  rootOffset: number; rootLength: number; metaOffset: number; metaLength: number; leafOffset: number; leafLength: number;
  dataOffset: number; dataLength: number; internalCompression: number; tileCompression: number; tileType: number;
  minZoom: number; maxZoom: number; bounds: [number, number, number, number]; centerZoom: number; center: [number, number];
}
interface Entry { tileId: number; offset: number; length: number; runLength: number }

const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true));
const i32e7 = (v: DataView, o: number) => v.getInt32(o, true) / 1e7;

export function parseHeader(b: Uint8Array): Header {
  if (b.length < 127 || String.fromCharCode(...b.slice(0, 7)) !== 'PMTiles') throw new Error('Not a PMTiles archive.');
  if (b[7] !== 3) throw new Error(`PMTiles version ${b[7]} is not supported; version 3 is.`);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    rootOffset: u64(v, 8), rootLength: u64(v, 16), metaOffset: u64(v, 24), metaLength: u64(v, 32), leafOffset: u64(v, 40), leafLength: u64(v, 48),
    dataOffset: u64(v, 56), dataLength: u64(v, 64), internalCompression: b[97], tileCompression: b[98], tileType: b[99], minZoom: b[100], maxZoom: b[101],
    bounds: [i32e7(v, 102), i32e7(v, 106), i32e7(v, 110), i32e7(v, 114)], centerZoom: b[118], center: [i32e7(v, 119), i32e7(v, 123)],
  };
}

function readVarint(b: Uint8Array, pos: { i: number }): number {
  let result = 0, shift = 1, byte: number;
  do { byte = b[pos.i++]; result += (byte & 0x7f) * shift; shift *= 128; } while (byte & 0x80);
  return result;
}

export function parseDirectory(b: Uint8Array): Entry[] {
  const p = { i: 0 };
  const n = readVarint(b, p);
  const e: Entry[] = Array.from({ length: n }, () => ({ tileId: 0, offset: 0, length: 0, runLength: 0 }));
  let last = 0;
  for (let k = 0; k < n; k++) { last += readVarint(b, p); e[k].tileId = last; }
  for (let k = 0; k < n; k++) e[k].runLength = readVarint(b, p);
  for (let k = 0; k < n; k++) e[k].length = readVarint(b, p);
  for (let k = 0; k < n; k++) { const v = readVarint(b, p); e[k].offset = v === 0 && k > 0 ? e[k - 1].offset + e[k - 1].length : v - 1; }
  return e;
}

/** Tile id of z/x/y on the Hilbert curve, as in the spec. */
export function zxyToTileId(z: number, x: number, y: number): number {
  let acc = 0;
  for (let t = 0; t < z; t++) acc += 4 ** t;
  const n = 2 ** z;
  let d = 0, rx: number, ry: number;
  for (let s = n / 2; s >= 1; s /= 2) {
    rx = (x & s) > 0 ? 1 : 0; ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return acc + d;
}

function findEntry(entries: Entry[], tileId: number): Entry | null {
  let lo = 0, hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = tileId - entries[mid].tileId;
    if (c > 0) lo = mid + 1; else if (c < 0) hi = mid - 1; else return entries[mid];
  }
  if (hi >= 0) { const e = entries[hi]; if (e.runLength === 0 || tileId - e.tileId < e.runLength) return e; }
  return null;
}

async function decompress(b: Uint8Array, kind: number): Promise<Uint8Array> {
  if (kind === 0 || kind === 1) return b;
  if (kind !== 2) throw new Error(`Compression ${kind} is not supported; none and gzip are.`);
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export class PMTiles {
  private header: Promise<Header>;
  private dirs = new Map<string, Promise<Entry[]>>();
  constructor(private src: RangeSource) { this.header = src.get(0, 127).then(parseHeader); }
  getHeader() { return this.header; }
  private dir(offset: number, length: number, comp: number) {
    const k = `${offset}:${length}`;
    if (!this.dirs.has(k)) this.dirs.set(k, this.src.get(offset, length).then((b) => decompress(b, comp)).then(parseDirectory));
    return this.dirs.get(k)!;
  }
  /** The tile's bytes, decompressed, or null when the archive has no such tile. */
  async getTile(z: number, x: number, y: number): Promise<Uint8Array | null> {
    const h = await this.header;
    if (z < h.minZoom || z > h.maxZoom) return null;
    const id = zxyToTileId(z, x, y);
    let off = h.rootOffset, len = h.rootLength;
    for (let depth = 0; depth < 4; depth++) {
      const e = findEntry(await this.dir(off, len, h.internalCompression), id);
      if (!e) return null;
      if (e.runLength > 0) return decompress(await this.src.get(h.dataOffset + e.offset, e.length), h.tileCompression);
      off = h.leafOffset + e.offset; len = e.length;
    }
    throw new Error('PMTiles directory is deeper than 3 levels.');
  }
}

/** Byte ranges over HTTP from the unit server. */
export const httpSource = (url: string): RangeSource => ({
  async get(offset, length) {
    const r = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (!r.ok) throw new Error(`Map tiles could not be read (${r.status}).`);
    const b = new Uint8Array(await r.arrayBuffer());
    return r.status === 206 ? b : b.slice(offset, offset + length);
  },
});
