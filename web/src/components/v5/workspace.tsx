// Case workspace parts: the activity panel (what was done in the case, newest first), the date scrubber (records per
// day; drag across it to set the dates every tab uses) and the investigation timeline (events worth a look, each
// cited). All read the unit server; the dates live in the page address (from, to) so they hold across tabs.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Pause, Play, Repeat2, Smartphone, Users, X, Zap } from 'lucide-react';
import { Skeleton } from '../ui';
import { v5Workspace, type ActivityEvent, type Timeline, type TimelineEvent } from '../../lib/v5';
import { officerName } from '../../lib/api';
import { fmtDateTime, fromUnix } from '../../lib/format';
import { fmtNum, t, useLang, type Key } from '../../i18n';

const dmy = (iso: string) => { const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : iso; };
const iso = (d: string) => { const m = d.match(/^(\d{2})-(\d{2})-(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : d; };

const ACT: Record<string, Key> = {
  'case.created': 'act.e.created', 'evidence.uploaded': 'act.e.uploaded', 'evidence.imported': 'act.e.imported', 'evidence.import.failed': 'act.e.failed',
  'evidence.mapping.saved': 'act.e.mapped', 'evidence.viewed': 'act.e.fileViewed', 'records.viewed': 'act.e.records', 'record.viewed': 'act.e.record',
  'records.exported': 'act.e.exported', 'analysis.run': 'act.e.analysis', 'analysis.explained': 'act.e.explained', 'analysis.compare': 'act.e.compare',
  'assistant.question': 'act.e.ask', 'finding.observation.saved': 'act.e.observation', 'finding.verified': 'act.e.verified', 'finding.rejected': 'act.e.rejected',
  'report.exported': 'act.e.report', 'subject.added': 'act.e.subject', 'evidence.hash.checked': 'act.e.hash', 'evidence.certificate.drafted': 'act.e.cert',
  'case.summary.viewed': 'act.e.summary', 'evidence.upload.started': 'act.e.uploadStarted',
};

export function ActivityPanel({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'activity'], queryFn: () => v5Workspace.activity(caseId), refetchInterval: 15000 });
  const items = (q.data?.events || []).filter((e) => ACT[e.event] && e.event !== 'records.viewed' && e.event !== 'evidence.viewed');
  return (
    <aside className="v6activity" aria-label={t('act.title')}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>{t('act.title')}</h2>
        <button type="button" className="roundbtn small" aria-label={t('act.close')} onClick={onClose}><X size={16} /></button>
      </div>
      {q.isLoading ? <Skeleton lines={5} /> : !items.length ? <p className="small muted">{t('act.none')}</p> : (
        <ol className="v6act-list">
          {items.slice(0, 25).map((e: ActivityEvent, i) => (
            <li key={i}>
              <span className="dot" aria-hidden="true" />
              <div>
                <div className="small">{t(ACT[e.event], { analysis: String(e.detail.analysis ?? ''), line: String(e.detail.line ?? ''), format: String(e.detail.format ?? '').toUpperCase() })}</div>
                <div className="tiny muted"><span data-data>{officerName(e.officer)}</span> · {fmtDateTime(fromUnix(e.at))}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}

/** Records per day across the case; drag to choose a period. The choice goes into the address as from and to. */
export function Scrubber({ caseId }: { caseId: string }) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const files = sp.get('files') || undefined;
  const q = useQuery({ queryKey: [caseId, 'timeline', files || ''], queryFn: () => v5Workspace.timeline(caseId, files ? { files } : {}) });
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const days = q.data?.days || [];
  const max = Math.max(1, ...days.map((d) => d.events));
  const from = sp.get('from'), to = sp.get('to');
  const sel = useMemo(() => {
    if (drag) return [Math.min(...drag), Math.max(...drag)] as [number, number];
    if (!from && !to) return null;
    const a = days.findIndex((d) => d.day >= iso(from || days[0]?.day || ''));
    let b = -1;
    days.forEach((d, i) => { if (d.day <= iso(to || days[days.length - 1]?.day || '')) b = i; });
    return a >= 0 && b >= a ? [a, b] as [number, number] : null;
  }, [drag, from, to, days]);
  const [playing, setPlaying] = useState(false);
  const selRef = useRef(sel);
  selRef.current = sel;
  useEffect(() => {
    if (!playing || !days.length) return;
    const id = setInterval(() => {
      const cur = selRef.current;
      if (!cur) { apply(0, 0); return; }
      const w = cur[1] - cur[0];
      if (cur[1] >= days.length - 1) { setPlaying(false); return; }
      apply(cur[0] + 1, Math.min(days.length - 1, cur[1] + 1 + 0 * w));
    }, 900);
    return () => clearInterval(id);
  }, [playing, days.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!days.length) return null;
  const at = (x: number) => { const r = box.current!.getBoundingClientRect(); return Math.max(0, Math.min(days.length - 1, Math.floor(((x - r.left) / r.width) * days.length))); };
  const apply = (a: number, b: number) => {
    const n = new URLSearchParams(sp);
    n.set('from', dmy(days[Math.min(a, b)].day)); n.set('to', dmy(days[Math.max(a, b)].day)); n.delete('page');
    setSp(n);
  };
  const clear = () => { const n = new URLSearchParams(sp); n.delete('from'); n.delete('to'); setSp(n); };
  const months = days.reduce<{ i: number; label: string }[]>((acc, d, i) => { const m = d.day.slice(0, 7); if (!acc.length || acc[acc.length - 1].label !== m) acc.push({ i, label: m }); return acc; }, []);
  const step = (dir: number) => { const [a, b] = sel || [0, days.length - 1]; const w = b - a; const na = Math.max(0, Math.min(days.length - 1 - w, a + dir * Math.max(1, w + 1))); apply(na, na + w); };
  return (
    <div className="v6scrub" role="group" aria-label={t('scr.label')}>
      <div className="v6scrub-info small">
        {sel ? <>{t('scr.range', { a: dmy(days[sel[0]].day), b: dmy(days[sel[1]].day) })} <button type="button" className="btn text small" onClick={clear}>{t('scr.all')}</button></>
          : <span className="muted">{t('scr.hint')}</span>}
        <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
          <button type="button" className="roundbtn small" aria-pressed={playing} aria-label={playing ? t('scr.pause') : t('scr.play')} title={playing ? t('scr.pause') : t('scr.play')} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
          <button type="button" className="roundbtn small" aria-label={t('scr.prev')} onClick={() => step(-1)}>‹</button>
          <button type="button" className="roundbtn small" aria-label={t('scr.next')} onClick={() => step(1)}>›</button>
        </span>
      </div>
      <div ref={box} className="v6scrub-bars" tabIndex={0} aria-label={t('scr.bars', { n: days.length })}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); const i = at(e.clientX); setDrag([i, i]); }}
        onPointerMove={(e) => { if (drag) setDrag([drag[0], at(e.clientX)]); }}
        onPointerUp={() => { if (drag) { apply(drag[0], drag[1]); setDrag(null); } }}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); if (e.key === 'Escape') clear(); }}>
        {days.map((d, i) => (
          <span key={d.day} className={`b ${sel && i >= sel[0] && i <= sel[1] ? 'in' : ''}`} style={{ height: `${Math.max(6, 100 * Math.sqrt(d.events / max))}%` }} title={`${dmy(d.day)}: ${fmtNum(d.events)}`} />
        ))}
      </div>
      <div className="v6scrub-months tiny muted" aria-hidden="true">{months.map((m) => <span key={m.label} style={{ left: `${(100 * m.i) / days.length}%` }}>{m.label.slice(5)}-{m.label.slice(0, 4)}</span>)}</div>
    </div>
  );
}

