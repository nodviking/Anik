import { describe, expect, it } from 'vitest';
import { Sha256, sha256Bytes } from './sha256';

describe('incremental SHA-256', () => {
  it('matches the one-shot hash for any chunking', () => {
    const data = new Uint8Array(200_003).map((_, i) => (i * 31 + 7) & 255);
    const want = sha256Bytes(data);
    for (const step of [1, 63, 64, 65, 4096, 77_777, 200_003]) {
      const h = new Sha256();
      for (let i = 0; i < data.length; i += step) h.update(data.subarray(i, i + step));
      expect(h.hex()).toBe(want);
    }
    expect(new Sha256().hex()).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});
