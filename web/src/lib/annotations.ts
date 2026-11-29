// Margin annotation client, route-code helpers, and citation utilities.
// Primary storage lives on the unit server (/api/cases/{caseId}/annotations); when the unit server is
// unreachable in standalone/training checks, calls fall back cleanly to the local in-memory + localStorage store.
import { apiBase, apiHeaders } from './desktop';
import { ApiError } from '../server/session';
import { annotationsLocal } from '../server/api';
import type { Cite } from './v5';
import type { Citation, MarginAnnotation, MarginTag } from '../server/types';

export type { Citation, MarginAnnotation, MarginTag };

export const MARGIN_TAGS: readonly MarginTag[] = [
  'Check timing',
  'Verify link',
  'Tower gap',
  'Device swap',
  'Follow up',
];

export interface MarginCreateInput {
  routeCode: string;
  routeUrl: string;
  targetAnchor: MarginAnnotation['targetAnchor'];
  tag?: MarginTag;
  noteText: string;
  showLeaderLine: boolean;
}

export interface MarginUpdateInput {
  tag?: MarginTag | null;
  clearTag?: boolean;
  noteText?: string;
  showLeaderLine?: boolean;
}

export interface MarginListResponse {
  annotations: MarginAnnotation[];
  datasetVersion: number;
  canWrite: boolean;
}

export interface MarginPromoteResponse {
  ok: boolean;
  target: 'board' | 'finding';
  boardId?: string;
  cardId?: string;
  findingId?: string;
  url: string;
}

export function routeCodeFor(pathname: string): string {
  if (/\/analysis\/q\/contacts$/.test(pathname)) return 'F2';
  if (/\/analysis\/q\/common$/.test(pathname)) return 'F3';
  if (/\/analysis\/q\/locations$/.test(pathname) || /\/analysis\/location$/.test(pathname)) return 'F5';
  if (/\/analysis\/q\/colocation$/.test(pathname)) return 'F6';
  if (/\/analysis\/q\/devices$/.test(pathname)) return 'F7';
  if (/\/analysis\/q\/ipdr$/.test(pathname)) return 'F8';
  if (/\/analysis\/q\/patterns$/.test(pathname)) return 'F9';
  if (/\/analysis\/q\/night$/.test(pathname)) return 'F18';
  if (/\/network$/.test(pathname)) return 'F11';
  if (/\/analysis\/compare$/.test(pathname)) return 'F21';
  if (/\/analysis\/relay$/.test(pathname)) return 'F22';
  if (/\/analysis\/silence$/.test(pathname)) return 'F23';
  if (/\/analysis\/overlap$/.test(pathname)) return 'F24';
  if (/\/analysis\/territory$/.test(pathname)) return 'F25';
  if (/\/analysis$/.test(pathname)) return 'F1';
  if (/\/records$/.test(pathname)) return 'E1';
  if (/\/evidence\/[^/]+$/.test(pathname)) return 'D3';
  return 'F1';
}

export function isMarginSupportedPath(pathname: string): boolean {
  return /^\/cases\/[^/]+\/(analysis|network|records)(\/|$)/.test(pathname);
}

export function citeToCitation(c: Cite | null | undefined): Citation | null {
  if (!c || !c.file_id || c.line == null) return null;
  return { fileId: c.file_id, row: c.line };
}

export function citesToCitations(list: Array<Cite | null | undefined>): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    const converted = citeToCitation(c);
    if (!converted) continue;
    const k = `${converted.fileId}:${converted.row}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(converted);
  }
  return out;
}

export function serializeCitations(cites: Citation[]): string {
  return cites.length ? JSON.stringify(cites) : '';
}

export function parseCitations(raw: string | undefined | null): Citation[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is Citation => !!x && typeof x.fileId === 'string' && typeof x.row === 'number');
  } catch {
    return [];
  }
}

export function shortFileLabel(fileId: string, fileNames?: Record<string, string>): string {
  const name = fileNames?.[fileId];
  if (name) return name;
  const m = fileId.match(/-(F\d{3,4})-/);
  return m ? m[1] : fileId;
}

export function formatIstShort(istIso: string): string {
  const m = istIso.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]} IST` : istIso;
}

async function serverCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(apiBase() + path, {
      credentials: 'same-origin',
      ...init,
      headers: {
        'content-type': 'application/json',
        ...apiHeaders(),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError(503, 'The unit server is not reachable.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new ApiError(r.status, (j && typeof j.detail === 'string' && j.detail) || `Request refused (${r.status}).`);
  }
  return j as T;
}

export const annotationsApi = {
  async list(caseId: string): Promise<MarginListResponse> {
    try {
      return await serverCall<MarginListResponse>(`/api/cases/${encodeURIComponent(caseId)}/annotations`);
    } catch (e) {
      if (e instanceof ApiError && e.status !== 503) throw e;
      return annotationsLocal.list(caseId);
    }
  },
  async create(caseId: string, body: MarginCreateInput): Promise<MarginAnnotation> {
    try {
      return await serverCall<MarginAnnotation>(`/api/cases/${encodeURIComponent(caseId)}/annotations`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status !== 503) throw e;
      return annotationsLocal.create(caseId, body);
    }
  },
  async update(caseId: string, id: string, patch: MarginUpdateInput): Promise<MarginAnnotation> {
    try {
      return await serverCall<MarginAnnotation>(`/api/cases/${encodeURIComponent(caseId)}/annotations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(patch.noteText !== undefined ? { noteText: patch.noteText } : {}),
          ...(patch.showLeaderLine !== undefined ? { showLeaderLine: patch.showLeaderLine } : {}),
          ...(patch.tag === null || patch.clearTag ? { clearTag: true } : patch.tag !== undefined ? { tag: patch.tag } : {}),
        }),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status !== 503) throw e;
      return annotationsLocal.update(caseId, id, patch);
    }
  },
  async remove(caseId: string, id: string): Promise<{ ok: boolean; id: string }> {
    try {
      return await serverCall<{ ok: boolean; id: string }>(`/api/cases/${encodeURIComponent(caseId)}/annotations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch (e) {
      if (e instanceof ApiError && e.status !== 503) throw e;
      return annotationsLocal.remove(caseId, id);
    }
  },
  async promote(caseId: string, id: string, target: 'board' | 'finding', boardId?: string): Promise<MarginPromoteResponse> {
    try {
      return await serverCall<MarginPromoteResponse>(`/api/cases/${encodeURIComponent(caseId)}/annotations/${encodeURIComponent(id)}/promote`, {
        method: 'POST',
        body: JSON.stringify({ target, ...(boardId ? { boardId } : {}) }),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status !== 503) throw e;
      return annotationsLocal.promote(caseId, id, target, boardId);
    }
  },
};
