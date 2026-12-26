import Card from '../cards/Card.svelte';
import { cardView } from '../cards/view.ts';
import Note from '../notes/Note.svelte';
import NoteEdit from '../notes/NoteEdit.svelte';
import { noteEdit, noteView } from '../notes/view.ts';
import { noteTall } from '../notes/edit.ts';
import { seatVideo } from '../notes/play.ts';
import { clear, show, together } from '../ui/show.svelte.ts';
import Fold from './Fold.svelte';
import { foldView } from './folds.ts';
import { agentOff } from '../../core/cards.ts';
import { app, board, later, live } from '../../core/context.ts';
import { itemW } from '../../core/folds.ts';
import { graphOf, openTask } from '../../core/graph.ts';
import { agentOf, idxOf } from '../../core/lookup.ts';
import { cardW } from '../../core/sizes.ts';
import { laneInsert } from '../../core/state.ts';
import { scheduleRender } from './flags.ts';
import { changed } from '../cards/view.ts';
import { $ } from '../dom.ts';
import { editHTML } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { noteZ } from '../notes/free.ts';
import { ui } from '../state.ts';
import { FF } from '../views/away.ts';

export const legendKey = (c) => (c.kind === 'activity' && c.status === 'done' ? 'done' : c.kind);

/* 看全部时只有这些卡写字：目标、正在做的、等你的。做完的和还没开始的只留色块 */
export const nowish = (c) =>
  c.kind === 'goal' ||
  (c.kind === 'activity' && c.status !== 'done') ||
  (['question', 'assumption'].includes(c.kind) && c.status === 'open') ||
  (c.kind === 'result' && c.review === 'pending') ||
  (c.kind === 'plan' && !!c.ext);

/* 新建中的卡还没进事件日志，先叠在画面上 */
export function view() {
  if (!board.fresh) return board.view;
  const s = { ...board.view, cards: { ...board.view.cards, new: board.fresh.card }, lanes: { ...board.view.lanes } };
  if (!board.fresh.card.free) {
    s.lanes[board.fresh.card.lane] = board.view.lanes[board.fresh.card.lane].slice();
    laneInsert(s, board.fresh.card.lane, 'new', board.fresh.pos);
  }
  return s;
}

/* 轻量脏检查签名：O(1) 标量比较，替代每帧每卡调用 around(c) 生成 throwaway HTML */
function cardSig(c, ix, g) {
  const id = c.id,
    w = g.wait[id],
    me = g.by[id],
    b = app.back && !app.back.off && app.back.b === board.id && live() && app.back.by[id];
  const ts = ix.openThreadsByCard.get(id),
    tl = ix.tellsByCard.get(id);
  let h =
    c.v * 1021 +
    (c.kind === 'plan' ? (ix.qNo.get(id) || 0) * 17 : 0) +
    (me ? me.out.length * 29 : 0) +
    (b ? 3 : 0) +
    (ix.callsByCard.has(id) ? 5 : 0) +
    (tl ? tl.length * 41 : 0) +
    (ts ? ts.length * 53 : 0) +
    (c.kind === 'activity' &&
    c.status === 'running' &&
    board.view.meta[agentOf(c)] &&
    board.view.meta[agentOf(c)].paused
      ? 1
      : 0);
  if (w)
    for (let i = 0; i < w.length; i++) {
      const wc = board.view.cards[w[i]];
      h = (h * 31 + (wc ? wc.v : 0) + (g.ring.has(w[i]) ? 7 : 0)) | 0;
    }
  if (c.kind === 'goal') h = (h * 31 + (board.view._rev || 0)) | 0;
  return h | 0;
}

const pseudo = (id) => id[0] === '§' || id[0] === '¤'; // 一叠、把手：和卡片一起摆放，但不是卡

/* 卡片用 transform 定位，所以缩放要加在它后面，不能用单独的 scale 属性，那样连位置也会被缩 */
const grow = (el, k, o) => {
  el.animate([{ opacity: 0 }, { opacity: 1 }], o);
  el.animate([{ transform: `scale(${k})` }, { transform: 'scale(1)' }], { ...o, composite: 'add' });
};

/* 画一张卡，返回内容有没有变 */
function draw(el, c) {
  if (c.kind !== 'note') return show(el, Card, cardView(c));
  const fresh = show(el, Note, noteView(c));
  if (fresh && ui.video) seatVideo(); // 正在播的视频坐回原来那一格
  return fresh;
}
function openForm(el, c) {
  if (c.kind === 'note') return show(el, NoteEdit, noteEdit(c, noteTall()));
  clear(el);
  el.innerHTML = editHTML(c);
}

