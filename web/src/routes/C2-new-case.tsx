// C2 New case: four named steps, progress saved at each step. Uploads stay closed until the legal step is complete.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { cases, officerName } from '../lib/api';
import { Button, Dialog, Field, PageHead, ReqNote, Saved, Stepper, useSaved } from '../components/ui';
import { SeverityInputsForm } from '../components/SeverityForm';
import { severity } from '../lib/api';
import type { Severity, SeverityInputs } from '../server/types';
import { db, getCase } from '../server/store';
import { useSession } from '../shells/session';
import { fromInputDateTime, toE164, fmtMsisdn, nowIst, toInputDate } from '../lib/format';
import type { CaseRole, Member } from '../server/types';

const STEPS = ['Case details', 'Legal authority', 'Team', 'Playbook', 'Severity'];
const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];
const HELP: Record<number, [string, string][]> = {
  1: [['Title', 'A short name officers will recognise, for example "Online investment fraud, Jaipur". It appears on every page header and export.'], ['Crime head', 'Follows the state classification.'], ['Complainant reference', 'The complaint number only. Victim personal data is not needed. SOP 4.2.']],
  2: [['Requisition reference and date', 'Printed on every export and certificate draft. SOP 6.1 requires the authority to be recorded before any file is received.'], ['Scope', 'Numbers, period and record types. The assistant warns when a question goes outside the scope.'], ['Purpose confirmation', 'Recorded with your name and time.']],
  3: [['Team', 'Being in the same unit does not give access to a case. Add only officers who need to know.']],
  5: [['Severity', 'Suggested from the facts you enter, with reasons. You choose the level.']],
  4: [['Playbook', 'Adds standard tasks, prepared questions and thresholds. You can apply one later from Playbooks.']],
};

