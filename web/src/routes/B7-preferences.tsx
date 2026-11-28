// B7 Preferences: saved at once, a small "Saved" next to the setting.
import { useEffect, useState } from 'react';
import { me } from '../lib/api';
import { Button, Confirm, Field, PageHead, Saved } from '../components/ui';
import { useSession, bumpSession, applyPrefs } from '../shells/session';
import { AccentControl, accentLabAllowed } from '../shell/AccentLab';
import { defaultPrefs } from '../server/store';
import type { Preferences } from '../server/types';
import { auto } from '../server/automation';
import { AutomationPaused, useAuto } from '../components/automation';
import { unitProvider, unitSetProvider, unitTestProvider, type AiProvider } from '../server/unit';

/** v4: the daily automation digest at 09:00 IST, kept on the unit server. */
function DigestSwitch() {
  const q = useAuto(['prefs'], () => auto.prefs());
  const [busy, setBusy] = useState(false);
  return (
    <section className="span-12 panel" aria-labelledby="digest-h">
      <h2 id="digest-h" style={{ marginBottom: 4 }}>Daily automation digest</h2>
      <p className="small muted" style={{ marginBottom: 10 }}>At 09:00 a short Inbox item lists files imported, refreshes, watchlist hits and drafted requisitions from the last day.</p>
      {q.down ? <AutomationPaused compact /> : !q.data ? <p className="small muted">{q.error || 'Checking.'}</p> : (
        <label className="switch"><input type="checkbox" role="switch" checked={q.data.digest} disabled={busy} onChange={async (e) => { setBusy(true); await auto.setPrefs({ digest: e.target.checked }); await q.refetch(); setBusy(false); }} />Send me the daily digest</label>
      )}
    </section>
  );
}