/* 卡片外层的类名：种类、状态，加上选中、正在改、被筛掉这些临时的样子 */
function classOf(id, c, el, ed) {
  const pop = board.pop && board.pop.can && id !== board.pop.rel;
  return [
    `card k-${c.kind} s-${agentOff(c) ? 'paused' : c.status || 'none'}`,
    board.sel === id && 'sel',
    ((ui.tour && ui.tour.id === id) || (FF && FF.b === board && FF.id === id)) && 'lit',
    changed(id) && 'chg',
    ed && 'editing',
    board.drag && board.drag.moved && board.drag.id === id && 'lifted',
    nowish(c) && 'now',
    c.quietAt && c.status === 'running' && 'quiet',
    board.filter && legendKey(c) !== board.filter && 'dim',
    pop && (board.pop.can.has(id) ? 'pickme' : 'unpick'),
    c.parked && 'parked',
    c.ext && c.status !== 'done' && 'ext',
    c.need && c.status === 'open' && 'need',
    graphOf(board.view).roots[id] && openTask(c) && 'held',
    el._tight && 'tight',
    el._flash && 'flash',
  ]
    .filter(Boolean)
    .join(' ');
}

const create = (key, id) => {
  const el = document.createElement('div');
  el.dataset[key] = id;
  board.dom.cards.appendChild(el);
  return (board.els[id] = el);
};
function gone(id) {
  clear(board.els[id]);
  board.els[id].remove();
  for (const m of [board.els, board.vis, board.heights, board.natural]) delete m[id];
}

/* 一张卡：外层的类名、宽度、层次直接写在元素上，里面交给组件。返回要不要重新量高度 */
function syncCard(id, c, el, seen) {
  let dirty = false;
  if (el._tuck) {
    el._tuck = 0;
    el._cls = '';
  }
  const ed = !!(board.edit && board.edit.id === id),
    cls = classOf(id, c, el, ed);
  if (el._cls !== cls) {
    el.className = el._cls = cls;
    el._tilt = c.kind === 'note';
  }
  if (ed) {
    if (!el._ed) {
      openForm(el, c);
      el._ed = true;
      el._v = -1;
      dirty = true;
    }
  } else {
    const sig = el._ed ? -1 : cardSig(c, seen.ix, seen.g);
    if (el._ed || el._v !== sig || el._bk !== seen.key) {
      const f = document.activeElement;
      if (el._ed || !(el.contains(f) && f.tagName === 'INPUT')) {
        // 正在卡片里打字，先不动它
        if (draw(el, c)) dirty = true;
        el._ed = false;
        el._v = sig;
        el._bk = seen.key;
      }
    }
  }
  const busy = c.kind === 'activity' && c.status === 'running' && !ed,
    run = busy ? (c.steps || []).length + '/' + (c.focus || 0) : null;
  if (el._run !== run) {
    el._run = run;
    if (el._hold) el.style.removeProperty('--mh');
    el._hold = run === null ? undefined : 0;
    dirty = true;
  }
  const pg = c.kind === 'activity' && c.status !== 'done' ? Math.round((c.progress || 0) * 100) : 0;
  if (el._pg !== pg) {
    el.style.setProperty('--pg', pg + '%');
    el._pg = pg;
  }
  const z = noteZ(c);
  if ((el._z || '') !== z) el.style.zIndex = el._z = z;
  return resize(el, cardW(c)) || dirty;
}
function resize(el, w) {
  if (el._w === w) return false;
  el.style.width = w + 'px';
  el._w = w;
  return true;
}

/* 一叠收起来的卡，或者收起它们的把手 */
function syncFold(id, it, R, was, anim) {
  let el = board.els[id],
    dirty = !el;
  if (!el) {
    el = create('fid', id);
    el.className = 'fd fd-' + it.k + (it.lane === 'anchor' ? ' col' : '');
    const from = was && was.by[it.ids[0]],
      p = board.vis[(it.k === 'grip' ? '§' : '¤') + it.key] || (from && board.vis[from]);
    if (p) board.vis[id] = { x: p.x, y: p.y };
    if (anim) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
  }
  el.classList.toggle(
    'dim',
    !!board.filter && !it.ids.some((x) => R.cards[x] && legendKey(R.cards[x]) === board.filter),
  );
  if (show(el, Fold, foldView(it))) {
    const n = it.ids.length;
    if (anim && el._n && n > el._n)
      el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }], {
        duration: 320,
        composite: 'add',
      });
    el._n = n;
    dirty = true;
  }
  return resize(el, itemW(R, it)) || dirty;
}

