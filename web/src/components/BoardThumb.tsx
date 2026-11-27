// Live mini render of a board for list thumbnails.
import { BoardScene, bounds } from './BoardCanvas';
import type { BoardState } from '../server/types';
export function BoardThumb({ st }: { st: BoardState }) {
  const bb = bounds(st);
  return <svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden style={{ pointerEvents: 'none' }}><BoardScene st={st} /></svg>;
}
