// Interface message catalogues, English and Hindi. Record data and identifiers are never translated.
import { useSyncExternalStore } from 'react';

export const en = {
  'nav.dashboard': 'Dashboard', 'nav.cases': 'Cases', 'nav.search': 'Search', 'nav.inbox': 'Inbox', 'nav.tasks': 'Tasks', 'nav.recordsCheck': 'Records check',
  'nav.requisitions': 'Requisitions', 'nav.playbooks': 'Playbooks', 'nav.reference': 'Reference data', 'nav.supervision': 'Supervision', 'nav.admin': 'Administration',
  'nav.overview': 'Overview', 'nav.evidence': 'Evidence', 'nav.records': 'Records', 'nav.subjects': 'Subjects', 'nav.analysis': 'Analysis', 'nav.contacts': 'Contacts',
  'nav.common': 'Common numbers', 'nav.timeline': 'Timeline', 'nav.location': 'Location', 'nav.colocation': 'Co-location', 'nav.devices': 'Devices', 'nav.ipdr': 'IPDR',
  'nav.patterns': 'Patterns', 'nav.network': 'Network', 'nav.assistant': 'Assistant', 'nav.boards': 'Boards', 'nav.findings': 'Findings', 'nav.reports': 'Reports',
  'nav.notes': 'Notes', 'nav.caseTasks': 'Tasks', 'nav.linked': 'Linked cases', 'nav.legal': 'Legal', 'nav.members': 'Members', 'nav.activity': 'Activity', 'nav.settings': 'Settings',
  'nav.today': 'Today', 'nav.home': 'Home', 'nav.ask': 'Ask', 'nav.analyse': 'Analyse', 'nav.map': 'Map', 'nav.board': 'Board', 'nav.outcome': 'Findings and reports', 'nav.grpCase': 'Case', 'nav.grpInvestigate': 'Investigate', 'nav.grpOutcome': 'Outcome', 'nav.tools': 'Tools', 'nav.unit': 'Unit', 'nav.account': 'Account', 'nav.mine': 'Mine', 'nav.review': 'Under review', 'nav.closed': 'Closed', 'nav.newCase': 'New case',
  'nav.allCases': 'All cases', 'nav.profile': 'Profile', 'nav.security': 'Sign in', 'nav.enrichment': 'Enrichment lists', 'nav.automation': 'Automation', 'nav.preferences': 'Preferences', 'nav.help': 'Help', 'nav.shortcuts': 'Shortcuts',
  'top.search': 'Search numbers, IMEI, IP, cases, people (/)', 'top.inbox': 'Inbox', 'top.help': 'Help', 'menu.profile': 'Profile', 'menu.switchUnit': 'Switch unit',
  'menu.lock': 'Lock screen (Ctrl+L)', 'menu.signout': 'Sign out', 'strip.io': 'IO', 'strip.hold': 'Legal hold', 'strip.retention': 'Retention', 'strip.noHold': 'No legal hold',
  'common.saved': 'Saved', 'common.cancel': 'Cancel', 'common.tryAgain': 'Try again', 'common.report': 'Report to administrator', 'common.unverified': 'Unverified',
  'state.loadingLong': 'Preparing the data on the unit server.', 'state.offline': 'Connection to the unit server lost. Trying again. Your notes are kept.',
  'dash.attention': 'Needs your attention', 'dash.continue': 'Continue', 'dash.cases': 'My open cases', 'dash.jobs': 'Data jobs', 'dash.reqs': 'Requisitions awaiting reply',
  'dash.newCase': 'New case', 'dash.openCase': 'Open a case', 'dash.nothing': 'Nothing needs you right now.',
};
export type Key = keyof typeof en;

