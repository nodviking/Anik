// Live mini render of a board for list thumbnails.
import { BoardScene, bounds } from './BoardCanvas';
import type { V5BoardState } from '../lib/v5';

export function BoardThumb({ st }: { st: V5BoardState }) {
  const bb = bounds(st);
  return (
    <svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden style={{ pointerEvents: 'none' }}>
      <BoardScene st={st} />
    </svg>
  );
}