const ICON = { handset: Smartphone, sim: Repeat2, colocation: Users, burst: Zap };
function eventText(e: TimelineEvent) {
  const v = { number: e.number, other: e.other ?? '', value: e.value ?? '', minutes: String(e.minutes ?? ''), times: String(e.times ?? ''), events: String(e.events ?? '') };
  return t(`tl.${e.kind}` as Key, v);
}

/** The investigation timeline: one card per event, by date, joined to a line; the newest highlighted. */
export function InvestigationTimeline({ caseId, data, names }: { caseId: string; data: Timeline; names: Record<string, string> }) {
  useLang();
  const ev = data.events;
  if (!ev.length) return <p className="muted">{t('tl.none')}</p>;
  return (
    <div className="v6tl" role="list" aria-label={t('tl.title')}>
      {ev.map((e, i) => {
        const Icon = ICON[e.kind] || ArrowLeftRight;
        const last = i === ev.length - 1;
        return (
          <div key={i} className="v6tl-item" role="listitem">
            <span className={last ? 'lime-mark' : 'v6tl-mark'} aria-hidden="true"><Icon size={16} /></span>
            <div className="v6tl-card">
              <div className="tiny muted">{dmy(e.at)}{e.at.length > 10 ? ` ${e.at.slice(11, 16)}` : ''}</div>
              <div className="v6tl-text">{eventText(e)}</div>
              <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(e.cite.file_id)}&line=${e.cite.line}`}><span data-data>{names[e.cite.file_id] || e.cite.file_id}</span>, {t('rec.line')} {e.cite.line}</Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
