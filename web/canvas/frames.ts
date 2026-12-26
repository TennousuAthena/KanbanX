import { agentState } from '../../core/agents.ts';
import { board, live, nameOf } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { ST } from '../../core/labels.ts';
import { nh } from '../../core/layout.ts';
import { isUnread, laneThreads, msgCount, openOnly } from '../../core/threads.ts';
import { esc } from '../../core/util.ts';
import { MOOD_OF, av } from '../mates/face.ts';
import { LANE_WHY, word } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';

function headHTML(k) {
  const L = board.laneDef[k],
    m = board.view.meta[k],
    on = live(),
    ts = openOnly(laneThreads(board.view, k)),
    n = msgCount(ts);
  let sub = '';
  if (L.agent) {
    const st = agentState(board.view, L.agent),
      [, t, ic] = ST[st.state],
      tx =
        { run: st.text + (st.more > 0 ? ` · 另有 ${st.more}` : ''), wait: st.text, blocked: st.text }[st.state] || '';
    sub = `<span class="frame-s fs-${st.state}" title="${t}">${st.state === 'run' ? '' : icon(ic)}${esc(tx)}</span>${tx || !board.actors[k].job ? '' : `<span class="frame-n kl">${esc(board.actors[k].job)}</span>`}`;
  }
  const stNow = L.agent ? agentState(board.view, L.agent) : null;
  return (
    (L.agent
      ? `<button class="av-b" data-pick="a:${k}" title="${esc(nameOf(k))}" data-why="${esc((board.actors[k].job ? '负责' + board.actors[k].job + '。' : '') + '点击更换形象')}">${av(k, false, '', MOOD_OF[stNow.state]).replace(/ title="[^"]*"/, '')}</button>`
      : `<span class="fi">${icon(k === 'anchor' ? 'goal' : 'decision')}</span>`) +
    `<span class="frame-t" data-lt="${k}" title="双击重命名">${esc(m.title)}</span>${L.agent ? '' : `<span class="frame-n kl">${LANE_WHY[k]}</span>`}${sub}` +
    (on
      ? `<span class="frame-tools"><button class="ft${ts.some(isUnread) ? ' new' : ''}" data-lact="comment" data-lane="${k}" title="${L.agent ? '留言' : '评论'}">${icon('comment')}${n || ''}</button>` +
        (L.agent
          ? `<button class="ft${m.paused ? ' on' : ''}" data-lact="pause" data-lane="${k}" title="${m.paused ? '继续' : '暂停'}">${icon(m.paused ? 'play' : 'pause')}</button>`
          : '') +
        (k !== 'anchor' && board.view.lanes[k].length
          ? `<button class="ft fs" data-fold="row:${k}" title="${board.shut[k] ? '展开此工作线' : '收起此工作线'}">${icon(board.shut[k] ? 'down' : 'upc')}</button>`
          : '') +
        '</span>'
      : '')
  );
}

export function renderFrames() {
  const host = board.dom.frames,
    noGoal = !Object.values(board.view.cards).some((c) => c.kind === 'goal');
  for (const k in board.frameEls)
    if (k !== '+' && !board.allLanes.includes(k)) {
      board.frameEls[k].el.remove();
      board.frameEls[k].tile.remove();
      delete board.frameEls[k];
      delete board.frameVis[k];
      delete board.tileVis[k];
    }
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
    const h = headHTML(k);
    if (!f.renaming) setHTML(f.hd, h);
    const add =
      k === 'anchor' && noGoal
        ? ['goal', '目标']
        : [board.laneDef[k].kind === 'plan' ? 'task' : board.laneDef[k].kind, board.laneDef[k].add];
    setHTML(f.tile, icon('plus') + icon(add[0]) + word(add[1]));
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
    tile.innerHTML = icon('plus') + icon('agent') + word('Agent');
    tile.title = '添加 Agent';
    tile.dataset.why = '为此看板添加一个 agent';
    host.append(tile);
    board.frameEls['+'] = { tile };
  }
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
