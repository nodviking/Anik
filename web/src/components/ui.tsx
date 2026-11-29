// Shared component library: one look, one behaviour. Catalogue at /dev/components.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, ArrowDown, ArrowUp, X, Copy, Check, MoreHorizontal, ArrowLeft } from 'lucide-react';
import { ApiError, me } from '../lib/api';
import { fmtInt } from '../lib/format';
import { Saathi } from './Saathi';
import { statusLabel, t } from '../i18n';
import { annotatableProps, type AnnotatableSpec } from './MarginAnnotator';

// ---------- Buttons ----------
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'secondary' | 'text' | 'danger'; small?: boolean; icon?: ReactNode; why?: string };
export function Button({ kind = 'secondary', small, icon, children, className = '', why, ...rest }: BtnProps) {
  return (
    <button type="button" className={`btn ${kind === 'primary' ? 'primary' : kind === 'text' ? 'text' : ''} ${small ? 'small' : ''} ${className}`} title={rest.disabled && why ? why : rest.title} {...rest}>
      {icon}{children}
    </button>
  );
}
export function LinkButton({ to, kind = 'secondary', small, icon, children }: { to: string; kind?: 'primary' | 'secondary' | 'text'; small?: boolean; icon?: ReactNode; children: ReactNode }) {
  return <Link to={to} className={`btn ${kind === 'primary' ? 'primary' : kind === 'text' ? 'text' : ''} ${small ? 'small' : ''} plain`} style={kind === 'primary' ? { color: 'var(--ink-inv)' } : undefined}>{icon}{children}</Link>;
}

