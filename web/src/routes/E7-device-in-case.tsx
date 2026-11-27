// E7 Device in case: which SIMs and numbers were used in one handset, and when.
import { Link, useParams } from 'react-router-dom';
import { FileText, Table2 } from 'lucide-react';
import { subjects } from '../lib/api';
import { Load, PageHead, useApi, Banner } from '../components/ui';
import { Cites, citesOf, Num } from '../components/evidence';
import { fmtDate, fmtDateTime, fmtImei } from '../lib/format';
import { useSession } from '../shells/session';
import { luhnOk } from '../lib/format';

export default function DeviceInCase() {
  const { caseId = '', imei = '' } = useParams();
  const q = useApi([caseId, 'device', imei], () => subjects.device(caseId, imei));
  const s = useSession();
  return (
    <Load q={q}>{(d) => {
      const from = d.from || 0, to = d.to || 1, W = 900;
      const x = (t: number) => 160 + ((t - from) / (to - from)) * (W - 180);
      return (
        <>
          <PageHead title={`Handset ${fmtImei(imei)}`} sub={`${d.records.length} records in this case`} actions={<>
            <Link className="btn plain" to={`/cases/${caseId}/records?view=records&imei=${imei}`}><Table2 size={16} />Open records</Link>
            {s?.roles.includes('IO') && <Link className="btn primary plain" style={{ color: 'var(--ink-inv)' }} to={`/requisitions/new?case=${caseId}&imei=${imei}`}><FileText size={16} />Draft requisition</Link>}
          </>} />
          <Banner>An IMEI identifies a handset, not a person. Handsets are sold, shared and passed on; the same handset with different SIMs needs subscriber details before any conclusion.{!luhnOk(imei) && ' The check digit of this IMEI does not validate; it is shown as the operator printed it.'}</Banner>
          <section className="panel"><h2 style={{ marginBottom: 8 }}>When each SIM was active in this handset</h2>
            <svg viewBox={`0 0 ${W} ${d.combos.length * 40 + 40}`} width="100%" role="img" aria-label="Usage bars">
              {d.combos.map((c, i) => <g key={c.imsi} transform={`translate(0 ${i * 40 + 6})`}><text x={0} y={18} fontSize="13" fontFamily="JetBrains Mono">{c.imsi}</text><rect x={x(c.first.start_ts)} y={6} width={Math.max(3, x(c.last.start_ts) - x(c.first.start_ts))} height={18} fill="var(--accent)" /></g>)}
              <text x={160} y={d.combos.length * 40 + 30} fontSize="12" fontFamily="JetBrains Mono">{fmtDate(from)}</text><text x={W - 20} y={d.combos.length * 40 + 30} fontSize="12" textAnchor="end" fontFamily="JetBrains Mono">{fmtDate(to)}</text>
            </svg>
          </section>
          <section className="panel" style={{ marginTop: 24 }}><h2 style={{ marginBottom: 8 }}>First and last records for each combination</h2>
            <table className="t"><thead><tr><th><button>Number</button></th><th><button>IMSI</button></th><th className="num"><button>Records</button></th><th><button>First</button></th><th><button>Last</button></th><th><button>Source</button></th></tr></thead><tbody>
              {d.combos.map((c) => <tr key={c.imsi}><td><Num caseId={caseId} n={c.number} /> <span className="small">({c.subject})</span></td><td className="mono">{c.imsi}</td><td className="num">{c.count}</td><td className="nowrap small">{fmtDateTime(c.first.start_ts)}</td><td className="nowrap small">{fmtDateTime(c.last.start_ts)}</td><td><Cites cites={citesOf([c.first, c.last])} /></td></tr>)}
            </tbody></table>
          </section>
        </>
      );
    }}</Load>
  );
}
