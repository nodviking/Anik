/** Resolved token values for places that cannot take CSS variables (MapLibre paint, canvas). Values come from tokens.css. */
export function cssVar(name: string): string {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
