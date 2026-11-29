// Cytoscape contact network with the fcose layout. Labels show for subjects and shared numbers, and for others on hover.
import { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { cssVar, useAccentVersion } from '../design/colors';

let registered = false;
/** Deterministic start positions: subjects on a circle, other numbers spread by a hash of their id. */
function seed(n: GNode, i: number, all: GNode[]) {
  const subs = all.filter((x) => x.kind === 'subject');
  const k = subs.indexOf(n);
  if (k >= 0) { const a = (k / subs.length) * Math.PI * 2; return { x: Math.cos(a) * 300, y: Math.sin(a) * 300 }; }
  let h = 0; for (const ch of n.id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const a = (Math.abs(h) % 360) * (Math.PI / 180), r = 80 + (Math.abs(h >> 8) % 420);
  return { x: Math.cos(a) * r + (i % 7), y: Math.sin(a) * r };
}
export interface GNode { id: string; kind: 'subject' | 'shared' | 'other' | 'hub'; label: string; count: number }
export interface GEdge { from: string; to: string; count: number }

export function NetworkGraph({ nodes, edges, onSelect, height = 560, onReady }: { nodes: GNode[]; edges: GEdge[]; onSelect: (id: string | null) => void; height?: number | string; onReady?: (cy: cytoscape.Core) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const accentV = useAccentVersion();
  useEffect(() => {
    if (!registered) { cytoscape.use(fcose as cytoscape.Ext); registered = true; }
    const ink = cssVar('--ink'), acc = cssVar('--accent'), border = cssVar('--border-strong'), ink3 = cssVar('--ink-3'), surface = cssVar('--surface'), ink2 = cssVar('--ink-2');
    const maxE = Math.max(1, ...edges.map((e) => e.count));
    const cy = cytoscape({
      container: el.current, minZoom: 0.4, maxZoom: 2.5, wheelSensitivity: 0.2,
      elements: [
        ...nodes.map((n, i) => ({ data: { id: n.id, label: n.label, kind: n.kind }, position: seed(n, i, nodes) })),
        ...edges.map((e, i) => ({ data: { id: `e${i}`, source: e.from, target: e.to, count: e.count, w: 1 + (e.count / maxE) * 7 } })),
      ],
      style: [
        { selector: 'node', style: { width: 8, height: 8, 'background-color': ink3, label: '', 'font-family': 'JetBrains Mono', 'font-size': 11, color: ink, 'text-valign': 'bottom', 'text-margin-y': 4 } },
        { selector: 'node[kind = "subject"]', style: { width: 40, height: 40, 'background-color': ink, label: 'data(label)', color: surface, 'font-family': 'Inter', 'font-weight': 700, 'font-size': 16, 'text-valign': 'center', 'text-margin-y': 0 } },
        { selector: 'node[kind = "shared"]', style: { width: 18, height: 18, 'background-color': surface, 'border-width': 3, 'border-color': acc, label: 'data(label)' } },
        { selector: 'node[kind = "hub"]', style: { width: 34, height: 34, 'background-color': cssVar('--lime'), 'border-width': 6, 'border-color': cssVar('--lime-soft'), label: 'data(label)', 'font-weight': 700 } },
        { selector: 'node.hover', style: { label: 'data(label)', 'text-background-color': surface, 'text-background-opacity': 1, 'text-background-padding': '2px', 'z-index': 10 } },
        { selector: 'node:selected', style: { 'border-width': 4, 'border-color': acc } },
        { selector: 'edge', style: { width: 'data(w)', 'line-color': border, 'curve-style': 'haystack', opacity: 0.85 } },
        { selector: 'edge.hl', style: { 'line-color': ink2, opacity: 1 } },
      ],
      layout: { name: 'fcose', quality: 'proof', randomize: false, animate: false, nodeRepulsion: () => 9000, idealEdgeLength: () => 90, nodeSeparation: 60 } as cytoscape.LayoutOptions,
    });
    cy.on('mouseover', 'node', (e) => { e.target.addClass('hover'); e.target.connectedEdges().addClass('hl'); });
    cy.on('mouseout', 'node', (e) => { e.target.removeClass('hover'); e.target.connectedEdges().removeClass('hl'); });
    cy.on('tap', 'node', (e) => onSelect(e.target.id()));
    cy.on('tap', (e) => { if (e.target === cy) onSelect(null); });
    onReady?.(cy);
    return () => cy.destroy();
  }, [nodes, edges, accentV]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} style={{ height, width: '100%', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-card)' }} role="img" aria-label="Contact network. Use the table below for a text view." />;
}
