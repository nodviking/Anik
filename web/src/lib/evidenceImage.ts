// Image evidence as a data URL for the board and the lightbox: drawn from the stored bytes, so what the officer sees
// is exactly what was hashed at receipt.
import { db } from '../server/store';

const cache = new Map<string, string>();
export function evidenceImage(fileId: string | undefined): string | undefined {
  if (!fileId) return undefined;
  if (cache.has(fileId)) return cache.get(fileId);
  const f = db.files.find((x) => x.id === fileId && x.type === 'Image');
  if (!f || !f.bytes?.length) return undefined;
  let bin = '';
  for (let i = 0; i < f.bytes.length; i += 0x8000) bin += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
  const url = `data:${f.mime || 'image/png'};base64,${btoa(bin)}`;
  cache.set(fileId, url);
  return url;
}
export const imageFiles = (caseId: string) => db.files.filter((f) => f.caseId === caseId && f.type === 'Image' && f.status !== 'Excluded');

/** Card sizes by kind: subjects largest, findings and images next, numbers, places and notes smallest. */
export const CARD_SIZE: Record<string, [number, number]> = {
  subject: [240, 168], finding: [264, 120], image: [200, 232], summary: [312, 168], place: [240, 96], device: [216, 96],
  shared: [200, 96], number: [200, 96], note: [200, 96], person: [216, 96], linked: [216, 96], pattern: [240, 96], record: [216, 96], most_connected: [240, 120], timeline: [240, 96],
};
