// Deterministic synthetic operator files for the training case CR-2026-0142.
// Every value here is synthetic. The files are produced as bytes and then pass through
// the real ingestion pipeline (ingest.ts), never inserted into the store directly.

import { ist } from '../lib/format';

export interface SampleFile { name: string; bytes: Uint8Array; mime: string; caseId: string; note: string }

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const N = {
  A: '+919829110210', B: '+919414441044', C: '+918003027302',
  SHARED: '+919829301930', AB: '+919001552855', AC: '+919414330733', BC: '+918112290229', BURST: '+916376119911',
  KOTA: '+919784531131', LOANAPP: '+917023308877',
  SVC_BANK: '+919223366001', SVC_DELIVERY: '+918045126600',
};

export const TOWERS: [string, string, number, number][] = [
  ['JP-CSC-0412', 'C-Scheme', 26.9065, 75.8000], ['JP-MIR-0388', 'MI Road', 26.9157, 75.8105],
  ['JP-BNP-0291', 'Bani Park', 26.9300, 75.7950], ['JP-RJP-0117', 'Raja Park', 26.8975, 75.8270],
  ['JP-MVN-0140', 'Malviya Nagar', 26.8530, 75.8150], ['JP-JGP-0503', 'Jagatpura', 26.8200, 75.8650],
  ['JP-PRN-0610', 'Pratap Nagar', 26.8000, 75.8200], ['JP-SNG-0655', 'Sanganer', 26.8200, 75.7900],
  ['JP-MSR-0201', 'Mansarovar', 26.8700, 75.7600], ['JP-VSN-0720', 'Vaishali Nagar', 26.9100, 75.7400],
  ['JP-JTW-0233', 'Jhotwara', 26.9500, 75.7400], ['JP-DGP-0777', 'Durgapura', 26.8450, 75.7950],
];

export const IMEI_A_OLD = '356938035643417';
export const IMEI_A_NEW = '864712090388903';
export const IMEI_CHANGE_TS = ist(2026, 10, 12, 21, 14, 0);
export const IMSI_C_OLD = '404700000007302';
export const IMSI_C_NEW = '404700000009876';
export const IMSI_CHANGE_TS = ist(2026, 10, 19, 9, 2, 0);

function withCheckDigit(p14: string): string {
  let t = 0;
  for (let i = 0; i < 14; i++) {
    let d = +p14[13 - i];
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    t += d;
  }
  return p14 + ((10 - (t % 10)) % 10);
}
export const IMEI_B = withCheckDigit('35209900176148');
export const IMEI_C = withCheckDigit('86036703224190');
export const IMSI_A = '404700000010210';
export const IMSI_B = '404100000041044';

type Ev = { ts: number; other: string; type: 'MO' | 'MT' | 'SMS-O' | 'SMS-T'; dur: number; cell: string; key?: string };

const PERIOD_FROM = ist(2026, 9, 1);
const DAYS = 61;

const DAY_HOURS = [9, 10, 10, 11, 11, 12, 12, 13, 14, 15, 16, 17, 17, 18, 18, 19, 19, 20, 20, 21];
const NIGHT_HOURS = [22, 22, 23, 23, 0, 1, 2, 3, 4, 5];

