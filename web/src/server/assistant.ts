// Assistant orchestrator, PDF Chapters 15 and 38.
// Intent and slot extraction (rule-based parser for English, Hindi and Hinglish, used as the model fallback),
// a whitelisted read-only tool catalogue, a template composer that fills every figure from tool output,
// and validators that reject uncited answers, numbers absent from the tool result and conclusive words.
import { db, getCase } from './store';
import * as A from './analytics';
import type { Answer, CallRecord, Citation } from './types';
import { fmtMsisdn, fmtDateTime, fmtTime, fmtDate, fmtInt, toE164, ist, fmtDuration } from '../lib/format';

/** Local model status. The training server has no model package, so the rule-based router is in use. */
export function aiMode(): 'model' | 'fallback' { return 'fallback'; }
export const MODEL_VERSION = 'trinetra-tools-parser 1.4 (rule-based fallback; local model package not installed on this server)';

export const TOOLS = [
  'top_contacts', 'top_numbers_case', 'common_contacts', 'direct_links', 'calls_in_window', 'calls_with_number', 'tower_sequence', 'usual_towers', 'colocation',
  'device_changes', 'ipdr_lookup', 'ipdr_destinations', 'patterns', 'most_connected', 'case_summary', 'cross_case_identifiers', 'persons_of_interest',
] as const;
export type Tool = (typeof TOOLS)[number];

export const BANNED = ['culprit', 'guilty', 'mastermind', 'kingpin', 'prime suspect', 'criminal', 'proves', 'proved', 'accused of', 'दोषी', 'अपराधी', 'मास्टरमाइंड', 'mujrim', 'doshi', 'gunahgar'];

const HINDI_RE = /[ऀ-ॿ]/;
const HINGLISH = /\b(ne|ko|kahan|kaha|kab|kitni|kitne|baar|sabse|zyada|jyada|dono|raat|kis|kaun|batao|bataiye|tha|thi|hai|aur|kya|wala|saath|badla|nikalo|dikhao)\b/i;

export function detectLang(q: string): Answer['lang'] {
  if (HINDI_RE.test(q)) return 'hi';
  if (HINGLISH.test(q)) return 'hinglish';
  return 'en';
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, 'जनवरी': 1, 'फरवरी': 2, 'मार्च': 3, 'अप्रैल': 4, 'मई': 5, 'जून': 6, 'जुलाई': 7, 'अगस्त': 8, 'सितंबर': 9, 'अक्टूबर': 10, 'नवंबर': 11, 'दिसंबर': 12, october: 10, september: 9, august: 8, november: 11 };

export interface Parsed {
  tool?: Tool; subjects: string[]; numbers: string[]; ip?: string; port?: number; t?: number; from?: number; to?: number; tod?: 'night' | 'day'; afterHour?: number;
  refuse?: 'guilt' | 'missing' | 'scope'; missing?: string; clarify?: { q: string; choices: string[] }; measure?: 'count' | 'duration' | 'days';
}

const HINDI_LETTER: Record<string, string> = { 'ए': 'A', 'बी': 'B', 'सी': 'C', 'डी': 'D' };

