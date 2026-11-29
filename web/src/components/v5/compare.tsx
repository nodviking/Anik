// Compare: two or more files, two subjects or two date ranges side by side. Differences first, then what the
// sides share (numbers, towers, IMEIs).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty, ErrorState, PageHead, Skeleton } from '../ui';
import { v5, type V5File } from '../../lib/v5';
import { fmtTs } from './v5ui';
import { SubjectLabel, resolveSubject, subjectOptionText } from '../SubjectLabel';
import { AnalyseFrame, MarginHeaderActions } from '../AnalyseFrame';
import { annotatableProps } from '../MarginAnnotator';
import { t, useLang, type Key } from '../../i18n';

type Mode = 'files' | 'subjects' | 'dates';
type Side = { files: string[]; subject: string; from: string; to: string };
const blank = (): Side => ({ files: [], subject: '', from: '', to: '' });

export function V5Compare({ caseId, files, subjects }: { caseId: string; files: V5File[]; subjects: { value: string; label: string }[] }) {
  useLang();
  const [mode, setMode] = useState<Mode>('files');
  const [sides, setSides] = useState<Side[]>([blank(), blank()]);
  const [asked, setAsked] = useState<Record<string, unknown>[] | null>(null);
  const q = useQuery({ queryKey: [caseId, 'v5cmp', asked], queryFn: () => v5.compare(caseId, asked!), enabled: !!asked });
  const imported = files.filter((f) => f.status === 'imported');
  const upd = (i: number, v: Partial<Side>) => setSides(sides.map((s, k) => (k === i ? { ...s, ...v } : s)));
  const ready = sides.every((s) => (mode === 'files' ? s.files.length : mode === 'subjects' ? s.subject : s.from && s.to));
  const run = () => setAsked(sides.map((s) => (mode === 'files' ? { files: s.files } : mode === 'subjects' ? { subject: s.subject } : { from: s.from, to: s.to })));
  const label = (i: number) => {
    const s = sides[i];
    return mode === 'files' ? s.files.map((id) => imported.find((f) => f.id === id)?.name).join(', ') : mode === 'subjects' ? (s.subject ? resolveSubject(s.subject, subjects).fullText : '') : t('range', { a: s.from, b: s.to });
  };
  return (
    <AnalyseFrame>
      <PageHead title={t('aq.compare')} sub={t('cp.sub')} back={{ to: `/cases/${caseId}/analysis`, label: t('an.title') }} actions={<MarginHeaderActions />} />
      <div className="seg" role="tablist">
        {(['files', 'subjects', 'dates'] as Mode[]).map((m) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setSides([blank(), blank()]); setAsked(null); }}>{t(`cp.${m}` as Key)}</button>)}
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginTop: 12 }}>
        {sides.map((s, i) => (
          <fieldset key={i} className="section" style={{ flex: 1, minWidth: 260 }}>
            <legend style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{t('cp.side', { n: i + 1 })}</span>
              {sides.length > 2 && (
                <button type="button" className="btn text small" style={{ minHeight: 24, padding: '0 6px' }} onClick={() => { setSides(sides.filter((_, k) => k !== i)); setAsked(null); }}>
                  {t('cp.removeSide')}
                </button>
              )}
            </legend>
            {mode === 'files' && (
              <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 4 }}>
                {imported.map((f) => <label key={f.id} className="check small"><input type="checkbox" checked={s.files.includes(f.id)} onChange={() => upd(i, { files: s.files.includes(f.id) ? s.files.filter((x) => x !== f.id) : [...s.files, f.id] })} /> <span className="trunc" data-data>{f.name}</span></label>)}
              </div>
            )}
            {mode === 'subjects' && <select className="input" aria-label={t('scope.subject')} value={s.subject} onChange={(e) => upd(i, { subject: e.target.value })}><option value="">{t('scope.anySubject')}</option>{subjects.map((x) => <option key={x.value} value={x.value}>{subjectOptionText(x, subjects)}</option>)}</select>}
            {mode === 'dates' && <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}><label className="small">{t('flt.from')}<input type="date" className="input" value={s.from} onChange={(e) => upd(i, { from: e.target.value })} /></label><label className="small">{t('flt.to')}<input type="date" className="input" value={s.to} onChange={(e) => upd(i, { to: e.target.value })} /></label></div>}
          </fieldset>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <Button onClick={() => setSides([...sides, blank()])} disabled={sides.length >= 4}>{t('cp.addSide')}</Button>
        <Button kind="primary" className="main" disabled={!ready} onClick={run}>{t('cp.run')}</Button>
      </div>
      {!asked ? <Empty text={t('cp.how')} /> : q.isLoading ? <Skeleton /> : q.error || !q.data ? <ErrorState error={q.error} /> : (
        <section style={{ marginTop: 16 }}>
          <h2>{t('cp.differences')}</h2>
          {q.data.differences.length ? <ul>{q.data.differences.map((x) => <li key={x.metric}>{t(`cp.m.${x.metric}` as Key)}: {x.values.map((v, i) => `${label(i) || t('cp.side', { n: i + 1 })} ${v}`).join(' · ')}</li>)}</ul> : <p className="muted">{t('cp.noDiff')}</p>}
          {q.data.only_in.map((nums, i) => nums.length > 0 && <p key={i} className="small">{t('cp.onlyIn', { side: label(i) || t('cp.side', { n: i + 1 }) })}: <span className="row" style={{ gap: 6, flexWrap: 'wrap', display: 'inline-flex' }}>{nums.slice(0, 30).map((n) => <SubjectLabel key={n} value={n} subjects={subjects} variant="chip" />)}</span></p>)}
          <div className="tablewrap"><table>
            <thead><tr><th>{t('cp.metric')}</th>{q.data.sides.map((_, i) => <th key={i}>{label(i) || t('cp.side', { n: i + 1 })}</th>)}</tr></thead>
            <tbody>
              <tr {...annotatableProps({ kind: 'row', selectorKey: `compare:${mode}:rows`, label: t('cp.m.rows') })}><th>{t('cp.m.rows')}</th>{q.data.sides.map((s, i) => <td key={i} className="num">{s.rows}</td>)}</tr>
              <tr {...annotatableProps({ kind: 'row', selectorKey: `compare:${mode}:range`, label: t('cp.range') })}><th>{t('cp.range')}</th>{q.data.sides.map((s, i) => <td key={i} className="small">{t('range', { a: fmtTs(s.first), b: fmtTs(s.last) })}</td>)}</tr>
              <tr {...annotatableProps({ kind: 'row', selectorKey: `compare:${mode}:inout`, label: t('cp.inout') })}><th>{t('cp.inout')}</th>{q.data.sides.map((s, i) => <td key={i} className="num">{s.in_out}</td>)}</tr>
              <tr {...annotatableProps({ kind: 'row', selectorKey: `compare:${mode}:night`, label: t('cp.m.night') })}><th>{t('cp.m.night')}</th>{q.data.sides.map((s, i) => <td key={i} className="num">{s.night}</td>)}</tr>
              <tr {...annotatableProps({ kind: 'row', selectorKey: `compare:${mode}:top`, label: t('cp.top') })}><th>{t('cp.top')}</th>{q.data.sides.map((s, i) => <td key={i} className="small"><span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{s.top.slice(0, 5).map((x) => <span key={x.number} className="nowrap"><SubjectLabel value={x.number} subjects={subjects} variant="chip" /> ({x.events})</span>)}</span></td>)}</tr>
            </tbody>
          </table></div>
          <h2>{t('cp.shared')}</h2>
          <p>{t('cp.commonNumbers', { n: q.data.common_numbers.length })}: <span className="row" style={{ gap: 8, flexWrap: 'wrap', display: 'inline-flex' }}>{q.data.common_numbers.slice(0, 40).map((n) => <SubjectLabel key={n} value={n} subjects={subjects} variant="chip" />)}</span></p>
          <p>{t('cp.commonTowers', { n: q.data.common_towers.length })}: <span className="mono small">{q.data.common_towers.slice(0, 40).join(', ')}</span></p>
          <p>{t('cp.commonImeis', { n: q.data.common_imeis.length })}: <span className="mono small">{q.data.common_imeis.slice(0, 40).join(', ')}</span></p>
        </section>
      )}
    </AnalyseFrame>
  );
}
