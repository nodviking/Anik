// F19 Tower dumps: everyone on a cell in a window. Sites, numbers seen at several sites, case numbers in dumps,
// a time window filter, and numbers that followed a subject's route. Bystander numbers are masked by default.
import { useParams, useSearchParams } from 'react-router-dom';
import { UnitCheck } from '../components/UnitCheck';
import { ps03 } from '../lib/api';
import { Empty, Field, Load, PageHead, Table, useApi } from '../components/ui';
import { Cites } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtTime, ist } from '../lib/format';
import { maskNumber } from '../lib/exporter';

export default function TowerDumps() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const site = sp.get('site') || '';
  const wf = sp.get('from') || '', wt = sp.get('to') || '';
  const day = ist(2026, 9, 24);
  const toTs = (hm: string) => { const m = hm.match(/^(\d{1,2}):(\d{2})$/); return m ? day + (+m[1] * 60 + +m[2]) * 60000 : undefined; };
  const show = sp.get('show') === 'all';
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const q = useApi([caseId, 'dumps', site, wf, wt, show], () => ps03.dumps(caseId, { site: site || undefined, from: toTs(wf), to: toTs(wt), known: !show }));
  return (
    <Load q={q}>{(d) => {
      const label = (x: { number: string; code?: string; bystander: boolean }) => x.code ? <strong>{x.code}</strong> : x.bystander && !['+917023849156', '+918107354926', '+919785517093'].includes(x.number) ? <span className="mono">{maskNumber(x.number)}</span> : <span className="mono">{x.number.slice(3)}</span>;
      const all3 = d.common.filter((x) => x.sites.length === d.sites.length);
      return (
        <>
          <PageHead title="Tower dumps" sub="Every number on the dumped cells of 24 Sep 2026. Bystander numbers are masked." />
          <p className="l1">{all3.length ? `${all3.map((x) => x.code || x.number.slice(3)).join(' and ')} appear at all ${d.sites.length} sites.` : 'No number appears at every site.'}</p>
          <div className="grid" style={{ gap: 12 }}>{d.sites.map((s) => (
            <button key={s.key} className={`panel span-4 t1card ${site === s.key ? 'active-site' : ''}`} style={{ textAlign: 'left', cursor: 'pointer', minHeight: 0, borderColor: site === s.key ? 'var(--ink)' : undefined, boxShadow: site === s.key ? 'inset 0 0 0 1px var(--ink)' : undefined }} onClick={() => set('site', site === s.key ? null : s.key)} aria-pressed={site === s.key}>
              <div className="l2">{s.label}</div>
              <div className="l3">{fmtTime(s.from)} to {fmtTime(s.to)} · {s.rows} rows</div>
              <div className="chips" style={{ margin: '8px 0 0' }}>{s.operators.map((o) => <span key={o} className="chip plain">{o}</span>)}</div>
            </button>
          ))}</div>
          <div className="parambar gap24">
            <Field label="Present from" id="dw-f" help="24 Sep 2026, HH:MM"><input id="dw-f" className="input" style={{ width: 110 }} value={wf} placeholder="15:00" onChange={(e) => set('from', e.target.value)} /></Field>
            <Field label="Present to" id="dw-t"><input id="dw-t" className="input" style={{ width: 110 }} value={wt} placeholder="16:00" onChange={(e) => set('to', e.target.value)} /></Field>
            <label className="switch"><input type="checkbox" checked={show} onChange={(e) => set('show', e.target.checked ? 'all' : null)} />Show bystanders too</label>
          </div>
          <h2 className="gap24" style={{ marginBottom: 10 }}>{site ? `Present at ${d.sites.find((s) => s.key === site)?.label}` : 'Case numbers in the dumps'}{wf && wt ? `, ${wf} to ${wt}` : ''}</h2>
          {d.presence.length === 0 ? <Empty text="Nobody in this window." /> : (
            <Table rows={d.presence} rowKey={(x) => x.number} defaultSort={{ key: 'first', dir: 'asc' }} pageSize={15} cols={[
              { key: 'who', label: 'Number', get: (x) => x.code || x.number, render: label },
              { key: 'sites', label: 'Sites, in time order', get: (x) => x.sites.length, render: (x) => <span className="small">{x.sites.map((s) => `${s.label} ${fmtTime(s.first)}${s.last !== s.first ? ` to ${fmtTime(s.last)}` : ''}`).join(' · ')}</span> },
              { key: 'first', label: 'First', get: (x) => x.sites[0]?.first || 0, render: (x) => fmtTime(x.sites[0].first) },
              { key: 'src', label: 'Rows', get: (x) => x.sites.reduce((a, s) => a + s.rows.length, 0), render: (x) => <Cites cites={x.sites.flatMap((s) => s.rows)} title="Dump rows" /> },
            ]} />
          )}
          {d.route.length > 0 && <section className="panel gap24">
            <div className="l2" style={{ marginBottom: 6 }}>Same route as S1 on 24 Sep</div>
            {d.route.slice(0, 3).map((r) => <div key={r.number} className="l2body" style={{ marginBottom: 6 }}><span className="mono">{r.number.slice(3)}</span>: {r.pairs.map((p) => `${p.site} ${fmtTime(p.them)} (S1 ${fmtTime(p.ref)})`).join(', ')}. No calls with any subject in the received data. Request its CDR. <Cites cites={r.cites} title="Dump rows" /></div>)}
            <ResultActions caseId={caseId} title="Same route as S1" lines={[`${d.route[0].number.slice(3)} on the route of S1, 24 Sep`]} cites={d.route[0].cites} ask="Which numbers travelled the same route as S1 on 24 Sep?" statement={`${d.route[0].number.slice(3)} appears in the tower dumps at ${d.route[0].pairs.map((p) => p.site).join(', ')} on 24-09-2026 at nearly the same times as S1. It has no calls with any subject in the received data.`} />
          </section>}
          <UnitCheck caseId={caseId} kind="dumps" />
        </>
      );
    }}</Load>
  );
}