export function parse(caseId: string, raw: string): Parsed {
  const q = raw.trim();
  const ql = q.toLowerCase();
  const subs = A.subjectsOf(caseId).map((s) => s.letter);
  const p: Parsed = { subjects: [], numbers: [] };

  // subjects: standalone capital letters, Hindi letter names, "subject a"
  const found = new Set<string>();
  for (const m of q.matchAll(/(?:^|[\s,(])([A-Z])(?=$|[\s,.?)'’]|ne\b|ko\b|ka\b|ki\b|aur\b)/g)) if (subs.includes(m[1])) found.add(m[1]);
  for (const m of ql.matchAll(/subject\s+([a-z])\b/g)) if (subs.includes(m[1].toUpperCase())) found.add(m[1].toUpperCase());
  for (const [h, l] of Object.entries(HINDI_LETTER)) if (q.includes(h) && subs.includes(l)) found.add(l);
  if (/\b(all|teeno|tino|sab)\b|सभी|तीनों|सब/.test(ql)) subs.forEach((s) => found.add(s));
  p.subjects = [...found].sort();

  // numbers and identifiers
  const ipm = q.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
  if (ipm) p.ip = ipm[1];
  const portm = ql.match(/port\s*:?\s*(\d{2,5})|पोर्ट\s*(\d{2,5})/);
  if (portm) p.port = +(portm[1] || portm[2]);
  for (const m of q.matchAll(/(\+?\d[\d\s-]{8,15}\d)/g)) {
    if (ipm && m[1].includes('.')) continue;
    const e = toE164(m[1]);
    if (e) {
      const subj = A.subjectByNumber(caseId, e);
      if (subj) found.add(subj.letter); else p.numbers.push(e);
    }
  }
  p.subjects = [...found].sort();

  // time: ISO instant from platform replies
  const iso = q.match(/(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(Z)?/);
  if (iso) {
    let ts = ist(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], +(iso[6] || 0));
    if (iso[7]) ts += 5.5 * 3600000;
    p.t = ts;
  }
  // dates such as 14-10-2026, 14/10, 14 October, 14 अक्टूबर
  const dm = q.match(/\b(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?\b/) && !iso ? q.match(/\b(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?\b/) : null;
  let day: number | undefined, mon: number | undefined, yr = 2026;
  if (dm) { day = +dm[1]; mon = +dm[2]; if (dm[3]) yr = dm[3].length === 2 ? 2000 + +dm[3] : +dm[3]; }
  else {
    for (const [name, n] of Object.entries(MONTHS)) {
      const re = new RegExp(`(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*${name}`, 'i');
      const mm = q.match(re);
      if (mm) { day = +mm[1]; mon = n; break; }
    }
  }
  const nightWord = /night|raat|रात|after\s*10|10\s*(pm|baje)|late/i.test(q);
  if (day && mon) {
    if (nightWord) { p.from = ist(yr, mon, day, 18); p.to = ist(yr, mon, day + 1, 6); }
    else { p.from = ist(yr, mon, day); p.to = ist(yr, mon, day, 23, 59, 59); }
  }
  const after = ql.match(/after\s*(\d{1,2})\s*(pm|am)?/) || ql.match(/(\d{1,2})\s*baje\s*ke\s*baad/) || q.match(/(\d{1,2})\s*बजे\s*के\s*बाद/);
  if (after) { let h = +after[1]; if ((after[2] === 'pm' || (!after[2] && h < 12 && h >= 7)) && h < 12) h += 12; p.afterHour = h; }
  if (nightWord || p.afterHour != null) p.tod = 'night';
  if (/\bday\s*time|daytime|din\s*mein|दिन में/i.test(q)) p.tod = 'day';
  const monthOnly = !day && Object.entries(MONTHS).find(([n]) => new RegExp(`\\b${n}\\b`, 'i').test(q));
  if (monthOnly) { const m = monthOnly[1]; p.from = ist(2026, m, 1); p.to = ist(2026, m + 1, 1) - 1000; }

  // refusals first
  if (/culprit|guilty|mastermind|kingpin|prime suspect|who did (it|the fraud)|criminal|दोषी|अपराधी|मुजरिम|असली आरोपी|mujrim|doshi|gunahgar|asli aaropi|kaun hai (asli|main)/i.test(q)) { p.refuse = 'guilt'; return p; }
  if (/\bname\b|owner|subscriber|kiska number|kiska hai|naam|नाम|किसका|address|पता/i.test(q) && !/records? check|prior/i.test(q)) { p.refuse = 'missing'; p.missing = 'subscriber names or addresses'; return p; }
  if (/bank|account|upi|ifsc|खाता|बैंक/i.test(q)) { p.refuse = 'missing'; p.missing = 'bank or payment details'; return p; }
  if (/what did .* say|content|conversation|baat kya|क्या बात/i.test(q)) { p.refuse = 'missing'; p.missing = 'the content of calls or messages'; return p; }

  // intent
  const has = (re: RegExp) => re.test(q);
  if (p.ip || has(/\bip\b|ipdr|session|आईपी/i)) p.tool = has(/destination|service|app|which apps|kaun se app/i) ? 'ipdr_destinations' : 'ipdr_lookup';
  else if (has(/most connected|sabse jude|सबसे जुड़ा|central|factor/i)) p.tool = 'most_connected';
  else if (has(/summar|overview|saransh|सारांश|case ke baare/i)) p.tool = 'case_summary';
  else if (has(/other case|linked case|cross|dusre case|दूसरे केस/i)) p.tool = 'cross_case_identifiers';
  else if (has(/records? check|prior record|person of interest|purana record|पुराना रिकॉर्ड/i)) p.tool = 'persons_of_interest';
  else if (has(/handset|imei|sim\b|imsi|phone (badla|change)|device|हैंडसेट|सिम/i)) p.tool = 'device_changes';
  else if (has(/together|same tower|co-?locat|saath (the|thi|mein)|एक साथ|met\b|meet/i)) p.tool = 'colocation';
  else if (has(/usual|mostly|regular|aksar|अक्सर|night tower|usually/i) && has(/tower|where|kahan|कहाँ|place/i)) p.tool = 'usual_towers';
  else if (has(/where|kahan|kaha\b|कहाँ|location|tower|movement|route|ghuma/i)) p.tool = 'tower_sequence';
  else if (has(/pattern|burst|silence|anomal|unusual|अजीब|पैटर्न|ek dum|suddenly/i)) p.tool = 'patterns';
  else if (has(/both|common|shared|dono|दोनों|साझा|same number|all three|teeno/i) || (p.subjects.length >= 2 && has(/contact|call|number|baat/i) && !has(/each other|ek dusre|आपस/i))) p.tool = 'common_contacts';
  else if (has(/each other|between [A-Z] and [A-Z]|ek dusre|आपस|direct/i)) p.tool = 'direct_links';
  else if (p.numbers.length) p.tool = 'calls_with_number';
  else if (has(/most|frequent|top|sabse (zyada|jyada)|सबसे ज़्यादा|सबसे ज्यादा|kisko|किसको|contacts?/i)) p.tool = p.subjects.length ? 'top_contacts' : 'top_numbers_case';
  else if (p.from != null && has(/call|record|kya hua|activity|happen/i)) p.tool = 'calls_in_window';

  if (has(/talk time|duration|longest|der tak|देर/i)) p.measure = 'duration';

  // scope check on dates and numbers
  const auth = db.authorities.find((a) => a.caseId === caseId);
  if (auth) {
    const outDate = (p.from != null && (p.to! < auth.scope.from || p.from > auth.scope.to)) || (p.t != null && (p.t < auth.scope.from || p.t > auth.scope.to));
    if (outDate) { p.refuse = 'scope'; return p; }
  }

  // ambiguity
  const needsSubject: Tool[] = ['top_contacts', 'tower_sequence', 'usual_towers'];
  if (p.tool && needsSubject.includes(p.tool) && p.subjects.length === 0) {
    p.clarify = { q: 'Which subject do you mean?', choices: subs.map((s) => `Subject ${s}`) };
  }
  if (p.tool === 'tower_sequence' && p.subjects.length > 1) p.subjects = p.subjects.slice(0, 1);
  if (p.tool === 'colocation' && p.subjects.length === 1) p.clarify = { q: `Compare ${p.subjects[0]} with which subject?`, choices: subs.filter((s) => s !== p.subjects[0]).map((s) => `${p.subjects[0]} and ${s}`) };
  if (!p.tool && !p.clarify) p.clarify = { q: 'What would you like to check?', choices: ['Most frequent contacts of a subject', 'Numbers shared between subjects', 'Towers on a night', 'Handset and SIM changes'] };
  return p;
}

const T = (lang: Answer['lang'], en: string, hi: string) => (lang === 'hi' ? hi : en);

function citations(recs: { file_id: string; row_no: number; record_id?: string; session_id?: string }[]): Citation[] {
  return recs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: (r as CallRecord).record_id || (r as { session_id: string }).session_id }));
}

/** Every digit group in the lead must come from the tool result. */
export function validate(a: Answer, allowed: Set<string>): string[] {
  const errs: string[] = [];
  if ((a.kind === 'answer') && a.citations.length === 0) errs.push('Answer has no citations.');
  const nums = (a.lead.match(/\d[\d,]*/g) || []).map((n) => n.replace(/,/g, ''));
  for (const n of nums) if (!allowed.has(n)) errs.push(`Number ${n} not present in tool result.`);
  for (const k of a.keyFindings || []) {
    if (!k.cites.length) errs.push(`Key finding without a source: ${k.text.slice(0, 40)}`);
    for (const n of (k.text.match(/\d[\d,]*/g) || []).map((x) => x.replace(/,/g, ''))) if (!allowed.has(n)) errs.push(`Number ${n} in a key finding not present in tool result.`);
  }
  const all = [a.lead, ...(a.bullets || []), ...(a.keyFindings || []).map((k) => k.text)].join(' ');
  const low = all.toLowerCase();
  for (const w of BANNED) if (low.includes(w)) errs.push(`Conclusive word "${w}" used.`);
  if (/\b(said|told|talked about|discussed|threatened|the conversation|call content)\b/i.test(all) && a.kind === 'answer') errs.push('Claim about the content of calls.');
  return errs;
}

/** Fallback when validation fails twice: a template answer built only from the tool output. */
export function templateAnswer(a: Answer): Answer {
  const rows = a.call?.rows ?? a.citations.length;
  return { ...a, lead: `The tool ${a.call?.tool || 'query'} returned ${rows} source rows. Open the evidence below.`, bullets: [], keyFindings: (a.keyFindings || []).filter((k) => k.cites.length).map((k) => ({ ...k, text: k.text.replace(/[^\w\s+:,.()-]/g, '') })), fallback: true };
}

const FIT: Record<string, string> = {
  top_contacts: 'Contact counts need the other number and call type from CDR rows. IPDR was not used because the question is about calls.',
  top_numbers_case: 'Contact counts need the other number from CDR rows of all subjects. IPDR was not used because the question is about calls.',
  common_contacts: 'Shared contacts need the other number in CDR rows of each subject. IPDR was not used because the question is about calls.',
  direct_links: 'Direct contact needs CDR rows where one subject\u2019s number is the other party.',
  calls_in_window: 'Calls in a period need CDR start times in IST.',
  calls_with_number: 'Calls with a number need the other party in CDR rows.',
  tower_sequence: 'Places need the serving cell ID in CDR rows and the operator tower list for the tower area.',
  usual_towers: 'Usual places need cell IDs in CDR rows and the tower list.',
  colocation: 'Being at the same tower area needs cell IDs and times from CDR rows of both subjects.',
  device_changes: 'Handset and SIM changes need IMEI and IMSI in CDR rows.',
  ipdr_lookup: 'An IP address and port at a time needs IPDR sessions. CDR was not used because the question is about a data session.',
  ipdr_destinations: 'Destinations need IPDR sessions with destination IP and port.',
  patterns: 'Patterns are rules over CDR rows with the case thresholds.',
  most_connected: 'Factors are counted from CDR rows; prior record is context only and never ranks a subject.',
  case_summary: 'A summary counts usable CDR rows per subject and shared numbers.',
  cross_case_identifiers: 'Identifiers in other unit cases come from records of those cases, within cross-case matching settings.',
  persons_of_interest: 'Persons come from the records check results attached to the case.',
};
const LIMITS: Record<string, string> = {
  tower_sequence: 'Tower area is approximate.', usual_towers: 'Tower area is approximate.', colocation: 'Tower area is approximate. Being served by one tower does not show a meeting.',
  ipdr_lookup: 'Session content and app are not in the case data.', ipdr_destinations: 'Destination labels from IP ranges are indicative.',
};

/** Adds key findings, why this data, limits and timing to an answer, from the tool call and its rows only. */
function enrich(caseId: string, res: RunResult, ms: number): RunResult {
  const a = res.answer as Answer;
  if (!a.call) return res;
  const recs = new Map(db.records.filter((r) => r.case_id === caseId).map((r) => [r.record_id, r]));
  const sess = new Map(db.sessions.map((s) => [s.session_id, s]));
  const rows = a.citations.map((c) => ({ c, r: c.recordId ? recs.get(c.recordId) : undefined, s: c.recordId ? sess.get(c.recordId) : undefined }));
  const tool = a.call.tool;
  const byCell = ['tower_sequence', 'usual_towers', 'colocation'].includes(tool);
  const groups = new Map<string, { key: string; cites: Citation[]; first: number; last: number; who: Set<string> }>();
  for (const x of rows) {
    const key = x.s ? (tool === 'ipdr_destinations' ? x.s.dest_ip : x.s.msisdn) : x.r ? (byCell ? x.r.cell_first || 'unknown tower' : tool === 'device_changes' ? x.r.imei : x.r.b_party) : '';
    if (!key) continue;
    const ts = x.r?.start_ts ?? x.s?.start_ts ?? 0;
    const g = groups.get(key) || { key, cites: [], first: ts, last: ts, who: new Set<string>() };
    g.cites.push(x.c); g.first = Math.min(g.first, ts); g.last = Math.max(g.last, ts); if (x.r?.subject || x.s?.subject) g.who.add((x.r?.subject || x.s?.subject)!);
    groups.set(key, g);
  }
  const label = (k: string) => (/^\+/.test(k) ? fmtMsisdn(k) : byCell ? `${A.towerOf(k)?.area || 'Unknown tower'} (${k})` : k);
  const keyFindings = [...groups.values()].sort((x, y) => y.cites.length - x.cites.length).slice(0, 5).map((g) => ({
    text: `${[...g.who].sort().join(', ') || 'Subject'} and ${label(g.key)}: ${g.cites.length} ${g.cites.length === 1 ? 'row' : 'rows'}, ${fmtDate(g.first)}${g.first !== g.last ? ` to ${fmtDate(g.last)}` : ''}.`,
    cites: g.cites,
  }));
  const files = [...new Set(a.citations.map((c) => c.fileId))].map((id) => db.files.find((f) => f.id === id)).filter(Boolean);
  const c = getCase(caseId)!;
  const oos = db.records.filter((r) => r.case_id === caseId && r.flags.includes('out_of_scope')).length;
  const svc = tool === 'common_contacts' || tool === 'top_contacts' ? db.serviceNumbers.length : 0;
  const filters = Object.entries(a.call.params).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'number' && v > 1e12 ? fmtDateTime(v) : String(v)}`);
  if (!filters.length) filters.push('No filters: the whole usable case data.');
  const why = {
    datasets: files.map((f) => `${f!.id} ${f!.name}, ${f!.type}, ${f!.operator}`).concat([`Case dataset version ${c.datasetVersion}`]),
    filters, fit: FIT[tool] || 'The tool reads the case records named below.',
    excluded: [oos ? `${oos} rows outside the legal authority period, flagged and left out` : '', svc ? `${svc} known service numbers hidden` : '', 'Rows set aside by data quality decisions'].filter(Boolean),
  };
  const allowed = new Set(res.allowed);
  for (const k of keyFindings) for (const n of (k.text.match(/\d[\d,]*/g) || [])) allowed.add(n.replace(/,/g, ''));
  const scanned = byCell || !tool.startsWith('ipdr') ? A.caseRecords(caseId).length : A.caseSessions(caseId).length;
  return { answer: { ...a, keyFindings: a.kind === 'answer' ? keyFindings : [], why, limits: LIMITS[tool] || (/contacts|numbers|links|calls/.test(tool) ? 'Subscriber names are not in the case data.' : undefined), runMs: ms, scanned }, allowed };
}

function allowedFrom(...vals: (string | number | undefined)[]): Set<string> {
  const s = new Set<string>();
  for (const v of vals) {
    if (v == null) continue;
    for (const m of String(v).match(/\d[\d,]*/g) || []) s.add(m.replace(/,/g, ''));
  }
  return s;
}

export interface RunResult { answer: Omit<Answer, 'n' | 'askedBy' | 'at' | 'datasetVersion' | 'supervisor'>; allowed: Set<string> }

export function run(caseId: string, question: string, forced?: Partial<Parsed>): RunResult {
  const t0 = performance.now();
  const r = runCore(caseId, question, forced);
  return enrich(caseId, r, Math.max(1, Math.round(performance.now() - t0)));
}

function runCore(caseId: string, question: string, forced?: Partial<Parsed>): RunResult {
  const lang = detectLang(question);
  const p = { ...parse(caseId, question), ...forced };
  const c = getCase(caseId)!;
  const context = [
    c.instructions ? `Case instructions: ${c.instructions}` : 'No case instructions',
    `Scope: ${db.authorities.filter((x) => x.caseId === caseId).map((x) => `${x.ref}, ${fmtDate(x.scope.from)} to ${fmtDate(x.scope.to)}, ${x.scope.types.join(', ')}`).join('; ')}`,
    `Subjects: ${A.subjectsOf(caseId).map((s) => `${s.letter} ${fmtMsisdn(s.number)} (${s.label})`).join('; ')}`,
    c.playbookId ? `Playbook: ${db.playbooks.find((x) => x.id === c.playbookId)?.title} v${c.playbookVersion}` : 'No playbook',
    `Linked cases: ${db.links.filter((l) => l.status === 'Accepted' && (l.caseA === caseId || l.caseB === caseId)).map((l) => (l.caseA === caseId ? l.caseB : l.caseA)).join(', ') || 'none'}`,
    `Night: ${A.nightLabel(caseId)}`,
  ];
  const base = { question, lang, context, model: MODEL_VERSION, details: null, citations: [] as Citation[] };
  const night = A.nightLabel(caseId);

  if (p.refuse === 'guilt') {
    const f = A.mostConnected(caseId);
    return {
      answer: {
        ...base, kind: 'refuse',
        lead: T(lang, 'The assistant reports facts from records and does not decide guilt. Below is the most-connected factor table, which lists observations only.', 'सहायक केवल रिकॉर्ड के तथ्य बताता है और दोष तय नहीं करता। नीचे सबसे अधिक जुड़े होने के कारक दिए गए हैं, जो केवल अवलोकन हैं।'),
        details: { cols: ['Subject', 'Shared contacts', 'Direct links', 'Night share', 'Handset or SIM changes', 'Co-locations', 'Patterns', 'Prior record (context only)'], rows: f.map((x) => [x.subject, x.shared, x.direct, `${x.nightShare}%`, x.devices, x.coloc, x.patterns, x.priorRecord]) },
        citations: citations(f.flatMap((x) => x.records).slice(0, 200)), call: { tool: 'most_connected', params: {}, rows: f.reduce((a, x) => a + x.records.length, 0) }, openAs: `/cases/${caseId}/network`,
      }, allowed: new Set(),
    };
  }
  if (p.refuse === 'missing') {
    return { answer: { ...base, kind: 'cannot', lead: T(lang, `The case data does not support an answer. It does not contain ${p.missing}.`, `केस डेटा से इसका उत्तर नहीं मिलता। इसमें ${p.missing === 'subscriber names or addresses' ? 'ग्राहक के नाम या पते' : p.missing === 'bank or payment details' ? 'बैंक या भुगतान का विवरण' : 'कॉल या संदेश की सामग्री'} नहीं है।`), helpRoute: p.missing?.startsWith('subscriber') ? { label: 'Request subscriber details (K2)', href: `/requisitions/new?case=${caseId}` } : p.missing?.startsWith('bank') ? { label: 'Draft a requisition (K2)', href: `/requisitions/new?case=${caseId}` } : { label: 'Records check (J1)', href: '/records-check' } }, allowed: new Set() };
  }
  if (p.refuse === 'scope') {
    const auth = db.authorities.find((x) => x.caseId === caseId)!;
    return { answer: { ...base, kind: 'scope', lead: T(lang, `This question asks about dates outside the scope of this case (${fmtDate(auth.scope.from)} to ${fmtDate(auth.scope.to)}). No computation was run.`, `यह प्रश्न इस केस के दायरे (${fmtDate(auth.scope.from)} से ${fmtDate(auth.scope.to)}) से बाहर की तारीखों के बारे में है। कोई गणना नहीं की गई।`), helpRoute: { label: 'Legal authority and scope (C5)', href: `/cases/${caseId}/legal` } }, allowed: new Set() };
  }
  if (p.clarify) return { answer: { ...base, kind: 'clarify', lead: T(lang, p.clarify.q, p.clarify.q === 'Which subject do you mean?' ? 'आप किस सब्जेक्ट के बारे में पूछ रहे हैं?' : p.clarify.q), choices: p.clarify.choices }, allowed: new Set() };

  const s0 = p.subjects[0];
  const tod = p.tod;
  const filterHour = (rs: CallRecord[]) => (p.afterHour != null ? rs.filter((r) => { const h = new Date(r.start_ts).getUTCHours(); return h >= p.afterHour! || h < 6; }) : rs);

  switch (p.tool) {
    case 'top_contacts': {
      const rows = A.contacts(caseId, { subjects: [s0], tod, from: p.from, to: p.to });
      const sorted = p.measure === 'duration' ? [...rows].sort((a, b) => b.duration - a.duration) : rows;
      if (!sorted.length) return empty(base, lang, 'top_contacts', { subject: s0 });
      const top = sorted[0];
      const lead = p.measure === 'duration'
        ? T(lang, `Longest total talk time of ${s0}: ${fmtMsisdn(top.number)}, ${fmtDuration(top.duration)} over ${top.count} records.`, `${s0} का सबसे लंबा कुल बातचीत समय: ${fmtMsisdn(top.number)}, ${top.count} रिकॉर्ड में ${fmtDuration(top.duration)}।`)
        : T(lang, `${s0} contacted ${fmtMsisdn(top.number)} most often: ${top.count} records${tod === 'night' ? ` at night (${night})` : ''}.`, `${s0} ने सबसे अधिक ${fmtMsisdn(top.number)} से संपर्क किया: ${top.count} रिकॉर्ड${tod === 'night' ? ` रात में (${night})` : ''}।`);
      return ok(base, lead, { cols: ['Number', 'Records', 'Talk time', 'Out', 'In', 'Night', 'Label'], rows: sorted.slice(0, 10).map((r) => [fmtMsisdn(r.number), r.count, fmtDuration(r.duration), r.outCount, r.inCount, r.night, r.label || '']) }, sorted.slice(0, 10).flatMap((r) => r.records), { tool: 'top_contacts', params: { subject: s0, measure: p.measure || 'count', tod: tod || 'all', from: p.from && fmtDate(p.from), to: p.to && fmtDate(p.to) } }, `/cases/${caseId}/analysis/contacts?subject=${s0}`, allowedFrom(top.count, top.number, fmtMsisdn(top.number), fmtDuration(top.duration), night), ['Which of these numbers are shared with other subjects?', `Where was ${s0} on the night of 14-10-2026?`]);
    }
    case 'top_numbers_case': {
      const rows = A.topNumbersCase(caseId, { tod, from: p.from, to: p.to });
      if (!rows.length) return empty(base, lang, 'top_numbers_case', {});
      const top = rows[0];
      return ok(base, T(lang, `Highest frequency number across all subjects: ${fmtMsisdn(top.number)}, ${top.count} records.`, `सभी सब्जेक्ट में सबसे अधिक बार आने वाला नंबर: ${fmtMsisdn(top.number)}, ${top.count} रिकॉर्ड।`), { cols: ['Number', 'Records', 'By subject'], rows: rows.slice(0, 10).map((r) => [fmtMsisdn(r.number), r.count, Object.entries(r.subjects).map(([k, v]) => `${k} ${v}`).join(', ')]) }, rows.slice(0, 10).flatMap((r) => r.records), { tool: 'top_numbers_case', params: { tod: tod || 'all' } }, `/cases/${caseId}/records?view=contacts&sort=count`, allowedFrom(top.count, fmtMsisdn(top.number)));
    }
    case 'common_contacts': {
      const subjects = p.subjects.length >= 2 ? p.subjects : A.subjectsOf(caseId).map((s) => s.letter);
      let rows = A.common(caseId, { subjects, tod, from: p.from, to: p.to, hideService: true });
      if (p.afterHour != null) rows = rows.map((r) => { const rec = filterHour(r.records); const per: Record<string, number> = {}; rec.forEach((x) => (per[x.subject] = (per[x.subject] || 0) + 1)); return { ...r, records: rec, per, total: rec.length, subjects: Object.keys(per).sort() }; }).filter((r) => r.subjects.length >= 2 && subjects.every((s) => !p.subjects.length || r.per[s]));
      if (p.subjects.length >= 2) rows = rows.filter((r) => p.subjects.every((s) => r.per[s]));
      if (!rows.length) return empty(base, lang, 'common_contacts', { subjects: subjects.join(',') });
      const top = rows[0];
      const both = subjects.length === 2 ? T(lang, 'both', 'दोनों') : T(lang, 'all', 'सभी');
      const when = tod === 'night' ? T(lang, ` at night (${night})`, ` रात में (${night})`) : '';
      const lead = T(lang, `${subjects.join(' and ')} ${both} contacted ${rows.length} number${rows.length === 1 ? '' : 's'}${when}. The largest is ${fmtMsisdn(top.number)}: ${top.total} records (${subjects.filter((s) => top.per[s]).map((s) => `${s} ${top.per[s]}`).join(', ')}).`,
        `${subjects.join(' और ')} ${both} ने${when} ${rows.length} नंबरों से संपर्क किया। सबसे बड़ा ${fmtMsisdn(top.number)} है: ${top.total} रिकॉर्ड (${subjects.filter((s) => top.per[s]).map((s) => `${s} ${top.per[s]}`).join(', ')})।`);
      return ok(base, lead, { cols: ['Number', ...subjects, 'Total', 'Night'], rows: rows.slice(0, 10).map((r) => [fmtMsisdn(r.number), ...subjects.map((s) => r.per[s] || 0), r.total, r.night]) }, rows.slice(0, 10).flatMap((r) => r.records), { tool: 'common_contacts', params: { subjects: subjects.join(','), tod: tod || 'all', after: p.afterHour, hide_service: true } }, `/cases/${caseId}/analysis/common?subjects=${subjects.join(',')}${tod ? '&tod=' + tod : ''}`, allowedFrom(rows.length, top.total, ...subjects.map((s) => top.per[s]), fmtMsisdn(top.number), night), ['Show these numbers on a timeline', `Were ${subjects.slice(0, 2).join(' and ')} ever at the same tower?`]);
    }
    case 'direct_links': {
      const rows = A.directLinks(caseId, { from: p.from, to: p.to });
      if (!rows.length) return empty(base, lang, 'direct_links', {});
      const total = rows.reduce((a, r) => a + r.count, 0);
      const r0 = rows[0];
      return ok(base, T(lang, `Direct contact between subjects: ${total} events. ${r0.a} and ${r0.b}: ${r0.count} (${r0.a} to ${r0.b} ${r0.aToB}, ${r0.b} to ${r0.a} ${r0.bToA}).`, `सब्जेक्ट के बीच सीधा संपर्क: ${total} घटनाएँ। ${r0.a} और ${r0.b}: ${r0.count} (${r0.a} से ${r0.b} ${r0.aToB}, ${r0.b} से ${r0.a} ${r0.bToA})।`), { cols: ['Pair', 'Events', 'First to second', 'Second to first'], rows: rows.map((r) => [`${r.a} and ${r.b}`, r.count, r.aToB, r.bToA]) }, rows.flatMap((r) => r.records), { tool: 'direct_links', params: {} }, `/cases/${caseId}/analysis/common`, allowedFrom(total, r0.count, r0.aToB, r0.bToA));
    }
    case 'calls_in_window': {
      const recs = A.filterRecords(caseId, { subjects: p.subjects.length ? p.subjects : undefined, from: p.from, to: p.to, tod }).sort((a, b) => a.start_ts - b.start_ts);
      if (!recs.length) return empty(base, lang, 'calls_in_window', {});
      return ok(base, T(lang, `${recs.length} records between ${fmtDateTime(p.from!)} and ${fmtDateTime(p.to!)}${p.subjects.length ? ` for ${p.subjects.join(', ')}` : ''}.`, `${fmtDateTime(p.from!)} से ${fmtDateTime(p.to!)} के बीच ${recs.length} रिकॉर्ड${p.subjects.length ? ` (${p.subjects.join(', ')})` : ''}।`), { cols: ['Time', 'Subject', 'Type', 'Other number', 'Duration', 'Tower'], rows: recs.slice(0, 10).map((r) => [fmtDateTime(r.start_ts), r.subject, r.call_type, fmtMsisdn(r.b_party), fmtDuration(r.duration_s), A.towerOf(r.cell_first)?.area || r.cell_first]) }, recs, { tool: 'calls_in_window', params: { subjects: p.subjects.join(','), from: fmtDateTime(p.from!), to: fmtDateTime(p.to!) } }, `/cases/${caseId}/analysis/timeline?from=${p.from}&to=${p.to}`, allowedFrom(recs.length, fmtDateTime(p.from!), fmtDateTime(p.to!)));
    }
    case 'calls_with_number': {
      const n = p.numbers[0];
      const recs = A.filterRecords(caseId, { number: n, from: p.from, to: p.to, tod }).sort((a, b) => a.start_ts - b.start_ts);
      if (!recs.length) return empty(base, lang, 'calls_with_number', { number: n }, T(lang, `${fmtMsisdn(n)} does not appear in the records of this case.`, `${fmtMsisdn(n)} इस केस के रिकॉर्ड में नहीं है।`));
      const per: Record<string, number> = {};
      recs.forEach((r) => (per[r.subject] = (per[r.subject] || 0) + 1));
      const perTxt = Object.entries(per).map(([k, v]) => `${k} ${v}`).join(', ');
      return ok(base, T(lang, `${fmtMsisdn(n)} appears in ${recs.length} records (${perTxt}), first ${fmtDateTime(recs[0].start_ts)}, last ${fmtDateTime(recs[recs.length - 1].start_ts)}.`, `${fmtMsisdn(n)} ${recs.length} रिकॉर्ड में है (${perTxt}), पहला ${fmtDateTime(recs[0].start_ts)}, अंतिम ${fmtDateTime(recs[recs.length - 1].start_ts)}।`), { cols: ['Time', 'Subject', 'Type', 'Duration', 'Tower'], rows: recs.slice(0, 10).map((r) => [fmtDateTime(r.start_ts), r.subject, r.call_type, fmtDuration(r.duration_s), A.towerOf(r.cell_first)?.area || r.cell_first]) }, recs, { tool: 'calls_with_number', params: { number: n } }, `/cases/${caseId}/numbers/${n.replace('+', '')}`, allowedFrom(recs.length, perTxt, fmtMsisdn(n), fmtDateTime(recs[0].start_ts), fmtDateTime(recs[recs.length - 1].start_ts)));
    }
    case 'tower_sequence': {
      const from = p.from ?? ist(2026, 10, 14, 18), to = p.to ?? ist(2026, 10, 15, 6);
      const { stops, unknown } = A.towerSequence(caseId, { subject: s0, from, to });
      if (!stops.length) return empty(base, lang, 'tower_sequence', { subject: s0 });
      const seq = stops.map((s) => `${s.area} ${fmtTime(s.first)}`).join(', ');
      return ok(base, T(lang, `${s0} was served by ${stops.length} tower stop${stops.length === 1 ? '' : 's'} between ${fmtDateTime(from)} and ${fmtDateTime(to)}: ${seq}. Tower shows approximate coverage area, not an exact position.`, `${fmtDateTime(from)} से ${fmtDateTime(to)} के बीच ${s0} को ${stops.length} टावर से सेवा मिली: ${seq}। टावर केवल अनुमानित क्षेत्र दिखाता है, सटीक स्थान नहीं।`), { cols: ['Stop', 'Time', 'Tower', 'Cell ID', 'Records'], rows: stops.map((s) => [s.n, `${fmtTime(s.first)}${s.last !== s.first ? ' to ' + fmtTime(s.last) : ''}`, s.area, s.cell, s.count]) }, stops.flatMap((s) => s.records), { tool: 'tower_sequence', params: { subject: s0, from: fmtDateTime(from), to: fmtDateTime(to) }, }, `/cases/${caseId}/analysis/location?subject=${s0}&from=${from}&to=${to}`, allowedFrom(stops.length, seq, fmtDateTime(from), fmtDateTime(to), ...stops.map((s) => s.n), unknown.length), [`Who else was at Raja Park that night?`, `Did ${s0} call +91 98293 01930 that night?`]);
    }
    case 'usual_towers': {
      const u = A.usualTowers(caseId, s0);
      if (!u.night.length && !u.day.length) return empty(base, lang, 'usual_towers', { subject: s0 });
      const n0 = u.night[0], d0 = u.day[0];
      return ok(base, T(lang, `${s0}: most used tower at night is ${n0?.area || 'none'} (${n0?.count || 0} records); by day ${d0?.area || 'none'} (${d0?.count || 0} records).`, `${s0}: रात में सबसे अधिक उपयोग किया गया टावर ${n0?.area || 'कोई नहीं'} (${n0?.count || 0} रिकॉर्ड); दिन में ${d0?.area || 'कोई नहीं'} (${d0?.count || 0} रिकॉर्ड)।`), { cols: ['Time of day', 'Tower', 'Records'], rows: [...u.night.slice(0, 5).map((x) => ['Night', x.area, x.count]), ...u.day.slice(0, 5).map((x) => ['Day', x.area, x.count])] }, [...u.night.slice(0, 5), ...u.day.slice(0, 5)].flatMap((x) => x.records), { tool: 'usual_towers', params: { subject: s0 } }, `/cases/${caseId}/subjects/${s0}`, allowedFrom(n0?.count, d0?.count, n0?.area, d0?.area));
    }
    case 'colocation': {
      const pair = p.subjects.length >= 2 ? p.subjects.slice(0, 2) : undefined;
      const occ = A.colocation(caseId, { pair, tod, gap: 45 }).filter((o) => (p.from == null || (o.a.start_ts >= p.from && o.a.start_ts <= p.to!)));
      if (!occ.length) return empty(base, lang, 'colocation', { pair: pair?.join(',') });
      const o = occ[0];
      return ok(base, T(lang, `${occ.length} occasion${occ.length === 1 ? '' : 's'} when ${pair ? pair.join(' and ') : 'two subjects'} were served by the same tower within 45 minutes. First: ${o.area} (${o.cell}), ${fmtDateTime(o.a.start_ts)} and ${fmtDateTime(o.b.start_ts)}. Same tower does not mean same place.`, `${occ.length} अवसर जब ${pair ? pair.join(' और ') : 'दो सब्जेक्ट'} 45 मिनट के भीतर एक ही टावर से जुड़े। पहला: ${o.area} (${o.cell}), ${fmtDateTime(o.a.start_ts)} और ${fmtDateTime(o.b.start_ts)}। एक टावर का अर्थ एक ही स्थान नहीं है।`), { cols: ['Pair', 'Tower', 'First record', 'Second record', 'Gap'], rows: occ.slice(0, 10).map((x) => [x.pair, x.area, `${x.a.subject} ${fmtDateTime(x.a.start_ts)}`, `${x.b.subject} ${fmtDateTime(x.b.start_ts)}`, `${x.gapMin} min`]) }, occ.slice(0, 10).flatMap((x) => [x.a, x.b]), { tool: 'colocation', params: { pair: pair?.join(',') || 'all', gap_min: 45, tod: tod || 'all' } }, `/cases/${caseId}/analysis/colocation?gap=45${pair ? '&pair=' + pair.join('') : ''}`, allowedFrom(occ.length, 45, o.cell, fmtDateTime(o.a.start_ts), fmtDateTime(o.b.start_ts)));
    }
    case 'device_changes': {
      const { changes } = A.deviceChanges(caseId);
      const list = p.subjects.length ? changes.filter((c) => p.subjects.includes(c.subject)) : changes;
      if (!list.length) return empty(base, lang, 'device_changes', {});
      const first = list[0];
      const lines = list.map((c) => `${c.subject}: ${c.kind.toLowerCase()} from ${c.from} to ${c.to} at ${fmtDateTime(c.at)}`);
      return ok(base, T(lang, `${list.length} change${list.length === 1 ? '' : 's'} found. ${lines.join('. ')}.`, `${list.length} बदलाव मिले। ${list.map((c) => `${c.subject}: ${c.kind === 'Handset change' ? 'हैंडसेट बदला' : 'सिम बदली'}, ${c.from} से ${c.to}, ${fmtDateTime(c.at)}`).join('। ')}।`), { cols: ['Subject', 'Change', 'From', 'To', 'At', 'Last record before', 'First record after'], rows: list.map((c) => [c.subject, c.kind, c.from, c.to, fmtDateTime(c.at), fmtDateTime(c.before.start_ts), fmtDateTime(c.after.start_ts)]) }, list.flatMap((c) => [c.before, c.after]), { tool: 'device_changes', params: { subjects: p.subjects.join(',') || 'all' } }, `/cases/${caseId}/analysis/devices`, allowedFrom(list.length, ...list.flatMap((c) => [c.from, c.to, fmtDateTime(c.at)])), ['Draft a requisition for the new IMEI']);
    }
    case 'ipdr_lookup': {
      const s = A.ipdrMatch(caseId, { ip: p.ip, port: p.port, t: p.t ?? undefined }).filter((x) => p.t != null || p.from == null || (x.start_ts <= p.to! && x.end_ts >= p.from));
      if (!s.length) return empty(base, lang, 'ipdr_lookup', { ip: p.ip });
      const subs = [...new Set(s.map((x) => x.msisdn))];
      const lead = s.length === 1 || (p.port && p.t != null)
        ? T(lang, `Session found: ${fmtMsisdn(s[0].msisdn)} used ${s[0].public_ip} port ${s[0].public_port} from ${fmtDateTime(s[0].start_ts, true)} to ${fmtDateTime(s[0].end_ts, true)} (60 second tolerance applied).`, `सत्र मिला: ${fmtMsisdn(s[0].msisdn)} ने ${s[0].public_ip} पोर्ट ${s[0].public_port} का उपयोग ${fmtDateTime(s[0].start_ts, true)} से ${fmtDateTime(s[0].end_ts, true)} तक किया (60 सेकंड की छूट)।`)
        : T(lang, `${s.length} sessions match ${p.ip}${p.port ? ' port ' + p.port : ''}. This is a shared (CGNAT) address; ${subs.length} subscriber${subs.length === 1 ? '' : 's'} in the case data. Add port and time to narrow to one session.`, `${p.ip} से ${s.length} सत्र मेल खाते हैं। यह साझा (CGNAT) पता है; केस डेटा में ${subs.length} ग्राहक। एक सत्र तक पहुँचने के लिए पोर्ट और समय जोड़ें।`);
      return ok(base, lead, { cols: ['Subscriber', 'Public IP', 'Port', 'Start', 'End', 'Destination (indicative)'], rows: s.slice(0, 10).map((x) => [fmtMsisdn(x.msisdn), x.public_ip, x.public_port, fmtDateTime(x.start_ts, true), fmtDateTime(x.end_ts, true), x.service_hint || x.dest_ip]) }, s, { tool: 'ipdr_lookup', params: { ip: p.ip, port: p.port, t: p.t != null ? fmtDateTime(p.t, true) : undefined, tolerance_s: 60 } }, `/cases/${caseId}/analysis/ipdr?ip=${p.ip || ''}${p.port ? '&port=' + p.port : ''}${p.t != null ? '&t=' + p.t : ''}`, allowedFrom(s.length, subs.length, p.ip, s[0].public_port, fmtMsisdn(s[0].msisdn), fmtDateTime(s[0].start_ts, true), fmtDateTime(s[0].end_ts, true), 60, p.port));
    }
    case 'ipdr_destinations': {
      const d = A.ipdrDestinations(caseId);
      if (!d.length) return empty(base, lang, 'ipdr_destinations', {});
      return ok(base, T(lang, `Most sessions go to ${d[0].label}: ${d[0].sessions.length} sessions. Labels come from reference IP ranges and are indicative.`, `अधिकांश सत्र ${d[0].label} पर जाते हैं: ${d[0].sessions.length} सत्र। लेबल संदर्भ IP रेंज से हैं और केवल संकेतात्मक हैं।`), { cols: ['Destination (indicative)', 'Sessions'], rows: d.map((x) => [x.label, x.sessions.length]) }, d.flatMap((x) => x.sessions), { tool: 'ipdr_destinations', params: {} }, `/cases/${caseId}/analysis/ipdr`, allowedFrom(d[0].sessions.length, d[0].label));
    }
    case 'patterns': {
      const pt = A.patterns(caseId).filter((x) => !(x as { dismissed?: boolean }).dismissed && (!p.subjects.length || p.subjects.includes(x.subject)));
      if (!pt.length) return empty(base, lang, 'patterns', {});
      return ok(base, T(lang, `${pt.length} pattern${pt.length === 1 ? '' : 's'} to check. ${pt[0].sentence}`, `जाँचने के लिए ${pt.length} पैटर्न। ${pt[0].sentence}`), { cols: ['Pattern', 'Subject', 'Description'], rows: pt.map((x) => [x.kind, x.subject, x.sentence]) }, pt.flatMap((x) => x.records).slice(0, 200), { tool: 'patterns', params: { thresholds: JSON.stringify(c.thresholds) } }, `/cases/${caseId}/analysis/patterns`, allowedFrom(pt.length, pt[0].sentence));
    }
    case 'most_connected': {
      const f = A.mostConnected(caseId);
      return ok(base, T(lang, 'Most connected in the data, by factor. These are observations from records, not a ranking of guilt.', 'डेटा में कारकों के अनुसार सबसे अधिक जुड़े सब्जेक्ट। ये रिकॉर्ड के अवलोकन हैं, दोष की रैंकिंग नहीं।'), { cols: ['Subject', 'Shared contacts', 'Direct links', 'Night share', 'Handset or SIM changes', 'Co-locations', 'Patterns', 'Prior record (context only)'], rows: f.map((x) => [x.subject, x.shared, x.direct, `${x.nightShare}%`, x.devices, x.coloc, x.patterns, x.priorRecord]) }, f.flatMap((x) => x.records), { tool: 'most_connected', params: { weights: 'playbook', prior_record_cap: '5 percent, shown separately' } }, `/cases/${caseId}/network`, new Set());
    }
    case 'case_summary': {
      const s = A.caseSummary(caseId);
      const top = s.top[0];
      return ok(base, T(lang, `${s.subs.length} subjects, ${fmtInt(s.recs.length)} usable records from ${fmtDate(s.from)} to ${fmtDate(s.to)}. Strongest shared contact: ${top ? `${fmtMsisdn(top.number)} (${top.subjects.map((x) => `${x} ${top.per[x]}`).join(', ')})` : 'none'}.`, `${s.subs.length} सब्जेक्ट, ${fmtDate(s.from)} से ${fmtDate(s.to)} तक ${fmtInt(s.recs.length)} उपयोग योग्य रिकॉर्ड। सबसे मजबूत साझा संपर्क: ${top ? `${fmtMsisdn(top.number)} (${top.subjects.map((x) => `${x} ${top.per[x]}`).join(', ')})` : 'कोई नहीं'}।`), { cols: ['Item', 'Value'], rows: [...s.subs.map((x) => [`Subject ${x.letter}`, `${fmtMsisdn(x.number)}, ${x.label}`]), ...s.gaps.map((g) => ['Data gap', g])] }, top ? top.records : [], { tool: 'case_summary', params: {} }, `/cases/${caseId}`, allowedFrom(s.subs.length, s.recs.length, fmtInt(s.recs.length), fmtDate(s.from), fmtDate(s.to), top && fmtMsisdn(top.number), ...(top ? top.subjects.map((x) => top.per[x]) : [])));
    }
    case 'cross_case_identifiers': {
      const x = A.crossCaseIdentifiers(caseId);
      if (!x.length) return empty(base, lang, 'cross_case_identifiers', {});
      const recs = A.filterRecords(caseId, { number: x[0].identifier });
      return ok(base, T(lang, `${fmtMsisdn(x[0].identifier)} appears ${x[0].count} times in ${x[0].otherCase} (${x[0].otherTitle}). Only counts are shown from the other case.`, `${fmtMsisdn(x[0].identifier)} ${x[0].otherCase} (${x[0].otherTitle}) में ${x[0].count} बार आता है। दूसरे केस से केवल गिनती दिखाई जाती है।`), { cols: ['Identifier', 'Other case', 'Count there', 'Count here', 'Linked'], rows: x.map((y) => [fmtMsisdn(y.identifier), y.otherCase, y.count, y.mine, y.linked ? 'Yes' : 'No']) }, recs, { tool: 'cross_case_identifiers', params: {} }, `/cases/${caseId}/linked`, allowedFrom(x[0].count, x[0].otherCase, fmtMsisdn(x[0].identifier)));
    }
    case 'persons_of_interest': {
      const att = db.checks.filter((k) => k.caseId === caseId && k.outcome === 'Attached');
      if (!att.length) return { answer: { ...base, kind: 'cannot', lead: T(lang, 'No records check result is attached to this case. A records check gives context only.', 'इस केस से कोई रिकॉर्ड जाँच परिणाम जुड़ा नहीं है। रिकॉर्ड जाँच केवल संदर्भ देती है।'), helpRoute: { label: 'Records check (J1)', href: '/records-check' } }, allowed: new Set() };
      const people = att.flatMap((k) => k.decisions.filter((d) => d.choice === 'attached').map((d) => db.persons.find((x) => x.id === d.personId)!));
      const recs = people.flatMap((x) => x.numbers.flatMap((n) => A.filterRecords(caseId, { number: n })));
      return ok(base, T(lang, `${people.length} person of interest attached from records check, labelled context only. A prior record is not evidence of the present offence.`, `रिकॉर्ड जाँच से ${people.length} व्यक्ति जुड़ा है, केवल संदर्भ के रूप में। पुराना रिकॉर्ड वर्तमान अपराध का प्रमाण नहीं है।`), { cols: ['Person', 'Number', 'Records in source system'], rows: people.map((x) => [x.name, x.numbers.map(fmtMsisdn).join(', '), x.records.map((r) => `${r.ref}: ${r.status}`).join('; ')]) }, recs, { tool: 'persons_of_interest', params: {} }, '/records-check/history', allowedFrom(people.length));
    }
  }
  return { answer: { ...base, kind: 'clarify', lead: 'What would you like to check?', choices: ['Most frequent contacts of a subject', 'Numbers shared between subjects'] }, allowed: new Set() };
}

function ok(base: Pick<Answer, 'question' | 'lang' | 'context' | 'model'>, lead: string, details: Answer['details'], recs: { file_id: string; row_no: number }[], call: { tool: string; params: Record<string, unknown> }, openAs: string, allowed: Set<string>, followUps?: string[]): RunResult {
  const cleanParams = Object.fromEntries(Object.entries(call.params).filter(([, v]) => v !== undefined && v !== ''));
  return { answer: { ...base, kind: 'answer', lead, details, citations: citations(recs as CallRecord[]), call: { tool: call.tool, params: cleanParams, rows: recs.length }, openAs, followUps }, allowed };
}

function empty(base: Pick<Answer, 'question' | 'lang' | 'context' | 'model'>, lang: Answer['lang'], tool: string, params: Record<string, unknown>, msg?: string): RunResult {
  return { answer: { ...base, kind: 'cannot', details: null, citations: [], lead: msg || T(lang, 'The case data does not support an answer. No records match this question.', 'केस डेटा से इसका उत्तर नहीं मिलता। इस प्रश्न से कोई रिकॉर्ड मेल नहीं खाता।'), call: { tool, params, rows: 0 } }, allowed: new Set() };
}

/** Suggested questions with real values from the data, grouped as in G1. */
export function suggestions(caseId: string) {
  const subs = A.subjectsOf(caseId).map((s) => s.letter);
  if (!subs.length) return [];
  const [a, b] = [subs[0], subs[1] || subs[0]];
  const c = getCase(caseId)!;
  const pb = c.playbookId ? db.playbooks.find((p) => p.id === c.playbookId) : undefined;
  const fill = (t: string) => t.replace('{A}', a).replace('{B}', b);
  const out: { group: string; text: string; playbook?: boolean }[] = [
    { group: 'Frequency', text: `Who did ${a} contact most often?` },
    { group: 'Frequency', text: `${b} ne sabse zyada kisko call kiya?` },
    { group: 'Shared contacts', text: `Which numbers did ${a} and ${b} both contact after 10 pm?` },
    { group: 'Shared contacts', text: 'Which numbers did all three subjects contact?' },
    { group: 'Places', text: `Where was ${a} on the night of 14-10-2026?` },
    { group: 'Places', text: `Were ${a} and ${b} ever served by the same tower?` },
    { group: 'Devices', text: 'Did any subject change handset or SIM?' },
    { group: 'IPDR', text: 'Which subscriber used 49.36.112.12 port 40112 at 2026-10-23T15:44:05Z?' },
    { group: 'Case summary', text: 'Summarise the case data.' },
    { group: 'Case summary', text: 'केस में सबसे अधिक जुड़े सब्जेक्ट कौन से हैं?' },
  ];
  if (pb) for (const q of pb.questions) out.push({ group: q.group, text: fill(q.text), playbook: true });
  const seen = new Set<string>();
  return out.filter((x) => (seen.has(x.text) ? false : (seen.add(x.text), true)));
}
