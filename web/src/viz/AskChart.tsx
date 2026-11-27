// The chart in an Ask answer, with its actions: Show as table (in the frame), Pin to board, Copy as image, Add to
// report. Built from the tool output only (src/viz/fromTool.ts).
import { useRef } from 'react';
import { HandsetRibbon, FileBars, PresencePlot, RankedBars, RouteChart } from './charts';
import { chartCites, type ChartSpec } from './fromTool';
import { PinButton } from '../components/evidence';
import { Button, useToast } from '../components/ui';
import { reports } from '../lib/api';

async function copyImage(fig: HTMLElement | null) {
  const svg = fig?.querySelector('svg');
  if (!svg) return false;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const css = getComputedStyle(document.documentElement);
  // resolve token colours so the copied image looks like the page
  const xml = new XMLSerializer().serializeToString(clone).replace(/var\((--[\w-]+)\)/g, (_, v) => css.getPropertyValue(v).trim() || 'black');
  const img = new Image();
  const w = svg.viewBox.baseVal.width || svg.clientWidth, h = svg.viewBox.baseVal.height || svg.clientHeight;
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2;
  const g = cv.getContext('2d')!; g.fillStyle = css.getPropertyValue('--surface').trim() || 'white'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0, w, h);
  const blob: Blob = await new Promise((res) => cv.toBlob((b) => res(b!), 'image/png'));
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

export function AskChart({ c, caseId, canAct }: { c: ChartSpec; caseId: string; canAct: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const cites = chartCites(c).slice(0, 300);
  const actions = (
    <span className="row" style={{ gap: 6 }}>
      {canAct && <PinButton small caseId={caseId} card={{ kind: 'pattern', title: c.title, lines: ['Chart from an Ask answer', `${cites.length} source rows`], citations: cites }} />}
      <Button small kind="text" onClick={async () => { try { toast((await copyImage(ref.current)) ? 'Chart copied as an image.' : 'Nothing to copy.'); } catch { toast('The browser did not allow copying the image.'); } }}>Copy as image</Button>
      {canAct && <Button small kind="text" onClick={async () => { try { const r = await reports.addFromAnswer(caseId, `${c.title}. Shown from ${cites.length} source rows; see the evidence of the Ask answer.`); toast(`Added to report ${r.id} as proposed text.`); } catch (e) { toast((e as Error).message); } }}>Add to report</Button>}
    </span>
  );
  return (
    <div ref={ref} className="askchart">
      {c.kind === 'rank-multiples' && <div className="vz-multi"><div className="vz-multi-head"><span className="vz-title">{c.title}</span>{actions}</div><div className="vz-multi-grid">{c.groups.map((g) => <RankedBars key={g.key} rows={g.rows} title={g.key} />)}</div></div>}
      {c.kind === 'rank' && <RankedBars rows={c.rows} title={c.title} />}
      {c.kind === 'route' && <RouteChart d={c.data} title={c.title} highlight={c.highlight} handover={c.handover} />}
      {c.kind === 'ribbon' && <HandsetRibbon lanes={c.lanes} from={c.from} to={c.to} title={c.title} />}
      {c.kind === 'presence' && <PresencePlot sites={c.sites} dots={c.dots} from={c.from} to={c.to} handover={c.handover} title={c.title} />}
      {c.kind === 'filebars' && <FileBars bars={c.bars} title={c.title} />}
      {c.kind !== 'rank-multiples' && <div className="askchart-actions">{actions}</div>}
    </div>
  );
}
