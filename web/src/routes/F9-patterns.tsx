// F9 Patterns to check: rules with visible thresholds, never "suspicious".
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { analysis, officerName } from '../lib/api';
import { Button, Confirm, Field, Load, PageHead, SidePanel, Tabs, useApi, Status } from '../components/ui';
import { Cites, PinButton, citesOf } from '../components/evidence';
import { RecordTable } from './E1-records-explorer';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
import type { Thresholds } from '../server/types';

export default function Patterns() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'patterns'], () => analysis.patterns(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [tab, setTab] = useState('open');
  const [open, setOpen] = useState<string | null>(null);
  const [dis, setDis] = useState<string | null>(null);
  const [t, setT] = useState<Thresholds | null>(null);
  return (
    <Load q={q}>{(d) => {
      const th = t || d.t;
      const list = d.rows.filter((p) => (tab === 'open' ? !p.dismissed : p.dismissed));
      const cur = d.rows.find((p) => p.id === open);
      const canEdit = d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'AN');
      const num = (k: keyof Thresholds, label: string, unit: string) => <Field label={label} id={k}><span className="row"><input id={k} className="input" style={{ width: 90 }} inputMode="numeric" disabled={!canEdit} value={th[k]} onChange={(e) => setT({ ...th, [k]: +e.target.value.replace(/\D/g, '') || 0 })} /><span className="small">{unit}</span></span></Field>;
      return (
        <>
          <PageHead title="Patterns to check" sub="Behaviour that often deserves a closer look. Each pattern is a rule with visible thresholds; results are reproducible from the thresholds printed on every export." />
          <div className="grid">
            <div className="span-8">
              <Tabs active={tab} onChange={setTab} items={[{ key: 'open', label: 'Patterns to check', count: d.rows.filter((p) => !p.dismissed).length }, { key: 'dismissed', label: 'Dismissed', count: d.rows.filter((p) => p.dismissed).length }]} />
              <ul className="list-ruled panel stagger" style={{ padding: '0 16px' }}>{list.map((p) => <li key={p.id} className="item" style={{ alignItems: 'flex-start', paddingTop: 12, paddingBottom: 12 }}>
                <div className="grow"><div className="label">{p.kind}</div><div style={{ fontSize: 17 }}>{p.sentence}</div><Cites cites={citesOf(p.records)} max={2} title={p.sentence} />{p.dismissed && <div className="small muted">Dismissed: {d.dismissed.find((x) => x.id === p.id)?.reason} ({officerName(d.dismissed.find((x) => x.id === p.id)?.by)})</div>}</div>
                <span className="row"><Button small onClick={() => setOpen(p.id)}>Open records</Button>{canEdit && !p.dismissed && <><PinButton small caseId={caseId} card={{ kind: 'pattern', title: 'Pattern to check', lines: [p.sentence], citations: citesOf(p.records), ref: p.id }} /><Button small kind="text" onClick={() => setDis(p.id)}>Dismiss</Button></>}</span>
              </li>)}{list.length === 0 && <li className="item muted">{tab === 'open' ? 'No patterns at current thresholds.' : 'Nothing dismissed.'}</li>}</ul>
            </div>
            <aside className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Thresholds for this case</h2>
              {num('nightStart', 'Night starts at', 'hours (24 hour)')}{num('nightEnd', 'Night ends at', 'hours')}{num('nightShare', 'Night activity when at least', 'percent of records')}
              {num('burstMin', 'Burst: at least', 'records to one number')}{num('burstHours', 'Burst: within', 'hours')}{num('silenceDays', 'Silence: no records for', 'days')}
              {num('newContactMin', 'New contact: at least', 'records')}{num('oneWayMin', 'One-way contact: at least', 'records, all one direction')}{num('colocGap', 'Co-location gap', 'minutes')}
              {canEdit && <Button kind="primary" disabled={!t} onClick={async () => { await analysis.setThresholds(caseId, t!); setT(null); qc.invalidateQueries({ queryKey: [caseId] }); }}>Apply thresholds</Button>}
              <p className="small muted" style={{ marginTop: 8 }}>Applying recalculates every pattern and is logged. <Status s="Unverified" quiet /></p>
            </aside>
          </div>
          {cur && <SidePanel title={cur.kind} onClose={() => setOpen(null)}><p>{cur.sentence}</p><p className="small muted">{cur.records.length} records, first {fmtDateTime(cur.records[0]?.start_ts)}.</p><RecordTable caseId={caseId} rows={cur.records} /></SidePanel>}
          {dis && <Confirm title="Dismiss this pattern?" body={<p>It moves to Dismissed with your reason and stays visible there.</p>} action="Dismiss pattern" reason onClose={() => setDis(null)} onConfirm={async (r) => { await analysis.dismissPattern(caseId, dis, r); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </>
      );
    }}</Load>
  );
}
