// Help for the v5 path, in English and Hindi. The old demo's articles (help.ts) show only with ANIK_LEGACY_DEMO=1.
import type { Article } from './help';
import { ARTICLES, GLOSSARY } from './help';
import { legacyOn } from '../routeAccess';
import { getLang } from '../i18n';

const D = '/cases/CR-2026-0301';

const EN: Article[] = [
  { id: 'first-day', title: 'Your first day in ANIK', group: 'Getting started', route: '/home', steps: [
    { h: 'Sign in with your Officer ID', p: 'Use the service ID issued by your unit and your password, then the six digit code from the authenticator app.' },
    { h: 'Read Home', p: 'Home shows the cases that need you, observations waiting to be checked and files still being read. Continue opens your last case.' },
    { h: 'Open the training case', p: 'CR-2026-0301 is a synthetic case with about 250,000 rows from all four operators: call records, tower dumps and internet sessions. Try Analyse and Ask there.' },
    { h: 'Lock the screen when you step away', p: 'Press Ctrl+L. The screen also locks after 15 minutes without activity.' },
  ] },
  { id: 'open-a-case', title: 'Open a case', group: 'Cases', route: '/cases/new', steps: [
    { h: 'Case details', p: 'Title, FIR number, police station and crime head. Victim personal data is not needed.' },
    { h: 'Legal authority', p: 'The requisition reference and date, who authorised it, and its scope: numbers, period and record types.' },
    { h: 'Team', p: 'Add the officers who work on the case with their role. Only members can open it.' },
  ] },
  { id: 'add-evidence-files', title: 'Add the operator files', group: 'Evidence', route: `${D}/evidence/upload`, steps: [
    { h: 'Drop the files', p: 'CSV, Excel and text exports of any operator, up to 5 GB each. The layout is recognised by itself; there is nothing to choose.' },
    { h: 'Say where they came from', p: 'Who sent the file and when it was received go into the chain of custody, with the SHA-256 of the original.' },
    { h: 'Watch them being read', p: 'The page shows the bytes sent, then the rows read so far. A file that cannot be read says why; it is never imported empty.' },
  ] },
  { id: 'map-operator-columns', title: 'Confirm the columns of an unknown layout', group: 'Evidence', route: `${D}/evidence`, steps: [
    { h: 'Check the proposal', p: 'Each field is proposed from the column names and the values. The first values of each column are shown beside it.' },
    { h: 'Choose the date order', p: 'Dates such as 03-04 can be read two ways. Day first is the default.' },
    { h: 'Save once', p: 'The mapping is kept for that header: the next file with the same columns is read by itself.' },
  ] },
  { id: 'read-quality-report', title: 'Read the data quality report', group: 'Evidence', route: `${D}/evidence`, steps: [
    { h: 'Rows read', p: 'How many of the data lines were read, and why the others were not: blank lines, separators, banner or footer text, a date that could not be read.' },
    { h: 'Totals and periods', p: 'When the operator states a total or a period, the report compares the rows with it.' },
    { h: 'Numbers damaged by a spreadsheet', p: 'A number shown as 9.19E+11 has lost digits. Ask the operator for the file again.' },
  ] },
  { id: 'read-records', title: 'Read the records', group: 'Records', route: `${D}/records`, steps: [
    { h: 'All files, one set of columns', p: 'All files shows every file in the same columns, with its file and line on each row.' },
    { h: 'As the operator sent it', p: 'Choose an operator or one file to see the original column names, in their order, with the values exactly as received.' },
    { h: 'Both side by side', p: 'Open a row to see the original and the normalised values together. Export keeps the columns as shown.' },
  ] },
  { id: 'find-common-numbers', title: 'Ask the questions in Analyse', group: 'Analysis', route: `${D}/analysis`, steps: [
    { h: 'One question per card', p: 'Who talks to whom, numbers shared by suspects, where a phone was, handset or SIM changes, night activity and internet sessions.' },
    { h: 'Choose files and a subject', p: 'Files and Subject at the top apply to every card. Each result says which files it used.' },
    { h: 'Open the sources', p: 'Every row of a result links to the record it came from.' },
  ] },
  { id: 'how-location-works', title: 'How location works', group: 'Analysis', route: `${D}/analysis/q/locations`, steps: [
    { h: 'Where it comes from', p: 'Call records carry the cell that served the phone. Some operators give the tower position in the same row; others name the cell only.' },
    { h: 'What it shows', p: 'A tower area, not the exact position of the phone. Urban cells cover hundreds of metres, rural cells several kilometres.' },
    { h: 'When it is known', p: 'Only when the phone made or received a call, SMS or data session. Between those moments the position is unknown.' },
  ] },
  { id: 'resolve-a-login', title: 'Find who used an IP address', group: 'Analysis', route: `${D}/analysis/q/ipdr`, steps: [
    { h: 'IP, port and time', p: 'Many subscribers share one public IP. Enter the IP, the port and the time from the platform reply.' },
    { h: 'Read the sessions', p: 'Each session that held that address and port at that time is listed with its subscriber, handset and source row. A file without ports cannot rule a session out; it is listed apart.' },
  ] },
  { id: 'ask-the-assistant', title: 'Ask the assistant', group: 'Assistant', route: `${D}/assistant`, steps: [
    { h: 'Ask in English, Hindi or Hinglish', p: 'For example "raat mein 7000100001 kisse baat karta hai".' },
    { h: 'Every fact has a source', p: 'Each fact names its file and line. When the files do not show something, the answer says so.' },
    { h: 'The officer decides', p: 'Keep an answer as an observation. It becomes a finding only after an officer checks every cited row.' },
  ] },
  { id: 'verify-a-finding', title: 'Verify a finding and export the report', group: 'Findings and reports', route: `${D}/findings`, steps: [
    { h: 'Check every row', p: 'Open each cited row as received and tick it when it says what the fact says. Verify turns on after the last tick.' },
    { h: 'Draft report', p: 'The draft report holds the case summary, the files with their SHA-256, the verified findings and the cited rows, as PDF and Excel.' },
  ] },
  { id: 'offline', title: 'What works when the connection drops', group: 'Getting started', steps: [
    { h: 'The bar at the top', p: 'A slim bar says the connection to the unit server was lost. Pages already open stay readable.' },
    { h: 'Your notes', p: 'Text you are typing stays in the page and is sent when the connection returns.' },
  ] },
];

