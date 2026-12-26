import type { State } from '../types.ts';
import { board, nameOf } from '../context.ts';
import { isAsk, openTask } from '../graph.ts';
import { agentOf } from '../lookup.ts';
import { gist, grams, lap } from './text.ts';

export const GLOSS = {}; // 某块看板自己的行话：词 → 大白话（示例里写在 12b）

/* 叫到了哪个 agent。名字常是平常词（上架、测试），得像在叫它才算 */
export const called = (q) =>
  board.agentIds.find((a) => {
    const n = nameOf(a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(
      `(^|让|叫|交给|给|换|换成|问|请|派|归|由|向|恢复|暂停)${n}|${n}(在|现在|手上|那边|那里|正在|呢|干|忙|停|继续|接着|怎么样)`,
    ).test(q);
  });

/* 白板答不上来，转给谁：看它管的事和手上的卡，哪个最沾边 */
export function routeTo(q) {
  const s = gist(q),
    a = board.agentIds
      .map((x): [number, string] => [
        lap(
          s,
          `${nameOf(x)} ${board.actors[x].job || ''} ${Object.values(board.state.cards)
            .filter((c) => agentOf(c) === x)
            .map((c) => c.title)
            .join(' ')}`,
        ),
        x,
      ])
      .sort((x, y) => y[0] - x[0]);
  return a[0] && a[0][0] ? a[0][1] : null;
}

export function mentions(s: State, q) {
  const Q = grams(q),
    out = [];
  for (const c of Object.values(s.cards)) {
    let best = 0;
    for (const n of [c.short, c.title]) {
      const G = grams(n);
      if (!G.size) continue;
      let h = 0;
      G.forEach((g) => {
        if (Q.has(g)) h++;
      });
      if (q.includes(n)) best = Math.max(best, 2 + n.length / 100);
      else if (h >= 2 && h / Math.min(G.size, 7) > 0.42) best = Math.max(best, h / Math.min(G.size, 9));
      else if (h && G.size <= 3 && h / G.size > 0.6) best = Math.max(best, 0.5);
    }
    if (best) out.push([best + (openTask(c) || isAsk(c) ? 0.05 : 0), c.id]);
  }
  return out.sort((a, b) => b[0] - a[0]).map((x) => ({ id: x[1], sure: x[0] > 1.9, n: x[0] }));
}

export const DID = {
  goal: '目标：',
  constraint: '约束：',
  decision: '决策：',
  result: '提交结果：',
  note: '便签：',
  assumption: '假设：',
  question: '提问：',
  plan: '安排任务：',
  activity: '执行任务：',
};
