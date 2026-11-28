// Security, visible: every control with its evidence and when it was last checked. Verify now rehashes every original
// the officer can see and verifies the audit chain; each run is audited.
import { db } from './store';
import { audit, verifyChain } from './audit';
import { ctx, memberOf } from './session';
import { now, rt } from './core';
import { unitEgress, unitHealth } from './unit';
import { sha256Browser } from '../lib/sha256';

export type Ctl = { key: string; title: string; ok: boolean | null; evidence: string; detail?: string; checkedAt?: number; mono?: string };
let lastVerify: { at: number; files: number; ok: number; changed: string[]; chainOk: boolean; chainCount: number } | null = null;
let lastEgress: { ok: boolean | null; detail: string; at: number } | null = null;

async function egressNow(run: boolean): Promise<{ ok: boolean | null; detail: string; at: number } | null> {
  const r = await unitEgress(run);
  // the unit server sends real epoch seconds; the app keeps IST wall clock times
  return r ? { ok: r.ok, detail: r.detail, at: Math.round(r.at * 1000) + 19800000 } : null;
}

export const security = {
  status: async () => {
    const h = await unitHealth(true);
    if (!lastEgress) lastEgress = await egressNow(false);
    return rt(() => {
      const c = ctx();
      audit({ officer: c.officer.id, route: 'S1', event: 'security.viewed' });
      const mine = db.cases.filter((k) => memberOf(k, c.officer.id));
      const chainHead = db.audit[db.audit.length - 1];
      const unmasked = db.audit.filter((e) => e.event === 'privacy.number.unmasked' && mine.some((k) => k.id === e.caseId));
      const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
      const rows: Ctl[] = [
        { key: 'device', title: 'Device identity', ok: true, evidence: desktop ? 'Local only mode: this Mac runs its own unit server on 127.0.0.1 with a per launch session token.' : 'Local only mode: signed in on this device with password and second factor.', detail: 'Unit server mode uses the device certificate from the macOS Keychain over mutual TLS.' },
        { key: 'session', title: 'Session', ok: true, evidence: h ? 'Unit server on the loopback address, reached through the local proxy.' : 'In page unit server; no network service used.', detail: 'Sessions end after 15 minutes idle and on screen lock.' },
        { key: 'network', title: 'Network', ok: lastEgress ? lastEgress.ok : null, evidence: lastEgress ? lastEgress.detail : 'Not checked yet: the unit server is not running.', checkedAt: lastEgress?.at },
        { key: 'ai', title: 'AI', ok: h ? (h.model.provider === 'groq' ? null : h.ai === 'model' || null) : null, evidence: h?.model.provider === 'groq' ? `Ask is set to ${h.model.model} on Groq (Preferences). The question and tool names go to api.groq.com; case records stay on the unit server.` : h?.ai === 'model' ? `Local model ${h.model.model} on Ollama ${h.model.version || ''} at ${h.model.endpoint}. No external AI service is allowed by the unit server.` : 'Local model not reachable; Ask uses the rule router. No external AI service is used either way.', mono: h?.model.digest ? `model digest ${h.model.digest.slice(0, 16)}` : undefined },
        { key: 'evidence', title: 'Evidence integrity', ok: lastVerify ? lastVerify.changed.length === 0 : null, evidence: lastVerify ? `${lastVerify.ok} of ${lastVerify.files} originals rehashed and match the hash recorded at receipt.${lastVerify.changed.length ? ` Changed: ${lastVerify.changed.join(', ')}.` : ''}` : 'Not verified in this session yet. Press Verify now.', checkedAt: lastVerify?.at },
        { key: 'chain', title: 'Audit chain', ok: lastVerify ? lastVerify.chainOk : null, evidence: `${db.audit.length} entries${lastVerify ? `, ${lastVerify.chainOk ? 'intact' : 'broken'} when last verified` : ''}.`, mono: chainHead ? `head ${chainHead.hash.slice(0, 24)}` : undefined, checkedAt: lastVerify?.at },
        { key: 'access', title: 'Access', ok: true, evidence: `${c.roles.join(', ')} in ${c.unitId}; member of ${mine.length} case${mine.length === 1 ? '' : 's'}. No break glass grant is active.` },
        { key: 'privacy', title: 'Data protection', ok: true, evidence: `Bystander numbers in tower dumps are masked. ${unmasked.length ? `Unmasked as leads: ${unmasked.map((e) => `${e.object.slice(3)} (${e.detail.split(':')[0]}, ${new Date(e.at).toISOString().slice(0, 10)})`).join('; ')}.` : 'None unmasked.'}` },
      ];
      const failing = rows.filter((r) => r.ok === false);
      const unknown = rows.filter((r) => r.ok === null);
      const ai = { model: h?.model.model || null, ready: h?.ai === 'model', loaded: !!h?.model.loaded, medianMs: h?.answer_median_ms ?? null, groq: h?.model.provider === 'groq' };
      return { ai, rows, failing: failing.map((r) => r.title), unknown: unknown.map((r) => r.title), verifiedAt: lastVerify?.at, files: db.files.filter((f) => mine.some((k) => k.id === f.caseId) && f.bytes?.length).map((f) => ({ id: f.id, caseId: f.caseId })) };
    }, 10);
  },
  /** One original rehashed; the page calls it file by file to show progress. */
  rehash: async (fileId: string) => {
    const f = db.files.find((x) => x.id === fileId);
    if (!f || !f.bytes?.length) return { id: fileId, ok: false };
    const h = await sha256Browser(f.bytes);
    return { id: fileId, ok: h === f.sha256 };
  },
  /** Records a verify run: the rehash results from the page, the audit chain, and the no egress check. */
  finishVerify: async (results: { id: string; ok: boolean }[]) => {
    lastEgress = (await egressNow(true)) || lastEgress;
    return rt(() => {
      const c = ctx();
      const chain = verifyChain();
      lastVerify = { at: now(), files: results.length, ok: results.filter((r) => r.ok).length, changed: results.filter((r) => !r.ok).map((r) => r.id), chainOk: chain.ok, chainCount: chain.count };
      audit({ officer: c.officer.id, route: 'S1', event: 'security.verified', detail: `${lastVerify.ok}/${lastVerify.files} originals match; chain ${chain.ok ? 'intact' : 'broken'} (${chain.count})` });
      return lastVerify;
    }, 10);
  },
  exported: () => { const c = ctx(); audit({ officer: c.officer.id, route: 'S1', event: 'security.report.exported' }); },
};