export const hi: Partial<Record<Key, string>> = {
  'nav.dashboard': 'डैशबोर्ड', 'nav.cases': 'केस', 'nav.search': 'खोज', 'nav.inbox': 'इनबॉक्स', 'nav.tasks': 'कार्य', 'nav.recordsCheck': 'रिकॉर्ड जाँच',
  'nav.requisitions': 'अधियाचना', 'nav.playbooks': 'प्लेबुक', 'nav.reference': 'संदर्भ डेटा', 'nav.supervision': 'पर्यवेक्षण', 'nav.admin': 'प्रशासन',
  'nav.overview': 'सारांश', 'nav.evidence': 'साक्ष्य फ़ाइलें', 'nav.records': 'रिकॉर्ड', 'nav.subjects': 'सब्जेक्ट', 'nav.analysis': 'विश्लेषण', 'nav.contacts': 'संपर्क',
  'nav.common': 'साझा नंबर', 'nav.timeline': 'समयरेखा', 'nav.location': 'स्थान', 'nav.colocation': 'एक साथ उपस्थिति', 'nav.devices': 'हैंडसेट', 'nav.ipdr': 'आईपीडीआर',
  'nav.patterns': 'पैटर्न', 'nav.network': 'नेटवर्क', 'nav.assistant': 'सहायक', 'nav.boards': 'बोर्ड', 'nav.findings': 'निष्कर्ष', 'nav.reports': 'रिपोर्ट',
  'nav.notes': 'नोट्स', 'nav.caseTasks': 'कार्य', 'nav.linked': 'जुड़े केस', 'nav.legal': 'विधिक आधार', 'nav.members': 'सदस्य', 'nav.activity': 'गतिविधि', 'nav.settings': 'सेटिंग्स',
  'nav.today': 'आज', 'nav.home': 'होम', 'nav.ask': 'पूछें', 'nav.analyse': 'विश्लेषण', 'nav.map': 'नक्शा', 'nav.board': 'बोर्ड', 'nav.outcome': 'निष्कर्ष और रिपोर्ट', 'nav.grpCase': 'केस', 'nav.grpInvestigate': 'जाँच', 'nav.grpOutcome': 'परिणाम', 'nav.tools': 'उपकरण', 'nav.unit': 'यूनिट', 'nav.account': 'खाता', 'nav.mine': 'मेरे', 'nav.review': 'समीक्षा में', 'nav.closed': 'बंद', 'nav.newCase': 'नया केस',
  'nav.allCases': 'सभी केस', 'nav.profile': 'प्रोफ़ाइल', 'nav.security': 'साइन इन', 'nav.enrichment': 'संवर्धन सूचियाँ', 'nav.automation': 'स्वचालन', 'nav.preferences': 'पसंद', 'nav.help': 'सहायता', 'nav.shortcuts': 'शॉर्टकट',
  'top.search': 'नंबर, IMEI, IP, केस, व्यक्ति खोजें (/)', 'top.inbox': 'इनबॉक्स', 'top.help': 'सहायता', 'menu.profile': 'प्रोफ़ाइल', 'menu.switchUnit': 'यूनिट बदलें',
  'menu.lock': 'स्क्रीन लॉक (Ctrl+L)', 'menu.signout': 'साइन आउट', 'strip.io': 'जाँच अधिकारी', 'strip.hold': 'विधिक रोक', 'strip.retention': 'संरक्षण', 'strip.noHold': 'कोई विधिक रोक नहीं',
  'common.saved': 'सहेजा गया', 'common.cancel': 'रद्द करें', 'common.tryAgain': 'फिर से प्रयास करें', 'common.report': 'प्रशासक को सूचित करें', 'common.unverified': 'असत्यापित',
  'state.loadingLong': 'यूनिट सर्वर पर डेटा तैयार किया जा रहा है।', 'state.offline': 'यूनिट सर्वर से संपर्क टूट गया। फिर से प्रयास जारी है। आपके नोट्स सुरक्षित हैं।',
  'dash.attention': 'आपके ध्यान के लिए', 'dash.continue': 'जारी रखें', 'dash.cases': 'मेरे खुले केस', 'dash.jobs': 'डेटा कार्य', 'dash.reqs': 'उत्तर की प्रतीक्षा में अधियाचनाएँ',
  'dash.newCase': 'नया केस', 'dash.openCase': 'केस खोलें', 'dash.nothing': 'अभी आपके लिए कुछ लंबित नहीं है।',
};

let lang: 'en' | 'hi' = 'en';
const subs = new Set<() => void>();
export function setLang(l: 'en' | 'hi') { lang = l; document.documentElement.lang = l; subs.forEach((f) => f()); }
export function t(k: Key): string { return (lang === 'hi' && hi[k]) || en[k]; }
export function useLang() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang); }