// ---------- Page head and tabs ----------
/** Page header: eyebrow, huge title ending in an orange full stop, one line of grey copy (at most 90 characters). */
export function PageHead({ title, sub, actions, children, eyebrow, how, compact, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children?: ReactNode; eyebrow?: ReactNode; how?: () => void; compact?: boolean; back?: { to: string; label: string } }) {
  useEffect(() => { if (typeof title === 'string') document.title = `${title} · ANIK`; }, [title]);
  const shown = typeof title === 'string' ? <>{title.replace(/[.]$/, '')}<span className="stop">.</span></> : title;
  return (
    <header className={`pagehead enter ${compact ? 'compact' : ''}`}>
      <div className="grow">{back && <Link to={back.to} className="backlink plain" style={{ marginLeft: -8, marginBottom: 8 }}><ArrowLeft size={16} aria-hidden="true" />{back.label}</Link>}{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{shown}</h1>{(sub || how) && <div className="sub">{sub}{how && <button className="how" onClick={how}>{t('ui.how')}</button>}</div>}{children}</div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}
export function Tabs({ items, active, onChange }: { items: { key: string; label: ReactNode; count?: number; to?: string }[]; active: string; onChange?: (k: string) => void }) {
  return (
    <nav className="tabs" role="tablist">
      {items.map((i) => i.to ? (
        <Link key={i.key} to={i.to} role="tab" aria-selected={active === i.key} className={`plain ${active === i.key ? 'active' : ''}`}>{i.label}{i.count != null && <span className="count">{fmtInt(i.count)}</span>}</Link>
      ) : (
        <button key={i.key} role="tab" aria-selected={active === i.key} className={active === i.key ? 'active' : ''} onClick={() => onChange?.(i.key)}>{i.label}{i.count != null && <span className="count">{fmtInt(i.count)}</span>}</button>
      ))}
    </nav>
  );
}

// ---------- Fields ----------
export function Field({ label, required, help, error, children, id }: { label: ReactNode; required?: boolean; help?: ReactNode; error?: string | null; children: ReactNode; id?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && ' *'}</label>
      {children}
      {help && <div className="help">{help}</div>}
      {error && <div className="err" role="alert"><AlertCircle size={16} aria-hidden /> <span>Error: {error}</span></div>}
    </div>
  );
}
export const ReqNote = () => <p className="req-note">{t('ui.req')}</p>;

// ---------- Status, banner, chips ----------
const OK = new Set(['Verified', 'Approved', 'Issued', 'Ready', 'Active', 'Done', 'Data received', 'Intact', 'Running', 'Confirmed', 'Healthy']);
const WARN = new Set(['Needs mapping', 'Ready with warnings', 'Sent for review', 'Changes requested', 'Under review', 'Processing', 'Draft', 'Sent', 'Overdue', 'Queued', 'Open']);
const BAD = new Set(['Rejected', 'Failed', 'Excluded', 'Broken', 'Revoked', 'Dismissed']);
/** Status chip: a dot plus a label. Colour never carries meaning alone. */
export function Status({ s, quiet }: { s: string; quiet?: boolean }) {
  return <span className={`status ${quiet ? 'quiet' : OK.has(s) ? 'ok' : WARN.has(s) ? 'warn' : BAD.has(s) ? 'bad' : ''}`}>{statusLabel(s)}</span>;
}
export function Banner({ children, link }: { children: ReactNode; link?: { label: string; to?: string; onClick?: () => void } }) {
  return (
    <div className="banner enter" role="status">
      <div className="msg"><AlertCircle size={18} aria-hidden /><span>{children}</span></div>
      {link && (link.to ? <Link to={link.to}>{link.label}</Link> : <Button kind="text" small onClick={link.onClick}>{link.label}</Button>)}
    </div>
  );
}
export function Chips({ items, onRemove, onAdd, onClear }: { items: { key: string; label: ReactNode }[]; onRemove: (k: string) => void; onAdd?: () => void; onClear?: () => void }) {
  return (
    <div className="chips">
      {items.map((c) => <span key={c.key} className="chip">{c.label}<button aria-label={`Remove filter ${typeof c.label === 'string' ? c.label : c.key}`} onClick={() => onRemove(c.key)}><X size={14} /></button></span>)}
      {onAdd && <button className="chip add" onClick={onAdd}>+ Add filter</button>}
      {items.length > 0 && onClear && <Button kind="text" small onClick={onClear}>{t('ui.clearAll')}</Button>}
    </div>
  );
}
export function Saved({ show }: { show: boolean }) { return show ? <span className="saved" role="status">{t('common.saved')}</span> : null; }
export function useSaved(): [boolean, () => void] {
  const [s, setS] = useState(false);
  const ref = useRef<number>(0);
  return [s, useCallback(() => { setS(true); clearTimeout(ref.current); ref.current = window.setTimeout(() => setS(false), 2200); }, [])];
}

// ---------- Overflow menu ----------
/** A small menu behind a three dot button, for secondary row actions. */
export function MoreMenu({ items, label = t('ui.more') }: { items: { label: string; onClick: () => void; danger?: boolean }[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  return (
    <div style={{ position: 'relative' }} ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="iconbtn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={18} /></button>
      {open && <div className="menu" role="menu" style={{ top: 40 }}>{items.map((i) => <button key={i.label} role="menuitem" style={i.danger ? { color: 'var(--danger)' } : undefined} onClick={() => { setOpen(false); i.onClick(); }}>{i.label}</button>)}</div>}
    </div>
  );
}

// ---------- Copy ----------
export function CopyBtn({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return <Button kind="text" small icon={ok ? <Check size={14} /> : <Copy size={14} />} onClick={() => { navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copied' : label}</Button>;
}

// ---------- Key value and stats ----------
export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return <div className="kv">{rows.map(([k, v], i) => <FragmentPair key={i} k={k} v={v} />)}</div>;
}
function FragmentPair({ k, v }: { k: ReactNode; v: ReactNode }) { return <><div>{k}</div><div>{v}</div></>; }
export function Stats({ items }: { items: { v: ReactNode; l: ReactNode; to?: string; tone?: 'accent' | 'dark' | 'grey' }[] }) {
  return <div className="stats stagger">{items.map((i, n) => i.to ? <Link key={n} to={i.to} className={`plain ${i.tone || ''}`}><div className="v">{i.v}</div><div className="l">{i.l}</div></Link> : <div key={n} className={i.tone || ''}><div className="v">{i.v}</div><div className="l">{i.l}</div></div>)}</div>;
}

// ---------- Empty, loading, error ----------
export function Empty({ text, action, guide = true }: { text: ReactNode; action?: ReactNode; guide?: boolean }) {
  return <div className="empty enter">{guide && <Saathi pose="calm" size={44} />}<p>{text}</p>{action}</div>;
}
export function Skeleton({ lines = 6 }: { lines?: number }) {
  const [long, setLong] = useState(false);
  useEffect(() => { const id = setTimeout(() => setLong(true), 3000); return () => clearTimeout(id); }, []);
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="skel" style={{ width: '32%', height: 26 }} />
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: `${92 - (i % 3) * 14}%` }} />)}
      {long && <p className="muted">{t('state.loadingLong')}</p>}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error instanceof ApiError ? error : null;
  const [sent, setSent] = useState(false);
  if (e?.status === 403) return <NoAccess message={e.message} />;
  if (e?.status === 404) return <Empty text={`${e.message} The link may be old or mistyped.`} action={<LinkButton to="/search">{t('ui.search')}</LinkButton>} />;
  const ref = e?.ref || 'ERR-' + Math.floor(100000 + Math.random() * 899999);
  return (
    <div className="errorbox enter" role="alert">
      <p><strong>{e?.message || t('ui.loadError')}</strong></p>
      <p className="muted small">Reference number {ref}. Anything you typed on this page is kept.</p>
      <div className="row">
        {retry && <Button onClick={retry}>{t('common.tryAgain')}</Button>}
        <Button kind="text" disabled={sent} onClick={() => { me.messageAdmin(`Error ${ref}`, `Page ${location.pathname}`, 'Q3'); setSent(true); }}>{sent ? 'Reported' : t('common.report')}</Button>
      </div>
    </div>
  );
}
export function NoAccess({ message }: { message?: string }) {
  return (
    <div className="errorbox enter">
      <h2 style={{ fontSize: 20, marginBottom: 8 }}>{t('ui.noAccess')}</h2>
      <p>{message || t('ui.noAccessWhy')} Access to a case is granted by its lead IO; roles are granted by the unit administrator, SI Amit Rathore.</p>
      <LinkButton to={`/403?from=${encodeURIComponent(location.pathname)}`}>{t('ui.requestAccess')}</LinkButton>
    </div>
  );
}

/** Standard data loader: skeleton, error with reference, then content. */
export function Load<T>({ q, children, lines }: { q: UseQueryResult<T>; children: (d: T) => ReactNode; lines?: number }) {
  if (q.isPending) return <Skeleton lines={lines} />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  return <>{children(q.data as T)}</>;
}
export function useApi<T>(key: unknown[], fn: () => Promise<T>, opts: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: key, queryFn: fn, enabled: opts.enabled, retry: (n, e) => !(e instanceof ApiError) && n < 1 });
}

