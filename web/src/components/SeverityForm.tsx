// Severity inputs and the suggested level with its reasons. Used on New case and in Case settings.
import { useMemo } from 'react';
import { severity } from '../lib/api';
import { Field } from './ui';
import { SevChip } from '../shells/Shells';
import type { Severity, SeverityInputs } from '../server/types';

export function SeverityInputsForm({ caseId, inputs, setInputs, level, setLevel, reason, setReason }: { caseId?: string; inputs: SeverityInputs; setInputs: (i: SeverityInputs) => void; level: Severity; setLevel: (l: Severity) => void; reason: string; setReason: (r: string) => void }) {
  const sug = useMemo(() => (caseId ? severity.suggest(caseId, inputs) : null), [caseId, inputs]);
  return (
    <div>
      <div className="formgrid">
        <Field label="Amount involved, rupees" id="sv-amt"><input id="sv-amt" className="input" inputMode="numeric" value={inputs.amount ?? ''} onChange={(e) => setInputs({ ...inputs, amount: +e.target.value.replace(/\D/g, '') || undefined })} /></Field>
        <Field label="Number of victims" id="sv-vic"><input id="sv-vic" className="input" inputMode="numeric" value={inputs.victims ?? ''} onChange={(e) => setInputs({ ...inputs, victims: +e.target.value.replace(/\D/g, '') || undefined })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={!!inputs.vulnerable} onChange={(e) => setInputs({ ...inputs, vulnerable: e.target.checked })} />Vulnerable victims: minors or senior citizens</label>
      <label className="check"><input type="checkbox" checked={!!inputs.threat} onChange={(e) => setInputs({ ...inputs, threat: e.target.checked })} />Threat to life</label>
      <label className="check"><input type="checkbox" checked={!!inputs.interstate} onChange={(e) => setInputs({ ...inputs, interstate: e.target.checked })} />Spread across states</label>
      {sug && <div className="panel grey" style={{ margin: '16px 0' }}>
        <div className="row-between"><strong>Suggested</strong><SevChip s={sug.level} /></div>
        <ul className="small body2" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{sug.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <div className="small muted" style={{ marginTop: 6 }}>{sug.points} points. S1 at 8 or more, S2 at 5, S3 at 2.</div>
      </div>}
      <div className="formgrid">
        <Field label="Severity" id="sv-lvl" help="A change to S1 is approved by a supervisor."><select id="sv-lvl" className="input" value={level} onChange={(e) => setLevel(e.target.value as Severity)}>{(['S1', 'S2', 'S3', 'S4'] as Severity[]).map((l) => <option key={l} value={l}>{severity.names[l]}</option>)}</select></Field>
        <Field label="Reason" id="sv-rsn"><input id="sv-rsn" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in case activity" /></Field>
      </div>
    </div>
  );
}
