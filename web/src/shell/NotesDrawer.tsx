// Notes drawer on every case page. Shortcut N. Keeps both Case notes and route-grouped Margin notes.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpRight, Bookmark, CheckSquare, Edit3, Highlighter, Pin, Trash2 } from 'lucide-react';
import { notes, officerName } from '../lib/api';
import {
  MARGIN_TAGS,
  formatIstShort,
  isMarginSupportedPath,
  shortFileLabel,
  type MarginAnnotation,
  type MarginTag,
} from '../lib/annotations';
import { useMarginAnnotations } from '../components/MarginAnnotator';
import { Button, SidePanel, useApi, Load } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { t, useLang, type Key } from '../i18n';

let open = false;
let activeTab: 'case' | 'margin' = 'case';
const subs = new Set<() => void>();
export function openNotes(tab?: 'case' | 'margin') {
  open = true;
  if (tab) activeTab = tab;
  subs.forEach((f) => f());
}
function setDrawerTab(tab: 'case' | 'margin') {
  activeTab = tab;
  subs.forEach((f) => f());
}
function close() {
  open = false;
  subs.forEach((f) => f());
}
const useOpen = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => open);
const useTab = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => activeTab);

const ROUTE_ORDER = ['F1', 'F2', 'F3', 'F5', 'F6', 'F7', 'F8', 'F9', 'F11', 'F18', 'F21', 'F22', 'F23', 'F24', 'F25', 'E1', 'D3'];

function routeTitle(code: string): string {
  const k = `mn.route.${code}` as Key;
  const label = t(k);
  return label === k ? code : label;
}

export function NotesDrawer({ caseId }: { caseId: string }) {
  const isOpen = useOpen();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'n' || e.key === 'N') && !/\/(cases|dashboard)$/.test(location.pathname)) {
        e.preventDefault();
        openNotes();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => () => close(), [caseId]);
  if (!isOpen) return null;
  return <Inner caseId={caseId} />;
}

