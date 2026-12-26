import { app, board } from './context.ts';
import { emit } from './log.ts';
import { idxOf } from './lookup.ts';
import { DAY, MIN } from './time.ts';
import { did } from './undo.ts';

/* =========================================================
   替你记着。
   人会切来切去，会忘，放久了就管不住；看板不会。所以这里替你记四样东西：
   你停在哪、上次看到什么样、这块打算管多细、到时候要叫你的事。
   项目里的事都在事件里；“你看到哪了”是你这边的，跟着看板存，不进事件
   ========================================================= */

/* ---------- 管多细：每块看板一档，真的影响 agent 怎么做 ---------- */
export const STANCE = {
  close: [
    '重点关注',
    'seen',
    '每日查看',
    ['调整方案、增加费用前先行确认', '待查看的结果达到 3 项时暂停推进', '每日提示一次更新'],
  ],
  reg: ['常规关注', 'today', '每周复核', ['存在疑问时确认', '其他事项告知后继续执行', '每周提示一次更新']],
  free: [
    '自主推进',
    'free',
    '必要时通知',
    ['不影响其他任务的事项按推荐方案执行，并记录待复核', '方案调整、额外发现仅作记录', '每月提示一次更新'],
  ],
};

export const STANCE_POL = { close: { way: 'ask', cost: 'ask' }, reg: {}, free: { way: 'mute', found: 'mute' } };

export const LOOK = { close: 18 * 60 * MIN, reg: 7 * DAY, free: 30 * DAY };

export function setStance(v) {
  const was = (board.state.stance && board.state.stance.v) || null;
  if ((was || 'reg') === v) return;
  const go = (x) => emit({ type: 'stance', by: 'user', v: x });
  go(v);
  did(
    '调整为' + STANCE[v][0],
    () => go(was),
    () => go(v),
  );
  app.wallDirty = true;
}

/* 盯着的看板：没看过的结果攒满 3 个，就先别往下做，不然你越落越远 */
const unread = (s) => idxOf(s).unread;

export const overLimit = (s) => idxOf(s).over;
