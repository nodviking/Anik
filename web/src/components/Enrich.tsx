// Labelled reference values beside records ("Handset (from IMEI TAC list v1)"). They come from the unit server's
// versioned reference lists and never change a record.
import { auto, type Enrichment } from '../server/automation';
import { useAuto } from './automation';

export function useEnrichment(caseId: string) {
  return useAuto(['enrichment', caseId], () => auto.enrichment(caseId)).data;
}

/** One labelled line for identifiers in a text or a list, or nothing when the lists have no entry for them. */
export function EnrichLine({ e, imeis = [], numbers = [] }: { e: Enrichment | null | undefined; imeis?: string[]; numbers?: string[] }) {
  if (!e || e.none) return null;
  const parts: string[] = [];
  const im = imeis.filter((i) => e.imei[i]).map((i) => `${i.slice(0, 8)}…: ${e.imei[i]}`);
  if (im.length) parts.push(`${e.labels.tac}: ${im.join('; ')}`);
  const nu = numbers.filter((n) => e.number[n]).map((n) => `${n}: ${e.number[n]}`);
  if (nu.length) parts.push(`${e.labels.number_series}: ${nu.join('; ')}`);
  return parts.length ? <p className="small muted enrich">{parts.join('. ')}</p> : null;
}

export const idsIn = (text: string) => ({ imeis: text.match(/\b\d{14,15}\b/g) || [], numbers: (text.match(/\b\d{10}\b/g) || []).filter((n) => !/^\d{14,15}$/.test(n)) });
