// The PS03 dataset files as received (data/ps03, read only). Loaded on demand as raw text so their bytes, and so their
// SHA-256, are exactly those in MANIFEST.csv.
const RAW = import.meta.glob('../../../../data/ps03/{02_cdr,05_tower_dump,04_reference}/**/*.csv', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const MANIFEST = import.meta.glob('../../../../data/ps03/MANIFEST.csv', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const BRIEF = import.meta.glob('../../../../data/ps03/01_case_brief/case_brief.md', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

export interface Ps03File { path: string; name: string; text: string; manifest?: { records: number; sha256: string; type: string; description: string } }
const rel = (k: string) => k.replace(/^.*data\/ps03\//, '');

export async function manifest() {
  const text = await Object.values(MANIFEST)[0]();
  const [, ...lines] = text.trim().split(/\r?\n/);
  const out = new Map<string, { records: number; sha256: string; type: string; description: string }>();
  for (const l of lines) {
    const m = l.match(/^([^,]+),("(?:[^"]|"")*"|[^,]*),([^,]*),([0-9a-f]{64}),[^,]*,(.*)$/);
    if (m) out.set(m[1], { type: m[2].replace(/^"|"$/g, ''), records: +m[3] || 0, sha256: m[4], description: m[5].replace(/^"|"$/g, '') });
  }
  return out;
}
export async function loadFiles(folder?: '02_cdr' | '05_tower_dump' | '04_reference'): Promise<Ps03File[]> {
  const man = await manifest();
  const keys = Object.keys(RAW).filter((k) => !folder || rel(k).startsWith(folder)).sort();
  return Promise.all(keys.map(async (k) => { const path = rel(k); return { path, name: path.split('/').pop()!, text: await RAW[k](), manifest: man.get(path) }; }));
}
export async function brief() { return Object.values(BRIEF)[0](); }