const HI: Article[] = [
  { id: 'first-day', title: 'अनिक में आपका पहला दिन', group: 'शुरुआत', route: '/home', steps: [
    { h: 'अपनी अधिकारी आईडी से साइन इन करें', p: 'यूनिट द्वारा दी गई सेवा आईडी और पासवर्ड का उपयोग करें, फिर ऑथेंटिकेटर ऐप का छह अंकों का कोड।' },
    { h: 'होम पढ़ें', p: 'होम पर वे केस दिखते हैं जिन्हें आपकी ज़रूरत है, जाँच की प्रतीक्षा वाले अवलोकन और पढ़ी जा रही फ़ाइलें। जारी रखें आपका पिछला केस खोलता है।' },
    { h: 'प्रशिक्षण केस खोलें', p: 'CR-2026-0301 एक कृत्रिम केस है जिसमें चारों ऑपरेटरों की लगभग 2,50,000 पंक्तियाँ हैं: कॉल रिकॉर्ड, टावर डंप और इंटरनेट सत्र। वहाँ विश्लेषण और पूछें आज़माएँ।' },
    { h: 'हटते समय स्क्रीन लॉक करें', p: 'Ctrl+L दबाएँ। 15 मिनट तक कोई गतिविधि न होने पर स्क्रीन अपने-आप लॉक होती है।' },
  ] },
  { id: 'open-a-case', title: 'केस खोलें', group: 'केस', route: '/cases/new', steps: [
    { h: 'केस विवरण', p: 'शीर्षक, FIR नंबर, थाना और अपराध शीर्ष। पीड़ित का व्यक्तिगत डेटा आवश्यक नहीं।' },
    { h: 'विधिक प्राधिकार', p: 'अधियाचना का संदर्भ और तारीख, किसने अधिकृत किया, और उसका दायरा: नंबर, अवधि और रिकॉर्ड प्रकार।' },
    { h: 'टीम', p: 'केस पर काम करने वाले अधिकारियों को उनकी भूमिका के साथ जोड़ें। केवल सदस्य ही केस खोल सकते हैं।' },
  ] },
  { id: 'add-evidence-files', title: 'ऑपरेटर फ़ाइलें जोड़ें', group: 'साक्ष्य', route: `${D}/evidence/upload`, steps: [
    { h: 'फ़ाइलें छोड़ें', p: 'किसी भी ऑपरेटर की CSV, एक्सेल और टेक्स्ट फ़ाइलें, हर एक 5 GB तक। लेआउट अपने-आप पहचाना जाता है; कुछ चुनना नहीं होता।' },
    { h: 'बताएँ कि वे कहाँ से आईं', p: 'फ़ाइल किसने भेजी और कब मिली, यह मूल फ़ाइल के SHA-256 के साथ अभिरक्षा शृंखला में जाता है।' },
    { h: 'उन्हें पढ़ते हुए देखें', p: 'पेज भेजे गए बाइट और फिर अब तक पढ़ी गई पंक्तियाँ दिखाता है। जो फ़ाइल पढ़ी न जा सके वह कारण बताती है; वह कभी खाली आयात नहीं होती।' },
  ] },
  { id: 'map-operator-columns', title: 'अनजाने लेआउट के कॉलम की पुष्टि करें', group: 'साक्ष्य', route: `${D}/evidence`, steps: [
    { h: 'सुझाव जाँचें', p: 'हर फ़ील्ड कॉलम नामों और मानों से सुझाई जाती है। हर कॉलम के पहले मान साथ में दिखते हैं।' },
    { h: 'तारीख का क्रम चुनें', p: '03-04 जैसी तारीख दो तरह पढ़ी जा सकती है। पहले दिन डिफ़ॉल्ट है।' },
    { h: 'एक बार सहेजें', p: 'मिलान उस हेडर के लिए रखा जाता है: इन्हीं कॉलम वाली अगली फ़ाइल अपने-आप पढ़ी जाती है।' },
  ] },
  { id: 'read-quality-report', title: 'डेटा गुणवत्ता रिपोर्ट पढ़ें', group: 'साक्ष्य', route: `${D}/evidence`, steps: [
    { h: 'पढ़ी गई पंक्तियाँ', p: 'कितनी डेटा पंक्तियाँ पढ़ी गईं, और बाकी क्यों नहीं: खाली पंक्तियाँ, विभाजक, बैनर या फुटर पाठ, न पढ़ी जा सकी तारीख।' },
    { h: 'कुल और अवधि', p: 'जब ऑपरेटर कुल या अवधि बताता है, रिपोर्ट पंक्तियों की उससे तुलना करती है।' },
    { h: 'स्प्रेडशीट से बिगड़े नंबर', p: '9.19E+11 जैसा दिखने वाला नंबर अंक खो चुका है। ऑपरेटर से फ़ाइल फिर से माँगें।' },
  ] },
  { id: 'read-records', title: 'रिकॉर्ड पढ़ें', group: 'रिकॉर्ड', route: `${D}/records`, steps: [
    { h: 'सभी फ़ाइलें, एक जैसे कॉलम', p: 'सभी फ़ाइलें हर फ़ाइल को एक जैसे कॉलम में दिखाता है, हर पंक्ति पर उसकी फ़ाइल और लाइन के साथ।' },
    { h: 'जैसा ऑपरेटर ने भेजा', p: 'मूल कॉलम नाम, उनके क्रम में, और मान ठीक वैसे जैसे मिले, देखने के लिए कोई ऑपरेटर या एक फ़ाइल चुनें।' },
    { h: 'दोनों साथ-साथ', p: 'मूल और मानकीकृत मान साथ देखने के लिए कोई पंक्ति खोलें। निर्यात दिखाए गए कॉलम ही रखता है।' },
  ] },
  { id: 'find-common-numbers', title: 'विश्लेषण में प्रश्न पूछें', group: 'विश्लेषण', route: `${D}/analysis`, steps: [
    { h: 'हर कार्ड में एक प्रश्न', p: 'कौन किससे बात करता है, संदिग्धों के साझा नंबर, फ़ोन कहाँ था, हैंडसेट या सिम बदलाव, रात की गतिविधि और इंटरनेट सत्र।' },
    { h: 'फ़ाइलें और सब्जेक्ट चुनें', p: 'ऊपर की फ़ाइलें और सब्जेक्ट हर कार्ड पर लागू होते हैं। हर परिणाम बताता है कि उसने कौन-सी फ़ाइलें उपयोग कीं।' },
    { h: 'स्रोत खोलें', p: 'परिणाम की हर पंक्ति उस रिकॉर्ड से जुड़ी है जिससे वह आई।' },
  ] },
  { id: 'how-location-works', title: 'स्थान कैसे काम करता है', group: 'विश्लेषण', route: `${D}/analysis/q/locations`, steps: [
    { h: 'यह कहाँ से आता है', p: 'कॉल रिकॉर्ड में वह सेल होता है जिसने फ़ोन को सेवा दी। कुछ ऑपरेटर उसी पंक्ति में टावर की स्थिति देते हैं; बाकी केवल सेल का नाम।' },
    { h: 'यह क्या दिखाता है', p: 'टावर का क्षेत्र, फ़ोन की सटीक स्थिति नहीं। शहरी सेल सैकड़ों मीटर, ग्रामीण सेल कई किलोमीटर तक होते हैं।' },
    { h: 'यह कब पता होता है', p: 'केवल तब जब फ़ोन से कॉल, SMS या डेटा सत्र हुआ। उन पलों के बीच स्थान अज्ञात है।' },
  ] },
  { id: 'resolve-a-login', title: 'पता करें कि किसी IP पते का उपयोग किसने किया', group: 'विश्लेषण', route: `${D}/analysis/q/ipdr`, steps: [
    { h: 'IP, पोर्ट और समय', p: 'कई ग्राहक एक सार्वजनिक IP साझा करते हैं। प्लेटफ़ॉर्म के उत्तर से IP, पोर्ट और समय डालें।' },
    { h: 'सत्र पढ़ें', p: 'उस समय वह पता और पोर्ट रखने वाला हर सत्र उसके ग्राहक, हैंडसेट और स्रोत पंक्ति के साथ दिखता है। बिना पोर्ट वाली फ़ाइल किसी सत्र को खारिज नहीं कर सकती; वह अलग दिखता है।' },
  ] },
  { id: 'ask-the-assistant', title: 'सहायक से पूछें', group: 'सहायक', route: `${D}/assistant`, steps: [
    { h: 'अंग्रेज़ी, हिंदी या हिंग्लिश में पूछें', p: 'जैसे "रात में 7000100001 किससे बात करता है?"।' },
    { h: 'हर तथ्य का स्रोत है', p: 'हर तथ्य अपनी फ़ाइल और लाइन बताता है। जब फ़ाइलों में कुछ नहीं दिखता, उत्तर यही बताता है।' },
    { h: 'निर्णय अधिकारी का है', p: 'उत्तर को अवलोकन के रूप में रखें। वह निष्कर्ष तभी बनता है जब अधिकारी हर उद्धृत पंक्ति जाँच ले।' },
  ] },
  { id: 'verify-a-finding', title: 'निष्कर्ष सत्यापित करें और रिपोर्ट निर्यात करें', group: 'निष्कर्ष और रिपोर्ट', route: `${D}/findings`, steps: [
    { h: 'हर पंक्ति जाँचें', p: 'हर उद्धृत पंक्ति को जैसा मिला वैसा खोलें और तथ्य से मेल खाने पर टिक करें। अंतिम टिक के बाद सत्यापन चालू होता है।' },
    { h: 'मसौदा रिपोर्ट', p: 'मसौदा रिपोर्ट में केस सारांश, SHA-256 सहित फ़ाइलें, सत्यापित निष्कर्ष और उद्धृत पंक्तियाँ PDF और एक्सेल में होती हैं।' },
  ] },
  { id: 'offline', title: 'कनेक्शन टूटने पर क्या काम करता है', group: 'शुरुआत', steps: [
    { h: 'ऊपर की पट्टी', p: 'एक पतली पट्टी बताती है कि यूनिट सर्वर से कनेक्शन टूट गया। पहले से खुले पेज पढ़े जा सकते हैं।' },
    { h: 'आपके नोट्स', p: 'जो आप लिख रहे हैं वह पेज में रहता है और कनेक्शन लौटने पर भेजा जाता है।' },
  ] },
];

