// Client for the FastAPI unit server (backend/). Same origin: /api goes through the Vite proxy in development and
// the Caddy gateway in deployment. Every call carries the signed-in officer; the unit server checks role and case
// membership again. When the unit server or its model is not reachable, callers use the in-page server instead.
import { apiBase, apiHeaders } from '../lib/desktop';

export interface ModelStatus {
  endpoint?: string; model: string; keep_alive?: string; think?: boolean; up: boolean; installed: boolean; loaded: boolean;
  loaded_until?: string; vram_bytes?: number; version?: string; digest?: string; models?: string[]; error?: string; mode: 'model' | 'fallback';
  provider?: 'ollama' | 'groq'; external?: boolean;
}
export interface UnitHealth { answer_median_ms?: number | null; status: string; ai: 'model' | 'fallback'; model: ModelStatus; audit_chain?: boolean; cases: string[] }
export interface RouteChoice { choice: string; params: Record<string, unknown>; slots?: Record<string, unknown>; by: 'model' | 'router' | 'guard'; mode: 'model' | 'fallback'; ms: number; model_error?: string }
export interface UnitFile { path: string; operator: string; request: string; rows: number; manifest_rows: number; rows_match: boolean; sha256: string; hash_match: boolean; description: string }
export interface UnitToolResult<R = Record<string, unknown>> { tool: string; params: Record<string, unknown>; rows: R[]; truncated: boolean; ms: number; computed: boolean }

const HEALTH_TTL = 10_000;
let health: { at: number; v: UnitHealth | null; p?: Promise<UnitHealth | null> } = { at: 0, v: null };

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(apiBase() + path, { ...init, signal: ctl.signal, headers: { 'content-type': 'application/json', ...apiHeaders(), ...(init.headers || {}) } });
    if (!r.ok) return null;
    const j = await r.json();
    if (j && typeof j === 'object' && 'unit' in j && j.unit === 'down') return null;
    return j as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Model status for the signed-in officer (/api/status: whether Ask can use the model, which model, local or
 * external). Cached for 10 seconds; null when the unit server is not reachable or nobody is signed in. */
export function unitHealth(force = false): Promise<UnitHealth | null> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return Promise.resolve(null);
  if (!force && Date.now() - health.at < HEALTH_TTL) return health.p || Promise.resolve(health.v);
  const p = call<UnitHealth>('/api/status', {}, 2500).then((v) => { health = { at: Date.now(), v }; return v; });
  health = { at: Date.now(), v: health.v, p };
  return p;
}
/** Full health (endpoint, version, audit chain): the unit administrator only (/api/health/detail). */
export const unitHealthDetail = () => (typeof window === 'undefined' ? Promise.resolve(null) : call<UnitHealth>('/api/health/detail', {}, 2500));
/** Last known health without waiting; used by synchronous code such as the bell. */
export const lastHealth = () => health.v;
export const unitHasCase = (h: UnitHealth | null, caseId: string) => !!h && h.cases.includes(caseId);

/** Tool choice by the local model (or the unit server's router when the model fails). Allow for a cold model load. */
/** The no egress check on the unit server: last result, or run it now (about ten seconds). */
export const unitEgress = (run: boolean) => call<{ ok: boolean | null; detail: string; at: number }>(`/api/security/egress${run ? '?run=true' : ''}`, {}, run ? 200_000 : 4000);
/** Loads the local model in the background so the first question does not wait for it. */
export const unitWarm = () => call<{ warmed: boolean }>('/api/ai/warm', { method: 'POST' }, 120_000);
export const unitRoute = (caseId: string, question: string) =>
  call<RouteChoice>(`/api/cases/${encodeURIComponent(caseId)}/route`, { method: 'POST', body: JSON.stringify({ question }) }, 90_000);
export const unitTool = <R = Record<string, unknown>>(caseId: string, tool: string, params: Record<string, unknown> = {}) =>
  call<UnitToolResult<R>>(`/api/cases/${encodeURIComponent(caseId)}/tools/${tool}`, { method: 'POST', body: JSON.stringify(params) }, 20_000);
export const unitFiles = (caseId: string) =>
  call<{ case: string; files: UnitFile[]; rows: number; all_match: boolean; ms: number }>(`/api/cases/${encodeURIComponent(caseId)}/files`, {}, 20_000);

/** Summary of the last model evaluation run on the unit server (backend/tests/ai_eval/run_eval.py). */
export interface ModelEval {
  at: string; model: string; questions: number; tool_choice: string; tool_choice_pct: number; refusals: string; refusals_pct: number; pipeline_tool_choice: string;
  pipeline_tool_choice_pct: number; pipeline_refusals: string; pipeline_refusals_pct: number; answer_mean_ms: number; tool_choice_mean_ms: number; release_rule_met: boolean;
}
export const unitEval = () => call<ModelEval | Record<string, never>>('/api/ai/eval', {}, 4000).then((r) => (r && 'at' in r ? (r as ModelEval) : null));

/** Which model picks the tool for Ask: local Ollama (default) or gpt-oss-120b on Groq. The key never comes back. */
export interface AiProvider { provider: 'ollama' | 'groq'; groq_model: string; key_set: boolean; key_hint: string; external: boolean }
export type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };

export async function send<T>(path: string, body?: unknown): Promise<Outcome<T>> {
  try {
    const r = await fetch(apiBase() + path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...apiHeaders() } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.unit === 'down') return { ok: false, error: (j && typeof j.detail === 'string' && j.detail) || 'The unit server is not reachable.' };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, error: 'The unit server is not reachable.' };
  }
}
export const unitProvider = () => send<AiProvider>('/api/ai/provider');
export const unitSetProvider = async (provider: AiProvider['provider'], apiKey?: string) => {
  const r = await send<AiProvider>('/api/ai/provider', { provider, api_key: apiKey || null });
  if (r.ok) void unitHealth(true);
  return r;
};
export const unitTestProvider = () => send<{ ok: boolean; ms?: number; detail: string }>('/api/ai/provider/test', {});

/** A text body from the unit server (operator files, reference lists); null when refused or not reachable. */
export async function sendText(path: string): Promise<string | null> {
  try {
    const r = await fetch(apiBase() + path, { headers: { ...apiHeaders() } });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Add evidence on the unit server: the same intake job as the intake folder, so the refresh, What changed and the
 * briefing follow. Returns the job ID, or null when the unit server is not reachable or refused the file. */
export async function unitAddEvidence(caseId: string, name: string, bytes: Uint8Array, sha256: string): Promise<{ job_id: string } | { error: string } | null> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return null;
  try {
    const r = await fetch(`${apiBase()}/api/cases/${encodeURIComponent(caseId)}/evidence?name=${encodeURIComponent(name)}&sha256=${sha256}`,
      { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...apiHeaders() }, body: bytes as BodyInit });
    const j = await r.json().catch(() => ({}));
    if (j && j.unit === 'down') return null;
    return r.ok ? j : { error: j.detail || `The unit server refused the file (${r.status}).` };
  } catch {
    return null;
  }
}
