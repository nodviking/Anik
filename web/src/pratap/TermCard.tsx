// The glossary card on a column header, a figure label or a status pill: the short name in full, one line of
// meaning, the operator's own column name when it differs, and "Ask Pratap more". Opens on hover and on keyboard focus.
import { useId, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getLang, t, useLang } from '../i18n';
import { pratapApi } from './api';
import { pratap } from './store';

export function useGlossary() {
  return useQuery({ queryKey: ['glossary'], queryFn: pratapApi.glossary, staleTime: Infinity });
}

export function Term({ column, original, children }: { column?: string; original?: string; children: ReactNode }) {
  useLang();
  const { caseId = '' } = useParams();
  const id = useId();
  const [open, setOpen] = useState(false);
  const g = useGlossary();
  const cols = useQuery({ queryKey: [caseId, 'columns'], queryFn: () => pratapApi.columns(caseId), enabled: !!caseId && open, staleTime: 60000 });
  const tid = (column && cols.data?.normalised[column]) || (original && cols.data?.columns[original]) || (column && g.data?.terms.find((x) => x.id === column)?.id) || null;
  const term = tid ? g.data?.terms.find((x) => x.id === tid) : undefined;
  const L = getLang() === 'hi' ? 'hi' : 'en';
  return (
    <span className="pr-term" tabIndex={0} aria-describedby={open ? id : undefined} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      {children}
      {open && (
        <span className="pr-termcard" role="tooltip" id={id}>
          {term ? <>
            <strong>{term.short}: {term[L].full}</strong>
            <span className="small">{term[L].meaning}</span>
            {original && original !== term.short && <span className="small muted">{t('pr.fromOperator')} <span className="mono" data-data>{original}</span></span>}
          </> : (g.isLoading || cols.isLoading) ? <span className="small muted">{t('pr.loading')}</span> : <>
            <strong data-data>{original || column}</strong><span className="small muted">{t('pr.noMeaning')}</span>
          </>}
          <button type="button" className="linkbtn small" onMouseDown={(e) => e.preventDefault()} onClick={() => pratap.ask(`${t('pr.whatIs')} ${term ? term.short : original || column}?`)}>{t('pr.askMore')}</button>
        </span>
      )}
    </span>
  );
}
