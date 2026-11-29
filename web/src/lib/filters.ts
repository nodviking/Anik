// Unified investigator filter state <-> URLSearchParams <-> API params / JSON body.
import { resolveSubject, type SubjectLike } from './subjects';
import type { FilterFacets, V5File } from './v5';
import { t, fmtNum, type Key } from '../i18n';

export const FILTER_URL_KEYS = [
  'files', 'operator', 'kind', 'layout',
  'subject', 'subjects', 'number', 'pair', 'talked_to_subject', 'outside_only', 'common_only',
  'from', 'to', 'tod', 'night', 'day', 'time_from', 'time_to', 'weekdays', 'around_at', 'around_min',
  'tower', 'towers', 'near_tower', 'near_km', 'map_bounds', 'roaming', 'roaming_only', 'pos_unknown',
  'service', 'services', 'direction', 'types', 'dur_min', 'dur_max', 'missed_only', 'alpha',
  'imei', 'imeis', 'imsi', 'imsis', 'has_imei', 'after_handset_change', 'shared_handset',
  'public_ip', 'ip_port', 'dest_ip', 'dest_port', 'bytes_min', 'bytes_max', 'sess_min', 'sess_max',
  'dedup', 'damaged_only', 'patterns', 'text',
  'night_start', 'night_end', 'ast', 'saved_id',
] as const;

const BOOL_ONE_KEYS = new Set([
  'night', 'day', 'alpha', 'has_imei', 'talked_to_subject', 'outside_only', 'common_only',
  'roaming_only', 'pos_unknown', 'missed_only', 'after_handset_change', 'shared_handset', 'damaged_only',
]);

export const isDedupOn = (sp: URLSearchParams): boolean => sp.get('dedup') !== '0';