// ---------- Side panel and dialog ----------
export function SidePanel({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <aside className="sidepanel" role="complementary" aria-label={typeof title === 'string' ? title : 'Details'}>
      <div className="sp-head"><h2>{title}</h2><Button kind="text" small onClick={onClose} icon={<X size={16} />}>{t('ui.close')}</Button></div>
      <div className="sp-body">{children}</div>
      {footer && <div className="sp-foot">{footer}</div>}
    </aside>
  );
}
/** Side panel state kept in the URL so the browser Back button closes it. */
export function usePanelParam(name = 'panel'): [string | null, (v: string | null) => void] {
  const [sp, setSp] = useSearchParams();
  const v = sp.get(name);
  const set = useCallback((x: string | null) => { const n = new URLSearchParams(sp); if (x) n.set(name, x); else n.delete(name); setSp(n, { replace: !x ? false : false }); }, [sp, setSp, name]);
  return [v, set];
}
export function Dialog({ title, children, onClose, actions, wide }: { title: ReactNode; children: ReactNode; onClose: () => void; actions: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    const f = ref.current?.querySelector<HTMLElement>('input, select, textarea, button.primary');
    f?.focus();
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="d-head"><h2>{title}</h2></div>
        <div className="d-body">{children}</div>
        <div className="d-foot">{actions}</div>
      </div>
    </div>
  );
}
/** Confirmation that names the object, states the effect, and optionally asks for a reason. */
export function Confirm({ title, body, action, onConfirm, onClose, reason, reasonLabel = 'Reason', busy }: { title: string; body: ReactNode; action: string; onConfirm: (reason: string) => void | Promise<void>; onClose: () => void; reason?: boolean; reasonLabel?: string; busy?: boolean }) {
  const [r, setR] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  return (
    <Dialog title={title} onClose={onClose} actions={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button kind="primary" disabled={busy || working} onClick={async () => { if (reason && !r.trim()) { setErr('Enter a reason. It is recorded in the case activity.'); return; } setWorking(true); try { await onConfirm(r); onClose(); } catch (e) { setErr((e as Error).message); } finally { setWorking(false); } }}>{action}</Button></>}>
      <div className="stack-sm">{body}</div>
      {reason && <div style={{ marginTop: 12 }}><Field label={reasonLabel} required error={err} id="confirm-reason"><textarea id="confirm-reason" className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field></div>}
      {!reason && err && <p className="err"><strong>{err}</strong></p>}
    </Dialog>
  );
}

