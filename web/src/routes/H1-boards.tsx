// H1 Case boards list backed by /api/v5/cases/{caseId}/boards.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Wand2 } from 'lucide-react';
import { v5Boards } from '../lib/v5';
import { Button, Confirm, Empty, ErrorState, MoreMenu, PageHead, SidePanel, Skeleton, Status, Tabs } from '../components/ui';
import { BoardThumb } from '../components/BoardThumb';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
import { t, useLang } from '../i18n';

const RULES = [
  'One card per subject across the top row with event totals and tower transitions.',
  'Shared numbers connected directly to each subject they communicate with.',
  'Co-locations and handset IMEI changes arranged beneath the relevant subjects.',
  'Drag any subject, contact, finding or note onto the corkboard to arrange your theory.',
];

export default function Boards() {
  useLang();
  const { caseId = '' } = useParams();
  const q = useQuery({ queryKey: [caseId, 'v5boards'], queryFn: () => v5Boards.list(caseId) });
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [tab, setTab] = useState('boards');
  const [arch, setArch] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [how, setHow] = useState(false);
  const canEdit = s?.roles.some((r) => r === 'IO' || r === 'AN');

  return (
    <>
      <PageHead
        title={t('brd.title')}
        sub={t('brd.sub')}
        how={() => setHow(true)}
        actions={canEdit && q.data?.mode === 'edit' && (
          <div style={{ position: 'relative' }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setMenu(false); }}>
            <Button kind="primary" className="main" icon={<Plus size={18} />} onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}>{t('brd.new')}</Button>
            {menu && (
              <div className="menu" role="menu">
                <button type="button" role="menuitem" onClick={async () => { const b = await v5Boards.create(caseId, true); qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] }); nav(`/cases/${caseId}/boards/${b.id}`); }}><Wand2 size={16} />{t('brd.fromData')}</button>
                <button type="button" role="menuitem" onClick={async () => { const b = await v5Boards.create(caseId, false); qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] }); nav(`/cases/${caseId}/boards/${b.id}`); }}><Plus size={16} />{t('brd.blank')}</button>
              </div>
            )}
          </div>
        )}
      />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : q.data && (
        <>
          <Tabs active={tab} onChange={setTab} items={[{ key: 'boards', label: t('brd.tabActive'), count: q.data.boards.length }, { key: 'archived', label: t('brd.tabArchived'), count: q.data.archived.length }]} />
          {(tab === 'boards' ? q.data.boards : q.data.archived).length === 0 ? (
            <Empty text={t('brd.empty')} />
          ) : (
            <div className="thumbs">
              {(tab === 'boards' ? q.data.boards : q.data.archived).map((b) => (
                <Link key={b.id} to={`/cases/${caseId}/boards/${b.id}`} className="plain">
                  <div className="pv"><BoardThumb st={b.state} /></div>
                  <div className="meta">
                    <div className="row-between">
                      <strong className="trunc">{b.title}</strong>
                      {canEdit && q.data.mode === 'edit' && (
                        <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                          <MoreMenu
                            label={`Actions for ${b.id}`}
                            items={tab === 'boards'
                              ? [
                                  { label: t('brd.dup'), onClick: async () => { const n = await v5Boards.duplicate(caseId, b.id); qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] }); nav(`/cases/${caseId}/boards/${n.id}`); } },
                                  { label: t('brd.arch'), onClick: () => setArch(b.id) },
                                ]
                              : [{ label: t('brd.restore'), onClick: async () => { await v5Boards.archive(caseId, b.id, false); qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] }); } }]
                            }
                          />
                        </span>
                      )}
                    </div>
                    <div className="small muted"><span className="mono">{b.id}</span> · {t('brd.cardsN', { n: b.state.cards.length })} · {fmtDateTime(b.updatedAt)}</div>
                    {b.status !== 'Working' && <div style={{ marginTop: 6 }}><Status s={b.status} quiet /></div>}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
      {how && (
        <SidePanel title={t('brd.how')} onClose={() => setHow(false)}>
          <ol style={{ paddingLeft: 18 }}>{RULES.map((r) => <li key={r} style={{ marginBottom: 8 }}>{r}</li>)}</ol>
        </SidePanel>
      )}
      {arch && (
        <Confirm
          title={`Archive board ${arch}?`}
          body={<p>It is moved to Archived and can be restored anytime.</p>}
          action={t('brd.arch')}
          onClose={() => setArch(null)}
          onConfirm={async () => { await v5Boards.archive(caseId, arch, true); qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] }); setArch(null); }}
        />
      )}
    </>
  );
}
