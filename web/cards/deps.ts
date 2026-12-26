import { what } from '../../core/cards.ts';
import { board } from '../../core/context.ts';
import { SRC, graphOf, openTask, srcName, stateOf, troubleOf } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { esc } from '../../core/util.ts';

/* ---------- 卡片最下面一行：在等谁、卡着几件。只写现在用得上的，其余收在右上角的数字里 ---------- */
export function waitRow(c) {
  const g = graphOf(board.view),
    w = ((openTask(c) && g.wait[c.id]) || []).filter((x) => x[0] !== '@'),
    bad = g.roots[c.id],
    out = [];
  if (w.length) {
    const far = bad && [...bad].filter((x) => !w.includes(x) && x[0] !== '@').map((x) => g.by[x])[0],
      x = w.find((y) => troubleOf(board.view, board.view.cards[y])) || w[0]; // 先说有问题的那件
    out.push(
      `<button class="wr${bad ? ' bad' : ''}" data-rel="${c.id}" title="${bad ? '受阻' : '等待前置任务'}" data-why="${esc('等待：' + w.map((y) => what(board.view.cards[y]) + '（' + stateOf(board.view, y) + '）').join('、'))}">${icon('wait')}<span><i>等待「${esc(what(board.view.cards[x]))}」${w.length > 1 ? `等 ${w.length} 项` : ''}</i><em>${stateOf(board.view, x)}</em></span></button>`,
    );
    if (far && !troubleOf(board.view, board.view.cards[x]) && !g.ring.has(c.id))
      out.push(
        `<button class="wr src" data-stuck="${far.id}" title="源头" data-why="点击查看完整链路">${icon('卡住')}<span><i>源头：${esc(srcName(board.view, far))}</i><em>${SRC[far.k][1]}</em></span></button>`,
      );
  }
  const me = g.by[c.id],
    n = me ? me.out.length : openTask(c) && !bad ? (g.held[c.id] || []).length : 0; // 自己都动不了的，就不再说后面还有谁
  if (n)
    out.push(
      `<button class="wr ${me ? 'hold' : ''}" ${me ? 'data-stuck' : 'data-rel'}="${c.id}" title="${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}" data-why="${esc(
        (me ? me.out.map((o) => o.id) : g.held[c.id])
          .slice(0, 5)
          .map((x) => what(board.view.cards[x]))
          .join('、'),
      )}">${icon(me ? '卡住' : 'rel')}<span>${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}</span></button>`,
    );
  return out.length ? `<div class="wrs">${out.join('')}</div>` : '';
}

/* 右上角的数字：和几张卡有关系。指着它亮出来，点开能看、能加、能断 */
export const relN = (c) => {
  const g = graphOf(board.view);
  return new Set([...(g.up[c.id] || []), ...(g.down[c.id] || [])].map((x) => x.id)).size;
};
