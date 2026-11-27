// Temporary accent colour switcher for testing. Visible with VITE_ACCENT_LAB=1 or to administrators on the training server.
import { useEffect, useState } from 'react';
import { Palette } from 'lucide-react';
import { PRESETS, DEFAULT_ACCENT, applyAccent, deriveAccent, isHex, storedAccent } from '../design/accent';
import { useSession } from '../shells/session';
import { Button } from '../components/ui';

export function accentLabAllowed(roles: string[] | undefined) { return import.meta.env.VITE_ACCENT_LAB === '1' || !!roles?.includes('AD'); }

export function AccentControl() {
  const [cur, setCur] = useState(storedAccent() || DEFAULT_ACCENT);
  const [hex, setHex] = useState(cur);
  const t = deriveAccent(cur);
  const pick = (h: string) => { setCur(h); setHex(h); applyAccent(h, true); };
  return (
    <div className="stack-sm" aria-label="Accent colour">
      <div className="row">{PRESETS.map((p) => <button key={p.hex} title={p.name} aria-label={p.name} aria-pressed={cur.toLowerCase() === p.hex.toLowerCase()} onClick={() => pick(p.hex)} style={{ width: 32, height: 32, borderRadius: '50%', border: cur.toLowerCase() === p.hex.toLowerCase() ? '2px solid var(--ink)' : '1px solid var(--border-strong)', background: deriveAccent(p.hex).accent, cursor: 'pointer' }} />)}</div>
      <div className="row"><input type="color" aria-label="Custom colour" value={cur} onChange={(e) => pick(e.target.value)} /><input className="input mono" style={{ width: 120 }} aria-label="Hex" value={hex} onChange={(e) => { setHex(e.target.value); if (isHex(e.target.value)) pick('#' + e.target.value.replace('#', '')); }} /><Button small onClick={() => { applyAccent(null, true); setCur(DEFAULT_ACCENT); setHex(DEFAULT_ACCENT); }}>Reset to default</Button></div>
      <div className="panel grey row" style={{ gap: 16 }} aria-label="Preview">
        <Button kind="primary" small>Primary</Button>
        <span className="railbtn active" style={{ display: 'inline-grid' }}><Palette size={16} /></span>
        <span className="chip acc">Chip</span>
        <span style={{ width: 60, height: 10, borderRadius: 4, background: 'var(--accent)' }} />
        <svg width="70" height="20" aria-hidden><path d="M2 4 Q35 22 68 4" stroke="var(--accent-line)" strokeWidth="2" fill="none" /></svg>
        <span style={{ fontWeight: 700, fontSize: 22 }}>Title<span className="stop">.</span></span>
        <span className="small mono muted">btn {t.btn} · ink {t.ink}</span>
      </div>
    </div>
  );
}

export function AccentLab() {
  const s = useSession();
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { e.preventDefault(); setOpen((o) => !o); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  if (!accentLabAllowed(s?.roles)) return null;
  return (
    <div style={{ position: 'fixed', left: 108, bottom: 20, zIndex: 65 }}>
      {open && <div className="menu" style={{ position: 'absolute', bottom: 52, left: 0, top: 'auto', right: 'auto', width: 520, padding: 16 }} role="dialog" aria-label="Accent colour (testing)"><div className="l2" style={{ marginBottom: 8 }}>Accent colour (testing)</div><AccentControl /></div>}
      <button className="iconbtn" style={{ width: 40, height: 40, background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: '50%' }} aria-label="Accent colour (testing), Ctrl Shift A" aria-expanded={open} onClick={() => setOpen(!open)}><Palette size={18} color="var(--accent)" /></button>
    </div>
  );
}
