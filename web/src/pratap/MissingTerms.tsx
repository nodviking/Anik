// For the unit administrator: operator columns in any case whose meaning is not in the glossary yet
// (backend/app/ingest/glossary.json). The hover cards show "Meaning not added yet" for these.
import { useQuery } from '@tanstack/react-query';
import { call } from '../lib/v5';
import { t, useLang } from '../i18n';

export function MissingTerms() {
  useLang();
  const q = useQuery({ queryKey: ['glossary-missing'], queryFn: () => call<{ missing: string[]; terms: number }>('/api/v5/admin/glossary/missing') });
  if (!q.data) return null;
  return (
    <section className="panel" style={{ marginTop: 24 }} aria-labelledby="gl-missing">
      <h2 id="gl-missing" style={{ marginBottom: 8 }}>{t('pr.glossaryTitle')}</h2>
      <p className="small muted">{t('pr.glossaryTerms', { n: q.data.terms })}</p>
      {q.data.missing.length === 0 ? <p className="small">{t('pr.glossaryAll')}</p> : (
        <ul className="list-ruled">{q.data.missing.map((c) => <li key={c} className="item mono" data-data>{c}</li>)}</ul>
      )}
    </section>
  );
}
