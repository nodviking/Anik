// B7 Preferences: saved at once, a small "Saved" next to the setting.
import { useState } from 'react';
import { me } from '../lib/api';
import { Button, Confirm, Field, PageHead, Saved } from '../components/ui';
import { useSession, bumpSession, applyPrefs } from '../shells/session';
import { AccentControl, accentLabAllowed } from '../shell/AccentLab';
import { defaultPrefs } from '../server/store';
import type { Preferences } from '../server/types';

export default function PreferencesPage() {
  const s = useSession()!;
  const p = s.officer.prefs;
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const save = async (k: string, patch: Partial<Preferences>) => { const np = await me.savePrefs(patch); applyPrefs(np); bumpSession(); setSavedKey(k); setTimeout(() => setSavedKey(null), 2000); };
  const Opt = ({ k, label, value, opts, onSel }: { k: string; label: string; value: string | number; opts: [string | number, string][]; onSel: (v: string) => void }) => (
    <Field label={<>{label}<Saved show={savedKey === k} /></>} id={k}><select id={k} className="input" value={String(value)} onChange={(e) => onSel(e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
  );
  return (
    <>
      <PageHead title="Preferences" sub="Adjust the workspace to your eyes and habits. Changes apply at once." actions={<Button onClick={() => setReset(true)}>Reset to defaults</Button>} />
      <div className="grid">
        <section className="span-6 panel">
          <h2 style={{ marginBottom: 12 }}><span className="secno">01</span>Reading comfort</h2>
          <Opt k="textSize" label="Text size" value={p.textSize} opts={[[16, '16 px, default'], [18, '18 px, larger'], [20, '20 px, largest']]} onSel={(v) => save('textSize', { textSize: +v as 16 | 18 | 20 })} />
          <Opt k="density" label="Row density" value={p.density} opts={[['Comfortable', 'Comfortable, rows 40 px'], ['Compact', 'Compact, more rows on screen']]} onSel={(v) => save('density', { density: v as Preferences['density'] })} />
          <Opt k="motion" label="Motion" value={p.reduceMotion ? 'reduce' : 'full'} opts={[['full', 'Quiet transitions on'], ['reduce', 'Reduce motion: no transitions']]} onSel={(v) => save('motion', { reduceMotion: v === 'reduce' })} />
          <h2 style={{ margin: '16px 0 12px' }}><span className="secno">02</span>Language and formats</h2>
          <Opt k="language" label="Interface language" value={p.language} opts={[['en', 'English'], ['hi', 'हिन्दी (Hindi)']]} onSel={(v) => save('language', { language: v as 'en' | 'hi' })} />
          <p className="small muted">Record data is never translated; only labels change.</p>
          <Opt k="dateFormat" label="Date format" value={p.dateFormat} opts={[['DD-MM-YYYY', 'DD-MM-YYYY (26-11-2026)']]} onSel={() => {}} />
          <Opt k="startPage" label="Start page after sign-in" value={p.startPage} opts={[['/dashboard', 'Dashboard'], ['/cases', 'Case list'], ['/inbox', 'Inbox']]} onSel={(v) => save('startPage', { startPage: v as Preferences['startPage'] })} />
          <label className="check"><input type="checkbox" checked={p.rememberId} onChange={(e) => { save('rememberId', { rememberId: e.target.checked }); try { if (e.target.checked) localStorage.setItem('trinetra.officerId', s.officer.id); else localStorage.removeItem('trinetra.officerId'); } catch { /* storage blocked */ } }} /> Remember my Officer ID on this computer<Saved show={savedKey === 'rememberId'} /></label>
        </section>
        {accentLabAllowed(s.roles) && <section className="span-12 panel" aria-label="Accent colour (testing)"><h2 style={{ marginBottom: 12 }}>Accent colour (testing)</h2><AccentControl /></section>}
        <section className="span-6 panel" aria-label="Preview">
          <h2 style={{ marginBottom: 12 }}>Live preview</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>Number</button></th><th className="num"><button>Count <span className="sorted">(sorted)</span></button></th></tr></thead><tbody><tr><td className="mono">+91 98293 01930</td><td className="num">110</td></tr><tr><td className="mono">+91 63761 19911</td><td className="num">51</td></tr></tbody></table></div>
          <p style={{ marginTop: 12 }}>A and B both contacted +91 98293 01930 at night.</p>
          <div className="row"><Button kind="primary">Verify finding</Button><Button>Pin to board</Button></div>
        </section>
        <section className="span-12 panel" id="notifications">
          <h2 style={{ marginBottom: 12 }}><span className="secno">03</span>Notifications</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>Event</button></th><th><button>How you are told</button></th></tr></thead><tbody>
            {Object.entries(p.notify).map(([ev, how]) => <tr key={ev}><td>{ev}</td><td>{ev === 'Verification requested' ? <span>Inbox (cannot be switched off)</span> : <select className="input" style={{ maxWidth: 260 }} aria-label={ev} value={how} onChange={(e) => save('n-' + ev, { notify: { ...p.notify, [ev]: e.target.value as 'Inbox' } })}><option>Inbox</option><option>Inbox and email digest</option><option>Off</option></select>}<Saved show={savedKey === 'n-' + ev} /></td></tr>)}
          </tbody></table></div>
        </section>
      </div>
      {reset && <Confirm title="Reset all preferences to unit defaults?" body={<p>Text size, density, language, start page and notification choices return to the defaults.</p>} action="Reset preferences" onClose={() => setReset(false)} onConfirm={async () => { await save('reset', defaultPrefs()); }} />}
    </>
  );
}
