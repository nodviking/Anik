// H1 Boards
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Wand2 } from 'lucide-react';
import { boards, officerName } from '../lib/api';
import { Button, Confirm, Load, PageHead, Status, Table, useApi, Tabs } from '../components/ui';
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
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow="Link analysis" title="Boards" sub="Working diagrams of subjects, numbers, places, devices and notes. The system can draft the first board; officers own and edit it." actions={canEdit && d.mode === 'edit' && <>
          <Button icon={<Plus size={18} />} onClick={async () => { const b = await boards.create(caseId, false); nav(`/cases/${caseId}/boards/${b.id}`); }}>Blank board</Button>
          <Button kind="primary" icon={<Wand2 size={18} />} onClick={async () => { const b = await boards.create(caseId, true); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/boards/${b.id}`); }}>Draft a board from data</Button>
        </>} />
        <div className="grid">
          <div className="span-8">
            <Tabs active={tab} onChange={setTab} items={[{ key: 'boards', label: 'Boards', count: d.boards.length }, { key: 'archived', label: 'Archived', count: d.archived.length }]} />
            <Table rows={tab === 'boards' ? d.boards : d.archived} rowKey={(b) => b.id} onRow={(b) => nav(`/cases/${caseId}/boards/${b.id}`)} defaultSort={{ key: 'updated', dir: 'desc' }} cols={[
              { key: 'id', label: 'Board', get: (b) => b.id, render: (b) => <><span className="mono">{b.id}</span> {b.title}</> },
              { key: 'cards', label: 'Cards', num: true, get: (b) => b.state.cards.length },
              { key: 'status', label: 'Status', get: (b) => b.status, render: (b) => <Status s={b.status === 'Frozen' ? `Frozen in ${b.frozenBy}` : b.status} quiet /> },
              { key: 'by', label: 'Created by', get: (b) => officerName(b.createdBy) },
              { key: 'updated', label: 'Last edit', get: (b) => b.updatedAt, render: (b) => <span className="mono small">{fmtDateTime(b.updatedAt)}</span> },
              { key: 'act', label: 'Actions', get: () => '', render: (b) => canEdit && d.mode === 'edit' ? <span className="row" onClick={(e) => e.stopPropagation()}><Button small kind="text" onClick={async () => { const n = await boards.duplicate(caseId, b.id); nav(`/cases/${caseId}/boards/${n.id}`); }}>Duplicate</Button>{tab === 'boards' ? <Button small kind="text" onClick={() => setArch(b.id)}>Archive</Button> : <Button small kind="text" onClick={async () => { await boards.archive(caseId, b.id, false); qc.invalidateQueries({ queryKey: [caseId] }); }}>Restore</Button>}</span> : null },
            ]} />
          </div>
          <aside className="span-4 panel"><h2 style={{ marginBottom: 8 }}>What a drafted board contains</h2><ol style={{ paddingLeft: 0, listStyle: 'none', margin: 0 }}>{RULES.map((r, i) => <li key={i} style={{ marginBottom: 8 }} className="small"><span className="secno">{String(i + 1).padStart(2, '0')}</span>{r}</li>)}</ol><p className="small"><strong>It never adds a "prime suspect" card or any ranking.</strong></p></aside>
        </div>
        {arch && <Confirm title={`Archive board ${arch}?`} body={<p>It is hidden from the list and can be restored from Archived. No data is deleted.</p>} action="Archive board" onClose={() => setArch(null)} onConfirm={async () => { await boards.archive(caseId, arch); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
      </>
    )}</Load>
  );
}
