// Single subject display component used across pages, chips, tables, chart legends, map markers and answers.
import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { t, useLang } from '../i18n';
import { resolveSubject, type SubjectLike } from '../lib/subjects';

export type { SubjectLike } from '../lib/subjects';
export { groupPhoneDigits, normalizePhone, resolveSubject, subjectChipText, subjectCodeOf, subjectOptionText } from '../lib/subjects';

export function SubjectLabel({
  value,
  subjects = [],
  variant = 'full',
  copyable = true,
  fallback,
  suffix,
  className = '',
}: {
  value: string | null | undefined;
  subjects?: readonly SubjectLike[];
  variant?: 'full' | 'chip' | 'code';
  copyable?: boolean;
  fallback?: ReactNode;
  suffix?: ReactNode;
  className?: string;
}) {
  useLang();
  const [copied, setCopied] = useState(false);
  const res = resolveSubject(value, subjects);

  if (!res.raw) {
    return fallback ? <>{fallback}</> : <span className="muted">-</span>;
  }

  const showRole = res.isSubject && variant === 'full' && Boolean(res.role);
  const showCode = res.isSubject;
  const copyAction = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      void navigator.clipboard?.writeText(res.raw);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const titleText = res.isSubject
    ? `${res.fullText}${copyable ? ` (${copied ? t('sub.copied') : t('sub.clickCopy')})` : ''}`
    : `${res.grouped}${copyable ? ` (${copied ? t('sub.copied') : t('sub.clickCopy')})` : ''}`;

  const content = (
    <>
      {showCode && <span className="sub-code">{res.code}</span>}
      {showCode && <span className="sub-sep" aria-hidden="true"> · </span>}
      {variant !== 'code' && <span className="mono sub-num" data-data>{res.grouped}</span>}
      {showRole && <span className="sub-sep" aria-hidden="true"> · </span>}
      {showRole && <span className="sub-role">{res.role}</span>}
      {variant === 'code' && res.isSubject && (
        <>
          <span className="sub-sep" aria-hidden="true"> · </span>
          <span className="mono sub-num" data-data>{res.grouped}</span>
        </>
      )}
    </>
  );

  return (
    <span className={`sub-lbl-wrap ${className}`.trim()}>
      {copyable ? (
        <button
          type="button"
          className={`sub-lbl copyable ${res.isSubject ? 'is-sub' : ''}`}
          title={titleText}
          aria-label={res.isSubject ? res.fullText : res.grouped}
          onClick={copyAction}
        >
          {content}
          <span className={`sub-copy-ic ${copied ? 'ok' : ''}`} aria-hidden="true">
            {copied ? <Check size={12} /> : <Copy size={11} />}
          </span>
        </button>
      ) : (
        <span className={`sub-lbl ${res.isSubject ? 'is-sub' : ''}`} title={titleText}>
          {content}
        </span>
      )}
      {suffix}
    </span>
  );
}

const PHONE_OR_SUB_RE = /((?:\+?91[\s-]?)?[6-9]\d{9})(?:\s*\((?:Suspect|Subject|Complainant|Victim|संदिग्ध|शिकायतकर्ता)[^)]*\))?/g;

/** Format phone numbers and annotated subject mentions inside plain answer text with SubjectLabel pills. */
export function SubjectRichText({
  text,
  subjects = [],
  copyable = true,
  variant = 'full',
}: {
  text: string;
  subjects?: readonly SubjectLike[];
  copyable?: boolean;
  variant?: 'full' | 'chip';
}) {
  if (!text) return null;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(PHONE_OR_SUB_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(text.slice(last, idx));
    const num = m[1];
    parts.push(<SubjectLabel key={`${idx}-${num}`} value={num} subjects={subjects} copyable={copyable} variant={variant} />);
    last = idx + m[0].length;
  }
  if (last === 0) return <>{text}</>;
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
