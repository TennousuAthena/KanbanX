import LaneHead from './LaneHead.svelte';
import Inline from '../ui/Inline.svelte';
import { agentState } from '../../core/agents.ts';
import { board, live } from '../../core/context.ts';
import { ST } from '../../core/labels.ts';
import { nh } from '../../core/layout.ts';
import { isUnread, laneThreads, msgCount, openOnly } from '../../core/threads.ts';
import { MOOD_OF } from '../mates/face.ts';
import { LANE_WHY } from '../ui/notes.ts';
import { drop, show, together } from '../ui/show.svelte.ts';
import { avatar, ic, tag } from '../ui/views.ts';

/* 工作线的标题：头像、名字、现在在做什么，指着时露出留言、暂停、收起 */
export type LaneView = ReturnType<typeof laneView>;
function laneView(k: string) {
  const L = board.laneDef[k],
    m = board.view.meta[k],
    job = (L.agent && board.actors[k].job) || '',
    st = L.agent ? agentState(board.view, L.agent) : null,
    open = openOnly(laneThreads(board.view, k));
  let now = null;
  if (st) {
    const [, t, ic] = ST[st.state],
      more = st.state === 'run' && st.more > 0 ? ` · 另有 ${st.more}` : '';
    now = {
      st: st.state as string,
      title: t as string,
      ic: st.state === 'run' ? '' : (ic as string),
      t: ['run', 'wait', 'blocked'].includes(st.state) ? (st.text || '') + more : '',
    };
  }
  return {
    k,
    who: st ? avatar(k, false, '', MOOD_OF[st.state]) : null,
    ic: k === 'anchor' ? 'goal' : 'decision',
    t: m.title as string,
    why: st ? '' : (LANE_WHY[k] as string),
    now,
    job,
    on: live(),
    n: msgCount(open),
    fresh: open.some(isUnread),
    paused: !!m.paused,
    fold: k !== 'anchor' && board.view.lanes[k].length > 0,
    shut: !!board.shut[k],
  };
}

export function renderFrames() {
  const host = board.dom.frames,
    noGoal = !Object.values(board.view.cards).some((c) => c.kind === 'goal');
  for (const k in board.frameEls)
    if (k !== '+' && !board.allLanes.includes(k)) {
      drop(board.frameEls[k].el);
      drop(board.frameEls[k].tile);
      delete board.frameEls[k];
      delete board.frameVis[k];
      delete board.tileVis[k];
    }
  together(() => {
    for (const k of board.allLanes) {
      let f = board.frameEls[k];
      if (!f) {
        const el = document.createElement('div');
        el.className = 'frame';
        el.dataset.fr = k;
        el.innerHTML = '<div class="frame-hd"></div>';
        const tile = document.createElement('button');
        tile.className = 'tile';
        tile.dataset.lact = 'add';
        tile.dataset.lane = k;
        host.append(el, tile);
        f = board.frameEls[k] = { el, hd: el.firstChild, tile };
      }
      if (!f.renaming) show(f.hd, LaneHead, laneView(k));
      const add =
        k === 'anchor' && noGoal
          ? ['goal', '目标']
          : [board.laneDef[k].kind === 'plan' ? 'task' : board.laneDef[k].kind, board.laneDef[k].add];
      show(f.tile, Inline, [ic('plus'), ic(add[0]), tag('b', add[1], 'kl')]);
      if (f.tile._t !== add[1]) {
        f.tile._t = add[1];
        f.tile.title = '添加' + add[1];
      }
      f.el.classList.toggle('off', !!board.view.meta[k].paused);
      const bar = !!(board.fl.flow[k][0] && board.fl.flow[k][0].k === 'bar');
      if (f.bar !== bar) {
        f.bar = bar;
        f.el.classList.toggle('bar', bar);
        f.tile.hidden = bar;
      }
    }
    if (!board.frameEls['+']) {
      const tile = document.createElement('button');
      tile.className = 'tile plus';
      tile.dataset.lact = 'agent';
      show(tile, Inline, [ic('plus'), ic('agent'), tag('b', 'Agent', 'kl')]);
      tile.title = '添加 Agent';
      tile.dataset.why = '为此看板添加一个 agent';
      host.append(tile);
      board.frameEls['+'] = { tile };
    }
  });
  // 打开的一叠：后面垫一块底，看得出哪些是一起的
  const on = new Set();
  for (const b of board.fl.bands) {
    const a = b.ids.map((id) => board.pos[id]).filter(Boolean);
    if (!a.length || !board.pos[b.from]) continue;
    on.add(b.key);
    let el = board.bel[b.key];
    if (!el) {
      el = board.bel[b.key] = document.createElement('i');
      el.className = 'band' + (b.day ? ' day' : '');
      host.prepend(el);
    }
    const col = b.lane === 'anchor',
      x0 = board.pos[b.from].x,
      y0 = board.pos[b.from].y,
      x1 = Math.max(...a.map((p) => p.x + p.w)),
      y1 = Math.max(...b.ids.filter((id) => board.pos[id]).map((id) => board.pos[id].y + nh(id))),
      q = b.day ? 5 : 10,
      t = `left:${x0 - q}px;top:${y0 - q}px;width:${x1 - x0 + q * 2}px;height:${y1 - y0 + q * 2}px`;
    if (el._t !== t) {
      el.style.cssText = t;
      el._t = t;
    }
    el.classList.toggle('col', col);
  }
  for (const k in board.bel)
    if (!on.has(k)) {
      board.bel[k].remove();
      delete board.bel[k];
    }
}
