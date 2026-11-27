// H4 Board print layout: A3 or A4, legend, case header and numbered source list. One colour plus greys.
import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Printer, FileDown, ArrowLeft } from 'lucide-react';
import { boards } from '../lib/api';
import { Button, Load, useApi, Field } from '../components/ui';
import { BoardScene, Legend, bounds } from '../components/BoardCanvas';
import { fmtDateTime, nowIst } from '../lib/format';
import { useSession } from '../shells/session';

export default function BoardPrint() {
  const { caseId = '', boardId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const size = sp.get('size') === 'A4' ? 'A4' : 'A3';
  const land = sp.get('o') !== 'portrait';
  const q = useApi([caseId, 'board', boardId], () => boards.get(caseId, boardId));
  const s = useSession();
  const numbered = useMemo(() => { const m = new Map<string, number>(); let i = 1; for (const c of q.data?.b.state.cards || []) if (c.citations.length) m.set(c.id, i++); return m; }, [q.data]);
  return (
    <Load q={q}>{(d) => {
      const bb = bounds(d.b.state);
      const print = (pdf: boolean) => { boards.printed(caseId, boardId, size, pdf); const st = document.createElement('style'); st.textContent = `@page { size: ${size} ${land ? 'landscape' : 'portrait'}; margin: 10mm; }`; document.head.appendChild(st); window.print(); setTimeout(() => st.remove(), 1000); };
      return (
        <div className="printlayout">
          <aside className="settings">
            <Link to={`/cases/${caseId}/boards/${boardId}`} className="small"><ArrowLeft size={14} /> Back to board</Link>
            <h1 style={{ fontSize: 24, margin: '12px 0' }}>Print board</h1>
            <Field label="Paper size" id="ps"><select id="ps" className="input" value={size} onChange={(e) => setSp({ size: e.target.value, o: land ? 'land' : 'portrait' })}><option>A3</option><option>A4</option></select></Field>
            <Field label="Orientation" id="po"><select id="po" className="input" value={land ? 'land' : 'portrait'} onChange={(e) => setSp({ size, o: e.target.value })}><option value="land">Landscape</option><option value="portrait">Portrait</option></select></Field>
            <div className="stack-sm"><Button kind="primary" className="block" icon={<Printer size={16} />} onClick={() => print(false)}>Print</Button>{s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV') && <Button className="block" icon={<FileDown size={16} />} onClick={() => print(true)}>Save as PDF</Button>}</div>
            <p className="small muted" style={{ marginTop: 12 }}>Nothing on the print relies on colour. Saving as PDF stores it in the case reports area and is logged.</p>
          </aside>
          <div className="sheet-wrap" tabIndex={0} aria-label="Print preview">
            <div className={`sheet ${size} ${land ? 'land' : ''}`}>
              <div className="row-between" style={{ borderBottom: '2px solid var(--ink)', paddingBottom: 6, marginBottom: 10 }}><div><strong>{caseId} · {d.c.title}</strong><div className="small">Board {d.b.id} {d.b.title} · FIR {d.c.fir}</div></div><div className="small mono">Printed {fmtDateTime(nowIst())} IST · {s?.officer.name}</div></div>
              <svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%" style={{ border: '1px solid var(--border-strong)', background: 'var(--surface)' }}><BoardScene st={d.b.state} numbered={numbered} /></svg>
              <Legend />
              <div style={{ columns: 2, fontSize: 11, marginTop: 8 }}><strong>Sources</strong>{d.b.state.cards.filter((c) => numbered.has(c.id)).map((c) => <div key={c.id}>[{numbered.get(c.id)}] {c.title}: {c.citations.slice(0, 6).map((x) => `[${x.fileId} : ${x.row}]`).join(', ')}{c.citations.length > 6 ? ` and ${c.citations.length - 6} more` : ''}</div>)}</div>
              <p style={{ fontSize: 11, marginTop: 8 }}>Tower shows approximate coverage area, not an exact position. Cards are observations from records; the board shows no ranking.</p>
            </div>
          </div>
        </div>
      );
    }}</Load>
  );
}
