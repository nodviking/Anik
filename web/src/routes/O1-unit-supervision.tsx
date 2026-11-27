// O1 Unit supervision: decisions waiting, cases by stage, usage. No rankings of officers.
import { Link, useNavigate } from 'react-router-dom';
import { supervision } from '../lib/api';
import { LinkButton, Load, PageHead, Stats, Status, Table, useApi } from '../components/ui';
import { fmtDate } from '../lib/format';

export default function UnitSupervision() {
  const q = useApi(['supervision'], () => supervision.overview());
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Unit supervision" sub="What needs your decision, how cases are moving, and how the system is being used." actions={<LinkButton kind="primary" to="/supervision/reviews">Open review queue</LinkButton>} />
        <Stats items={Object.entries(d.counts).map(([k, v]) => ({ v, l: k, to: `/supervision/reviews?type=${k.split(' ')[0].toLowerCase()}` })).concat(d.total ? [] : [{ v: 0, l: 'decisions waiting', to: '/supervision/reviews' }])} />
        <div className="grid" style={{ marginTop: 24 }}>
          <section className="span-7"><h2 style={{ fontSize: 20, marginBottom: 12 }}>Cases by stage</h2>
            <Table rows={d.cases} rowKey={(x) => x.k.id} onRow={(x) => nav(`/cases/${x.k.id}`)} defaultSort={{ key: 'idle', dir: 'desc' }} cols={[
              { key: 'id', label: 'Case', get: (x) => x.k.id, render: (x) => <><span className="mono">{x.k.id}</span> {x.k.title}</> }, { key: 'status', label: 'Stage', get: (x) => x.k.status, render: (x) => <Status s={x.k.status} quiet={x.k.status !== 'Active'} /> },
              { key: 'io', label: 'IO', get: (x) => x.io }, { key: 'idle', label: 'Last activity', get: (x) => x.idle, render: (x) => x.idle >= 14 ? <strong>{x.idle} days ago, inactive</strong> : `${fmtDate(x.last)}` },
            ]} />
          </section>
          <section className="span-5"><h2 style={{ fontSize: 20, marginBottom: 12 }}>Usage, last 7 days</h2>
            <table className="t panel"><thead><tr><th><button>Officer</button></th><th className="num"><button>Imports</button></th><th className="num"><button>Records checks</button></th><th className="num"><button>Questions</button></th><th className="num"><button>Exports</button></th></tr></thead><tbody>{d.usage.map((u) => <tr key={u.o.id}><td>{u.o.name}</td><td className="num">{u.imports}</td><td className="num">{u.checks}</td><td className="num">{u.questions}</td><td className="num">{u.exports}</td></tr>)}</tbody></table>
            <p className="small muted" style={{ marginTop: 8 }}>Shown so unusual activity is visible, not to compare officers. <Link to="/records-check/history">Records check history</Link></p>
          </section>
        </div>
      </>
    )}</Load>
  );
}
