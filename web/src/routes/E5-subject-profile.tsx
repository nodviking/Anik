// E5 Subject profile: a fact sheet with sources, not a character assessment.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageSquare, LayoutGrid, UserSearch } from 'lucide-react';
import { subjects } from '../lib/api';
import { AddWatch } from '../components/AddWatch';
import { Button, HourChart, KV, Load, PageHead, Status, Table, Tabs, useApi, Bars } from '../components/ui';
import { Cites, citesOf, Imei, Num, TowerLink } from '../components/evidence';
import { fmtDate, fmtDuration, fmtInt, fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';

export default function SubjectProfile() {
  const { caseId = '', subjectId = '' } = useParams();
  const q = useApi([caseId, 'subject', subjectId], () => subjects.profile(caseId, subjectId));
  const nav = useNavigate();
  const s = useSession();
  const base = `/cases/${caseId}`;
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead back={{ to: `/cases/${caseId}/subjects`, label: 'Subjects' }} title={`Subject ${d.s.letter}`} sub={<>{fmtMsisdn(d.s.number)} · {d.s.label}</>} actions={<>
          {s?.roles.includes('IO') && <Link className="btn plain" to={`/records-check?case=${caseId}&number=${encodeURIComponent(d.s.number)}`}><UserSearch size={16} />Link a person</Link>}
          {s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV') && <AddWatch caseId={caseId} kind="number" value={d.s.number} small={false} />}
          {s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button icon={<LayoutGrid size={16} />} onClick={() => nav(`${base}/boards`)}>Open on board</Button>}
          {s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button kind="primary" icon={<MessageSquare size={16} />} onClick={() => nav(`${base}/assistant?q=${encodeURIComponent(`Who did ${d.s.letter} contact most often?`)}`)}>Ask about this subject</Button>}
        </>} />
        <Tabs active="profile" items={[{ key: 'profile', label: 'Profile' }, { key: 'contacts', label: 'Contacts', to: `${base}/analysis/contacts?subject=${d.s.letter}` }, { key: 'activity', label: 'Activity', to: `${base}/analysis/timeline?subjects=${d.s.letter}` }, { key: 'places', label: 'Places', to: `${base}/analysis/location?subject=${d.s.letter}` }, { key: 'devices', label: 'Devices', to: `${base}/analysis/devices` }]} />
        <div className="grid">
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>Identity from the data</h2>
            <KV rows={[['Number', <Num caseId={caseId} n={d.s.number} />], ['Records', fmtInt(d.recs)], ['Period', `${fmtDate(d.from)} to ${fmtDate(d.to)}`], ['Handsets (IMEI)', <div>{d.imeis.map((i) => <div key={i.imei}><Imei caseId={caseId} imei={i.imei} /> <span className="small muted">{i.count} records, {fmtDate(i.first)} to {fmtDate(i.last)}</span></div>)}</div>], ['SIMs (IMSI)', <div>{d.imsis.map((i) => <div key={i.imsi} className="mono small">{i.imsi} <span className="muted">({i.count})</span></div>)}</div>], ['Person name', d.s.personName || 'Not in case data']]} />
          </section>
          <section className="span-7 panel"><h2 style={{ marginBottom: 8 }}>Top contacts</h2>
            <Table rows={d.top} rowKey={(r) => r.number} pageSize={10} onRow={(r) => nav(`${base}/numbers/${r.number.replace('+', '')}`)} defaultSort={{ key: 'count', dir: 'desc' }} sortParam="tsort" cols={[
              { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <><span className="mono">{fmtMsisdn(r.number)}</span> {r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</> },
              { key: 'count', label: 'Records', num: true, bar: true, barAcc: (r) => r.label === 'shared', get: (r) => r.count }, { key: 'night', label: 'Night', num: true, get: (r) => r.night }, { key: 'dur', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
              { key: 'src', label: 'Source', get: () => 0, render: (r) => <Cites cites={citesOf(r.records)} max={1} title={`${d.s.letter} with ${fmtMsisdn(r.number)}`} /> },
            ]} />
          </section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Most used towers</h2>
            <div className="grid"><div className="span-6"><div className="label" style={{ marginBottom: 6 }}>Night ({d.night})</div><Bars rows={d.towers.night.slice(0, 5).map((t) => ({ key: t.cell, label: t.area, value: t.count }))} asked={() => true} onPick={(k) => nav(`${base}/analysis/towers/${k}`)} /></div>
              <div className="span-6"><div className="label" style={{ marginBottom: 6 }}>Day</div><Bars rows={d.towers.day.slice(0, 5).map((t) => ({ key: t.cell, label: t.area, value: t.count }))} onPick={(k) => nav(`${base}/analysis/towers/${k}`)} /></div></div>
            <p className="small muted" style={{ marginTop: 8 }}>Tower shows approximate coverage area, not an exact position. {d.towers.night[0] && <TowerLink caseId={caseId} cell={d.towers.night[0].cell} />}</p>
          </section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Activity by hour</h2><HourChart hours={d.hours} night={(h) => (d.thresholds.nightStart > d.thresholds.nightEnd ? h >= d.thresholds.nightStart || h < d.thresholds.nightEnd : h >= d.thresholds.nightStart && h < d.thresholds.nightEnd)} /></section>
          <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Persons linked through records check</h2>
            {d.persons.length === 0 ? <p className="muted">No records check result is linked to this subject or its contacts.</p> : <ul className="list-ruled">{d.persons.map(({ p, check }) => <li key={p.id} className="item"><div className="grow"><strong>{p.name}</strong> <span className="small muted">father {p.father}, {p.district}</span><div className="small">Matched on {check.matches.find((m) => m.personId === p.id)?.fields.join(' and ')} ({check.matches.find((m) => m.personId === p.id)?.strength} match). Holds {p.numbers.map(fmtMsisdn).join(', ')}.</div><div className="small">{p.records.map((r) => `${r.ref}: ${r.status}`).join('; ')}</div></div><Status s="Context only" quiet /><Link to={`/records-check/${check.id}`} className="small">{check.id}</Link></li>)}</ul>}
            <p className="small muted" style={{ marginTop: 8 }}>A prior record is context only. It is not evidence of the present offence, and acquittals are shown as they are.</p>
          </section>
        </div>
      </>
    )}</Load>
  );
}
