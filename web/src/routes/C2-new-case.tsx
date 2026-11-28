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
import { v5, v5Case } from '../lib/v5';
import { ApiError } from '../server/session';
import { t, useLang } from '../i18n';

const STEP_KEYS = ['c2.s1', 'c2.s2', 'c2.s3', 'c2.s4', 'c2.s5'] as const;
const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];

export default function NewCase() {
  useLang();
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
  // each step opens at the top of the page, so the layout never appears to jump (UI review, bug 5)
  useEffect(() => { window.scrollTo({ top: 0 }); document.getElementById('main')?.scrollTo?.({ top: 0 }); }, [step]);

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
    const nextId = draftId ? undefined : (await v5Case.nextId().catch(() => null))?.id;
    const k = await cases.saveDraft({
      id: draftId, nextId, step: Math.max(max, next || n), ...f, members, playbookId: playbook || undefined,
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
    try { await cases.create(k.id, confirmed, dupReason || undefined); await v5.createCase(k.id, k.title || k.id, k.members.map((m) => [m.officerId, m.caseRole] as [string, string])).catch((e) => { if (!(e instanceof ApiError && e.status === 409)) throw e; }); await severity.set(k.id, sev, sevReason.trim() || 'Set when the case was created', sevIn); qc.invalidateQueries(); nav(`/cases/${k.id}`); }
    catch (e) { setErrs({ create: (e as Error).message }); }
  };
  const others = db.officers.filter((o) => o.postings.some((p) => p.unitId === s.unitId && !p.roles.includes('AD') && !p.roles.includes('AU')) && !members.some((m) => m.officerId === o.id));
  const E = (k: string) => errs[k];
  return (
    <>
      <PageHead eyebrow={t('c2.step', { n: step, name: t(STEP_KEYS[step - 1]) })} title={t('pg.c2.1')} sub={<>{t('c2.sub')}{draftId && <>{t('pg.c2.28')}<span className="mono">{draftId}</span></>}<Saved show={saved} /></>} actions={<><Button onClick={async () => { if (await save(step)) nav('/home'); }}>{t('pg.c2.29')}</Button>{step === 5 && <Button kind="primary" onClick={create}>{t('pg.c2.30')}</Button>}</>} />
      <Stepper steps={STEP_KEYS.map((k) => t(k))} current={step} maxReached={max} onGo={go} />
      <div className="grid">
        <div className="span-12 form1 enter" key={step} style={{ maxWidth: 640 }}>
          <ReqNote />
          {step === 1 && <>
            <Field label={t('pg.c2.2')} required id="title" error={E('title')}><input id="title" className={`input ${E('title') ? 'invalid' : ''}`} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t('pg.c2.3')} /></Field>
            <div className="formgrid">
              <Field label={t('pg.c2.4')} required id="fir" error={E('fir')}><input id="fir" className="input mono" value={f.fir} onChange={(e) => setF({ ...f, fir: e.target.value })} placeholder="0142/2026" /></Field>
              <Field label={t('pg.c2.5')} required id="ps"><input id="ps" className="input" value={f.ps} onChange={(e) => setF({ ...f, ps: e.target.value })} /></Field>
            </div>
            <Field label={t('pg.c2.6')} required id="head"><select id="head" className="input" value={f.crimeHead} onChange={(e) => setF({ ...f, crimeHead: e.target.value })}>{HEADS.map((h) => <option key={h}>{h}</option>)}</select></Field>
            <Field label={t('pg.c2.7')} id="desc" help={t('pg.c2.8')}><textarea id="desc" className="input" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            {/\d{9,18}/.test(f.description) && <p className="small"><strong>{t('pg.c2.31')}</strong></p>}
            <Field label={t('pg.c2.9')} id="cref" help={t('pg.c2.10')}><input id="cref" className="input" value={f.complainantRef} onChange={(e) => setF({ ...f, complainantRef: e.target.value })} /></Field>
          </>}
          {step === 2 && <>
            <div className="formgrid">
              <Field label={t('pg.c2.11')} required id="ref" error={E('ref')}><input id="ref" className="input mono" value={a.ref} onChange={(e) => setA({ ...a, ref: e.target.value })} placeholder={t('pg.c2.12')} /></Field>
              <Field label={t('pg.c2.13')} required id="rd" error={E('date')} help={t('pg.c2.14')}><input id="rd" type="date" className="input" value={a.date} onChange={(e) => setA({ ...a, date: e.target.value })} /></Field>
            </div>
            <Field label={t('pg.c2.15')} required id="ab" error={E('authorisedBy')}><input id="ab" className="input" value={a.authorisedBy} onChange={(e) => setA({ ...a, authorisedBy: e.target.value })} placeholder={t('pg.c2.16')} /></Field>
            <Field label={t('pg.c2.17')} required id="nums" error={E('numbers')} help={t('pg.c2.18')}><textarea id="nums" className="input mono" value={a.numbers} onChange={(e) => setA({ ...a, numbers: e.target.value })} placeholder="+91 98291 10210, +91 94144 41044" /></Field>
            <div className="formgrid">
              <Field label={t('pg.c2.19')} required id="pf" error={E('period')}><input id="pf" type="date" className="input" value={a.from} onChange={(e) => setA({ ...a, from: e.target.value })} /></Field>
              <Field label={t('pg.c2.20')} required id="pt"><input id="pt" type="date" className="input" value={a.to} onChange={(e) => setA({ ...a, to: e.target.value })} /></Field>
            </div>
            <fieldset style={{ border: 0, padding: 0, marginBottom: 16 }}><legend className="small" style={{ fontWeight: 500, marginBottom: 4 }}>{t('pg.c2.32')}</legend><div className="row">{['CDR', 'IPDR', 'Tower list', 'Subscriber details'].map((tp) => <label key={tp} className="check"><input type="checkbox" checked={a.types.includes(tp)} onChange={(e) => setA({ ...a, types: e.target.checked ? [...a.types, tp] : a.types.filter((x) => x !== tp) })} />{tp}</label>)}</div></fieldset>
            <Field label={t('pg.c2.21')} id="purp" help={t('pg.c2.22')}><textarea id="purp" className="input" value={a.purpose} onChange={(e) => setA({ ...a, purpose: e.target.value })} /></Field>
            <Field label={t('pg.c2.23')} id="doc" help={t('pg.c2.24')}><input id="doc" type="file" accept="application/pdf" className="input" onChange={(e) => setA({ ...a, docName: e.target.files?.[0]?.name || '' })} /></Field>
            <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{t('pg.c2.33')}<span className="muted">Recorded as {s.officer.name}.</span></span></label>
            {E('confirm') && <p className="err"><strong>{E('confirm')}</strong></p>}
          </>}
          {step === 3 && <>
            <table className="t"><thead><tr><th><button>{t('pg.c2.34')}</button></th><th><button>{t('pg.c2.25')}</button></th><th><button>{t('pg.c2.35')}</button></th></tr></thead><tbody>
              {members.map((m) => <tr key={m.officerId}><td>{officerName(m.officerId)}</td><td>{m.caseRole === 'Lead IO' ? 'Lead IO' : <select className="input" aria-label={t('pg.c2.25')} value={m.caseRole} onChange={(e) => setMembers(members.map((x) => x.officerId === m.officerId ? { ...x, caseRole: e.target.value as CaseRole } : x))}><option value="Co-investigator">{t('pg.c2.36')}</option><option value="Analyst">{t('pg.c2.37')}</option><option value="Reviewer">{t('pg.c2.38')}</option></select>}</td><td>{m.caseRole !== 'Lead IO' && <Button small kind="text" onClick={() => setMembers(members.filter((x) => x.officerId !== m.officerId))}>{t('pg.c2.39')}</Button>}</td></tr>)}
            </tbody></table>
            <div className="row" style={{ marginTop: 12 }}>
              <select className="input" style={{ maxWidth: 360 }} aria-label={t('pg.c2.26')} id="addo" defaultValue="">{[<option key="" value="">{t('pg.c2.40')}</option>, ...others.map((o) => <option key={o.id} value={o.id}>{o.name}, {o.designation}</option>)]}</select>
              <Button onClick={() => { const v = (document.getElementById('addo') as HTMLSelectElement).value; if (v) { const o = db.officers.find((x) => x.id === v)!; setMembers([...members, { officerId: v, caseRole: o.postings[0].roles.includes('AN') ? 'Analyst' : o.postings[0].roles.includes('RV') ? 'Reviewer' : 'Co-investigator', addedAt: nowIst(), addedBy: s.officer.id }]); } }}>{t('pg.c2.41')}</Button>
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
            {step > 1 ? <Button onClick={() => go(step - 1)}>{t('c2.back', { name: t(STEP_KEYS[step - 2]) })}</Button> : <span />}
            {step < 5 ? <Button kind="primary" className="main" onClick={() => go(step + 1)}>{t('pg.c2.42')}</Button> : <Button kind="primary" className="main" onClick={create}>{t('pg.c2.30')}</Button>}
          </div>
        </div>
      </div>
      {dup && <Dialog title={`A case with FIR ${f.fir} exists (${dup.id}). Continue?`} onClose={() => setDup(null)} actions={<><Button onClick={() => nav(`/cases/${dup.id}`)}>Open {dup.id} instead</Button><Button kind="primary" disabled={!dupReason.trim()} onClick={async () => { setDup(null); await save(1, 2); }}>{t('pg.c2.43')}</Button></>}>
        <p>{t('pg.c2.44')}</p>
        <Field label={t('pg.c2.27')} required id="dr"><textarea id="dr" className="input" value={dupReason} onChange={(e) => setDupReason(e.target.value)} /></Field>
      </Dialog>}
    </>
  );
}
