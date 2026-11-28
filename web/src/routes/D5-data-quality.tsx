// D5 Data quality report: nothing is dropped silently.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { evidence, officerName } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, Stats, useApi } from '../components/ui';
import { fmtDateTime, fmtInt } from '../lib/format';
import { useSession } from '../shells/session';
import type { Flag } from '../server/types';
import { V5Quality } from '../components/v5/evidence';

const L: Record<string, [string, string]> = {
  duplicate: ['Exact duplicates', 'The row repeats an earlier row byte for byte. Not counted unless kept.'],
  invalid_date: ['Invalid dates', 'The date does not exist, for example 31/02/26. The row cannot be placed in time.'],
  out_of_scope: ['Outside the permitted scope', 'The date or number falls outside the legal authority. Not used until you decide.'],
  missing_cell: ['Missing cell ID', 'No cell in the row. The record counts but cannot be placed on a map.'],
  unknown_tower: ['Cell not in the tower list', 'The cell ID is not in reference data. Import the tower list in Reference data.'],
  imei_check_failed: ['IMEI check digit fails', 'The 15th digit does not validate. Flagged, not corrected.'],
  impossible_duration: ['Impossible duration', 'Negative or longer than six hours.'],
};
function LegacyDataQuality() {
  const { caseId = '', fileId = '' } = useParams();
  const q = useApi([caseId, 'quality', fileId], () => evidence.quality(caseId, fileId));
  const qc = useQueryClient();
  const s = useSession();
  const [dec, setDec] = useState<{ flag: Flag; choice: 'keep' | 'exclude' | 'correct' } | null>(null);
  return (
    <Load q={q}>{(d) => {
      const can = d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'AN');
      return (
        <>
          <PageHead title="Data quality report" sub={<>{d.f.id} {d.f.name}. Every problem found while cleaning, and what was kept, corrected or set aside.</>} actions={<Button kind="primary" icon={<Printer size={16} />} onClick={() => { evidence.exportQuality(caseId, fileId); window.print(); }}>Export report</Button>} />
          <div className="print-head"><span>{caseId} · {d.f.id} {d.f.name}</span><span>SHA-256 {d.f.sha256}</span></div>
          <Stats items={[{ v: fmtInt(d.total), l: 'rows received' }, { v: fmtInt(d.f.rowsClean), l: 'rows used in analysis' }, ...d.problems.map((p) => ({ v: fmtInt(p.count), l: L[p.flag]?.[0] || p.flag }))]} />
          <section className="panel flush" style={{ marginTop: 24 }}>
            <table className="t"><thead><tr><th><button>Problem</button></th><th className="num"><button>Rows</button></th><th><button>Example rows</button></th><th><button>Decision</button></th><th><button>Action</button></th></tr></thead><tbody>
              {d.problems.map((p) => <tr key={p.flag}>
                <td><strong>{L[p.flag]?.[0]}</strong><div className="small muted">{L[p.flag]?.[1]}</div></td>
                <td className="num">{fmtInt(p.count)}</td>
                <td>{p.examples.map((r) => <Link key={r.row_no} className="cite plain" style={{ marginRight: 4 }} to={`/cases/${caseId}/evidence/${fileId}/preview?row=${r.row_no}`}>#{r.row_no}</Link>)}</td>
                <td className="small">{p.decision ? <>{p.decision.choice === 'keep' ? 'Kept as flagged' : p.decision.choice === 'exclude' ? 'Excluded from analysis' : `Corrected to ${p.decision.corrected}`}, {officerName(p.decision.by)}, {fmtDateTime(p.decision.at)}<div className="muted">{p.decision.reason}</div></> : p.flag === 'out_of_scope' ? <Link to={`/cases/${caseId}/legal`}>Decide in Legal</Link> : 'No decision yet'}</td>
                <td>{can && p.flag !== 'out_of_scope' && <span className="row"><Button small onClick={() => setDec({ flag: p.flag as Flag, choice: 'keep' })}>Keep as flagged</Button><Button small onClick={() => setDec({ flag: p.flag as Flag, choice: 'exclude' })}>Exclude</Button>{p.flag === 'invalid_date' && <Button small kind="text" onClick={() => setDec({ flag: p.flag as Flag, choice: 'correct' })}>Record correction</Button>}</span>}</td>
              </tr>)}
              {d.problems.length === 0 && <tr><td colSpan={5} style={{ padding: 16 }}>No problems found in this file.</td></tr>}
            </tbody></table>
          </section>
          <section className="panel" style={{ marginTop: 24 }}>
            <h2 style={{ marginBottom: 8 }}>Automatic normalisations</h2>
            <ul>
              <li>Numbers converted to E.164: +91 and ten digits. Leading 0 and 91 removed; the typed form stays in the original row.</li>
              <li>Times read as {d.f.dateFormat === 'MDY' ? 'MM-DD-YYYY' : d.f.dateFormat === 'YMD' ? 'YYYY-MM-DD' : 'DD-MM-YYYY'} and stored in IST (+05:30), as stated by the operator.</li>
              <li>Durations in seconds; SMS duration set to 0.</li>
              <li>Call types mapped to MO, MT, SMS-O and SMS-T; direction taken from the target number.</li>
              <li>Cell IDs trimmed; IMEI kept as 15 digits, check digit validated and flagged, not corrected.</li>
            </ul>
            <p className="small muted">Manual corrections never overwrite the original value; both are stored and shown. Excluded rows remain visible in Rows as received with the reason.</p>
          </section>
          {dec && <DecideDialog caseId={caseId} fileId={fileId} {...dec} onClose={() => setDec(null)} onDone={() => qc.invalidateQueries({ queryKey: [caseId] })} />}
        </>
      );
    }}</Load>
  );
}
function DecideDialog({ caseId, fileId, flag, choice, onClose, onDone }: { caseId: string; fileId: string; flag: Flag; choice: 'keep' | 'exclude' | 'correct'; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(''), [corr, setCorr] = useState('28/02/26'), [err, setErr] = useState<string | null>(null);
  const verb = choice === 'keep' ? 'Keep' : choice === 'exclude' ? 'Exclude' : 'Correct';
  return <Dialog title={`${verb} all rows flagged "${L[flag][0]}"?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await evidence.decide(caseId, fileId, flag, choice, reason, choice === 'correct' ? corr : undefined); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>{verb} rows</Button></>}>
    <p>{choice === 'keep' ? 'The rows stay flagged and visible.' : choice === 'exclude' ? 'The rows stop counting in analysis. They stay stored and visible in Rows as received.' : 'The corrected value is stored next to the original; the original is never overwritten.'} A new dataset version is created. Your name, the time and the reason are recorded.</p>
    {choice === 'correct' && <Field label="Corrected date (DD/MM/YY)" id="cd"><input id="cd" className="input mono" value={corr} onChange={(e) => setCorr(e.target.value)} /></Field>}
    <Field label="Reason" required id="dr" error={err}><textarea id="dr" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}

export default function DataQuality() {
  const { caseId = '', fileId = '' } = useParams();
  if (/-F\d{3}-[0-9a-f]{4}$/.test(fileId)) return <V5Quality caseId={caseId} fileId={fileId} />;
  return <LegacyDataQuality />;
}
