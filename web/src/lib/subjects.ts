// Canonical subject resolution and 5-5 Indian phone number formatting shared across every ANIK surface.

export interface SubjectLike {
  value: string;
  kind?: string;
  label?: string;
  source?: string;
  file_id?: string | null;
}

export interface ResolvedSubject {
  isSubject: boolean;
  isPhone: boolean;
  raw: string;
  code: string;
  grouped: string;
  role: string;
  shortText: string;
  fullText: string;
}

/** Normalise Indian MSISDN variants (+91 / 91 / 0 prefix) down to the core 10 digits when applicable. */
export function normalizePhone(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const stripped = trimmed.replace(/[\s()-]/g, '');
  if (/^\+?91\d{10}$/.test(stripped)) return stripped.slice(-10);
  if (/^0\d{10}$/.test(stripped) && /^[6-9]/.test(stripped.slice(1))) return stripped.slice(1);
  if (/^\d{10}$/.test(stripped)) return stripped;
  return trimmed;
}

/** Group 10-digit numbers as "XXXXX XXXXX", leaving shortcodes, IP addresses and alphanumeric IDs intact. */
export function groupPhoneDigits(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.includes('.') || s.includes(':')) return s;
  const compact = s.replace(/[\s()-]/g, '');
  if (/^\+?91\d{10}$/.test(compact) || /^0[6-9]\d{9}$/.test(compact) || /^\d{10}$/.test(compact)) {
    const d10 = compact.slice(-10);
    return `${d10.slice(0, 5)} ${d10.slice(5)}`;
  }
  if (/^\d{15}$/.test(compact)) {
    return `${compact.slice(0, 5)} ${compact.slice(5, 10)} ${compact.slice(10)}`;
  }
  return s;
}

/** Derive S1..S6, V, or fallback code from a case subject label. */
export function subjectCodeOf(s: Pick<SubjectLike, 'value' | 'kind' | 'label'>, index = 0): string {
  const lbl = (s.label || '').trim();
  const m = lbl.match(/^(?:Suspect|Subject)\s+([A-Za-z0-9]+)/i);
  if (m) return /^\d+$/.test(m[1]) ? `S${m[1]}` : m[1].slice(0, 4).toUpperCase();
  if (/^(?:complainant|victim)\b/i.test(lbl)) return 'V';
  if (s.kind === 'imei' || /^\d{14,16}$/.test(s.value.trim())) return `IMEI ${s.value.slice(-4)}`;
  return `S${index + 1}`;
}

export function resolveSubject(value: string | null | undefined, subjects: readonly SubjectLike[] = []): ResolvedSubject {
  const text = String(value ?? '').trim();
  if (!text) {
    return { isSubject: false, isPhone: false, raw: '', code: '', grouped: '', role: '', shortText: '', fullText: '' };
  }
  const norm = normalizePhone(text);
  const compact = text.replace(/[\s()-]/g, '');
  let idx = subjects.findIndex((s) => s.value === text || normalizePhone(s.value) === norm);
  if (idx < 0 && /^\d{14,16}$/.test(compact)) {
    idx = subjects.findIndex((s) => s.value.slice(0, 14) === compact.slice(0, 14));
  }
  const hit = idx >= 0 ? subjects[idx] : undefined;
  const raw = hit ? normalizePhone(hit.value) : norm;
  const isPhone = /^\d{10}$/.test(raw);
  const grouped = groupPhoneDigits(raw);
  if (!hit) {
    return {
      isSubject: false,
      isPhone,
      raw,
      code: '',
      grouped,
      role: '',
      shortText: grouped,
      fullText: grouped,
    };
  }
  const code = subjectCodeOf(hit, idx);
  const rawRole = (hit.label || '').trim();
  const role = rawRole || (code === 'V' ? 'Complainant' : '');
  const shortText = `${code} · ${grouped}`;
  const fullText = role ? `${shortText} · ${role}` : shortText;
  return {
    isSubject: true,
    isPhone,
    raw,
    code,
    grouped,
    role,
    shortText,
    fullText,
  };
}

export function subjectOptionText(s: SubjectLike, subjects?: readonly SubjectLike[]): string {
  const list = subjects && subjects.length ? subjects : [s];
  return resolveSubject(s.value, list).fullText;
}

export function subjectChipText(s: SubjectLike, subjects?: readonly SubjectLike[]): string {
  const list = subjects && subjects.length ? subjects : [s];
  return resolveSubject(s.value, list).shortText;
}

/** Build a fast record<rawValue, label> enriched with standard S-codes for SVG/non-DOM consumers. */
export function buildSubjectLabelMap(subjects: readonly SubjectLike[]): Map<string, ResolvedSubject> {
  const map = new Map<string, ResolvedSubject>();
  for (const s of subjects) {
    const r = resolveSubject(s.value, subjects);
    map.set(s.value, r);
    map.set(r.raw, r);
  }
  return map;
}
