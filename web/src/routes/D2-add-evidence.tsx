// D2 Add evidence files: up to 5 GB per file. Each file goes to the unit server in 8 MB slices (resumable, retried
// per slice, hashed on both sides); the unit server recognises the layout, shows the first rows at once, then reads
// every row in the background. The page never holds a whole file.
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { Button, PageHead } from '../components/ui';
import { uploadFile, type UploadProgress, type V5File } from '../lib/v5';
import { fmtBytes, kindLabel, layoutLabel, useV5Files } from '../components/v5/v5ui';
import { ApiError } from '../server/session';
import { t, useLang } from '../i18n';

interface Item { file: File; p?: UploadProgress; result?: V5File; error?: string; ctl?: AbortController }

export default function AddEvidence() {
  useLang();
  const { caseId = '' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useV5Files(caseId);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [prov, setProv] = useState({ sender: '', nodal_officer: '', received_on: '', medium: 'Email', reference: '' });
  const input = useRef<HTMLInputElement>(null);
  const limit = q.data?.limit_bytes || 5 * 1024 ** 3;
  const add = (fs: FileList | null) => {
    if (!fs) return;
    const next = Array.from(fs).map((file) => ({ file, error: file.size > limit ? t('up.tooBig', { size: fmtBytes(file.size), limit: fmtBytes(limit) }) : file.size === 0 ? t('up.empty') : undefined }));
    setItems((x) => [...x, ...next]);
  };
  const upd = (i: number, v: Partial<Item>) => setItems((x) => x.map((it, k) => (k === i ? { ...it, ...v } : it)));
  const start = async () => {
    setBusy(true);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.result || it.error) continue;
      const ctl = new AbortController();
      upd(i, { ctl });
      try {
        const result = await uploadFile(caseId, it.file, (p) => upd(i, { p }), ctl.signal, prov);
        upd(i, { result });
      } catch (e) {
        upd(i, { error: e instanceof ApiError ? e.message : t('up.failed') });
      }
      qc.invalidateQueries({ queryKey: [caseId, 'v5files'] });
    }
    setBusy(false);
  };
  const live = (id?: string) => q.data?.files.find((f) => f.id === id);
  const ready = items.some((i) => !i.result && !i.error) && !!prov.sender.trim() && !!prov.received_on;
  return (
    <div>
      <PageHead title={t('up.title')} sub={t('up.sub', { limit: fmtBytes(limit) })}
        actions={<><Button onClick={() => nav(`/cases/${caseId}/evidence`)}>{t('up.back')}</Button>
          <Button kind="primary" className="main" icon={<Upload size={18} />} disabled={!ready || busy} onClick={start}>{busy ? t('up.sending') : t('up.start')}</Button></>} />
      <fieldset className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'flex-end', border: 0, padding: 0, marginBottom: 12 }}>
        <legend className="small">{t('up.prov')}</legend>
        <label className="small">{t('up.sender')} *<input className="input" required value={prov.sender} placeholder={t('up.senderEx')} onChange={(e) => setProv({ ...prov, sender: e.target.value })} /></label>
        <label className="small">{t('up.nodal')}<input className="input" value={prov.nodal_officer} placeholder={t('up.nodalEx')} onChange={(e) => setProv({ ...prov, nodal_officer: e.target.value })} /></label>
        <label className="small">{t('up.reference')}<input className="input" value={prov.reference} placeholder={t('pg.c2.12')} onChange={(e) => setProv({ ...prov, reference: e.target.value })} /></label>
        <label className="small">{t('up.receivedOn')} *<input className="input" type="datetime-local" required value={prov.received_on} onChange={(e) => setProv({ ...prov, received_on: e.target.value })} /></label>
        <label className="small">{t('up.medium')}<select className="input" value={prov.medium} onChange={(e) => setProv({ ...prov, medium: e.target.value })}>
          {['Email', 'Operator portal', 'Pen drive', 'CD or DVD', 'By hand'].map((m) => <option key={m} value={m}>{t(`up.m.${m.replace(/ /g, '')}` as 'up.m.Email')}</option>)}</select></label>
      </fieldset>
      <div className="empty" style={{ cursor: 'pointer' }} role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') input.current?.click(); }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
        <p><strong>{t('up.drop')}</strong></p>
        <p className="small muted">{t('up.dropHelp')}</p>
        <input ref={input} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} aria-label={t('up.choose')} />
      </div>
      {items.length > 0 && (
        <div className="tablewrap" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>{t('up.file')}</th><th className="num">{t('up.size')}</th><th>{t('up.state')}</th></tr></thead>
            <tbody>{items.map((it, i) => {
              const f = live(it.result?.id) || it.result;
              const pct = it.p ? Math.round((100 * it.p.sent) / it.p.size) : 0;
              return (
                <tr key={i}>
                  <td className="trunc" title={it.file.name} data-data>{it.file.name}</td>
                  <td className="num">{fmtBytes(it.file.size)}</td>
                  <td aria-live="polite">
                    {it.error ? <strong>{it.error}</strong>
                      : f ? <FileState f={f} caseId={caseId} />
                      : it.p ? <span>{it.p.stage === 'checking' ? t('up.checking') : t('up.progress', { sent: fmtBytes(it.p.sent), size: fmtBytes(it.p.size), pct })}{it.p.retries ? ` ${t('up.retries', { n: it.p.retries })}` : ''}
                          <progress max={100} value={pct} style={{ display: 'block', width: '100%' }} aria-label={t('up.progressLabel')} /></span>
                      : <span className="muted">{t('up.waiting')}</span>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>{t('up.privacy')}</p>
    </div>
  );
}

export function FileState({ f, caseId }: { f: V5File; caseId: string }) {
  useLang();
  const q = f.quality;
  if (f.status === 'reading' || f.status === 'queued' || f.status === 'detecting')
    return <span>{t('up.reading', { what: `${f.operator || ''} ${kindLabel(f.kind)}`.trim(), rows: f.progress?.rows || 0 })}{f.progress?.parts && f.progress.parts > 1 ? ` (${t('up.part', { k: f.progress.part || 0, n: f.progress.parts })})` : ''}</span>;
  if (f.status === 'imported' && q)
    return <span>{t('up.done', { label: layoutLabel(f), rows: q.rows, s: q.seconds })} <Link to={`/cases/${caseId}/evidence/${f.id}`}>{t('up.quality')}</Link></span>;
  if (f.status === 'needs mapping') return <span>{t('up.mapping')} <Link to={`/cases/${caseId}/evidence/${f.id}/mapping`}>{t('up.mapNow')}</Link></span>;
  if (f.status === 'duplicate') return <span>{f.reason}</span>;
  return <strong>{f.reason || t('up.failed')}</strong>;
}