// ---------- Stepper ----------
export function Stepper({ steps, current, onGo, maxReached }: { steps: string[]; current: number; onGo: (n: number) => void; maxReached: number }) {
  return (
    <ol className="stepper" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s} style={{ listStyle: 'none', flex: 1 }}>
          <button className={i + 1 === current ? 'on' : i + 1 <= maxReached ? 'done' : ''} disabled={i + 1 > maxReached} aria-current={i + 1 === current ? 'step' : undefined} onClick={() => onGo(i + 1)} style={{ width: '100%' }}>
            <span className="n">{String(i + 1).padStart(2, '0')}</span><span>{s}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// ---------- Toast ----------
/** A short message at the bottom. With undo, it carries an Undo button and stays for 8 seconds. */
const ToastCtx = createContext<(msg: ReactNode, undo?: () => void) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [m, setM] = useState<{ x: ReactNode; undo?: () => void } | null>(null);
  const tid = useRef(0);
  const show = useCallback((x: ReactNode, undo?: () => void) => { setM({ x, undo }); clearTimeout(tid.current); tid.current = window.setTimeout(() => setM(null), undo ? 8000 : 4000); }, []);
  return <ToastCtx.Provider value={show}>{children}{m && <div className="toast" role="status">{m.x}{m.undo && <button type="button" style={{ marginLeft: 14 }} onClick={() => { m.undo!(); setM(null); }}>{t('ui.undo')}</button>}</div>}</ToastCtx.Provider>;
}
export const useToast = () => useContext(ToastCtx);

