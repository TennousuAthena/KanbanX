import { app, board } from './context.ts';
import { isAsk } from './graph.ts';
import { project } from './log.ts';
import { looked } from './recap.ts';

/* 你停在的那张，现在怎样了 */
export function markNow(m) {
  const c = m && board.state.cards[m.id];
  if (!c) return null;
  const now = isAsk(c) ? (c.need ? '待提供' : '待决策') : looked(c),
    o = board.log.length > m.k + 1 ? project(m.k).cards[m.id] : c;
  return { c, now, same: !!o && looked(o) === looked(c) };
}
