// The PMTiles reader against tile ids from the spec and a small archive built here byte by byte.
import { describe, expect, it } from 'vitest';
import { PMTiles, parseDirectory, zxyToTileId, type RangeSource } from './pmtiles';

const varint = (n: number) => { const out: number[] = []; while (n >= 0x80) { out.push((n % 128) | 0x80); n = Math.floor(n / 128); } out.push(n); return out; };
function directory(entries: { tileId: number; offset: number; length: number; runLength: number }[]) {
  const b: number[] = [...varint(entries.length)];
  let last = 0; for (const e of entries) { b.push(...varint(e.tileId - last)); last = e.tileId; }
  for (const e of entries) b.push(...varint(e.runLength));
  for (const e of entries) b.push(...varint(e.length));
  entries.forEach((e, i) => b.push(...varint(i > 0 && e.offset === entries[i - 1].offset + entries[i - 1].length ? 0 : e.offset + 1)));
  return new Uint8Array(b);
}
const gzip = async (t: Uint8Array) => new Uint8Array(await new Response(new Blob([t as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
async function archive(tiles: Uint8Array[], tileIds: number[], gzipTiles: boolean) {
  const data = gzipTiles ? await Promise.all(tiles.map(gzip)) : tiles;
  let off = 0; const entries = data.map((t, i) => { const e = { tileId: tileIds[i], offset: off, length: t.length, runLength: 1 }; off += t.length; return e; });
  // the last tile repeats for two ids (run length)
  entries[entries.length - 1].runLength = 2;
  const root = directory(entries);
  const h = new Uint8Array(127); const v = new DataView(h.buffer);
  h.set([...'PMTiles'].map((c) => c.charCodeAt(0))); h[7] = 3;
  const rootOff = 127, dataOff = rootOff + root.length;
  v.setBigUint64(8, BigInt(rootOff), true); v.setBigUint64(16, BigInt(root.length), true);
  v.setBigUint64(56, BigInt(dataOff), true); v.setBigUint64(64, BigInt(off), true);
  h[97] = 1; h[98] = gzipTiles ? 2 : 1; h[99] = 1; h[100] = 0; h[101] = 2;
  const all = new Uint8Array(dataOff + off); all.set(h); all.set(root, rootOff); let p = dataOff; for (const t of data) { all.set(t, p); p += t.length; }
  return all;
}
const mem = (b: Uint8Array): RangeSource => ({ get: async (o, l) => b.slice(o, o + l) });

describe('PMTiles reader', () => {
  it('tile ids follow the Hilbert curve of the spec', () => {
    expect([zxyToTileId(0, 0, 0), zxyToTileId(1, 0, 0), zxyToTileId(1, 0, 1), zxyToTileId(1, 1, 1), zxyToTileId(1, 1, 0), zxyToTileId(2, 0, 0)]).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('reads a directory with delta ids and contiguous offsets', () => {
    const e = [{ tileId: 3, offset: 0, length: 10, runLength: 1 }, { tileId: 7, offset: 10, length: 5, runLength: 1 }, { tileId: 9, offset: 40, length: 2, runLength: 3 }];
    expect(parseDirectory(directory(e))).toEqual(e);
  });
  it('returns tiles, run length repeats, and null for missing tiles', async () => {
    const enc = new TextEncoder();
    const p = new PMTiles(mem(await archive([enc.encode('zero'), enc.encode('one-two')], [0, 1], true)));
    expect(new TextDecoder().decode((await p.getTile(0, 0, 0))!)).toBe('zero');
    expect(new TextDecoder().decode((await p.getTile(1, 0, 0))!)).toBe('one-two');
    expect(new TextDecoder().decode((await p.getTile(1, 0, 1))!)).toBe('one-two');
    expect(await p.getTile(1, 1, 1)).toBeNull();
    expect(await p.getTile(5, 0, 0)).toBeNull();
  });
  it('refuses a file that is not PMTiles', async () => {
    await expect(new PMTiles(mem(new Uint8Array(200))).getHeader()).rejects.toThrow('Not a PMTiles archive.');
  });
});
