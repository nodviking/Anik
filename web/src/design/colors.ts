/** Resolved token values for places that cannot take CSS variables (MapLibre paint, canvas). Values come from tokens.css. */
export function cssVar(name: string): string {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

import { useEffect, useState } from 'react';
/** Re-renders components that resolve colours in script (MapLibre, Cytoscape) when the accent changes. */
export function useAccentVersion() {
  const [v, setV] = useState(0);
  useEffect(() => { const h = () => setV((x) => x + 1); window.addEventListener('trn-accent', h); return () => window.removeEventListener('trn-accent', h); }, []);
  return v;
}