const GLOSSARY_EN: [string, string][] = [
  ['CDR', 'Call Detail Record: the operator record of calls and SMS with times, durations, cells and device identifiers.'],
  ['IPDR', 'Internet Protocol Detail Record: data sessions with public IP, port and times.'],
  ['CGNAT', 'Carrier-grade NAT: many subscribers share one public IP; the port and time are needed to tell them apart.'],
  ['Tower dump', 'Every call and SMS on one cell in a time window, from the operator.'],
  ['Handset change', 'A number seen with a new IMEI.'], ['SIM change', 'A handset (IMEI) seen with another number.'],
  ['Observation', 'An answer kept for checking. It becomes a finding only after an officer verifies its rows.'],
];
const GLOSSARY_HI: [string, string][] = [
  ['CDR', 'कॉल विवरण रिकॉर्ड: समय, अवधि, सेल और डिवाइस पहचान के साथ कॉल और SMS का ऑपरेटर रिकॉर्ड।'],
  ['IPDR', 'इंटरनेट प्रोटोकॉल विवरण रिकॉर्ड: सार्वजनिक IP, पोर्ट और समय के साथ डेटा सत्र।'],
  ['CGNAT', 'कैरियर-ग्रेड NAT: कई ग्राहक एक सार्वजनिक IP साझा करते हैं; उन्हें अलग करने के लिए पोर्ट और समय चाहिए।'],
  ['टावर डंप', 'किसी समय-सीमा में एक सेल की हर कॉल और SMS, ऑपरेटर से।'],
  ['हैंडसेट बदलाव', 'कोई नंबर नए IMEI के साथ दिखा।'], ['सिम बदलाव', 'कोई हैंडसेट (IMEI) दूसरे नंबर के साथ दिखा।'],
  ['अवलोकन', 'जाँच के लिए रखा गया उत्तर। अधिकारी द्वारा उसकी पंक्तियाँ सत्यापित करने के बाद ही वह निष्कर्ष बनता है।'],
];

/** The articles for the current mode and language. */
export const helpArticles = (): Article[] => (legacyOn() ? ARTICLES : getLang() === 'hi' ? HI : EN);
export const helpGlossary = (): [string, string][] => (legacyOn() ? GLOSSARY : getLang() === 'hi' ? GLOSSARY_HI : GLOSSARY_EN);
