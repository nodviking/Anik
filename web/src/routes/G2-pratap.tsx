// G2 AI Inspector Pratap, full page. The same conversation as the side panel; /cases/:id/assistant still opens it.
// ?q= asks that question on arrival (from the command palette and the Analyse pages).
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chat } from '../pratap/Chat';
import { pratap } from '../pratap/store';

export default function PratapPage() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q');
  useEffect(() => {
    if (!q) return;
    const tmr = window.setTimeout(() => { pratap.ask(q); setSp((x) => { const n = new URLSearchParams(x); n.delete('q'); return n; }, { replace: true }); }, 50);
    return () => window.clearTimeout(tmr);
  }, [q, setSp]);
  return <div className="pr-page"><Chat full /></div>;
}
