import { t } from '../i18n';
// Display formats from PDF Chapter 13.3. All times are IST.

export function fmtMsisdn(e164: string | undefined | null): string {
  if (!e164) return '';
  const d = e164.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return e164;
}

export const digitsOnly = (s: string) => s.replace(/\D/g, '');

/** Normalise a typed or operator-supplied number to E.164 for India. Returns null when not a phone number. */
export function toE164(raw: string): string | null {
  let d = (raw || '').replace(/[^\d+]/g, '');
  if (!d) return null;
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('0091')) d = d.slice(4);
  else if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length !== 10) return null;
  return '+91' + d;
}

export function fmtImei(imei: string): string {
  if (!imei) return '';
  return imei.length === 15 ? `${imei.slice(0, 8)} ${imei.slice(8)}` : imei;
}

export function fmtInt(n: number): string {
  if (!isFinite(n)) return '';
  const neg = n < 0;
  const s = Math.round(Math.abs(n)).toString();
  if (s.length <= 3) return (neg ? '-' : '') + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (neg ? '-' : '') + rest + ',' + last3;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Timestamps are stored as IST wall-clock milliseconds (Date.UTC fields hold IST values). */
export function fmtDate(ts: number | undefined | null): string {
  if (ts == null || !isFinite(ts)) return '';
  const d = new Date(ts);
  return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}
export function fmtTime(ts: number, seconds = false): string {
  const d = new Date(ts);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? ':' + pad(d.getUTCSeconds()) : ''}`;
}
export function fmtDateTime(ts: number | undefined | null, seconds = false): string {
  if (ts == null || !isFinite(ts)) return '';
  return `${fmtDate(ts)} ${fmtTime(ts, seconds)}`;
}
export function fmtShortDM(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}`;
}

export function fmtDuration(s: number): string {
  if (!s) return '0 s';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min ${sec} s`;
  return `${sec} s`;
}

export function fmtHash(h: string): string {
  if (!h) return '';
  return `${h.slice(0, 4)}...${h.slice(-4)}`;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

/** IST wall clock now. */
export function nowIst(): number {
  return Date.now() + 5.5 * 3600 * 1000;
}

export function relTime(ts: number, now = nowIst()): string {
  const diff = Math.max(0, now - ts) / 1000;
  if (diff < 60) return t('rel.now');
  if (diff < 3600) return t('rel.min', { n: Math.floor(diff / 60) });
  if (diff < 86400) return t('rel.hour', { n: Math.floor(diff / 3600) });
  const d = Math.floor(diff / 86400);
  if (d < 30) return t('rel.day', { n: d });
  return fmtDate(ts);
}

/** Build an IST wall-clock timestamp. */
export function ist(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

export function parseDmy(s: string): number | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s.trim());
  if (!m) return null;
  return ist(+m[3], +m[2], +m[1]);
}

export function toInputDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function toInputDateTime(ts: number): string {
  return `${toInputDate(ts)}T${fmtTime(ts)}`;
}
export function fromInputDateTime(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
  if (!m) return null;
  return ist(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

export function isNight(ts: number, start = 22, end = 6): boolean {
  const h = new Date(ts).getUTCHours();
  return start > end ? h >= start || h < end : h >= start && h < end;
}

export function luhnOk(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) return false;
  let t = 0;
  for (let i = 0; i < 15; i++) {
    let d = +imei[14 - i];
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    t += d;
  }
  return t % 10 === 0;
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${fmtInt(n)} ${n === 1 ? one : many}`;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Dates for prose and labels: "12 Oct 2026, 21:14". Mono tables keep fmtDateTime. */
export function fmtWhen(ts: number | undefined | null, time = true): string {
  if (ts == null || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const day = `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return time ? `${day}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` : day;
}

/** A Unix time in seconds from the unit server as the page's IST wall-clock value. */
export const fromUnix = (s: number) => s * 1000 + 5.5 * 3600 * 1000;