/** Ask's model: local Ollama (default) or gpt-oss-120b on Groq. Switching on Groq needs a key the first time. */
function AiModelSection() {
  const [p, setP] = useState<AiProvider | null>(null);
  const [down, setDown] = useState<string | null>(null);
  const [askKey, setAskKey] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { void unitProvider().then((r) => (r.ok ? setP(r.data) : setDown(r.error))); }, []);
  const apply = async (provider: AiProvider['provider'], apiKey?: string) => {
    setBusy(true); setMsg(null);
    const r = await unitSetProvider(provider, apiKey);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setP(r.data); setKey(''); setAskKey(false);
    setMsg({ ok: true, text: provider === 'groq' ? 'Ask now uses Groq.' : 'Ask now uses the local model. Nothing leaves this machine.' });
  };
  const test = async () => { setBusy(true); const r = await unitTestProvider(); setBusy(false); setMsg(r.ok ? { ok: r.data.ok, text: r.data.detail } : { ok: false, text: r.error }); };
  const groq = p?.provider === 'groq';
  return (
    <section className="span-12 panel" aria-labelledby="ai-model-h">
      <h2 id="ai-model-h" style={{ marginBottom: 4 }}><span className="secno">01</span>AI model for Ask</h2>
      <p className="small muted" style={{ marginBottom: 12 }}>The model only picks which analysis to run. Answers are always built from the records on this machine.</p>
      {down ? <p className="small">{down} Start the unit server to choose a model; meanwhile Ask uses the built-in rule router.</p> : !p ? <p className="small muted">Checking the unit server.</p> : (
        <>
          <div className="ai-choice" role="group" aria-label="Model provider">
            <button type="button" className={`ai-opt${!groq ? ' on' : ''}`} aria-pressed={!groq} disabled={busy} onClick={() => { setAskKey(false); if (groq) void apply('ollama'); }}><strong>Ollama, on this machine</strong><span className="small muted">Qwen3 8B. Works offline. Nothing leaves the computer.</span></button>
            <label className="switch" title="Use Groq instead of the local model">
              <input type="checkbox" role="switch" aria-label="Use Groq cloud instead of local Ollama" checked={groq || askKey} disabled={busy}
                onChange={(e) => { if (!e.target.checked) { if (askKey && !groq) setAskKey(false); else void apply('ollama'); } else if (p.key_set) void apply('groq'); else setAskKey(true); }} />
            </label>
            <button type="button" className={`ai-opt${groq ? ' on' : ''}`} aria-pressed={groq} disabled={busy} onClick={() => { if (groq) return; if (p.key_set) void apply('groq'); else setAskKey(true); }}><strong>Groq cloud</strong><span className="small muted">{p.groq_model}. Faster. The question you type is sent to api.groq.com; case records are not.</span></button>
          </div>
          {(askKey || groq) && (
            <div className="row" style={{ marginTop: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field id="groq-key" label={p.key_set ? `Groq API key (stored, ends ${p.key_hint})` : 'Groq API key'} help="Kept on this computer, readable only by your user. Never shown again.">
                <input id="groq-key" className="input mono" type="password" autoComplete="off" placeholder={p.key_set ? 'Paste a new key to replace it' : 'gsk_…'} value={key} onChange={(e) => setKey(e.target.value)} style={{ minWidth: 320 }} />
              </Field>
              {(!groq || key) && <Button kind="primary" disabled={busy || (!key && !p.key_set)} onClick={() => apply('groq', key)}>{groq ? 'Replace key' : 'Save key and switch'}</Button>}
              {groq && <Button disabled={busy} onClick={test}>Test connection</Button>}
              {askKey && !groq && <Button kind="text" onClick={() => { setAskKey(false); setKey(''); }}>Cancel</Button>}
            </div>
          )}
          {msg && <p className={`small ${msg.ok ? 'ok-ink' : 'danger-ink'}`} role="status" style={{ marginTop: 8 }}>{msg.text}</p>}
        </>
      )}
    </section>
  );
}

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
        <AiModelSection />
        <section className="span-6 panel">
          <h2 style={{ marginBottom: 12 }}><span className="secno">02</span>Reading comfort</h2>
          <Opt k="textSize" label="Text size" value={p.textSize} opts={[[16, '16 px, default'], [18, '18 px, larger'], [20, '20 px, largest']]} onSel={(v) => save('textSize', { textSize: +v as 16 | 18 | 20 })} />
          <Opt k="density" label="Row density" value={p.density} opts={[['Comfortable', 'Comfortable, rows 40 px'], ['Compact', 'Compact, more rows on screen']]} onSel={(v) => save('density', { density: v as Preferences['density'] })} />
          <Opt k="motion" label="Motion" value={p.reduceMotion ? 'reduce' : 'full'} opts={[['full', 'Quiet transitions on'], ['reduce', 'Reduce motion: no transitions']]} onSel={(v) => save('motion', { reduceMotion: v === 'reduce' })} />
          <h2 style={{ margin: '16px 0 12px' }}><span className="secno">03</span>Language and formats</h2>
          <Opt k="language" label="Interface language" value={p.language} opts={[['en', 'English'], ['hi', 'हिन्दी (Hindi)']]} onSel={(v) => { save('language', { language: v as 'en' | 'hi' }); void auto.setPrefs({ language: v as 'en' | 'hi' }); }} />
          <p className="small muted">Record data is never translated; only labels change.</p>
          <Opt k="dateFormat" label="Date format" value={p.dateFormat} opts={[['DD-MM-YYYY', 'DD-MM-YYYY (26-11-2026)']]} onSel={() => {}} />
          <Opt k="startPage" label="Start page after sign-in" value={p.startPage} opts={[['/home', 'Home'], ['/cases', 'Case list'], ['/inbox', 'Inbox']]} onSel={(v) => save('startPage', { startPage: v as Preferences['startPage'] })} />
          <label className="check"><input type="checkbox" checked={p.rememberId} onChange={(e) => { save('rememberId', { rememberId: e.target.checked }); try { if (e.target.checked) localStorage.setItem('anik.officerId', s.officer.id); else localStorage.removeItem('anik.officerId'); } catch { /* storage blocked */ } }} /> Remember my Officer ID on this computer<Saved show={savedKey === 'rememberId'} /></label>
        </section>
        {accentLabAllowed(s.roles) && <section className="span-12 panel" aria-label="Accent colour (testing)"><h2 style={{ marginBottom: 12 }}>Accent colour (testing)</h2><AccentControl /></section>}
        <section className="span-6 panel" aria-label="Preview">
          <h2 style={{ marginBottom: 12 }}>Live preview</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>Number</button></th><th className="num"><button>Count <span className="sorted">(sorted)</span></button></th></tr></thead><tbody><tr><td className="mono">+91 98293 01930</td><td className="num">110</td></tr><tr><td className="mono">+91 63761 19911</td><td className="num">51</td></tr></tbody></table></div>
          <p style={{ marginTop: 12 }}>A and B both contacted +91 98293 01930 at night.</p>
          <div className="row"><Button kind="primary">Verify finding</Button><Button>Pin to board</Button></div>
        </section>
        <DigestSwitch />
        <section className="span-12 panel" id="notifications">
          <h2 style={{ marginBottom: 12 }}><span className="secno">04</span>Notifications</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>Event</button></th><th><button>How you are told</button></th></tr></thead><tbody>
            {Object.entries(p.notify).map(([ev, how]) => <tr key={ev}><td>{ev}</td><td>{ev === 'Verification requested' ? <span>Inbox (cannot be switched off)</span> : <select className="input" style={{ maxWidth: 260 }} aria-label={ev} value={how} onChange={(e) => save('n-' + ev, { notify: { ...p.notify, [ev]: e.target.value as 'Inbox' } })}><option>Inbox</option><option>Inbox and email digest</option><option>Off</option></select>}<Saved show={savedKey === 'n-' + ev} /></td></tr>)}
          </tbody></table></div>
        </section>
      </div>
      {reset && <Confirm title="Reset all preferences to unit defaults?" body={<p>Text size, density, language, start page and notification choices return to the defaults.</p>} action="Reset preferences" onClose={() => setReset(false)} onConfirm={async () => { await save('reset', defaultPrefs()); }} />}
    </>
  );
}