export default function NewCase() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession()!;
  const step = Math.min(5, Math.max(1, +(sp.get('step') || 1)));
  const draftId = sp.get('id') || undefined;
  const existing = draftId ? getCase(draftId) : undefined;
  const auth0 = draftId ? db.authorities.find((a) => a.caseId === draftId) : undefined;
  const [f, setF] = useState({ title: existing?.title || '', crimeHead: existing?.crimeHead || HEADS[0], description: existing?.description || '', complainantRef: existing?.complainantRef || '', fir: existing?.fir || '', ps: existing?.ps || 'Cyber PS Jaipur' });
  const [a, setA] = useState({ ref: auth0?.ref || '', date: auth0 ? toInputDate(auth0.date) : '', authorisedBy: auth0?.authorisedBy || '', numbers: auth0?.scope.numbers.map(fmtMsisdn).join(', ') || '', from: auth0 ? toInputDate(auth0.scope.from) : '', to: auth0 ? toInputDate(auth0.scope.to) : '', types: auth0?.scope.types || ['CDR'], purpose: auth0?.purpose || '', docName: auth0?.docName || '' });
  const [members, setMembers] = useState<Member[]>(existing?.members || [{ officerId: s.officer.id, caseRole: 'Lead IO', addedAt: nowIst(), addedBy: s.officer.id }]);
  const [playbook, setPlaybook] = useState(existing?.playbookId || 'online-financial-fraud');
  const [confirmed, setConfirmed] = useState(!!existing?.purposeConfirmed);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [max, setMax] = useState(existing?.draftStep || step);
  const [saved, flash] = useSaved();
  const [dup, setDup] = useState<{ id: string } | null>(null);
  const [dupReason, setDupReason] = useState('');
  const [sevIn, setSevIn] = useState<SeverityInputs>(existing?.severityInputs || {});
  const [sev, setSev] = useState<Severity>(existing?.severity || 'S3');
  const [sevReason, setSevReason] = useState('');
  useEffect(() => { setMax((m) => Math.max(m, step)); }, [step]);

  const validate = (n: number) => {
    const e: Record<string, string> = {};
    if (n === 1) { if (!f.title.trim()) e.title = 'Enter a title for the case.'; if (!f.fir.trim()) e.fir = 'Enter the FIR number, for example 0142/2026.'; }
    if (n === 2) {
      if (!a.ref.trim()) e.ref = 'Enter the requisition reference.';
      if (!a.date) e.date = 'Enter the requisition date.'; else if (fromInputDateTime(a.date)! > nowIst()) e.date = 'Enter the requisition date. It cannot be in the future.';
      if (!a.authorisedBy.trim()) e.authorisedBy = 'Enter who authorised the requisition, for example DCP Cyber, Jaipur.';
      const nums = a.numbers.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
      if (!nums.length) e.numbers = 'Enter at least one number in the scope.'; else if (nums.some((x) => !toE164(x))) e.numbers = 'Each number needs 10 digits, with or without +91.';
      if (!a.from || !a.to) e.period = 'Enter the start and end dates of the permitted period.'; else if (a.from > a.to) e.period = 'The start date must be before the end date.';
      if (!confirmed) e.confirm = 'Confirm the purpose. It is recorded with your name and time.';
    }
    setErrs(e);
    return Object.keys(e).length === 0;
  };
  const save = async (n: number, next?: number) => {
    if (!validate(n)) return false;
    if (n === 1 && !next) { /* plain save */ }
    if (n === 1) { const d = cases.firExists(f.fir, draftId); if (d && !dupReason) { setDup({ id: d.id }); return false; } }
    const k = await cases.saveDraft({
      id: draftId, step: Math.max(max, next || n), ...f, members, playbookId: playbook || undefined,
      authority: n >= 2 || auth0 ? { ref: a.ref, date: fromInputDateTime(a.date) || nowIst(), authorisedBy: a.authorisedBy, kind: 'Requisition under authority of DCP', scope: { numbers: a.numbers.split(/[,;\n]/).map((x) => toE164(x.trim())).filter(Boolean) as string[], from: fromInputDateTime(a.from) || nowIst(), to: (fromInputDateTime(a.to) || nowIst()) + 86399000, types: a.types }, purpose: a.purpose, docName: a.docName || `${a.ref.replace(/\//g, '-')}.pdf` } : undefined,
    });
    flash();
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    const nsp = new URLSearchParams({ id: k.id, step: String(next || n) });
    setSp(nsp, { replace: true });
    return k;
  };
  const go = async (n: number) => { if (n < step || (await save(step, n))) { setSp({ ...(draftId ? { id: draftId } : {}), step: String(n) }); } };
  const create = async () => {
    const k = await save(5, 5);
    if (!k) return;
    try { await cases.create(k.id, confirmed, dupReason || undefined); await severity.set(k.id, sev, sevReason.trim() || 'Set when the case was created', sevIn); qc.invalidateQueries(); nav(`/cases/${k.id}`); }
    catch (e) { setErrs({ create: (e as Error).message }); }
  };
  const others = db.officers.filter((o) => o.postings.some((p) => p.unitId === s.unitId && !p.roles.includes('AD') && !p.roles.includes('AU')) && !members.some((m) => m.officerId === o.id));
  const E = (k: string) => errs[k];
  return (
    <>
      <PageHead eyebrow={`Step ${step} of 5 · ${STEPS[step - 1]}`} title="New case" sub={<>Fill it from the FIR copy. The system assigns the case number.{draftId && <> Draft <span className="mono">{draftId}</span></>}<Saved show={saved} /></>} actions={<><Button onClick={async () => { if (await save(step)) nav('/dashboard'); }}>Save and finish later</Button>{step === 5 && <Button kind="primary" onClick={create}>Create case</Button>}</>} />
      <Stepper steps={STEPS} current={step} maxReached={max} onGo={go} />
      <div className="grid">
        <div className="span-12 form1 enter" key={step} style={{ maxWidth: 640 }}>
          <ReqNote />
          {step === 1 && <>
            <Field label="Title" required id="title" error={E('title')}><input id="title" className={`input ${E('title') ? 'invalid' : ''}`} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Online investment fraud, Jaipur" /></Field>
            <div className="formgrid">
              <Field label="FIR number" required id="fir" error={E('fir')}><input id="fir" className="input mono" value={f.fir} onChange={(e) => setF({ ...f, fir: e.target.value })} placeholder="0142/2026" /></Field>
              <Field label="Police station" required id="ps"><input id="ps" className="input" value={f.ps} onChange={(e) => setF({ ...f, ps: e.target.value })} /></Field>
            </div>
            <Field label="Crime head" required id="head"><select id="head" className="input" value={f.crimeHead} onChange={(e) => setF({ ...f, crimeHead: e.target.value })}>{HEADS.map((h) => <option key={h}>{h}</option>)}</select></Field>
            <Field label="Short description" id="desc" help="Up to 2,000 characters. No victim bank details."><textarea id="desc" className="input" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            {/\d{9,18}/.test(f.description) && <p className="small"><strong>The description contains a long run of digits that looks like an account number. Remove victim bank details.</strong></p>}
            <Field label="Complainant reference" id="cref" help="Complaint number only."><input id="cref" className="input" value={f.complainantRef} onChange={(e) => setF({ ...f, complainantRef: e.target.value })} /></Field>
          </>}
          {step === 2 && <>
            <div className="formgrid">
              <Field label="Requisition reference" required id="ref" error={E('ref')}><input id="ref" className="input mono" value={a.ref} onChange={(e) => setA({ ...a, ref: e.target.value })} placeholder="REQ/CYB/2026/118" /></Field>
              <Field label="Requisition date" required id="rd" error={E('date')} help="DD-MM-YYYY"><input id="rd" type="date" className="input" value={a.date} onChange={(e) => setA({ ...a, date: e.target.value })} /></Field>
            </div>
            <Field label="Authorised by" required id="ab" error={E('authorisedBy')}><input id="ab" className="input" value={a.authorisedBy} onChange={(e) => setA({ ...a, authorisedBy: e.target.value })} placeholder="DCP Cyber, Jaipur" /></Field>
            <Field label="Numbers in scope" required id="nums" error={E('numbers')} help="Separate with commas."><textarea id="nums" className="input mono" value={a.numbers} onChange={(e) => setA({ ...a, numbers: e.target.value })} placeholder="+91 98291 10210, +91 94144 41044" /></Field>
            <div className="formgrid">
              <Field label="Period from" required id="pf" error={E('period')}><input id="pf" type="date" className="input" value={a.from} onChange={(e) => setA({ ...a, from: e.target.value })} /></Field>
              <Field label="Period to" required id="pt"><input id="pt" type="date" className="input" value={a.to} onChange={(e) => setA({ ...a, to: e.target.value })} /></Field>
            </div>
            <fieldset style={{ border: 0, padding: 0, marginBottom: 16 }}><legend className="small" style={{ fontWeight: 500, marginBottom: 4 }}>Record types *</legend><div className="row">{['CDR', 'IPDR', 'Tower list', 'Subscriber details'].map((tp) => <label key={tp} className="check"><input type="checkbox" checked={a.types.includes(tp)} onChange={(e) => setA({ ...a, types: e.target.checked ? [...a.types, tp] : a.types.filter((x) => x !== tp) })} />{tp}</label>)}</div></fieldset>
            <Field label="Scope in your own words" id="purp" help="The assistant uses it to warn when a question goes outside the scope."><textarea id="purp" className="input" value={a.purpose} onChange={(e) => setA({ ...a, purpose: e.target.value })} /></Field>
            <Field label="Authority document" id="doc" help="PDF of the signed requisition, kept with the case."><input id="doc" type="file" accept="application/pdf" className="input" onChange={(e) => setA({ ...a, docName: e.target.files?.[0]?.name || '' })} /></Field>
            <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>I confirm these records are processed only for the investigation of this FIR and within the scope above. <span className="muted">Recorded as {s.officer.name}.</span></span></label>
            {E('confirm') && <p className="err"><strong>{E('confirm')}</strong></p>}
          </>}
          {step === 3 && <>
            <table className="t"><thead><tr><th><button>Officer</button></th><th><button>Case role</button></th><th><button>Action</button></th></tr></thead><tbody>
              {members.map((m) => <tr key={m.officerId}><td>{officerName(m.officerId)}</td><td>{m.caseRole === 'Lead IO' ? 'Lead IO' : <select className="input" aria-label="Case role" value={m.caseRole} onChange={(e) => setMembers(members.map((x) => x.officerId === m.officerId ? { ...x, caseRole: e.target.value as CaseRole } : x))}><option>Co-investigator</option><option>Analyst</option><option>Reviewer</option></select>}</td><td>{m.caseRole !== 'Lead IO' && <Button small kind="text" onClick={() => setMembers(members.filter((x) => x.officerId !== m.officerId))}>Remove</Button>}</td></tr>)}
            </tbody></table>
            <div className="row" style={{ marginTop: 12 }}>
              <select className="input" style={{ maxWidth: 360 }} aria-label="Add officer" id="addo" defaultValue="">{[<option key="" value="">Choose an officer to add</option>, ...others.map((o) => <option key={o.id} value={o.id}>{o.name}, {o.designation}</option>)]}</select>
              <Button onClick={() => { const v = (document.getElementById('addo') as HTMLSelectElement).value; if (v) { const o = db.officers.find((x) => x.id === v)!; setMembers([...members, { officerId: v, caseRole: o.postings[0].roles.includes('AN') ? 'Analyst' : o.postings[0].roles.includes('RV') ? 'Reviewer' : 'Co-investigator', addedAt: nowIst(), addedBy: s.officer.id }]); } }}>Add member</Button>
            </div>
          </>}
          {step === 4 && <>
            <div className="radio-cards">
              {[...db.playbooks.filter((p) => p.status === 'Approved'), null].map((p) => <label key={p?.id || 'none'} className={playbook === (p?.id || '') ? 'on' : ''}><input type="radio" checked={playbook === (p?.id || '')} onChange={() => setPlaybook(p?.id || '')} /><span><strong>{p ? `${p.title}, version ${p.version}` : 'No playbook'}</strong><br /><span className="small muted">{p ? `${p.tasks.length} tasks, ${p.questions.length} prepared questions` : 'Add tasks yourself.'}</span></span></label>)}
            </div>
          </>}
          {step === 5 && <>
            <SeverityInputsForm caseId={draftId} inputs={sevIn} setInputs={setSevIn} level={sev} setLevel={setSev} reason={sevReason} setReason={setSevReason} />
            {errs.create && <p style={{ marginTop: 12 }}><strong>{errs.create}</strong></p>}
          </>}
          <div className="row-between" style={{ marginTop: 24 }}>
            {step > 1 ? <Button onClick={() => go(step - 1)}>Back to {STEPS[step - 2]}</Button> : <span />}
            {step < 5 ? <Button kind="primary" className="main" onClick={() => go(step + 1)}>Save and continue</Button> : <Button kind="primary" className="main" onClick={create}>Create case</Button>}
          </div>
        </div>
      </div>
      {dup && <Dialog title={`A case with FIR ${f.fir} exists (${dup.id}). Continue?`} onClose={() => setDup(null)} actions={<><Button onClick={() => nav(`/cases/${dup.id}`)}>Open {dup.id} instead</Button><Button kind="primary" disabled={!dupReason.trim()} onClick={async () => { setDup(null); await save(1, 2); }}>Continue for a separate investigation</Button></>}>
        <p>Open the existing case, or continue for a separate investigation with a reason.</p>
        <Field label="Reason" required id="dr"><textarea id="dr" className="input" value={dupReason} onChange={(e) => setDupReason(e.target.value)} /></Field>
      </Dialog>}
    </>
  );
}
