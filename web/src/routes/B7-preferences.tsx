// B7 Preferences: saved at once, a small "Saved" next to the setting.
import { useEffect, useState } from 'react';
import { me } from '../lib/api';
import { Button, Confirm, Field, PageHead, Saved } from '../components/ui';
import { useSession, bumpSession, applyPrefs } from '../shells/session';
import { legacyOn } from '../routeAccess';
import { AccentControl, accentLabAllowed } from '../shell/AccentLab';
import { defaultPrefs } from '../server/store';
import type { Preferences } from '../server/types';
import { auto } from '../server/automation';
import { AutomationPaused, useAuto } from '../components/automation';
import { unitProvider, unitSetProvider, unitTestProvider, type AiProvider } from '../server/unit';
import { t, useLang } from '../i18n';

/** v4: the daily automation digest at 09:00 IST, kept on the unit server. */
function DigestSwitch() {
  const q = useAuto(['prefs'], () => auto.prefs());
  const [busy, setBusy] = useState(false);
  return (
    <section className="span-12 panel" aria-labelledby="digest-h">
      <h2 id="digest-h" style={{ marginBottom: 4 }}>{t('pg.b7.16')}</h2>
      <p className="small muted" style={{ marginBottom: 10 }}>{t('pg.b7.17')}</p>
      {q.down ? <AutomationPaused compact /> : !q.data ? <p className="small muted">{q.error || 'Checking.'}</p> : (
        <label className="switch"><input type="checkbox" role="switch" checked={q.data.digest} disabled={busy} onChange={async (e) => { setBusy(true); await auto.setPrefs({ digest: e.target.checked }); await q.refetch(); setBusy(false); }} />{t('pg.b7.18')}</label>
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
      <h2 id="ai-model-h" style={{ marginBottom: 4 }}><span className="secno">01</span>{t('pg.b7.19')}</h2>
      <p className="small muted" style={{ marginBottom: 12 }}>{t('pg.b7.20')}</p>
      {down ? <p className="small">{down} Start the unit server to choose a model; meanwhile Ask uses the built-in rule router.</p> : !p ? <p className="small muted">{t('pg.b7.21')}</p> : (
        <>
          <div className="ai-choice" role="group" aria-label={t('pg.b7.1')}>
            <button type="button" className={`ai-opt${!groq ? ' on' : ''}`} aria-pressed={!groq} disabled={busy} onClick={() => { setAskKey(false); if (groq) void apply('ollama'); }}><strong>{t('pg.b7.22')}</strong><span className="small muted">{t('pg.b7.23')}</span></button>
            <label className="switch" title={t('pg.b7.2')}>
              <input type="checkbox" role="switch" aria-label={t('pg.b7.3')} checked={groq || askKey} disabled={busy}
                onChange={(e) => { if (!e.target.checked) { if (askKey && !groq) setAskKey(false); else void apply('ollama'); } else if (p.key_set) void apply('groq'); else setAskKey(true); }} />
            </label>
            <button type="button" className={`ai-opt${groq ? ' on' : ''}`} aria-pressed={groq} disabled={busy} onClick={() => { if (groq) return; if (p.key_set) void apply('groq'); else setAskKey(true); }}><strong>{t('pg.b7.24')}</strong><span className="small muted"><span data-data>{p.groq_model}</span>. {t('b7.groqNote')}</span></button>
          </div>
          {(askKey || groq) && (
            <div className="row" style={{ marginTop: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field id="groq-key" label={p.key_set ? t('b7.keyStored', { hint: p.key_hint }) : t('b7.key')} help={t('pg.b7.4')}>
                <input id="groq-key" className="input mono" type="password" autoComplete="off" placeholder={p.key_set ? 'Paste a new key to replace it' : 'gsk_…'} value={key} onChange={(e) => setKey(e.target.value)} style={{ minWidth: 320 }} />
              </Field>
              {(!groq || key) && <Button kind="primary" disabled={busy || (!key && !p.key_set)} onClick={() => apply('groq', key)}>{groq ? 'Replace key' : 'Save key and switch'}</Button>}
              {groq && <Button disabled={busy} onClick={test}>{t('pg.b7.25')}</Button>}
              {askKey && !groq && <Button kind="text" onClick={() => { setAskKey(false); setKey(''); }}>{t('pg.b7.26')}</Button>}
            </div>
          )}
          {msg && <p className={`small ${msg.ok ? 'ok-ink' : 'danger-ink'}`} role="status" style={{ marginTop: 8 }}>{msg.text}</p>}
        </>
      )}
    </section>
  );
}

export default function PreferencesPage() {
  useLang();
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
      <PageHead title={t('pg.b7.5')} sub={t('pg.b7.6')} actions={<Button onClick={() => setReset(true)}>{t('pg.b7.27')}</Button>} />
      <div className="grid">
        <AiModelSection />
        <section className="span-6 panel">
          <h2 style={{ marginBottom: 12 }}><span className="secno">02</span>{t('pg.b7.28')}</h2>
          <Opt k="textSize" label={t('pg.b7.7')} value={p.textSize} opts={[[16, '16 px, default'], [18, '18 px, larger'], [20, '20 px, largest']]} onSel={(v) => save('textSize', { textSize: +v as 16 | 18 | 20 })} />
          <Opt k="density" label={t('pg.b7.8')} value={p.density} opts={[['Comfortable', 'Comfortable, rows 40 px'], ['Compact', 'Compact, more rows on screen']]} onSel={(v) => save('density', { density: v as Preferences['density'] })} />
          <Opt k="motion" label={t('pg.b7.9')} value={p.reduceMotion ? 'reduce' : 'full'} opts={[['full', 'Quiet transitions on'], ['reduce', 'Reduce motion: no transitions']]} onSel={(v) => save('motion', { reduceMotion: v === 'reduce' })} />
          <h2 style={{ margin: '16px 0 12px' }}><span className="secno">03</span>{t('pg.b7.29')}</h2>
          <Opt k="language" label={t('pg.b7.10')} value={p.language} opts={[['en', 'English'], ['hi', 'हिन्दी (Hindi)']]} onSel={(v) => { save('language', { language: v as 'en' | 'hi' }); void auto.setPrefs({ language: v as 'en' | 'hi' }); }} />
          <p className="small muted">{t('b7.never')}</p>
          <Opt k="dateFormat" label={t('pg.b7.11')} value={p.dateFormat} opts={[['DD-MM-YYYY', 'DD-MM-YYYY (26-11-2026)']]} onSel={() => {}} />
          <Opt k="startPage" label={t('pg.b7.12')} value={p.startPage} opts={[['/home', 'Home'], ['/cases', 'Case list'], ['/inbox', 'Inbox']]} onSel={(v) => save('startPage', { startPage: v as Preferences['startPage'] })} />
          <label className="check"><input type="checkbox" checked={p.rememberId} onChange={(e) => { save('rememberId', { rememberId: e.target.checked }); try { if (e.target.checked) localStorage.setItem('anik.officerId', s.officer.id); else localStorage.removeItem('anik.officerId'); } catch { /* storage blocked */ } }} />{t('pg.b7.30')}<Saved show={savedKey === 'rememberId'} /></label>
        </section>
        {accentLabAllowed(s.roles) && legacyOn() && <section className="span-12 panel" aria-label={t('pg.b7.13')}><h2 style={{ marginBottom: 12 }}>{t('pg.b7.13')}</h2><AccentControl /></section>}
        <section className="span-6 panel" aria-label={t('pg.b7.14')}>
          <h2 style={{ marginBottom: 12 }}>{t('pg.b7.31')}</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>{t('pg.b7.32')}</button></th><th className="num"><button>{t('pg.b7.33')}<span className="sorted">{t('pg.b7.34')}</span></button></th></tr></thead><tbody><tr><td className="mono">+91 98293 01930</td><td className="num">110</td></tr><tr><td className="mono">+91 63761 19911</td><td className="num">51</td></tr></tbody></table></div>
          <p style={{ marginTop: 12 }}>{t('pg.b7.35')}</p>
          <div className="row"><Button kind="primary">{t('pg.b7.36')}</Button><Button>{t('pg.b7.37')}</Button></div>
        </section>
        <DigestSwitch />
        <section className="span-12 panel" id="notifications">
          <h2 style={{ marginBottom: 12 }}><span className="secno">04</span>{t('pg.b7.38')}</h2>
          <div className="tablewrap"><table className="t"><thead><tr><th><button>{t('pg.b7.39')}</button></th><th><button>{t('pg.b7.40')}</button></th></tr></thead><tbody>
            {Object.entries(p.notify).map(([ev, how]) => <tr key={ev}><td>{ev}</td><td>{ev === 'Verification requested' ? <span>{t('pg.b7.41')}</span> : <select className="input" style={{ maxWidth: 260 }} aria-label={ev} value={how} onChange={(e) => save('n-' + ev, { notify: { ...p.notify, [ev]: e.target.value as 'Inbox' } })}><option value="Inbox">{t('pg.b7.42')}</option><option value="Inbox and email digest">{t('pg.b7.43')}</option><option value="Off">{t('b7.off')}</option></select>}<Saved show={savedKey === 'n-' + ev} /></td></tr>)}
          </tbody></table></div>
        </section>
      </div>
      {reset && <Confirm title={t('pg.b7.15')} body={<p>{t('pg.b7.44')}</p>} action="Reset preferences" onClose={() => setReset(false)} onConfirm={async () => { await save('reset', defaultPrefs()); }} />}
    </>
  );
}
