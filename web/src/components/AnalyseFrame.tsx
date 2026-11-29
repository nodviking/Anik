// Shared AnalyseFrame wrapper and header action bar controls for Annotate Mode (M) and Margin notes (N).
import type { ReactNode } from 'react';
import { Bookmark, Highlighter } from 'lucide-react';
import { Button } from './ui';
import { useMarginAnnotations } from './MarginAnnotator';
import { openNotes } from '../shell/NotesDrawer';
import { t, useLang } from '../i18n';

/** Header action pills placed inside PageHead actions across Analyse & Records routes. */
export function MarginHeaderActions({ extra }: { extra?: ReactNode }) {
  useLang();
  const ctx = useMarginAnnotations();
  if (!ctx || !ctx.canRead) return <>{extra}</>;
  const count = ctx.annotations.length;

  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-margin-ui="header-actions">
      {extra}
      {ctx.canWrite && (
        <button
          type="button"
          className={`pill margin-annotate-pill ${ctx.annotateMode ? 'on' : ''}`}
          aria-pressed={ctx.annotateMode}
          onClick={ctx.toggleAnnotateMode}
        >
          <Highlighter size={15} aria-hidden="true" />
          <span>{ctx.annotateMode ? t('mn.annotating') : t('mn.annotate')}</span>
          <kbd className="margin-kbd">M</kbd>
        </button>
      )}
      <button
        type="button"
        className="pill"
        onClick={() => openNotes('margin')}
        aria-label={`${t('mn.marginNotes')} (${count})`}
      >
        <Bookmark size={15} aria-hidden="true" />
        <span>{t('mn.marginNotes')}</span>
        <span className={`margin-count-badge ${count > 0 ? 'has' : ''}`}>{count}</span>
      </button>
    </div>
  );
}

/** Slim editorial mode strip shown when Annotate Mode (M) is active on Analyse / Records views. */
export function AnalyseFrame({ children }: { children: ReactNode }) {
  useLang();
  const ctx = useMarginAnnotations();
  return (
    <div className={ctx?.annotateMode ? 'margin-frame annotating' : 'margin-frame'}>
      {ctx?.annotateMode && (
        <div className="margin-mode-strip" role="status" data-margin-ui="mode-strip">
          <span className="margin-mode-dot" aria-hidden="true" />
          <span className="grow small">{t('mn.banner')}</span>
          <Button small onClick={() => ctx.setAnnotateMode(false)}>
            {t('mn.done')}
          </Button>
        </div>
      )}
      {children}
    </div>
  );
}
