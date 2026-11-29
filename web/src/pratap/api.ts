// AI Inspector Pratap: calls to the unit server. Page context is sent as structured data, never a screenshot; the
// unit server re-checks every row, finding and number against the case and the officer's role.
import { call, post } from '../lib/v5';

export interface ProofRow { file_id: string; file?: string; line: number | null; version?: number; time?: string | null; text?: string; other?: string }
export interface Cell { value: string; cite: ProofRow | null }
export interface PTable { cols: { key: string; label: string }[]; rows: (string | number | null | Cell)[][]; bar?: number; cells?: boolean }
export interface PSection { title: string; badge?: string; rows: [string, string][] }
export interface PAnswer {
  lang: 'en' | 'hi'; layout: 'number' | 'yesno' | 'ranked' | 'time' | 'place' | 'links' | 'compare' | 'timeline' | 'explain' | 'nothing' | 'clarify' | 'standout' | 'refuse' | 'dossier';
  answer: string; big?: string; yesno?: boolean; sentences?: string[]; closing?: string;
  sections?: PSection[];
  proof: { rows: ProofRow[]; count: number; records?: Record<string, string> | null };
  limits: string[]; next: string[]; notes?: string[]; coverage?: string; reading?: string[]; plan_words?: string[]; try?: string;
  table?: PTable | null; chart?: { kind: 'bar' | 'hour' | 'day'; points: { label: string; value: number }[] } | null;
  map?: { points: { cell: string; lat: number | null; lon: number | null; label: string; count: number; first: string; last: string }[] };
  links?: { nodes: { id: string }[]; edges: { a: string; b: string; n: number }[] };
  compare?: { title: string; rows: string[][] }[]; timeline?: { time: string; text: string; cell?: string | null; cite: ProofRow }[];
  clarify?: { question: string; choices: { label: string; question: string }[] };
  explain?: { title: string; parts?: string[]; next?: string; full?: string; example?: string; related?: string[] };
  source?: { kind: string; id: string; label: string };
  how?: { by: string; provider?: string; model_error?: string; ms?: number; masked?: boolean };
  carried?: { key: string; label: string }[]; context_used?: { key: string; label: string }[]; steps?: string[];
  conversation_id?: string; turn?: number; facts?: { text: string; cite: { file_id: string; file?: string; line: number | null } }[];
  validator?: string[];
}
export interface PItem { ref: string; label: string; mark?: number }
export interface PContext { path: string; route?: string; filters?: Record<string, string>; items: PItem[] }
export interface Conv { id: string; title: string; created: number; updated: number; turns: number }
export interface Term { id: string; short: string; en: { full: string; meaning: string; example: string }; hi: { full: string; meaning: string; example: string }; related: string[]; columns: string[] }
export interface Glossary { terms: Term[]; pages: { id: string; path: string; en: { title: string; what: string; parts: string[]; next: string }; hi: { title: string; what: string; parts: string[]; next: string } }[] }

const c = (id: string) => encodeURIComponent(id);
export const pratapApi = {
  ask: (caseId: string, question: string, conversation_id: string | null, context: PContext, drop: string[]) =>
    post<PAnswer>(`/api/v5/cases/${c(caseId)}/pratap/ask`, { question, conversation_id, context, drop }),
  explain: (question: string, context: PContext) => post<PAnswer>('/api/v5/pratap/explain', { question, context }),
  conversations: (caseId: string) => call<Conv[]>(`/api/v5/cases/${c(caseId)}/pratap/conversations`),
  conversation: (caseId: string, id: string) => call<{ id: string; turns: { n: number; question: string; answer: PAnswer }[] }>(`/api/v5/cases/${c(caseId)}/pratap/conversations/${c(id)}`),
  saveMarks: (caseId: string, items: PItem[], note: string, path: string) => post<{ id: string; items: number }>(`/api/v5/cases/${c(caseId)}/pratap/marks`, { items, note, path }),
  glossary: () => call<Glossary>('/api/v5/glossary'),
  columns: (caseId: string) => call<{ columns: Record<string, string | null>; normalised: Record<string, string> }>(`/api/v5/cases/${c(caseId)}/columns`),
};