export function toDmyDate(v: string | null | undefined): string {
  const s = (v || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

export function toIsoDate(v: string | null | undefined): string {
  const s = (v || '').trim();
  const m = s.match(/^(\d{2})-(\d{2})-(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

export function scopeToApiParams(sp: URLSearchParams): Record<string, string | number> {
  const out: Record<string, string | number> = { dedup: isDedupOn(sp) ? '1' : '0' };
  for (const k of FILTER_URL_KEYS) {
    if (k === 'dedup' || k === 'saved_id') continue;
    const v = sp.get(k);
    if (!v) continue;
    out[k] = BOOL_ONE_KEYS.has(k) ? '1' : v;
  }
  return out;
}

export function scopeToBody(sp: URLSearchParams): Record<string, unknown> {
  const b: Record<string, unknown> = { dedup: isDedupOn(sp) };
  for (const k of FILTER_URL_KEYS) {
    if (k === 'dedup' || k === 'saved_id') continue;
    const v = sp.get(k);
    if (!v) continue;
    if (k === 'files') {
      const fs = v.split(',').filter(Boolean);
      if (fs.length) b.files = fs;
    } else if (k === 'ast') {
      try { b.ast = JSON.parse(v); } catch { /* ignore malformed draft ast */ }
    } else {
      b[k] = BOOL_ONE_KEYS.has(k) ? true : v;
    }
  }
  return b;
}

export interface GroupCounts {
  who: number;
  when: number;
  where: number;
  what: number;
  device: number;
  ipdr: number;
  files: number;
  patterns: number;
  total: number;
}

export function countFilterGroups(sp: URLSearchParams): GroupCounts {
  const count = (keys: string[]) => keys.reduce((n, k) => n + (sp.get(k) ? 1 : 0), 0);
  const who = count(['subject', 'subjects', 'number', 'pair', 'talked_to_subject', 'outside_only', 'common_only']);
  const when = count(['from', 'to', 'tod', 'night', 'day', 'time_from', 'weekdays', 'around_at']) + (sp.get('time_to') && !sp.get('time_from') ? 1 : 0);
  const where = count(['tower', 'towers', 'near_tower', 'map_bounds', 'roaming', 'roaming_only', 'pos_unknown']);
  const what = count(['service', 'services', 'direction', 'types', 'dur_min', 'dur_max', 'missed_only', 'alpha', 'text']);
  const device = count(['imei', 'imeis', 'imsi', 'imsis', 'has_imei', 'after_handset_change', 'shared_handset']);
  const ipdr = count(['public_ip', 'ip_port', 'dest_ip', 'dest_port', 'bytes_min', 'bytes_max', 'sess_min', 'sess_max']);
  const files = count(['files', 'operator', 'kind', 'layout', 'damaged_only']) + (isDedupOn(sp) ? 0 : 1);
  const patterns = (sp.get('patterns') || '').split(',').filter(Boolean).length;
  return { who, when, where, what, device, ipdr, files, patterns, total: who + when + where + what + device + ipdr + files + patterns + (sp.get('ast') ? 1 : 0) };
}

export interface ActiveChip {
  key: string;
  clearKeys: string[];
  label: string;
}

export function buildFilterChips(
  sp: URLSearchParams,
  facets: FilterFacets | undefined,
  subjects: readonly SubjectLike[],
  allFiles: readonly V5File[],
): ActiveChip[] {
  const out: ActiveChip[] = [];
  const push = (key: string, label: string, clearKeys: string[] = [key]) => out.push({ key, clearKeys, label });

  const sub = sp.get('subject');
  if (sub) push('subject', resolveSubject(sub, subjects).shortText);

  const subs = (sp.get('subjects') || '').split(',').filter(Boolean);
  if (subs.length) {
    const firstLbl = resolveSubject(subs[0], subjects).shortText;
    push('subjects', subs.length > 1 ? `${t('flt3.who')}: ${firstLbl} (+${subs.length - 1})` : `${t('flt3.who')}: ${firstLbl}`);
  }

  const num = sp.get('number');
  if (num) push('number', `${t('flt.number')}: ${resolveSubject(num, subjects).shortText}`);

  const pair = (sp.get('pair') || '').split(',').filter(Boolean);
  if (pair.length >= 2) {
    push('pair', `${resolveSubject(pair[0], subjects).shortText} <-> ${resolveSubject(pair[1], subjects).shortText}`);
  }

  if (sp.get('talked_to_subject')) push('talked_to_subject', t('flt3.talkedToSub'));
  if (sp.get('outside_only')) push('outside_only', t('flt3.outsideOnly'));
  if (sp.get('common_only')) push('common_only', t('flt3.commonOnly'));

  const from = sp.get('from');
  const to = sp.get('to');
  if (from) push('from', `${t('flt.from')}: ${toDmyDate(from)}`);
  if (to) push('to', `${t('flt.to')}: ${toDmyDate(to)}`);

  const tod = sp.get('tod') || (sp.get('night') ? 'night' : sp.get('day') ? 'day' : '');
  if (tod) push('tod', tod === 'night' ? t('rec.preset.night') : t('rec.tod.day'), ['tod', 'night', 'day']);

  const t1 = sp.get('time_from');
  const t2 = sp.get('time_to');
  if (t1 || t2) {
    const cross = !!(t1 && t2 && t1 > t2);
    push('time_from', `${t('flt3.hours')}: ${t1 || '00:00'} to ${t2 || '24:00'}${cross ? ` (${t('flt3.midnight')})` : ''}`, ['time_from', 'time_to']);
  }

  const wds = (sp.get('weekdays') || '').split(',').filter(Boolean);
  if (wds.length) {
    push('weekdays', `${t('flt3.weekdays')}: ${wds.map((d) => t(`dow.short.${d}` as Key)).join(', ')}`);
  }

  const aroundAt = sp.get('around_at');
  if (aroundAt) {
    const m = sp.get('around_min') || '30';
    push('around_at', `${t('flt3.aroundEvent')}: ${toDmyDate(aroundAt)} +/-${m}m`, ['around_at', 'around_min']);
  }

  const tower = sp.get('tower');
  if (tower) {
    const hit = facets?.towers.find((tw) => tw.cell === tower);
    push('tower', `${t('flt.tower')}: ${hit?.place || tower}`);
  }

  const towersList = (sp.get('towers') || '').split(',').filter(Boolean);
  if (towersList.length) {
    const hit = facets?.towers.find((tw) => tw.cell === towersList[0]);
    const lbl = hit?.place || towersList[0];
    push('towers', towersList.length > 1 ? `${t('flt3.where')}: ${lbl} (+${towersList.length - 1})` : `${t('flt3.where')}: ${lbl}`);
  }

  const nearTw = sp.get('near_tower');
  if (nearTw) {
    const km = sp.get('near_km') || '2';
    const hit = facets?.towers.find((tw) => tw.cell === nearTw);
    push('near_tower', t('flt3.withinKmChip', { km, place: hit?.place || nearTw }), ['near_tower', 'near_km']);
  }

  if (sp.get('map_bounds')) push('map_bounds', t('flt3.mapAreaChip'));
  if (sp.get('roaming')) push('roaming', `${t('rec.col.roaming')}: ${sp.get('roaming')}`);
  if (sp.get('roaming_only')) push('roaming_only', t('flt3.roamingOnly'));
  if (sp.get('pos_unknown')) push('pos_unknown', t('rec.posUnknown'));

  const svcs = (sp.get('services') || '').split(',').filter(Boolean);
  if (svcs.length) push('services', svcs.map((s) => t(`svc.short.${s}` as Key)).join(', '));
  if (sp.get('service')) push('service', t(`svc.${sp.get('service')}` as Key));
  if (sp.get('direction')) push('direction', t(`dir.${sp.get('direction')}` as Key));
  if (sp.get('types')) push('types', sp.get('types')!);
  if (sp.get('dur_min') || sp.get('dur_max')) {
    const d1 = sp.get('dur_min') || '0';
    const d2 = sp.get('dur_max');
    push('dur_min', d2 ? `${t('rec.col.duration')}: ${d1}s to ${d2}s` : `${t('rec.col.duration')}: >= ${d1}s`, ['dur_min', 'dur_max']);
  }
  if (sp.get('missed_only')) push('missed_only', t('flt3.missedOnly'));
  if (sp.get('alpha')) push('alpha', t('rec.preset.alpha'));
  if (sp.get('text')) push('text', `${t('flt.text')}: ${sp.get('text')}`);

  if (sp.get('imei')) push('imei', `${t('flt.imei')}: ${sp.get('imei')}`);
  const imeis = (sp.get('imeis') || '').split(',').filter(Boolean);
  if (imeis.length) push('imeis', `${t('flt.imei')}: ${imeis.length > 1 ? `${imeis[0]} (+${imeis.length - 1})` : imeis[0]}`);
  if (sp.get('imsi')) push('imsi', `IMSI: ${sp.get('imsi')}`);
  const imsis = (sp.get('imsis') || '').split(',').filter(Boolean);
  if (imsis.length) push('imsis', `IMSI: ${imsis.length > 1 ? `${imsis[0]} (+${imsis.length - 1})` : imsis[0]}`);
  if (sp.get('has_imei')) push('has_imei', t('rec.preset.imei'));
  if (sp.get('after_handset_change')) push('after_handset_change', t('flt3.afterHandset'));
  if (sp.get('shared_handset')) push('shared_handset', t('flt3.sharedHandset'));

  if (sp.get('public_ip')) push('public_ip', `Public IP: ${sp.get('public_ip')}`);
  if (sp.get('dest_ip')) push('dest_ip', `Dest IP: ${sp.get('dest_ip')}`);
  if (sp.get('ip_port')) push('ip_port', `Port: ${sp.get('ip_port')}`);
  if (sp.get('dest_port')) push('dest_port', `Dest port: ${sp.get('dest_port')}`);
  if (sp.get('bytes_min') || sp.get('bytes_max')) {
    const b1 = Number(sp.get('bytes_min') || 0);
    const b2 = sp.get('bytes_max') ? Number(sp.get('bytes_max')) : null;
    push('bytes_min', b2 ? `Data: ${fmtNum(Math.round(b1 / 1024))} to ${fmtNum(Math.round(b2 / 1024))} KB` : `Data >= ${fmtNum(Math.round(b1 / 1024))} KB`, ['bytes_min', 'bytes_max']);
  }
  if (sp.get('sess_min') || sp.get('sess_max')) {
    push('sess_min', sp.get('sess_max') ? `Session: ${sp.get('sess_min') || 0}s to ${sp.get('sess_max')}s` : `Session >= ${sp.get('sess_min')}s`, ['sess_min', 'sess_max']);
  }

  const fids = (sp.get('files') || '').split(',').filter(Boolean);
  if (fids.length) {
    const first = allFiles.find((f) => f.id === fids[0])?.name || fids[0];
    push('files', fids.length > 1 ? `${first} (+${fids.length - 1})` : first);
  }
  if (sp.get('operator')) push('operator', sp.get('operator') === 'Vodafone Idea' ? t('op.vi') : sp.get('operator')!);
  if (sp.get('kind')) push('kind', t(`kind.${sp.get('kind')}` as Key));
  if (sp.get('damaged_only')) push('damaged_only', t('flt3.qualityProblems'));
  if (!isDedupOn(sp)) push('dedup', t('flt3.dupsShown'));

  const pats = (sp.get('patterns') || '').split(',').filter(Boolean);
  if (pats.length) {
    push('patterns', `${t('flt3.patterns')}: ${pats.map((p) => t(`flt3.pat.${p}` as Key)).join(', ')}`);
  }

  if (sp.get('ast')) {
    push('ast', t('flt4.customRuleActive'), ['ast', 'saved_id']);
  }
  return out;
}