// ---------- Table ----------
export interface Col<T> { key: string; label: string; get: (r: T) => string | number; render?: (r: T) => ReactNode; num?: boolean; mono?: boolean; bar?: boolean; barAcc?: (r: T) => boolean; total?: (rows: T[]) => ReactNode; width?: number | string }
export function Table<T>({ rows, cols, rowKey, onRow, rowAnnotate, selected, defaultSort, sortParam = 'sort', pageSize = 50, empty = t('ui.noMatch'), highlight, caption, footer }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onRow?: (r: T) => void; rowAnnotate?: (r: T) => AnnotatableSpec | undefined; selected?: string | null; defaultSort?: { key: string; dir: 'asc' | 'desc' }; sortParam?: string; pageSize?: number; empty?: ReactNode; highlight?: string | null; caption?: string; footer?: ReactNode;
}) {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get(sortParam);
  const sort = raw ? { key: raw.replace(/^-/, ''), dir: raw.startsWith('-') ? 'asc' as const : 'desc' as const } : defaultSort || { key: cols[0].key, dir: 'asc' as const };
  const [page, setPage] = useState(0);
  const [all, setAll] = useState(false);
  const top = pageSize <= 20;
  const sorted = useMemo(() => {
    const c = cols.find((x) => x.key === sort.key) || cols[0];
    const out = [...rows].sort((a, b) => { const x = c.get(a), y = c.get(b); const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true }); return sort.dir === 'asc' ? r : -r; });
    return out;
  }, [rows, cols, sort.key, sort.dir]);
  useEffect(() => { if (highlight) { const i = sorted.findIndex((r) => rowKey(r) === highlight); if (i >= 0) setPage(Math.floor(i / pageSize)); } }, [highlight, sorted, pageSize, rowKey]);
  useEffect(() => { setPage(0); }, [rows.length]);
  const max = Math.max(1, ...cols.filter((c) => c.bar).flatMap((c) => rows.map((r) => Number(c.get(r)) || 0)));
  const pageRows = top ? (all ? sorted : sorted.slice(0, pageSize)) : sorted.slice(page * pageSize, page * pageSize + pageSize);
  const setSort = (k: string) => { const n = new URLSearchParams(sp); const dir = sort.key === k && sort.dir === 'desc' ? 'asc' : 'desc'; n.set(sortParam, dir === 'asc' ? '-' + k : k); setSp(n, { replace: true }); };
  const pages = top ? 1 : Math.ceil(sorted.length / pageSize);
  const hasTotals = cols.some((c) => c.total);
  return (
    <div className="tablewrap">
      <table className="t">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead><tr>{cols.map((c) => {
          const on = sort.key === c.key;
          return <th key={c.key} className={c.num ? 'num' : ''} style={{ width: c.width }} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
            <button onClick={() => setSort(c.key)} aria-label={c.label || 'Actions'}>{c.label || <span className="sr-only">Actions</span>}{on && <span className="sorted"> ({t('ui.sorted')}) {sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}</span>}</button>
          </th>;
        })}</tr></thead>
        <tbody>
          {pageRows.length === 0 && <tr><td colSpan={cols.length} style={{ padding: 16 }}>{empty}</td></tr>}
          {pageRows.map((r) => {
            const k = rowKey(r);
            const annSpec = rowAnnotate?.(r);
            return (
              <tr key={k} className={`${onRow ? 'click' : ''} ${selected === k ? 'sel' : ''} ${highlight === k ? 'hl' : ''}`} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? (e) => { if (e.key === 'Enter') onRow(r); if (e.key === 'ArrowDown') (e.currentTarget.nextElementSibling as HTMLElement)?.focus(); if (e.key === 'ArrowUp') (e.currentTarget.previousElementSibling as HTMLElement)?.focus(); } : undefined} {...(annSpec ? annotatableProps(annSpec) : {})}>
                {cols.map((c) => {
                  const v = c.get(r);
                  return <td key={c.key} className={`${c.num ? 'num' : ''} ${c.mono ? 'mono' : ''}`}>{c.render ? c.render(r) : typeof v === 'number' && c.num ? fmtInt(v) : v}{c.bar && <span className={`bar ${c.barAcc?.(r) ? 'acc' : ''}`} style={{ width: Math.max(2, (Number(v) / max) * 80) }} aria-hidden />}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
        {hasTotals && rows.length > 0 && <tfoot><tr>{cols.map((c, i) => <td key={c.key} className={c.num ? 'num' : ''}>{c.total ? c.total(rows) : i === 0 ? `Total, all ${fmtInt(rows.length)} rows` : ''}</td>)}</tr></tfoot>}
      </table>
      <div className="pager">
        <span>{top && !all && sorted.length > pageSize ? t('ui.top', { n: pageSize, total: fmtInt(sorted.length) }) : t('ui.rows', { n: fmtInt(sorted.length) })}{pages > 1 ? `, ${t('ui.page', { n: page + 1, of: pages })}` : ''}</span>
        {top && sorted.length > pageSize && <Button small kind="text" onClick={() => setAll(!all)}>{all ? t('ui.showTop', { n: pageSize }) : t('ui.showAll', { n: fmtInt(sorted.length) })}</Button>}
        {footer}
        {pages > 1 && <span className="row"><Button small disabled={page === 0} onClick={() => setPage(page - 1)}>{t('ui.prevPage')}</Button><Button small disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>{t('ui.nextPage')}</Button></span>}
      </div>
    </div>
  );
}
export const sum = <T,>(f: (r: T) => number) => (rows: T[]) => fmtInt(rows.reduce((a, r) => a + f(r), 0));

// ---------- Charts ----------
export function Bars({ rows, onPick, selected, asked, unit = '' }: { rows: { key: string; label: ReactNode; value: number; display?: string }[]; onPick?: (k: string) => void; selected?: string | null; asked?: (k: string) => boolean; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="chart-bars" role="list">
      {rows.map((r) => (
        <div key={r.key} role="listitem" className={`r ${selected === r.key ? 'sel' : ''}`} onClick={() => onPick?.(r.key)}>
          <div className="lbl mono small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</div>
          <div className="track"><div className={`fill ${asked?.(r.key) ? 'acc' : ''}`} style={{ width: `${(r.value / max) * 82}%` }} /><span className="val" style={{ left: `${(r.value / max) * 82}%` }}>{r.display ?? fmtInt(r.value)}{unit}</span></div>
        </div>
      ))}
    </div>
  );
}
export function HourChart({ hours, night }: { hours: number[]; night: (h: number) => boolean }) {
  const max = Math.max(1, ...hours);
  const [asTable, setAsTable] = useState(false);
  return (
    <div>
      <div className="row-between"><span className="small muted">Records by hour of day, IST. Night hours in the accent colour.</span><Button kind="text" small onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show as table'}</Button></div>
      {asTable ? (
        <div className="tablewrap"><table className="t"><thead><tr><th><button>Hour</button></th><th className="num"><button>Records</button></th></tr></thead><tbody>{hours.map((h, i) => <tr key={i}><td className="mono">{String(i).padStart(2, '0')}:00</td><td className="num">{h}</td></tr>)}</tbody></table></div>
      ) : (
        <><div className="hours" aria-label="Records by hour">{hours.map((h, i) => <div key={i} className={night(i) ? 'acc' : ''} style={{ height: `${(h / max) * 100}%` }} title={`${String(i).padStart(2, '0')}:00, ${h} records`} />)}</div>
          <div className="hours-axis">{hours.map((_, i) => <span key={i}>{i % 3 === 0 ? String(i).padStart(2, '0') : ''}</span>)}</div></>
      )}
    </div>
  );
}

export function useNav() { return useNavigate(); }
