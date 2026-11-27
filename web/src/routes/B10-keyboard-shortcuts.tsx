// B10 Keyboard shortcuts (Appendix C)
import { Printer } from 'lucide-react';
import { Button, PageHead } from '../components/ui';

const ROWS: [string, string, string][] = [
  ['/', 'Focus global search', 'Everywhere'], ['?', 'Show shortcuts', 'Everywhere'], ['F1', 'Help for this page', 'Everywhere'], ['Ctrl+L', 'Lock screen', 'Everywhere'],
  ['G then D, C, I', 'Go to Dashboard, Cases, Inbox', 'Everywhere'], ['G then A, O', 'Go to Assistant, Case overview', 'In a case'], ['N', 'New case', 'Dashboard, Cases'],
  ['J, K', 'Next, previous item', 'Lists, inbox'], ['Enter', 'Open selected item or primary action', 'Lists'], ['F', 'Focus filters', 'Tables'], ['Escape', 'Close side panel or dialog', 'Everywhere'],
  ['V, C, N', 'Select, connect, note tool', 'Board'], ['Arrow keys', 'Move selected card by one grid step', 'Board'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo', 'Board, editors'],
  ['Space and drag', 'Pan', 'Board, map'], ['Ctrl+0', 'Fit to screen', 'Board, map'], ['Left, Right', 'Previous, next stop', 'Location map'],
];
export default function Shortcuts() {
  const groups = [...new Set(ROWS.map((r) => r[2]))];
  return (
    <>
      <PageHead title="Keyboard shortcuts" sub="Shortcuts are optional. Every action is also reachable with the mouse." actions={<Button kind="primary" icon={<Printer size={16} />} onClick={() => window.print()}>Print A4 sheet</Button>} />
      <div className="grid">{groups.map((g) => (
        <section key={g} className="span-6 panel"><h2 style={{ marginBottom: 8 }}>{g}</h2>
          <table className="t"><tbody>{ROWS.filter((r) => r[2] === g).map((r) => <tr key={r[0]}><td style={{ width: 170 }}>{r[0].split(/(, | then )/).map((k, i) => /^(, | then )$/.test(k) ? <span key={i} className="muted"> {k.trim()} </span> : <span key={i} className="kbd">{k}</span>)}</td><td>{r[1]}</td></tr>)}</tbody></table>
        </section>
      ))}</div>
    </>
  );
}
