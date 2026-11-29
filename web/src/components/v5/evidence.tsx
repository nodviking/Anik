// v5 evidence pages: the case's files with their state, the data-quality report of one file, and the column
// mapping for a layout the unit server does not know.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { Banner, Button, KV, LinkButton, PageHead, Skeleton, ErrorState } from '../ui';
import { v5, type V5File } from '../../lib/v5';
import { FileState } from '../../routes/D2-add-evidence';
import { fmtBytes, fmtTs, kindLabel, layoutLabel } from './v5ui';
import { fmtDateTime, fromUnix } from '../../lib/format';
import { officerName } from '../../lib/api';
import { fmtNum, t, useLang, type Key } from '../../i18n';

const opName = (op: string | null) => (op === 'Vodafone Idea' ? t('op.vi') : op || t('op.other'));

export function V5Evidence({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const rows = files.reduce((a, f) => a + (f.quality?.rows || 0), 0);
  const waiting = files.filter((f) => f.status === 'needs mapping' || f.status === 'failed').length;
  return (
    <div>
      <PageHead title={t('ev.title')} sub={t('ev.sub', { n: files.length, rows })} actions={<LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={16} />}>{t('ev.add')}</LinkButton>} />
      {waiting > 0 && <Banner>{t('ev.waiting', { n: waiting })}</Banner>}
      <div className="tablewrap">
        <table>
          <thead><tr><th>{t('ev.file')}</th><th>{t('ev.operator')}</th><th>{t('ev.kind')}</th><th className="num">{t('ev.size')}</th><th>{t('ev.state')}</th></tr></thead>
          <tbody>{files.map((f) => (
            <tr key={f.id} data-anik-ref={`file:${f.id}`} data-anik-label={`${f.name} (${opName(f.operator)})`}>
              <td className="trunc" title={f.name}><Link to={`/cases/${caseId}/evidence/${f.id}`} data-data>{f.name}</Link></td>
              <td>{opName(f.operator)}</td>
              <td>{f.layout ? kindLabel(f.kind) : ''}</td>
              <td className="num">{fmtBytes(f.size)}</td>
              <td><FileState f={f} caseId={caseId} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

const SKIP: Record<string, Key> = { 'blank line': 'q.skip.blank', 'separator line': 'q.skip.sep', 'empty row': 'q.skip.empty', 'repeated header': 'q.skip.header',
  'text line (banner or footer)': 'q.skip.text', 'date or time not readable': 'q.skip.date', 'no number or IP in the row': 'q.skip.party' };

export function V5Quality({ caseId, fileId }: { caseId: string; fileId: string }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'v5file', fileId], queryFn: () => v5.file(caseId, fileId), refetchInterval: (x) => (x.state.data && ['queued', 'reading'].includes(x.state.data.status) ? 1500 : false) });
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const f = q.data, d = f.quality;
  const declaredOff = d && d.declared_total != null && d.declared_total !== d.rows;
  return (
    <div>
      <PageHead title={t('fd.title')} sub={<span data-data>{f.name}</span>} back={{ to: `/cases/${caseId}/evidence`, label: t('ev.title') }} actions={<LinkButton to={`/cases/${caseId}/records?files=${f.id}`}>{t('q.openRecords')}</LinkButton>} />
      {f.status === 'failed' && <Banner>{f.reason}</Banner>}
      {d && <Summary d={d} fileId={f.id} fileName={f.name} />}
      <details className="details" open={!d}>
      <summary>{t('fd.details')}</summary>
      <KV rows={[
        [t('q.layout'), f.layout ? `${layoutLabel(f)}, ${f.layout}` : t('q.unknown')],
        [t('q.kind'), kindLabel(f.kind)],
        [t('q.header'), t('q.headerAt', { line: f.header_line || 0, n: (f.header || []).length })],
        ...(d ? [
          [t('q.rowsRead'), t('q.rowsOf', { rows: d.rows, lines: d.data_lines, pct: Math.round(d.coverage * 1000) / 10 })],
          [t('q.declared'), d.declared_total == null ? t('q.noDeclared') : declaredOff ? t('q.declaredOff', { n: d.declared_total, rows: d.rows }) : t('q.declaredOk', { n: d.declared_total })],
          [t('q.period'), d.first ? t('range', { a: fmtTs(d.first), b: fmtTs(d.last) }) : ''],
          [t('q.outside'), d.period ? t('q.outsideN', { n: d.outside_period ?? 0, from: d.period[0], to: d.period[1] }) : t('q.noPeriod')],
          [t('q.dups'), String(d.duplicates)],
          [t('q.damaged'), d.damaged ? t('q.damagedN', { n: d.damaged }) : '0'],
          [t('q.time'), t('q.seconds', { s: d.seconds })],
        ] as [string, string][] : []),
      ]} />
      {d && (
        <div className="row" style={{ alignItems: 'flex-start', gap: 32, marginTop: 16, flexWrap: 'wrap' }}>
          <section className="section"><h2>{t('q.skipped')}</h2>
            {Object.keys(d.skipped).length ? <ul>{Object.entries(d.skipped).map(([k, n]) => <li key={k}>{SKIP[k] ? t(SKIP[k]) : k}: {n}</li>)}</ul> : <p className="muted">{t('q.none')}</p>}
          </section>
          {d.damage && Object.keys(d.damage).length > 0 && <section className="section"><h2>{t('q.dmg.title')}</h2>
            <ul>{Object.entries(d.damage).map(([k, n]) => <li key={k}>{t(k === 'number in E+ form' ? 'q.dmg.eplus' : 'q.dmg.zero', { n })}</li>)}</ul>
            <p className="small muted">{t('q.dmg.what')}</p>
          </section>}
          <section className="section"><h2>{t('q.missing')}</h2>
            {Object.keys(d.missing).length ? <ul>{Object.entries(d.missing).map(([k, n]) => <li key={k}>{t(`col.${k}` as Key)}: {n}</li>)}</ul> : <p className="muted">{t('q.none')}</p>}
          </section>
        </div>
      )}
      </details>
      <section className="section" style={{ marginTop: 16 }}>
        <h2>{t('q.custody')}</h2>
        <KV rows={[[t('q.sha'), <code key="s" className="mono small">{f.sha256}</code>], [t('q.size'), fmtBytes(f.size)], [t('q.by'), <span key="b" data-data>{f.created_by}</span>],
          [t('up.sender'), <span key="p1" data-data>{f.provenance?.sender || t('q.notGiven')}</span>], [t('up.receivedOn'), <span key="p2" data-data>{fmtTs(f.provenance?.received_on || '') || t('q.notGiven')}</span>],
          [t('up.nodal'), <span key="p4" data-data>{f.provenance?.nodal_officer || t('q.notGiven')}</span>],
          [t('up.medium'), f.provenance?.medium ? t(`up.m.${f.provenance.medium.replace(/ /g, '')}` as 'up.m.Email') : t('q.notGiven')],
          [t('up.reference'), <span key="p5" data-data>{f.provenance?.reference || t('q.notGiven')}</span>],
          ...((f.meta as { workbook?: { kind: string; sheets: { sheet: string; lines: number }[] } } | undefined)?.workbook ? [[t('q.workbook'), <span key="w" data-data>{((f.meta as { workbook: { kind: string; sheets: { sheet: string; lines: number }[] } }).workbook.sheets).map((x) => `${x.sheet} (${x.lines})`).join(', ')}</span>] as [string, React.ReactNode]] : [])]} />
        <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <HashCheck caseId={caseId} fileId={f.id} />
          <LinkButton to={`/cases/${caseId}/evidence/${f.id}/certificate`}>{t('cust.certificate')}</LinkButton>
        </div>
      </section>
      <CustodyLog caseId={caseId} fileId={f.id} />
    </div>
  );
}

/** One line an officer can read at a glance: how much was read, what was left out and whether anything is wrong. */
function Summary({ d, fileId, fileName }: { d: NonNullable<V5File['quality']>; fileId: string; fileName: string }) {
  const skipped = Object.values(d.skipped).reduce((a, n) => a + n, 0);
  const damaged = d.damaged || 0;
  const off = d.declared_total != null && d.declared_total !== d.rows;
  const bad = d.coverage < 0.98 || damaged > 0 || off || (d.outside_period ?? 0) > 0;
  const parts = [t('fd.sum.read', { rows: fmtNum(d.rows), lines: fmtNum(d.data_lines), pct: Math.round(d.coverage * 1000) / 10 })];
  if (skipped) parts.push(t('fd.sum.skipped', { n: fmtNum(skipped) }));
  if (d.duplicates) parts.push(t('fd.sum.dups', { n: fmtNum(d.duplicates) }));
  if (damaged) parts.push(t('fd.sum.damaged', { n: fmtNum(damaged) }));
  if (off) parts.push(t('fd.sum.declared', { n: fmtNum(d.declared_total ?? 0) }));
  if (d.outside_period) parts.push(t('fd.sum.outside', { n: fmtNum(d.outside_period) }));
  if (!bad) parts.push(t('fd.sum.ok'));
  return <p className={`fd-summary ${bad ? 'warn' : 'ok'}`} role="status" data-anik-ref={`file:${fileId}`} data-anik-label={fileName}>{parts.join(' ')}</p>;
}

function HashCheck({ caseId, fileId }: { caseId: string; fileId: string }) {
  const [r, setR] = useState<{ ok: boolean; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="row" style={{ gap: 8 }} aria-live="polite">
      <Button small disabled={busy} onClick={async () => { setBusy(true); try { setR(await v5.checkHash(caseId, fileId)); } finally { setBusy(false); } }}>{busy ? t('cust.checking') : t('cust.check')}</Button>
      {r && <span className={`small ${r.ok ? '' : 'status bad'}`}>{r.ok ? t('cust.same', { at: fmtDateTime(fromUnix(r.at)) }) : t('cust.changed')}</span>}
    </span>
  );
}

const EV: Record<string, Key> = { 'evidence.upload.started': 'cust.e.started', 'evidence.uploaded': 'cust.e.uploaded', 'evidence.imported': 'cust.e.imported', 'evidence.import.failed': 'cust.e.failed',
  'evidence.mapping.saved': 'cust.e.mapped', 'evidence.hash.checked': 'cust.e.hash', 'evidence.viewed': 'cust.e.viewed', 'record.viewed': 'cust.e.record', 'records.exported': 'cust.e.exported',
  'evidence.certificate.drafted': 'cust.e.cert', 'analysis.run': 'cust.e.analysis', 'assistant.question': 'cust.e.ask', 'report.exported': 'cust.e.report' };

function CustodyLog({ caseId, fileId }: { caseId: string; fileId: string }) {
  const q = useQuery({ queryKey: [caseId, 'custody', fileId], queryFn: () => v5.custody(caseId, fileId) });
  const [all, setAll] = useState(false);
  if (!q.data) return null;
  const log = q.data.log.slice().reverse();
  const shown = all ? log : log.slice(0, 12);
  return (
    <section className="section" style={{ marginTop: 16 }}>
      <h2>{t('cust.log')}</h2>
      <p className="small muted">{t('cust.logHelp')}</p>
      <div className="tablewrap"><table>
        <thead><tr><th>{t('cust.when')}</th><th>{t('cust.who')}</th><th>{t('cust.what')}</th></tr></thead>
        <tbody>{shown.map((e, i) => (
          <tr key={i}><td className="nowrap">{fmtDateTime(fromUnix(e.at))}</td><td data-data>{officerName(e.officer)}</td>
            <td>{EV[e.event] ? t(EV[e.event], { line: String(e.detail.line ?? ''), rows: String(e.detail.rows ?? '') }) : e.event}{e.event === 'evidence.hash.checked' && e.detail.ok === false ? ` ${t('cust.changed')}` : ''}</td></tr>
        ))}</tbody>
      </table></div>
      {log.length > 12 && <Button small kind="text" onClick={() => setAll(!all)}>{all ? t('cust.fewer') : t('cust.all', { n: log.length })}</Button>}
    </section>
  );
}

const MAP_FIELDS: { k: string; need?: boolean }[] = [{ k: 'target', need: true }, { k: 'other' }, { k: 'direction' }, { k: 'service' }, { k: 'date', need: true }, { k: 'time' }, { k: 'start' },
  { k: 'duration' }, { k: 'cell_first' }, { k: 'cell_last' }, { k: 'imei' }, { k: 'imsi' }, { k: 'public_ip' }, { k: 'public_port' }, { k: 'private_ip' }, { k: 'dest_ip' }, { k: 'dest_port' }, { k: 'end' }];

export function V5Mapping({ caseId, fileId }: { caseId: string; fileId: string }) {
  useLang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [caseId, 'v5file', fileId], queryFn: () => v5.file(caseId, fileId) });
  const [m, setM] = useState<Record<string, string | null> | null>(null);
  const [op, setOp] = useState('Other');
  const [fam, setFam] = useState('cdr');
  const [order, setOrder] = useState('DMY');
  const [err, setErr] = useState<string | null>(null);
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorState error={q.error} />;
  const f = q.data;
  const cur = m || f.progress?.proposed || {};
  const header = f.header || [];
  const save = async () => {
    setErr(null);
    try { await v5.mapping(caseId, fileId, { fields: cur, operator: op, family: fam, date_order: order }); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/evidence`); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <div>
      <PageHead title={t('map.title')} sub={<><span data-data>{f.name}</span>: {t('map.subRest')}</>} back={{ to: `/cases/${caseId}/evidence`, label: t('ev.title') }}
        actions={<Button kind="primary" className="main" onClick={save}>{t('map.save')}</Button>} />
      {err && <Banner>{err}</Banner>}
      <p className="small">{t('map.help')}</p>
      <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
        <label className="row small">{t('ev.operator')} <select className="input" value={op} onChange={(e) => setOp(e.target.value)}>{['Airtel', 'Jio', 'Vodafone Idea', 'BSNL', 'Other'].map((x) => <option key={x} value={x}>{opName(x)}</option>)}</select></label>
        <label className="row small">{t('map.family')} <select className="input" value={fam} onChange={(e) => setFam(e.target.value)}><option value="cdr">{t('kind.cdr')}</option><option value="ipdr">{t('kind.ipdr')}</option></select></label>
        <label className="row small">{t('map.order')} <select className="input" value={order} onChange={(e) => setOrder(e.target.value)}><option value="DMY">{t('map.dmy')}</option><option value="MDY">{t('map.mdy')}</option></select></label>
      </div>
      <div className="tablewrap" style={{ marginTop: 12 }}>
        <table>
          <thead><tr><th>{t('map.field')}</th><th>{t('map.column')}</th><th>{t('map.example')}</th></tr></thead>
          <tbody>{MAP_FIELDS.map(({ k, need }) => {
            const col = cur[k] || '';
            const i = header.indexOf(col);
            return (
              <tr key={k}>
                <td>{t(`col.${k}` as Key)}{need ? ' *' : ''}</td>
                <td><select className="input" value={col} aria-label={t(`col.${k}` as Key)} onChange={(e) => setM({ ...cur, [k]: e.target.value || null })}>
                  <option value="">{t('map.notInFile')}</option>{header.map((h) => <option key={h} value={h}>{h}</option>)}</select></td>
                <td className="mono small">{i >= 0 ? f.preview?.rows.slice(0, 3).map((r) => r.cells[i]).join(' · ') : ''}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="small muted">{t('map.reuse')}</p>
    </div>
  );
}
