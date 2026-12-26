import { agentOff } from './cards.ts';
import { app, board, nowView } from './context.ts';
import { idxOf } from './lookup.ts';
import { fmtDur } from './time.ts';

/* 照现在的速度还要多久 */
export const etaOf = (c) => {
  if (app.live) return 0;
  const p = c.progress || 0;
  return c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt && c.started && p > 0.08
    ? ((nowView() - c.started) / p) * (1 - p)
    : 0;
};

export const etaTip = (c) =>
  etaOf(c) ? `已用 ${fmtDur(nowView() - (c.started || c.at))}，按当前速度预计还需 ${fmtDur(etaOf(c))}` : '已用时间';

/* 排在这个 agent 的第几个 */
export function queueNo(c) {
  return idxOf(board.view).qNo.get(c.id) || 0;
}