function Inner({ caseId }: { caseId: string }) {
  useLang();
  const qc = useQueryClient();
  const loc = useLocation();
  const tab = useTab();
  const marginCtx = useMarginAnnotations();
  const canMargin = !!marginCtx?.canRead;
  const effectiveTab: 'case' | 'margin' = canMargin ? tab : 'case';

  const q = useApi([caseId, 'notes'], () => notes.list(caseId));
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [tagFilter, setTagFilter] = useState<MarginTag | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editTag, setEditTag] = useState<MarginTag | undefined>(undefined);
  const [editLeader, setEditLeader] = useState(true);
  const [editBusy, setEditBusy] = useState(false);

  const marginCount = marginCtx?.annotations.length || 0;
  const usedTags = useMemo(
    () =>
      MARGIN_TAGS.filter(
        (tg) => tg === tagFilter || marginCtx?.annotations.some((a) => a.tag === tg),
      ),
    [marginCtx?.annotations, tagFilter],
  );

  const groupedMargin = useMemo(() => {
    if (!marginCtx) return [];
    const ql = search.trim().toLowerCase();
    const items = marginCtx.annotations.filter((ann) => {
      if (tagFilter !== 'ALL' && ann.tag !== tagFilter) return false;
      if (!ql) return true;
      return (
        ann.noteText.toLowerCase().includes(ql) ||
        ann.targetAnchor.label.toLowerCase().includes(ql) ||
        ann.routeCode.toLowerCase().includes(ql) ||
        ann.createdBy.name.toLowerCase().includes(ql)
      );
    });
    const byRoute = new Map<string, MarginAnnotation[]>();
    for (const ann of items) {
      const arr = byRoute.get(ann.routeCode) || [];
      arr.push(ann);
      byRoute.set(ann.routeCode, arr);
    }
    return [...byRoute.entries()].sort((a, b) => {
      const ia = ROUTE_ORDER.indexOf(a[0]);
      const ib = ROUTE_ORDER.indexOf(b[0]);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a[0].localeCompare(b[0]);
    });
  }, [marginCtx, search, tagFilter]);

  return (
    <SidePanel
      title={effectiveTab === 'margin' ? t('mn.marginNotes') : t('mn.caseNotes')}
      onClose={close}
      footer={effectiveTab === 'case' ? <Link to={`/cases/${caseId}/notes`}>All notes with versions</Link> : undefined}
    >
      {canMargin && (
        <div className="seg margin-drawer-tabs" role="tablist" aria-label={t('mn.caseNotes')} style={{ marginBottom: 14 }}>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'case'}
            className={effectiveTab === 'case' ? 'on' : ''}
            onClick={() => setDrawerTab('case')}
          >
            {t('mn.caseNotes')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'margin'}
            className={effectiveTab === 'margin' ? 'on' : ''}
            onClick={() => setDrawerTab('margin')}
          >
            {t('mn.marginNotes')} ({marginCount})
          </button>
        </div>
      )}

      {effectiveTab === 'case' && (
        <Load q={q}>{(d) => (
          <div className="stack">
            {d.mode !== 'read' && (
              <div>
                <label htmlFor="quick-note" className="label">New note</label>
                <textarea id="quick-note" className="input" style={{ marginTop: 6 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Observation, call with an operator, instruction from a senior" />
                {err && <p className="small" style={{ color: 'var(--danger)' }}>{err}</p>}
                <div className="row" style={{ marginTop: 8 }}>
                  <Button kind="primary" small disabled={!body.trim() || busy} onClick={async () => { setBusy(true); setErr(null); try { await notes.save(caseId, null, body.trim(), []); setBody(''); qc.invalidateQueries({ queryKey: [caseId, 'notes'] }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>Save note</Button>
                </div>
              </div>
            )}
            <ul className="list-ruled">
              {d.notes.slice(0, 12).map((n) => (
                <li key={n.id} style={{ padding: '12px 0' }}>
                  <div className="small muted">{officerName(n.author)} · {fmtDateTime(n.createdAt)}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>
                </li>
              ))}
              {d.notes.length === 0 && <li className="muted" style={{ padding: '12px 0' }}>No notes yet.</li>}
            </ul>
          </div>
        )}</Load>
      )}

      {effectiveTab === 'margin' && marginCtx && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <input
              type="search"
              className="input grow"
              placeholder={t('mn.searchPlaceholder')}
              aria-label={t('mn.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {marginCtx.canWrite && isMarginSupportedPath(loc.pathname) && (
              <Button
                small
                icon={<Highlighter size={14} />}
                onClick={() => {
                  marginCtx.setAnnotateMode(true);
                  close();
                }}
              >
                {t('mn.annotate')}
              </Button>
            )}
          </div>

          {usedTags.length > 0 && (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`chip margin-tag-chip ${tagFilter === 'ALL' ? 'on' : ''}`}
                onClick={() => setTagFilter('ALL')}
              >
                {t('mn.filterAll')}
              </button>
              {usedTags.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  className={`chip margin-tag-chip ${tagFilter === tg ? 'on' : ''}`}
                  onClick={() => setTagFilter(tagFilter === tg ? 'ALL' : tg)}
                >
                  {t(`mn.tag.${tg}` as Key)}
                </button>
              ))}
            </div>
          )}

          {groupedMargin.length === 0 ? (
            <div className="card flat" style={{ padding: 14 }}>
              <p className="small muted" style={{ margin: 0 }}>{t('mn.empty')}</p>
            </div>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {groupedMargin.map(([code, items]) => (
                <section key={code} className="margin-drawer-group">
                  <div className="row-between margin-drawer-group-head">
                    <div className="row" style={{ gap: 8 }}>
                      <span className="tag mono">{code}</span>
                      <strong className="small">{routeTitle(code)}</strong>
                    </div>
                    <span className="small muted mono">{items.length}</span>
                  </div>

                  <div className="stack" style={{ gap: 8 }}>
                    {items.map((ann) => (
                      <article key={ann.id} className="margin-drawer-item">
                        <button
                          type="button"
                          className="margin-drawer-jump"
                          onClick={() => {
                            close();
                            marginCtx.jumpToAnnotation(ann);
                          }}
                        >
                          <div className="row-between" style={{ gap: 8, width: '100%' }}>
                            <span className="small" style={{ fontWeight: 600, textAlign: 'left' }} data-data>
                              <Bookmark size={12} style={{ verticalAlign: -2, marginRight: 5, color: 'var(--accent)' }} aria-hidden="true" />
                              {ann.targetAnchor.label}
                            </span>
                            <span className="row small muted" style={{ gap: 3, flexShrink: 0 }}>
                              <span>{t('mn.jumpTo')}</span>
                              <ArrowUpRight size={13} aria-hidden="true" />
                            </span>
                          </div>
                        </button>

                        <div className="small muted mono" style={{ marginTop: 4 }}>
                          {ann.createdBy.name} · {ann.createdBy.role} · {formatIstShort(ann.createdAtIst)}
                        </div>

                        {(ann.tag || ann.staleDataset) && (
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                            {ann.tag && <span className="tag acc">{t(`mn.tag.${ann.tag}` as Key)}</span>}
                            {ann.staleDataset && (
                              <span className="margin-stale-badge">
                                <AlertTriangle size={12} aria-hidden="true" />
                                {t('mn.staleBadge')}
                              </span>
                            )}
                          </div>
                        )}

                        {editingId === ann.id ? (
                          <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              {MARGIN_TAGS.map((tg) => {
                                const on = editTag === tg;
                                return (
                                  <button
                                    key={tg}
                                    type="button"
                                    className={`chip margin-tag-chip ${on ? 'on' : ''}`}
                                    aria-pressed={on}
                                    onClick={() => setEditTag(on ? undefined : tg)}
                                  >
                                    {t(`mn.tag.${tg}` as Key)}
                                  </button>
                                );
                              })}
                            </div>
                            <textarea
                              className="input"
                              rows={3}
                              maxLength={280}
                              aria-label={t('mn.noteLabel')}
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                            />
                            <label className="check small" style={{ minHeight: 24, alignItems: 'center' }}>
                              <input type="checkbox" checked={editLeader} onChange={(e) => setEditLeader(e.target.checked)} />
                              <span>{t('mn.leaderToggle')}</span>
                            </label>
                            <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                              <Button small onClick={() => setEditingId(null)}>{t('mn.cancel')}</Button>
                              <button
                                type="button"
                                className="btn small margin-save-btn"
                                disabled={editBusy || !editNote.trim()}
                                onClick={async () => {
                                  setEditBusy(true);
                                  try {
                                    await marginCtx.updateNote(ann.id, {
                                      noteText: editNote.trim(),
                                      tag: editTag ?? null,
                                      clearTag: !editTag,
                                      showLeaderLine: editLeader,
                                    });
                                    setEditingId(null);
                                  } finally {
                                    setEditBusy(false);
                                  }
                                }}
                              >
                                {editBusy ? t('mn.saving') : t('mn.save')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="small" style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }} data-data>
                            {ann.noteText}
                          </p>
                        )}

                        {ann.targetAnchor.citations.length > 0 && (
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                            {ann.targetAnchor.citations.map((c, idx) => (
                              <Link
                                key={`${c.fileId}:${c.row}:${idx}`}
                                className="cite"
                                to={`/cases/${caseId}/records?files=${encodeURIComponent(c.fileId)}&line=${c.row}`}
                                onClick={close}
                              >
                                {t('mn.lineCite', { file: shortFileLabel(c.fileId, marginCtx.fileNames), row: c.row })}
                              </Link>
                            ))}
                          </div>
                        )}

                        {editingId !== ann.id && (marginCtx.canWrite || marginCtx.canEditAnnotation(ann)) && (
                          <div className="margin-drawer-actions">
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              {marginCtx.canWrite && (
                                <>
                                  <Button small icon={<Pin size={12} />} onClick={() => void marginCtx.promoteNote(ann, 'board')}>
                                    {t('mn.pinBoard')}
                                  </Button>
                                  <Button
                                    small
                                    icon={<CheckSquare size={12} />}
                                    disabled={!ann.targetAnchor.citations.length}
                                    why={t('mn.promoteNeedCite')}
                                    onClick={() => void marginCtx.promoteNote(ann, 'finding')}
                                  >
                                    {t('mn.promoteFinding')}
                                  </Button>
                                </>
                              )}
                            </div>
                            {marginCtx.canEditAnnotation(ann) && (
                              <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="iconbtn"
                                  style={{ width: 28, height: 28 }}
                                  aria-label={t('mn.edit')}
                                  title={t('mn.edit')}
                                  onClick={() => {
                                    setEditingId(ann.id);
                                    setEditNote(ann.noteText);
                                    setEditTag(ann.tag);
                                    setEditLeader(ann.showLeaderLine);
                                  }}
                                >
                                  <Edit3 size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="iconbtn"
                                  style={{ width: 28, height: 28, color: 'var(--danger)' }}
                                  aria-label={t('mn.delete')}
                                  title={t('mn.delete')}
                                  onClick={() => void marginCtx.removeNote(ann.id)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </SidePanel>
  );
}
