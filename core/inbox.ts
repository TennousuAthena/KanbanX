import { callDue, callName, downOf } from './calls.ts';
import { app, board, inBoard, LANE_VER } from './context.ts';
import { addedText } from './describe.ts';
import { graphOf } from './graph.ts';
import { FIELD_ZH } from './labels.ts';
import { agentOf, idxOf } from './lookup.ts';
import { asksBack, unreadBack } from './tells.ts';
import { inDay } from './time.ts';
import type { State } from './types.ts';
import { last } from './util.ts';

/* =========================================================
   第 3 部分：左栏、顶部、右侧抽屉、时间轴、提示
   ========================================================= */
const INBOX_CACHE = new WeakMap();

export function inboxItems(s: State) {
  const rev = s._rev || 0,
    min = Math.floor(Date.now() / 10000),
    ix = idxOf(s);
  const hit = INBOX_CACHE.get(s);
  if (hit && hit.b === board && hit.rev === rev && hit.min === min && hit.rv === app.readVer && hit.lv === LANE_VER)
    return hit.out;
  const out = [];
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.kind === 'question' && c.status === 'open')
      out.push(
        c.need
          ? { id, pr: 0, k: 'need', ic: 'need', label: '待提供', t: c.title, at: c.at, who: [agentOf(c) || c.by] }
          : { id, pr: 0, k: 'question', ic: 'question', label: '待决策', t: c.title, at: c.at, who: c.stuck || [c.by] },
      );
    if (c.kind === 'activity' && c.status === 'failed')
      out.push({
        id,
        pr: 0.5,
        k: 'failed',
        ic: 'failed',
        label: '出错',
        t: c.title,
        at: c.upd,
        who: [agentOf(c)],
        q: [['retry', '1', '重试', 'again']],
      });
    if (c.kind === 'activity' && c.status === 'running' && c.quietAt && !(s.meta[agentOf(c)] || {}).paused)
      out.push({
        id,
        pr: 0.6,
        k: 'stuck',
        ic: 'eta',
        label: '无进展',
        t: c.title,
        at: c.quietAt,
        who: [agentOf(c)],
        q: [['nudge', '1', '催办', 'play']],
      });
    if (c.impact)
      out.push({
        id,
        pr: 1,
        k: 'impact',
        ic: 'warn',
        label: `影响 ${c.impact.ids.length} 张`,
        t: c.title,
        at: c.impact.at,
        n: c.impact.ids.length,
        q: [
          ['impact', 'redo', '重做', 'again'],
          ['impact', 'skip', '忽略', 'x'],
        ],
      });
    if (c.suggest)
      out.push({
        id,
        pr: 2,
        k: 'suggest',
        ic: 'suggest',
        label: '建议',
        t: `${FIELD_ZH[c.suggest.field]} + ${addedText(c[c.suggest.field], c.suggest.value)}`,
        at: c.suggest.at,
        who: [c.suggest.by],
        q: [
          ['sg', '1', '采纳', 'check'],
          ['sg', '0', '忽略', 'x'],
        ],
      });
    if (c.kind === 'assumption' && c.status === 'open')
      out.push({
        id,
        pr: 3,
        k: 'assumption',
        ic: 'assumption',
        label: '假设',
        t: c.title,
        at: c.at,
        who: [c.by],
        q: [
          ['assume', '1', '确认', 'check'],
          ['assume', '0', '否决', 'x'],
        ],
      });
    if (
      c.kind === 'assumption' &&
      c.status === 'rejected' &&
      !(ix.openThreadsByCard.get(id) || []).some((t) => last(t.msgs).by === 'user')
    )
      out.push({ id, pr: 3, k: 'assumption', ic: 'ask', label: '待说明调整方式', t: c.title, at: c.upd, who: [c.by] });
    if (
      c.kind === 'result' &&
      c.review === 'pending' &&
      !c.stale &&
      !(ix.openThreadsByCard.get(id) || []).some((t) => board.agentIds.includes(t.to) && last(t.msgs).by === 'user')
    )
      out.push({
        id,
        pr: 5,
        k: 'result',
        ic: 'result',
        label: '新结果',
        t: c.title,
        at: c.upd,
        who: [c.by],
        q: [
          ['review', 'ok', '认可', 'check'],
          ['review', 'ask', '追问', 'ask'],
        ],
      });
  }
  for (const t of unreadBack(s))
    if (asksBack(t)) {
      const m = last(t.msgs);
      out.push({
        id: t.card,
        lane: t.lane,
        tid: t.id,
        pr: 4,
        k: 'reply',
        ic: 'ask',
        label: '待回复',
        t: m.text,
        at: m.at,
        who: [m.by],
      });
    }
  for (const x of ix.callsAll) {
    const t = callDue(s, x);
    if (t)
      out.push({
        id: x.card,
        cid: x.id,
        pr: -1,
        k: 'call',
        ic: x.whole ? 'park' : x.mine ? 'owe' : 'later',
        label: x.mine ? '我的提醒' : '已到期',
        t: callName(s, x),
        at: t,
        who: [],
        q: [['called', 'done', '已完成', 'check']],
      });
  }
  const g = graphOf(s);
  for (const it of out) {
    const x = it.id && g.by[it.id];
    it.hold = x ? x.out.length : 0;
  }
  out.sort((a, b) => a.pr - b.pr || b.hold - a.hold || a.at - b.at);
  INBOX_CACHE.set(s, { b: board, rev, min, rv: app.readVer, lv: LANE_VER, out });
  return out;
}

export const resultsToday = (s) => inDay('d0', s).res;

export const pending = (b) => inBoard(b, () => (downOf(board.state) ? 0 : inboxItems(board.state).length)); // 放下的看板，它的事先不算
