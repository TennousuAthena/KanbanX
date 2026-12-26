import { board } from './context.ts';
import { agentOf } from './lookup.ts';
import { mdPlain } from './md.ts';
import { shortT } from './util.ts';

export const what = (c) => c.short || shortT(c.title, 14);

/* 你改了一张卡，哪些 agent 要知道 */
export function readersOf(c, s = board.view) {
  if (c.kind === 'goal' || c.kind === 'constraint' || (c.lane === 'anchor' && !c.free)) return board.agentIds;
  const a = agentOf(c);
  if (a) return [a];
  const rel = new Set();
  for (const x of Object.values(s.edges)) {
    const o = x.from === c.id ? x.to : x.to === c.id ? x.from : null;
    const b = o && s.cards[o] && agentOf(s.cards[o]);
    if (b) rel.add(b);
  }
  return rel.size ? board.agentIds.filter((x) => rel.has(x)) : board.agentIds;
}

/* 有些字取决于别的卡：排第几个、agent 是不是停着 */
export const agentOff = (c) =>
  c.kind === 'activity' && c.status === 'running' && !!(board.view.meta[agentOf(c)] || {}).paused;

/* =========================================================
   右侧抽屉里“读”的部分：摘要和文件
   摘要是一页 Markdown，agent 开工先读它；人看的是同一份，只是排好了版，提到的卡片能点过去
   ========================================================= */
export const mdLink = (c, t?) =>
  `[${String(t || c.title || mdPlain(c.text) || '未命名')
    .replace(/[[\]\n]/g, ' ')
    .trim()}](#${c.id})`;

export const oneLine = (t, n = 160) => shortT(mdPlain(t), n);

export const st = (a, k = 0) => a.map((t, i) => ({ k: 's' + i, t, s: i < k ? 'done' : i === k && k ? 'run' : 'todo' }));

export const DEF = () => st(['理解', '执行', '自查']);
