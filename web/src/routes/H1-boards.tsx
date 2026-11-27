// H1 Boards
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Wand2 } from 'lucide-react';
import { boards } from '../lib/api';
import { Button, Confirm, Load, MoreMenu, PageHead, SidePanel, Status, useApi, Tabs } from '../components/ui';
import { BoardThumb } from '../components/BoardThumb';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';

const RULES = ['One card per subject in a row at the top, with number, record count and period.', 'Shared numbers below, connected to each subject that contacted them, with counts on the lines.', 'Direct links between subjects with counts.', 'Co-locations, usual night towers, handset and SIM changes and detected patterns near the subject they concern.', 'Identifiers shared with linked cases, labelled with the other case number.', 'Persons of interest from records checks, labelled context only.', 'An automatic case summary card and a note saying the board is a draft.'];
export default function Boards() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'boards'], () => boards.list(caseId));
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [tab, setTab] = useState('boards');
  const [arch, setArch] = useState<string | null>(null);
  const canEdit = s?.roles.some((r) => r === 'IO' || r === 'AN');
  const [menu, setMenu] = useState(false);
  const [how, setHow] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow={<span className="mono">{caseId}</span>} title="Boards" sub="Working diagrams of subjects, numbers, places and notes." how={() => setHow(true)} actions={canEdit && d.mode === 'edit' && <div style={{ position: 'relative' }}>
          <Button kind="primary" className="main" icon={<Plus size={18} />} onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}>New board</Button>
          {menu && <div className="menu" role="menu"><button role="menuitem" onClick={async () => { const b = await boards.create(caseId, true); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/boards/${b.id}`); }}><Wand2 size={16} />From data</button><button role="menuitem" onClick={async () => { const b = await boards.create(caseId, false); nav(`/cases/${caseId}/boards/${b.id}`); }}><Plus size={16} />Blank</button></div>}
        </div>} />
        <Tabs active={tab} onChange={setTab} items={[{ key: 'boards', label: 'Boards', count: d.boards.length }, { key: 'archived', label: 'Archived', count: d.archived.length }]} />
        <div className="thumbs">{(tab === 'boards' ? d.boards : d.archived).sort((a, b) => b.updatedAt - a.updatedAt).map((b) => (
          <Link key={b.id} to={`/cases/${caseId}/boards/${b.id}`} className="plain">
            <div className="pv"><BoardThumb st={b.state} /></div>
            <div className="meta"><div className="row-between"><strong className="trunc">{b.title}</strong>{canEdit && d.mode === 'edit' && tab === 'boards' && <span onClick={(e) => e.preventDefault()}><MoreMenu label={`Actions for ${b.id}`} items={[{ label: 'Duplicate', onClick: async () => { const n = await boards.duplicate(caseId, b.id); nav(`/cases/${caseId}/boards/${n.id}`); } }, { label: 'Archive', onClick: () => setArch(b.id) }]} /></span>}</div>
              <div className="small muted"><span className="mono">{b.id}</span> · {b.state.cards.length} cards · {fmtDateTime(b.updatedAt)}</div>
              {b.status !== 'Working' && <div style={{ marginTop: 6 }}><Status s={b.status === 'Frozen' ? `Frozen in ${b.frozenBy}` : b.status} quiet /></div>}</div>
          </Link>
        ))}</div>
        {how && <SidePanel title="How drafting works" onClose={() => setHow(false)}><ol style={{ paddingLeft: 18 }}>{RULES.map((r) => <li key={r} style={{ marginBottom: 8 }}>{r}</li>)}</ol></SidePanel>}
        {arch && <Confirm title={`Archive board ${arch}?`} body={<p>It is hidden from the list and can be restored from Archived. No data is deleted.</p>} action="Archive board" onClose={() => setArch(null)} onConfirm={async () => { await boards.archive(caseId, arch); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
      </>
    )}</Load>
  );
}
