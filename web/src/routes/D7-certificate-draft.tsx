// D7 Court certificate draft: Part A of the certificate under Section 63(4)(c) of the Bharatiya Sakshya Adhiniyam,
// 2023, filled from the file's custody details and its SHA-256 (checked again before the draft is made).
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Banner, Button, ErrorState, KV, PageHead, Skeleton } from '../components/ui';
import { v5 } from '../lib/v5';
import { fmtTs } from '../components/v5/v5ui';
import { t, useLang } from '../i18n';

export default function CertificateDraft() {
  useLang();
  const { caseId = '', fileId = '' } = useParams();
  const q = useQuery({ queryKey: [caseId, 'v5file', fileId], queryFn: () => v5.file(caseId, fileId) });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const f = q.data, p = f.provenance || {};
  const missing = (['sender', 'nodal_officer', 'received_on', 'reference'] as const).filter((k) => !p[k]);
  const get = async (lang: string) => { setBusy(lang); setErr(null); try { await v5.certificate(caseId, fileId, lang); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); } };
  return (
    <div>
      <PageHead title={t('cert.title')} sub={<span data-data>{f.name}</span>} back={{ to: `/cases/${caseId}/evidence/${fileId}`, label: t('q.title') }}
        actions={<><Button kind="primary" disabled={!!busy} onClick={() => get('en')}>{busy === 'en' ? t('bk.working') : t('cert.en')}</Button>
          <Button disabled={!!busy} onClick={() => get('hi')}>{busy === 'hi' ? t('bk.working') : t('cert.hi')}</Button></>} />
      <p>{t('cert.what')}</p>
      {missing.length > 0 && <Banner>{t('cert.missing')}</Banner>}
      {err && <Banner>{err}</Banner>}
      <section className="section" style={{ marginTop: 12 }}>
        <KV rows={[[t('up.sender'), p.sender || t('q.notGiven')], [t('up.nodal'), p.nodal_officer || t('q.notGiven')], [t('up.receivedOn'), fmtTs(p.received_on || '') || t('q.notGiven')],
          [t('up.medium'), p.medium || t('q.notGiven')], [t('up.reference'), p.reference || t('q.notGiven')], [t('q.sha'), <code key="s" className="mono small">{f.sha256}</code>]]} />
      </section>
      <p className="small muted">{t('cert.sign')}</p>
    </div>
  );
}