export function syncCards(R, was) {
  const F = board.fl,
    anim = ui.ready && !CALM && !app.inBack && app.mode === 'board',
    dirty = new Set<string>(),
    seen = {
      ix: idxOf(board.view),
      g: graphOf(board.view),
      key: `${board.histAt}|${ui.notes ? 1 : 0}|${board._foldVer || 0}|${board._actorSig || ''}`,
    };
  let nth = 0;
  together(() => {
    for (const id in R.cards) {
      if (F.by[id]) continue;
      const fresh = !board.els[id],
        el = board.els[id] || create('id', id);
      if (syncCard(id, R.cards[id], el, seen)) dirty.add(id);
      if (!fresh) continue;
      const from = was && was.by[id] && board.vis[was.by[id]];
      if (from) board.vis[id] = { x: from.x, y: from.y }; // 从那一叠里出来的
      if (from && anim)
        grow(el, 0.8, {
          duration: 300,
          delay: Math.min(nth++, 14) * 16,
          easing: 'cubic-bezier(.2,.9,.3,1)',
          fill: 'backwards',
        });
      else if (!from && ui.ready && (live() || ui.playing))
        grow(el, 0.9, { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
    }
    for (const id in F.items) if (syncFold(id, F.items[id], R, was, anim)) dirty.add(id);
  });
  for (const id in board.els) {
    const el = board.els[id];
    if (pseudo(id) ? !F.items[id] : !R.cards[id] || (F.by[id] && !anim)) {
      gone(id);
      continue;
    }
    if (pseudo(id) || !F.by[id] || el._tuck) continue;
    el._tuck = 1;
    el.classList.add('tuck');
    later(() => {
      if (board.els[id] && board.els[id]._tuck) {
        gone(id);
        board.edgesDirty = true;
      }
    }, 340); // 滑进那一叠，然后撤掉
  }
  if (dirty.size) measure([...dirty].filter((id) => board.els[id] && !board.els[id]._tuck));
}

export const redraw = (id) => {
  if (board.els[id]) board.els[id]._v = -1;
  scheduleRender();
};

/* 量卡片高度，只量变了的那几张。布局用近景高度；远景下卡片保持同样大小，只换成大字标题。
   缩小着、或者看板没露面时，拿一份副本到旁边的量具里量，不去动整块看板的样式 */
export function measure(ids) {
  const k = board.lod,
    far = k === 'zm' || k === 'zf';
  if (!k && board.shown) {
    for (const id of ids) board.natural[id] = board.els[id].offsetHeight;
  } else {
    const g = $('#gauge'),
      a = ids.map((id) => {
        const c = board.els[id].cloneNode(true);
        c.style.transform = 'none';
        g.append(c);
        return c;
      });
    ids.forEach((id, i) => {
      board.natural[id] = a[i].offsetHeight;
    });
    g.textContent = '';
  }
  board.hnRev = (board.hnRev || 0) + 1;
  for (const id of ids) {
    const el = board.els[id];
    if (el._hold !== undefined && board.natural[id] > el._hold) {
      el._hold = board.natural[id];
      el.style.setProperty('--mh', board.natural[id] + 'px');
    }
  } // 执行中的卡只长不缩：说明时长时短，周围不跟着上下跳
  for (const id of ids)
    if (board.els[id]._nh !== board.natural[id]) {
      board.els[id].style.setProperty('--nh', board.natural[id] + 'px');
      board.els[id]._nh = board.natural[id];
    }
  for (const id of ids)
    if (board.els[id]._tight) {
      board.els[id]._tight = 0;
      board.els[id].classList.remove('tight', 'tight1');
    }
  if (far && board.shown) farFit(ids);
  else for (const id of ids) board.heights[id] = board.natural[id];
}

/* 远景里字大，留的那一句可能比近看时还占地方：放不下就不留 */
function farFit(ids) {
  for (const id of ids) board.heights[id] = board.els[id].offsetHeight;
  const big = ids.filter((id) => board.heights[id] > board.natural[id] + 3 && !board.els[id]._tight);
  if (!big.length) return;
  for (const id of big) {
    board.els[id]._tight = 1;
    board.els[id].classList.add('tight');
  }
  for (const id of big) board.heights[id] = board.els[id].offsetHeight;
  const still = big.filter((id) => board.heights[id] > board.natural[id] + 3);
  for (const id of still) board.els[id].classList.add('tight1');
  for (const id of still) board.heights[id] = board.els[id].offsetHeight; // 还是高：标题也只留一行，别压到下面那张
}

export const regauge = () => {
  const a = Object.keys(board.els);
  for (const id of a)
    if (board.els[id]._tight) {
      board.els[id]._tight = 0;
      board.els[id].classList.remove('tight', 'tight1');
    }
  if (board.shown && (board.lod === 'zm' || board.lod === 'zf')) farFit(a);
  else for (const id of a) board.heights[id] = board.natural[id];
  board.edgesDirty = board.moving = true;
}; // 换了远近，或者刚露面

export function flashCard(id) {
  const el = board.els[id];
  if (!el) return;
  el._flash = true;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  clearTimeout(el._ft);
  el._ft = setTimeout(() => {
    el._flash = false;
    el.classList.remove('flash');
    el._cls = '';
    scheduleRender();
  }, 1700);
}
