export function initials(name: string) {
  const parts = name.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr|Ct)\.?\s+/i, '').replace(/[^A-Za-z\s.]/g, '').split(/[\s.]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

const KEY = 'trn.ui.panel.';
/** Section panel collapsed state, per officer. A UI convenience only, no record data. */
export function panelPref(officer: string): boolean { try { return localStorage.getItem(KEY + officer) !== 'closed'; } catch { return true; } }
export function setPanelPref(officer: string, open: boolean) { try { localStorage.setItem(KEY + officer, open ? 'open' : 'closed'); } catch { /* storage blocked */ } }
