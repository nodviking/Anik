// O1 Unit supervision: decisions waiting, cases by stage, usage. No rankings of officers.
import { Link } from 'react-router-dom';
import { supervision } from '../lib/api';
import { LinkButton, Load, PageHead, Stats, useApi } from '../components/ui';
import { SevChip } from '../shells/Shells';
import { fmtDate } from '../lib/format';

const STAGES: [string, string[]][] = [['Draft', ['Draft']], ['Active', ['Active']], ['Under review', ['Under review', 'Charge sheet filed']], ['Closed', ['Closed', 'Archived']]];
export default function UnitSupervision() {
  const q = useApi(['supervision'], () => supervision.overview());
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow="Home" title="Supervision" sub="Decisions waiting, cases by stage and severity, and how the system is used." actions={<LinkButton kind="primary" to="/supervision/reviews">Open review queue</LinkButton>} />
        <Stats items={Object.entries(d.counts).map(([k, v]) => ({ v, l: k, to: `/supervision/reviews?type=${k.split(' ')[0].toLowerCase()}` })).concat(d.total ? [] : [{ v: 0, l: 'decisions waiting', to: '/supervision/reviews' }])} />
        <div className="grid" style={{ marginTop: 24 }}>
          <section className="span-12"><h2 style={{ marginBottom: 12 }}>Cases by stage</h2>
            <div className="kanban">{STAGES.map(([label, match]) => { const col = d.cases.filter((x) => match.includes(x.k.status)).sort((a, b) => (a.k.severity || 'S4').localeCompare(b.k.severity || 'S4') || b.idle - a.idle); return (
              <div key={label} className="col"><h3>{label}<span className="muted">{col.length}</span></h3>
                {col.map((x) => <Link key={x.k.id} to={`/cases/${x.k.id}`} className="card plain"><div className="row-between"><span className="mono small">{x.k.id}</span><SevChip s={x.k.severity} /></div><div className="clamp2" style={{ margin: '4px 0', fontWeight: 500 }}>{x.k.title}</div><div className="small muted">{x.io} · {x.idle >= 14 ? <strong style={{ color: 'var(--danger-ink)' }}>inactive {x.idle} days</strong> : `last ${fmtDate(x.last)}`}</div></Link>)}
                {col.length === 0 && <p className="small muted">None</p>}
              </div>); })}</div>
          </section>
          <section className="span-12"><h2 style={{ marginBottom: 12 }}>Usage, last 7 days</h2>
            <table className="t panel"><thead><tr><th><button>Officer</button></th><th className="num"><button>Imports</button></th><th className="num"><button>Records checks</button></th><th className="num"><button>Questions</button></th><th className="num"><button>Exports</button></th></tr></thead><tbody>{d.usage.map((u) => <tr key={u.o.id}><td>{u.o.name}</td><td className="num">{u.imports}</td><td className="num">{u.checks}</td><td className="num">{u.questions}</td><td className="num">{u.exports}</td></tr>)}</tbody></table>
            <p className="small muted" style={{ marginTop: 8 }}>Shown so unusual activity is visible, not to compare officers. <Link to="/records-check/history">Records check history</Link></p>
          </section>
        </div>
      </>
    )}</Load>
  );
}
