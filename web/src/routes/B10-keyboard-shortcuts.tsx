// B10 Keyboard shortcuts (Appendix C)
import { Printer } from 'lucide-react';
import { Button, PageHead } from '../components/ui';
import { getLang, t, useLang } from '../i18n';

const ROWS_EN: [string, string, string][] = [
  ['Ctrl K', 'Search or jump to a case, number or page', 'Everywhere'], ['?', 'Show shortcuts', 'Everywhere'], ['F1', 'Help for this page', 'Everywhere'], ['Ctrl+L', 'Lock screen', 'Everywhere'],
  ['Enter', 'Open the selected row', 'Records, lists'], ['Escape', 'Close the side panel or dialog', 'Everywhere'], ['[', 'Hide or show the side panel', 'Everywhere'],
  ['M', 'Toggle Annotate Mode on Analyse and Records', 'Analyse, Records'], ['N', 'Open Case notes and Margin notes drawer', 'Case pages'],
  ['P', 'Open or close AI Inspector Pratap', 'Everywhere'], ['Escape', 'Stop marking with the Mark tool', 'While marking'],
];
const ROWS_HI: [string, string, string][] = [
  ['Ctrl K', 'केस, नंबर या पेज खोजें या उस पर जाएँ', 'हर जगह'], ['?', 'शॉर्टकट दिखाएँ', 'हर जगह'], ['F1', 'इस पेज की सहायता', 'हर जगह'], ['Ctrl+L', 'स्क्रीन लॉक करें', 'हर जगह'],
  ['Enter', 'चुनी गई पंक्ति खोलें', 'रिकॉर्ड, सूचियाँ'], ['Escape', 'साइड पैनल या संवाद बंद करें', 'हर जगह'], ['[', 'साइड पैनल छिपाएँ या दिखाएँ', 'हर जगह'],
  ['M', 'विश्लेषण और रिकॉर्ड पर एनोटेट मोड चालू या बंद करें', 'विश्लेषण, रिकॉर्ड'], ['N', 'केस नोट्स और मार्जिन नोट्स पैनल खोलें', 'केस पेज'],
  ['P', 'एआई इंस्पेक्टर प्रताप खोलें या बंद करें', 'हर जगह'], ['Escape', 'मार्क टूल से निशान लगाना बंद करें', 'निशान लगाते समय'],
];
export default function Shortcuts() {
  useLang();
  const ROWS = getLang() === 'hi' ? ROWS_HI : ROWS_EN;
  const groups = [...new Set(ROWS.map((r) => r[2]))];
  return (
    <>
      <PageHead title={t('pg.b10.1')} sub={t('pg.b10.2')} actions={<Button kind="primary" icon={<Printer size={16} />} onClick={() => window.print()}>{t('pg.b10.3')}</Button>} />
      <div className="grid">{groups.map((g) => (
        <section key={g} className="span-6 panel"><h2 style={{ marginBottom: 8 }}>{g}</h2>
          <table className="t"><tbody>{ROWS.filter((r) => r[2] === g).map((r) => <tr key={r[0]}><td style={{ width: 170 }}>{r[0].split(/(, | then )/).map((k, i) => /^(, | then )$/.test(k) ? <span key={i} className="muted"> {k.trim()} </span> : <span key={i} className="kbd">{k}</span>)}</td><td>{r[1]}</td></tr>)}</tbody></table>
        </section>
      ))}</div>
    </>
  );
}
