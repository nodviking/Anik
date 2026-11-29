// Shared pieces of the v5 pages: the case's files and subjects from the unit server, the Files and Subject
// selectors (kept in the address so a view can be shared), citations, and the language picker.
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { v5, type Cite, type FilesUsed, type Headline, type V5File } from '../../lib/v5';
import { SubjectLabel, subjectOptionText } from '../SubjectLabel';
import { LANGS, setLang, t, useLang, type Key } from '../../i18n';

const BUSY = new Set(['queued', 'reading', 'detecting']);

/** The case's v5 files, refreshed every 1.5 s while any file is still being read. */
export function useV5Files(caseId: string) {
  return useQuery({
    queryKey: [caseId, 'v5files'],
    queryFn: () => v5.files(caseId),
    retry: false,
    refetchInterval: (q) => (q.state.data?.files.some((f) => BUSY.has(f.status)) ? 1500 : false),
  });
}
export const isBusy = (f: V5File) => BUSY.has(f.status);
export const hasV5 = (d: { files: V5File[] } | undefined) => !!d && d.files.length > 0;

/** Files and subject chosen on this page, from the address (files=a,b; subject=...). */
export function useScope() {
  const [sp, setSp] = useSearchParams();
  const files = useMemo(() => (sp.get('files') || '').split(',').filter(Boolean), [sp]);
  const subject = sp.get('subject') || '';
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const setMany = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    setSp(n, { replace: true });
  };
  return { files, subject, sp, set, setMany, setFiles: (ids: string[]) => set('files', ids.join(',') || null), setSubject: (v: string) => set('subject', v || null) };
}

const opLabel = (op: string | null) => (op ? (op === 'Vodafone Idea' ? t('op.vi') : op) : t('op.other'));
export const kindLabel = (k: string | null) => t(k === 'tower' ? 'kind.tower' : k === 'ipdr' ? 'kind.ipdr' : 'kind.cdr');

/** Files: All (default) or one or more files. Subject: any subject of the case, or none. */
export function ScopeBar({ files, subjects, showSubject = true }: { files: V5File[]; subjects: { value: string; label: string }[]; showSubject?: boolean }) {
  useLang();
  const s = useScope();
  const usable = files.filter((f) => f.status === 'imported');
  const toggle = (id: string) => s.setFiles(s.files.includes(id) ? s.files.filter((x) => x !== id) : [...s.files, id]);
  return (
    <div className="filterbar row" role="group" aria-label={t('scope.label')}>
      <details className="combo">
        <summary className="btn small">{t('scope.files')}: {s.files.length ? t('scope.filesN', { n: s.files.length }) : t('scope.allFiles')}</summary>
        <div className="menu" style={{ maxHeight: 320, overflow: 'auto', minWidth: 320 }}>
          <label className="check"><input type="checkbox" checked={!s.files.length} onChange={() => s.setFiles([])} /> {t('scope.allFiles')}</label>
          {usable.map((f) => (
            <label key={f.id} className="check" title={f.name}><input type="checkbox" checked={s.files.includes(f.id)} onChange={() => toggle(f.id)} /> <span className="trunc" data-data>{f.name}</span> <span className="muted small">{opLabel(f.operator)}, {kindLabel(f.kind)}</span></label>
          ))}
        </div>
      </details>
      {showSubject && (
        <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="row small">{t('scope.subject')}
            <select className="input" value={s.subject} onChange={(e) => s.setSubject(e.target.value)} aria-label={t('scope.subject')}>
              <option value="">{t('scope.anySubject')}</option>
              {subjects.map((x) => <option key={x.value} value={x.value}>{subjectOptionText(x, subjects)}</option>)}
            </select>
          </label>
          {s.subject && <SubjectLabel value={s.subject} subjects={subjects} variant="chip" />}
        </span>
      )}
    </div>
  );
}

/** Which files a result used: shown under every result, as the brief asks. */
export function UsedFiles({ used }: { used: FilesUsed[] }) {
  useLang();
  if (!used.length) return null;
  return <p className="small muted">{t('scope.used', { n: used.length })}: <span data-data>{used.slice(0, 6).map((f) => f.name).join(', ')}</span>{used.length > 6 ? ` ${t('scope.more', { n: used.length - 6 })}` : ''}</p>;
}

export function CiteLink({ c, names, caseId }: { c: Cite | null | undefined; names: Record<string, string>; caseId: string }) {
  useLang();
  if (!c) return null;
  return <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(c.file_id)}&line=${c.line}`}><span data-data>{names[c.file_id] || c.file_id}</span>, {t('rec.line')} {c.line}</Link>;
}

/** The one sentence a result says, in the officer's language. */
export function headline(h: Headline | undefined): string {
  if (!h) return '';
  const k = h.key as Key;
  if (!Object.keys(h.values || {}).length && k + 'None' in LANGS[0].cat) return t((k + 'None') as Key);
  return t(k, h.values);
}

export function LangPicker({ compact, onPick }: { compact?: boolean; onPick?: (l: 'en' | 'hi') => void }) {
  const lang = useLang();
  return (
    <label className={compact ? 'sr-only-label row small' : 'row small'}>
      <span className={compact ? 'sr-only' : ''}>{t('lang.label')}</span>
      <select className="input" value={lang} onChange={(e) => { const l = e.target.value as 'en' | 'hi'; setLang(l); onPick?.(l); }} aria-label={t('lang.label')}>
        {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select>
    </label>
  );
}

/** "Airtel call records (26 columns)" from translated parts: the unit server's layout label is English. */
export const layoutLabel = (f: { operator: string | null; family: string | null; kind?: string | null; header?: string[] | null }) =>
  t('rec.layoutName', { label: `${opLabel(f.operator)} ${kindLabel(f.family === 'ipdr' ? 'ipdr' : f.kind === 'tower' ? 'tower' : 'cdr')}`, n: (f.header || []).length });
export const fmtBytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** 2026-07-20 10:15:30 (unit server, IST) as DD-MM-YYYY HH:MM:SS in both languages. */
export const fmtTs = (v: unknown) => { const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/); return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}` : String(v ?? ''); };
export const fmtDur = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? t('dur.hm', { h, m }) : m ? t('dur.ms', { m, s: x }) : t('dur.s', { s: x }); };
