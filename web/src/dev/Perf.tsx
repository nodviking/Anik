// Development page for the performance budget: 200,000 record rows and a board with 60 cards and 120 strings.
import { useMemo } from 'react';
import { VirtualRecords } from '../components/VirtualRecords';
import { BoardScene } from '../components/BoardCanvas';
import type { BoardState, CallRecord } from '../server/types';

export default function Perf() {
  const rows = useMemo(() => Array.from({ length: 200000 }, (_, i): CallRecord => ({
    record_id: `P-${i}`, case_id: 'PERF', file_id: 'F-9999', row_no: i + 2, row_text: '', subject: 'ABCDE'[i % 5], a_party: '+919829110210', b_party: `+9198${String(10000000 + (i * 7919) % 89999999).padStart(8, '0')}`,
    start_ts: Date.UTC(2026, 8, 1) + i * 26000, call_type: (['MO', 'MT', 'SMS-O', 'SMS-T'] as const)[i % 4], duration_s: (i * 37) % 900, cell_first: 'JP-CSC-0412', cell_last: '', imei: '356938035643417', imsi: '', roaming: '', flags: [], decisions: [],
  } as unknown as CallRecord)), []);
  const st = useMemo<BoardState>(() => {
    const cards = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, kind: (['subject', 'shared', 'place', 'note', 'finding'] as const)[i % 5], x: (i % 10) * 280, y: Math.floor(i / 10) * 230, w: 220, h: 140, title: i % 5 === 0 ? `Subject ${'ABCDE'[i % 5]}` : `Card ${i}`, lines: ['+91 98293 01930', 'Line two', 'Line three'], citations: [{ fileId: 'F-0002', row: i + 2 }] }));
    const lines = Array.from({ length: 120 }, (_, i) => ({ id: `l${i}`, from: `c${i % 60}`, to: `c${(i * 7 + 3) % 60}`, label: String(i % 40), citations: [] }));
    return { cards, lines } as BoardState;
  }, []);
  return (
    <div className="stack">
      <h1>Performance</h1>
      <section id="perf-records"><VirtualRecords caseId="PERF" rows={rows} height="560px" /></section>
      <section id="perf-board" className="boardcanvas cork" style={{ height: 560, overflow: 'hidden' }}>
        <svg id="perf-svg" width="100%" height="100%" viewBox="0 0 2800 1400"><BoardScene st={st} /></svg>
      </section>
    </div>
  );
}
