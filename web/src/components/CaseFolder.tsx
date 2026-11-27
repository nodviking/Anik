// A case drawn as a folder: a back panel with a tab carrying the case number, paper sheets peeking out (one per
// evidence file type, up to three), and a front panel with the IO's initials and the severity chip. Draft cases show
// an empty folder, closed cases are grey with a lock, and an open alert puts an accent dot on the tab.
import { useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Plus } from 'lucide-react';
import { SevChip } from '../shells/Shells';
import { fmtDateTime, relTime } from '../lib/format';

export interface Folder { id: string; title: string; status: string; severity?: string; initials: string; io: string; papers: string[]; files: number; lastActivity: number; alert: boolean; example: boolean }

export function CaseFolder({ f, onDropFiles }: { f: Folder; onDropFiles?: (caseId: string, files: File[]) => void }) {
  const [over, setOver] = useState(false);
  const closed = f.status === 'Closed' || f.status === 'Archived';
  const draft = f.status === 'Draft';
  const drop = onDropFiles && !closed ? {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); const fl = [...e.dataTransfer.files]; if (fl.length) onDropFiles(f.id, fl); },
  } : {};
  const meta = f.example ? 'Example, no data' : `${f.files} ${f.files === 1 ? 'file' : 'files'} · ${relTime(f.lastActivity)}`;
  return (
    <Link to={draft ? `/cases/new?id=${f.id}` : `/cases/${f.id}`} className={`folder plain ${closed ? 'closed' : ''} ${over ? 'over' : ''}`} {...drop}
      aria-label={`${f.id}, ${f.title}. ${f.status}${f.severity ? `, severity ${f.severity}` : ''}. ${meta}.`}>
      <div className="fart" aria-hidden="true">
        <div className="fback"><span className="ftab"><span className="mono">{f.id}</span>{f.alert && <span className="dot" />}{closed && <Lock size={12} />}</span></div>
        {!draft && f.papers.map((p, i) => <div key={p} className={`fpaper p${i}`}><span>{p}</span></div>)}
        <div className="ffront">
          <span className="finit" title={f.io}>{f.initials}</span>
          {f.severity && !closed && <SevChip s={f.severity} />}
          {closed && <span className="fstate">Closed</span>}
          {draft && <span className="fstate">Draft</span>}
        </div>
      </div>
      <div className="ftitle">{f.title || 'Untitled draft'}</div>
      <div className="fmeta" title={fmtDateTime(f.lastActivity)}>{over ? 'Drop to add evidence to this case' : meta}</div>
    </Link>
  );
}

export function NewCaseFolder() {
  return (
    <Link to="/cases/new" className="folder plain fnew" aria-label="New case">
      <div className="fart fdash" aria-hidden="true"><Plus size={28} /></div>
      <div className="ftitle">New case</div>
      <div className="fmeta">Fill it from the FIR copy</div>
    </Link>
  );
}
