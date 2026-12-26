import type { State } from './types.ts';
import { readersOf } from './cards.ts';
import { board } from './context.ts';
import { idxOf } from './lookup.ts';
import { last } from './util.ts';

export const threadsOf = (s, id) => (id ? idxOf(s).threadsByCard.get(id) || [] : []);

export const laneThreads = (s: State, k) => Object.values(s.threads).filter((t) => t.lane === k && !t.gone);

export const openOnly = (a) => a.filter((t) => t.status === 'open');

export const isUnread = (t) => last(t.msgs).by !== 'user' && t.msgs.length > (board.read[t.id] || 0);

export const msgCount = (a) => a.reduce((n, t) => n + t.msgs.length, 0);

/* ---------- 评论：可以落在整张卡、卡里某一处、整条工作线 ---------- */
export function toOf(o) {
  if (o.lane) return board.laneDef[o.lane].agent || board.agentIds[0];
  const r = readersOf(board.state.cards[o.card], board.state);
  return r.length === 1 ? r[0] : board.agentIds[0];
}
