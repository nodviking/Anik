// C11 Case settings and closure: each change explains its effect first. Deletion is never available here.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { settings } from '../lib/api';
import { Button, Confirm, Load, PageHead, Status, useApi, KV } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';
import { officerName } from '../lib/api';
import type { CaseStatus } from '../server/types';

const STATUSES: [CaseStatus, string][] = [
  ['Active', 'Members work normally; files, analyses and findings can change.'],
  ['Under review', 'Members can read and comment; supervisors review reports.'],
  ['Charge sheet filed', 'Subject labels may use "accused"; the case stays open for court questions.'],
];
export default function CaseSettings() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'settings'], () => settings.get(caseId));
  const qc = useQueryClient();
  const [st, setSt] = useState<CaseStatus | null>(null);
  const [hold, setHold] = useState<'place' | 'release' | null>(null);
  const [cross, setCross] = useState(false);
  const [close, setClose] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  return (
    <Load q={q}>{(d) => {
      const closed = d.c.status === 'Closed' || d.c.status === 'Archived';
      return (
        <>
          <PageHead title="Case settings and closure" sub="Every change here has legal consequences, so each one explains its effect before it is applied." />
          <div className="grid">
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">01</span>Status</h2>
              <p>Current: <Status s={d.c.status} quiet={d.c.status !== 'Active'} /></p>
              <ul className="list-ruled">{STATUSES.map(([s, why]) => <li key={s} className="item"><div className="grow"><strong>{s}</strong><div className="small muted">{why}</div></div>{!closed && d.c.status !== s && (d.isLead || d.isSv) && <Button small onClick={() => setSt(s)}>Change to {s}</Button>}</li>)}</ul>
            </section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">02</span>Legal hold</h2>
              <p>A legal hold prevents any deletion until a supervisor releases it, regardless of retention.</p>
              {d.c.legalHold ? <><KV rows={[['Placed by', officerName(d.c.legalHold.by)], ['On', fmtDateTime(d.c.legalHold.at)], ['Reason', d.c.legalHold.reason]]} />{d.isSv && <Button style={{ marginTop: 12 }} onClick={() => setHold('release')}>Release legal hold</Button>}{!d.isSv && <p className="why">Only a supervisor can release the hold.</p>}</> : <Button onClick={() => setHold('place')}>Place legal hold</Button>}
            </section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">03</span>Retention</h2>
              <KV rows={[['Policy', 'Closure plus one year (state policy)'], ['Closed on', d.c.closedAt ? fmtDate(d.c.closedAt) : 'Not closed'], ['Earliest deletion date', d.c.retentionDate ? fmtDate(d.c.retentionDate) : 'Set at closure'], ['Deletion', 'Only through the retention process with two approvals (Administration, Retention)']]} />
            </section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">04</span>Cross-case matching</h2>
              <p>{d.c.crossCase ? 'On. Identifiers of this case can be suggested to other cases of the unit as counts only.' : 'Off. This case is not counted in lookups or suggestions elsewhere.'}</p>
              {!closed && <Button onClick={() => setCross(true)}>{d.c.crossCase ? 'Switch off cross-case matching' : 'Switch on cross-case matching'}</Button>}
              <p className="small muted" style={{ marginTop: 8 }}>Switch it off for sensitive cases, for example cases involving minors.</p>
            </section>
            <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">05</span>Close the case</h2>
              <p>Closing needs all findings verified or rejected, a final report and a closure reason. The case becomes read-only and the retention clock starts. Bystander numbers are pseudonymised at closure.</p>
              {d.missing.length > 0 && <><p><strong>This case cannot be closed yet:</strong></p><ul>{d.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}
              {!closed && <Button onClick={() => setClose(true)}>{d.isSv ? 'Close case' : 'Request closure from supervisor'}</Button>}
            </section>
          </div>
          {st && <Confirm title={`Change the status of ${caseId} to ${st}?`} body={<p>{STATUSES.find((x) => x[0] === st)![1]}</p>} action={`Change to ${st}`} reason onClose={() => setSt(null)} onConfirm={async (r) => { await settings.setStatus(caseId, st, r); refresh(); }} />}
          {hold && <Confirm title={hold === 'place' ? `Place a legal hold on ${caseId}?` : `Release the legal hold on ${caseId}?`} body={<p>{hold === 'place' ? 'No file, record or report of this case can be deleted while the hold exists.' : 'Retention rules apply again from today.'}</p>} action={hold === 'place' ? 'Place legal hold' : 'Release legal hold'} reason onClose={() => setHold(null)} onConfirm={async (r) => { await settings.hold(caseId, hold === 'place', r); refresh(); }} />}
          {cross && <Confirm title={`${d.c.crossCase ? 'Switch off' : 'Switch on'} cross-case matching for ${caseId}?`} body={<p>{d.c.crossCase ? 'Lookups and suggestions in other cases stop counting this case.' : 'Identifiers of this case become visible to other cases as counts.'}</p>} action={d.c.crossCase ? 'Switch off' : 'Switch on'} reason onClose={() => setCross(false)} onConfirm={async (r) => { await settings.crossCase(caseId, !d.c.crossCase, r); refresh(); }} />}
          {close && <Confirm title={`Close ${caseId}?`} body={<>{d.missing.length > 0 && <><p><strong>Missing before closure:</strong></p><ul>{d.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}<p>The case becomes read-only for every member. The retention clock starts today.</p></>} action={d.isSv ? 'Close case' : 'Send closure request'} reason reasonLabel="Closure reason" onClose={() => setClose(false)} onConfirm={async (r) => { if (d.isSv) await settings.close(caseId, r); else await settings.requestClose(caseId, r); refresh(); }} />}
        </>
      );
    }}</Load>
  );
}