function makeGen(seed: number) {
  const r = mulberry32(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const time = (nightShare: number, from = PERIOD_FROM, days = DAYS) => {
    const day = int(0, days - 1);
    const night = r() < nightShare;
    const h = night ? pick(NIGHT_HOURS) : pick(DAY_HOURS);
    return from + day * 86400000 + h * 3600000 + int(0, 59) * 60000 + int(0, 59) * 1000;
  };
  const type = (): Ev['type'] => { const x = r(); return x < 0.46 ? 'MO' : x < 0.8 ? 'MT' : x < 0.9 ? 'SMS-O' : 'SMS-T'; };
  const dur = (t: Ev['type']) => (t.startsWith('SMS') ? 0 : Math.max(6, Math.round(Math.exp(3.2 + r() * 2.6))));
  const msisdn = () => '+91' + pick(['6', '7', '8', '9']) + String(int(100000000, 999999999));
  return { r, pick, int, time, type, dur, msisdn };
}

function hourOf(ts: number) { return new Date(ts).getUTCHours(); }
function isNightTs(ts: number) { const h = hourOf(ts); return h >= 22 || h < 6; }

const pad = (n: number) => String(n).padStart(2, '0');
function dtX(ts: number) { const d = new Date(ts); return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; }
function dY(ts: number) { const d = new Date(ts); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${String(d.getUTCFullYear()).slice(2)}`; }
function tY(ts: number) { const d = new Date(ts); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; }
function dtIso(ts: number) { const d = new Date(ts); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${tY(ts)}`; }

const night14From = ist(2026, 10, 14, 18, 0);
const night14To = ist(2026, 10, 15, 6, 0);
const burstFrom = ist(2026, 10, 15, 9, 0);
const burstTo = ist(2026, 10, 16, 13, 0);

function inBlocked(ts: number) { return ts >= night14From && ts < night14To; }

function spread(g: ReturnType<typeof makeGen>, n: number, other: string, nightShare: number, cells: { day: string[]; night: string[] }, opts: { avoid?: (ts: number) => boolean; types?: Ev['type'][] } = {}): Ev[] {
  const out: Ev[] = [];
  while (out.length < n) {
    const ts = g.time(nightShare);
    if (inBlocked(ts) || (opts.avoid && opts.avoid(ts))) continue;
    const t = opts.types ? g.pick(opts.types) : g.type();
    out.push({ ts, other, type: t, dur: g.dur(t), cell: g.pick(isNightTs(ts) ? cells.night : cells.day) });
  }
  return out;
}

function background(g: ReturnType<typeof makeGen>, n: number, pool: string[], cells: { day: string[]; night: string[] }, nightShare: number, avoid?: (ts: number) => boolean): Ev[] {
  const weights = pool.map((_, i) => 1 / Math.pow(i + 1, 0.9));
  const tot = weights.reduce((a, b) => a + b, 0);
  const out: Ev[] = [];
  while (out.length < n) {
    let x = g.r() * tot, i = 0;
    while (x > weights[i]) { x -= weights[i]; i++; }
    const ts = g.time(nightShare);
    if (inBlocked(ts) || (avoid && avoid(ts))) continue;
    const t = g.type();
    out.push({ ts, other: pool[Math.min(i, pool.length - 1)], type: t, dur: g.dur(t), cell: g.pick(isNightTs(ts) ? cells.night : cells.day) });
  }
  return out;
}

const CELLS = {
  A: { day: ['JP-CSC-0412', 'JP-MIR-0388', 'JP-BNP-0291', 'JP-VSN-0720'], night: ['JP-MVN-0140', 'JP-JGP-0503'] },
  B: { day: ['JP-DGP-0777', 'JP-MSR-0201', 'JP-PRN-0610'], night: ['JP-RJP-0117'] },
  C: { day: ['JP-SNG-0655', 'JP-PRN-0610'], night: ['JP-JTW-0233'] },
};

export function buildEvents() {
  const gA = makeGen(142001), gB = makeGen(142002), gC = makeGen(142003), gX = makeGen(142004);

  // direct links between A and B, mirrored in both files
  const direct: { ts: number; aToB: boolean; type: Ev['type']; dur: number }[] = [];
  while (direct.length < 16) {
    const ts = gX.time(0.2);
    if (inBlocked(ts) || (ts >= burstFrom && ts < burstTo)) continue;
    const t = gX.pick<Ev['type']>(['MO', 'MO', 'MT', 'SMS-O']);
    direct.push({ ts, aToB: gX.r() < 0.55, type: t, dur: gX.dur(t) });
  }

  const poolA = Array.from({ length: 38 }, () => gA.msisdn());
  const poolB = Array.from({ length: 34 }, () => gB.msisdn());
  const poolC = Array.from({ length: 30 }, () => gC.msisdn());
  // service numbers present in every subject's data
  poolA.splice(3, 0, N.SVC_BANK); poolA.splice(9, 0, N.SVC_DELIVERY);
  poolB.splice(4, 0, N.SVC_BANK); poolB.splice(8, 0, N.SVC_DELIVERY);
  poolC.splice(2, 0, N.SVC_BANK); poolC.splice(10, 0, N.SVC_DELIVERY);

  const notBurst = (ts: number) => ts >= burstFrom && ts < burstTo;

  // Subject A: 430 rows
  const A: Ev[] = [];
  A.push(...spread(gA, 109, N.SHARED, 0.62, CELLS.A));
  A.push(...spread(gA, 24, N.AB, 0.3, CELLS.A));
  A.push(...spread(gA, 17, N.AC, 0.35, CELLS.A));
  for (const d of direct) {
    const t = d.aToB ? d.type : d.type === 'MO' ? 'MT' : d.type === 'MT' ? 'MO' : 'SMS-T';
    A.push({ ts: d.ts, other: N.B, type: t, dur: d.dur, cell: gA.pick(isNightTs(d.ts) ? CELLS.A.night : CELLS.A.day) });
  }
  // burst: 51 outgoing calls to +91 63761 19911 between 15-10 09:00 and 16-10 13:00
  for (let i = 0; i < 51; i++) {
    const ts = burstFrom + Math.floor((i + gA.r() * 0.8) * ((burstTo - burstFrom) / 51));
    A.push({ ts, other: N.BURST, type: i % 9 === 4 ? 'SMS-O' : 'MO', dur: i % 9 === 4 ? 0 : gA.int(15, 240), cell: gA.pick(CELLS.A.day) });
  }
  // night of 14-10
  A.push({ ts: ist(2026, 10, 14, 18, 12, 9), other: poolA[0], type: 'MO', dur: 96, cell: 'JP-CSC-0412', key: 'n1' });
  A.push({ ts: ist(2026, 10, 14, 20, 47, 33), other: poolA[1], type: 'MT', dur: 141, cell: 'JP-MIR-0388', key: 'n2' });
  A.push({ ts: ist(2026, 10, 14, 22, 31, 2), other: N.AC, type: 'SMS-O', dur: 0, cell: 'JP-BNP-0291', key: 'n3' });
  A.push({ ts: ist(2026, 10, 14, 23, 58, 4), other: N.SHARED, type: 'MO', dur: 312, cell: 'JP-RJP-0117', key: 'n5' });
  A.push({ ts: ist(2026, 10, 15, 1, 36, 48), other: poolA[2], type: 'MO', dur: 58, cell: 'JP-MVN-0140', key: 'n6' });
  A.push({ ts: ist(2026, 10, 15, 4, 10, 20), other: poolA[4], type: 'MT', dur: 37, cell: 'JP-JGP-0503', key: 'n7' });
  // 9 records at a tower missing from the tower list
  for (let i = 0; i < 9; i++) {
    let ts = gA.time(0.1);
    while (inBlocked(ts) || notBurst(ts)) ts = gA.time(0.1);
    const t = gA.type();
    A.push({ ts, other: gA.pick(poolA.slice(0, 12)), type: t, dur: gA.dur(t), cell: 'JP-AMR-0901' });
  }
  A.push(...background(gA, 430 - A.length, poolA, CELLS.A, 0.14, notBurst));
  // force the first record with the new handset to the exact change time
  A.push({ ts: IMEI_CHANGE_TS, other: poolA[5], type: 'MO', dur: 74, cell: 'JP-VSN-0720', key: 'imei' });
  A.sort((x, y) => x.ts - y.ts);
  // keep 430 rows: drop one background row (never a planted one)
  const dropIdx = A.findIndex((e) => !e.key && e.other !== N.SHARED && e.other !== N.BURST && e.other !== N.B && e.other !== N.AB && e.other !== N.AC && e.cell !== 'JP-AMR-0901' && e.ts > ist(2026, 9, 20));
  A.splice(dropIdx, 1);

  // Subject B: 347 clean rows, 7 duplicates and 6 rows with invalid dates
  const B: Ev[] = [];
  B.push(...spread(gB, 89, N.SHARED, 0.6, CELLS.B));
  B.push(...spread(gB, 24, N.AB, 0.3, CELLS.B));
  B.push(...spread(gB, 20, N.BC, 0.4, CELLS.B));
  for (const d of direct) {
    const t = d.aToB ? (d.type === 'MO' ? 'MT' : d.type === 'MT' ? 'MO' : 'SMS-T') : d.type;
    B.push({ ts: d.ts, other: N.A, type: t, dur: d.dur, cell: gB.pick(isNightTs(d.ts) ? CELLS.B.night : CELLS.B.day) });
  }
  B.push({ ts: ist(2026, 10, 14, 23, 51, 17), other: N.SHARED, type: 'MO', dur: 188, cell: 'JP-RJP-0117', key: 'n4' });
  // 4 rows before the permitted period
  for (let i = 0; i < 4; i++) B.push({ ts: ist(2026, 8, 29 + (i % 3), 11 + i, 14, 2), other: poolB[i + 1], type: 'MO', dur: 60 + i * 13, cell: 'JP-DGP-0777' });
  B.push(...background(gB, 347 - B.length, poolB, CELLS.B, 0.18));
  B.sort((x, y) => x.ts - y.ts);

  // Subject C: 300 rows
  const C: Ev[] = [];
  C.push(...spread(gC, 64, N.SHARED, 0.55, CELLS.C));
  C.push(...spread(gC, 18, N.AC, 0.3, CELLS.C));
  C.push(...spread(gC, 20, N.BC, 0.4, CELLS.C));
  C.push({ ts: IMSI_CHANGE_TS, other: poolC[3], type: 'MO', dur: 45, cell: 'JP-SNG-0655', key: 'imsi' });
  for (let i = 0; i < 2; i++) C.push({ ts: ist(2026, 11, 1, 10 + i, 5, 40), other: poolC[i], type: 'MT', dur: 80, cell: 'JP-SNG-0655' });
  C.push(...background(gC, 300 - C.length, poolC, CELLS.C, 0.16));
  C.sort((x, y) => x.ts - y.ts);
  // 5 rows with a missing cell
  let miss = 0;
  for (let i = 40; i < C.length && miss < 5; i += 53) { if (!C[i].key && C[i].other !== N.SHARED) { C[i].cell = ''; miss++; } }

  return { A, B, C, poolA, poolB, poolC };
}

const enc = new TextEncoder();
const digits = (e: string) => e.replace('+', '');

function csvX(target: string, ev: Ev[], imei: (ts: number) => string, imsi: (ts: number) => string): string {
  const lines = ['CALLING_NO,CALLED_NO,CALL_DATE_TIME,DURATION,CALL_TYPE,FIRST_CELL_ID,IMEI,IMSI'];
  const code: Record<Ev['type'], string> = { MO: 'MOC', MT: 'MTC', 'SMS-O': 'SMSMO', 'SMS-T': 'SMSMT' };
  for (const e of ev) {
    const out = e.type === 'MO' || e.type === 'SMS-O';
    const a = out ? digits(target) : digits(e.other);
    const b = out ? digits(e.other) : digits(target);
    lines.push([a, b, dtX(e.ts), e.dur, code[e.type], e.cell, imei(e.ts), imsi(e.ts)].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export const B_HEADER = ['Target No', 'Other Party', 'Call Date', 'Call Time', 'Dur(s)', 'Call Type', 'First Cell ID', 'IMEI', 'IMSI', 'Roaming Circle'];

function rowsY(ev: Ev[]): (string | number)[][] {
  const g = makeGen(142005);
  const lbl: Record<Ev['type'], string> = { MO: 'Outgoing', MT: 'Incoming', 'SMS-O': 'SMS Out', 'SMS-T': 'SMS In' };
  const fmtOther = (e: string) => { const d = e.slice(3); const x = g.r(); return x < 0.55 ? d : x < 0.8 ? '0' + d : '+91' + d; };
  const rows: (string | number)[][] = [];
  for (const e of ev) rows.push(['9414441044', fmtOther(e.other), dY(e.ts), tY(e.ts), e.dur, lbl[e.type], e.cell, IMEI_B, IMSI_B, 'RJ']);
  // 7 exact duplicates of existing rows, placed right after the originals
  const dupAt = [21, 64, 118, 170, 222, 260, 301];
  for (let k = dupAt.length - 1; k >= 0; k--) rows.splice(dupAt[k] + 1, 0, [...rows[dupAt[k]]]);
  // 6 rows carrying the invalid date 31/02/26
  const badAt = [33, 97, 151, 205, 247, 330];
  for (let k = badAt.length - 1; k >= 0; k--) {
    const base = [...rows[badAt[k]]];
    base[2] = '31/02/26';
    base[1] = String(g.int(7000000000, 9999999999));
    rows.splice(badAt[k], 0, base);
  }
  return rows;
}

function ipdrCsv(): string {
  const g = makeGen(142006);
  const ranges = [['157.240.16.', 443, 0.42], ['149.154.167.', 443, 0.22], ['142.250.183.', 443, 0.18], ['13.107.42.', 443, 0.08], ['103.21.244.', 443, 0.1]] as const;
  const lines = ['MSISDN,IMSI,PUBLIC_IP,PUBLIC_PORT,PRIVATE_IP,DEST_IP,DEST_PORT,START_TIME,END_TIME,BYTES_UP,BYTES_DOWN,CELL_ID'];
  const sessions: [number, string][] = [];
  for (let i = 0; i < 179; i++) {
    let ts = g.time(0.3);
    if (Math.abs(ts - ist(2026, 10, 23, 21, 13)) < 3600000) ts += 7200000;
    let x = g.r(), k = 0;
    while (x > ranges[k][2] && k < ranges.length - 1) { x -= ranges[k][2]; k++; }
    const end = ts + g.int(40, 2400) * 1000;
    const pub = g.r() < 0.6 ? '49.36.112.12' : '49.36.113.12';
    sessions.push([ts, ['919414441044', IMSI_B, pub, g.int(1024, 65000), `10.${g.int(20, 80)}.${g.int(0, 255)}.${g.int(2, 254)}`, ranges[k][0] + g.int(1, 254), ranges[k][1], dtIso(ts), dtIso(end), g.int(2000, 900000), g.int(8000, 9000000), g.pick(CELLS.B.day.concat(CELLS.B.night))].join(',')]);
  }
  const t0 = ist(2026, 10, 23, 21, 12, 40);
  sessions.push([t0, ['919414441044', IMSI_B, '49.36.112.12', 40112, '10.44.18.97', '157.240.16.35', 443, dtIso(t0), dtIso(ist(2026, 10, 23, 21, 19, 10)), 48211, 1302877, 'JP-RJP-0117'].join(',')]);
  sessions.sort((a, b) => a[0] - b[0]);
  return lines.concat(sessions.map((s) => s[1])).join('\r\n') + '\r\n';
}

function towersCsv(): string {
  const g = makeGen(142007);
  const lines = ['CELL_ID,OPERATOR,LAT,LON,AZIMUTH,BEAMWIDTH,AREA'];
  for (const [id, area, lat, lon] of TOWERS) lines.push([id, id === 'JP-RJP-0117' || id === 'JP-DGP-0777' || id === 'JP-MSR-0201' ? 'Operator Y' : 'Operator X', lat.toFixed(4), lon.toFixed(4), g.pick([0, 120, 240]), 65, area].join(','));
  return lines.join('\r\n') + '\r\n';
}

function kotaCsv(): string {
  const g = makeGen(131001);
  const pool = Array.from({ length: 20 }, () => g.msisdn());
  const ev: Ev[] = [];
  const from = ist(2026, 8, 10);
  for (let i = 0; i < 53; i++) { const ts = g.time(0.5, from, 50); const t = g.type(); ev.push({ ts, other: N.SHARED, type: t, dur: g.dur(t), cell: g.pick(['KT-TLW-0101', 'KT-DDW-0144']) }); }
  for (let i = 0; i < 107; i++) { const ts = g.time(0.15, from, 50); const t = g.type(); ev.push({ ts, other: g.pick(pool), type: t, dur: g.dur(t), cell: g.pick(['KT-TLW-0101', 'KT-DDW-0144', 'KT-GMN-0170']) }); }
  ev.sort((a, b) => a.ts - b.ts);
  return csvX(N.KOTA, ev, () => withCheckDigit('35447210098812'), () => '404700000031131');
}

function loanCsv(): string {
  const g = makeGen(877001);
  const pool = Array.from({ length: 14 }, () => g.msisdn());
  const ev: Ev[] = [];
  const from = ist(2025, 6, 1);
  for (let i = 0; i < 120; i++) { const ts = g.time(0.1, from, 45); const t = g.type(); ev.push({ ts, other: g.pick(pool), type: t, dur: g.dur(t), cell: g.pick(CELLS.C.day) }); }
  ev.sort((a, b) => a.ts - b.ts);
  return csvX(N.LOANAPP, ev, () => withCheckDigit('35881107655520'), () => '404700000088877');
}

export async function buildSampleFiles(): Promise<SampleFile[]> {
  const { A, B, C } = buildEvents();
  const XLSX = await import('xlsx');
  const aCsv = csvX(N.A, A, (ts) => (ts < IMEI_CHANGE_TS ? IMEI_A_OLD : IMEI_A_NEW), () => IMSI_A);
  const cCsv = csvX(N.C, C, () => IMEI_C, (ts) => (ts < IMSI_CHANGE_TS ? IMSI_C_OLD : IMSI_C_NEW));
  const ws = XLSX.utils.aoa_to_sheet([B_HEADER, ...rowsY(B)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CDR');
  wb.Props = { Title: 'CDR 9414441044', Author: 'Operator Y nodal cell (synthetic)', CreatedDate: new Date(Date.UTC(2026, 10, 12)) };
  const xbytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer);
  return [
    { name: 'suspectA_operatorX.csv', bytes: enc.encode(aCsv), mime: 'text/csv', caseId: 'CR-2026-0142', note: 'CDR of subject A, Operator X layout' },
    { name: 'suspectB_operatorY.xlsx', bytes: xbytes, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', caseId: 'CR-2026-0142', note: 'CDR of subject B, Operator Y layout, with 7 duplicates and 6 invalid dates' },
    { name: 'suspectC_operatorX.csv', bytes: enc.encode(cCsv), mime: 'text/csv', caseId: 'CR-2026-0142', note: 'CDR of subject C, Operator X layout' },
    { name: 'ipdr_sessions.csv', bytes: enc.encode(ipdrCsv()), mime: 'text/csv', caseId: 'CR-2026-0142', note: '180 IPDR sessions of subject B on shared CGNAT addresses' },
    { name: 'cell_tower_list.csv', bytes: enc.encode(towersCsv()), mime: 'text/csv', caseId: 'CR-2026-0142', note: '12 Jaipur cell sites' },
    { name: 'kota_target_operatorX.csv', bytes: enc.encode(kotaCsv()), mime: 'text/csv', caseId: 'CR-2026-0131', note: 'CDR for CR-2026-0131' },
    { name: 'loanapp_target_operatorX.csv', bytes: enc.encode(loanCsv()), mime: 'text/csv', caseId: 'CR-2025-0877', note: 'CDR for CR-2025-0877' },
  ];
}
