import Offer from './Offer.svelte';
import { convertNote, moveCard, placeNow, stickNote } from '../../core/actions.ts';
import { what } from '../../core/cards.ts';
import { app, board, inBoard, live, nameOf } from '../../core/context.ts';
import { LGAP, LX, nh } from '../../core/layout.ts';
import { emit, snapshot } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { cardW } from '../../core/sizes.ts';
import { did } from '../../core/undo.ts';
import { clamp, clone, last, uid } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { measure } from '../canvas/cards.ts';
import { HOVT } from '../canvas/edges.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { box } from '../canvas/motion.ts';
import { $, vp, vpRect } from '../dom.ts';
import { nearAgent } from '../edit/new.ts';
import { CALM } from '../env.ts';
import { relayout, renderAll } from '../main/loop.ts';
import { anchorRect, closePop, worldOf } from '../popover/pop.ts';
import { renderToolbar } from '../popover/toolbar.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { tipHide } from '../ui/tips.ts';
import { say } from '../ui/toast.ts';
import { sendCard } from '../wall/manage.ts';
import { boardAt, toU } from '../wall/wall.ts';

/* =========================================================
   便签：想放哪就放哪。
   别的卡位置有含义，拖动等于下指令；便签只是贴在那里，所以不归位、不吸附，也不猜你的意思。
   跟着指针走的时候只写这张便签自己的位置，不等整页重画；松手才记一条事件
   ========================================================= */
const NOTE_W: [min: number, max: number] = [140, 960];

export const tenth = (v) => Math.round(v * 10) / 10;

/* 叠放次序：最后动过的在上面。换算成 z-index，每十分之一秒一档，从 2026-12-01 数起 */
export const noteZ = (c) =>
  c.kind === 'note' && c.free ? String(10 + clamp(Math.floor(((c.z || c.at || 0) - 17960832e5) / 100), 0, 2e9)) : '';

/* 贴在哪条工作线的范围里，就由那个 agent 读；目标列、决策行和纸外面的，所有 agent 都读 */
export const readerAt = (x, y) => {
  const k = last(board.agentIds);
  return !k || x < LX - 20 || y > board.laneBox[k].y + board.laneBox[k].h + LGAP * 2 ? null : nearAgent(y);
};

const readerZh = (a) => (a ? `将由「${nameOf(a)}」读取` : '所有 agent 均将读取');

/* 直接写位置。S 里也一起改：拖到一半别处要重新排版时，它不会被拉回去；松手或取消时再还原，由事件说了算 */
function putNote(id, x, y, w) {
  const c = board.state.cards[id],
    el = board.els[id];
  if (!c || !el) return;
  x = tenth(x);
  y = tenth(y);
  c.free = true;
  c.x = x;
  c.y = y;
  if (w) c.w = w;
  const p = board.pos[id] || (board.pos[id] = { w: w || cardW(c) }),
    v = board.vis[id] || (board.vis[id] = {});
  p.x = v.x = x;
  p.y = v.y = y;
  delete p.in;
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${el._tilt ? ' rotate(var(--tilt))' : ''}`;
  if (el._p !== t) {
    el.style.transform = t;
    el._p = t;
  }
}

const unput = (id, was) => {
  const c = board.state.cards[id];
  if (!c) return;
  for (const k of ['free', 'x', 'y', 'w'])
    if (was[k] === undefined) delete c[k];
    else c[k] = was[k];
};

const putWas = (c) => ({ free: c.free, x: c.x, y: c.y, w: c.w });

export function startFree() {
  const d = board.drag,
    c = board.state.cards[d.id],
    el = board.els[d.id];
  if (!c || !el) {
    board.drag = null;
    return;
  }
  flushNudge();
  offerOff();
  tipHide();
  closePop();
  clearTimeout(ui.holdTimer);
  clearTimeout(HOVT);
  ui.hover = null;
  ui.camAnim = null;
  d.moved = d.free = ui.dragged = true;
  d.t = performance.now();
  d.was = putWas(c);
  d.at = { x: board.vis[d.id].x, y: board.vis[d.id].y, tf: el.style.transform };
  d.w = c.free ? 0 : board.pos[d.id].w; // 从目标列里拖出来，宽度照旧
  d.tied = Object.values(board.state.edges).some((x) => x.from === d.id || x.to === d.id);
  try {
    vp().setPointerCapture(d.pid);
  } catch (e) {
    /* 手指已经抬起来了 */
  }
  if (d.touch && navigator.vibrate) navigator.vibrate(12);
  el.classList.add('lifted');
  el._cls = '';
  $('#app').classList.add('moving');
  renderToolbar();
  placeFree();
}

export function placeFree() {
  const d = board.drag,
    p = worldOf(d.cx, d.cy);
  if (!!d.alt !== !!d.twin) twinOn(d, d.alt);
  putNote(d.id, p.x - d.gx, p.y - d.gy, d.w);
  if (d.tied) board.edgesDirty = true;
}

/* 按着 ⌥ 拖是复制：原来那张在原处留个样子 */
function twinOn(d, on) {
  if (!on) {
    d.twin.remove();
    d.twin = null;
    return;
  }
  const g = (d.twin = board.els[d.id].cloneNode(true));
  g.classList.remove('lifted', 'sel');
  delete g.dataset.id;
  g.style.transform = d.at.tf;
  g.style.pointerEvents = 'none';
  g.style.zIndex = noteZ(board.state.cards[d.id]);
  board.els[d.id].before(g);
}

export function endFree(d, ok) {
  const id = d.id,
    c = board.state.cards[id],
    el = board.els[id],
    copy = !!d.twin;
  $('#app').classList.remove('moving');
  if (copy) {
    d.twin.remove();
    d.twin = null;
  }
  if (el) {
    el.classList.remove('lifted');
    el._cls = '';
  }
  scheduleRender();
  if (!c || !el) return;
  const to = { x: c.x, y: c.y },
    far = Math.hypot(to.x - d.at.x, to.y - d.at.y) * CAM.z;
  unput(id, d.was);
  if (!ok || far < 1) {
    relayout();
    return;
  } // 取消：自己滑回原处
  if (copy) {
    relayout();
    el.style.transform = d.at.tf;
    el._p = d.at.tf;
    board.vis[id] = { x: d.at.x, y: d.at.y };
    copyNote(id, to);
    return;
  }
  const a0 = c.agent || null,
    a = readerAt(to.x + board.pos[id].w / 2, to.y + nh(id) / 2);
  moveCard(id, { ...to, agent: a, z: Date.now(), ...(d.w ? { w: d.w } : {}) }, '移动便签');
  board.sel = id;
  if (a !== a0 && board.agentIds.length > 1) say(readerZh(a), true);
  offer(id);
}

/* 复制一张。给了位置就放在那里，没给就错开一点 */
export function copyNote(id, at?) {
  const c = board.state.cards[id],
    n = uid('u'),
    p = board.pos[id] || c,
    x = at ? at.x : tenth(p.x + 28),
    y = at ? at.y : tenth(p.y + 28),
    { v, hist, ack, by, upd, lane, suggest, ...rest } = clone(c),
    w = c.free ? c.w : p.w;
  const card = {
    ...rest,
    id: n,
    free: true,
    x,
    y,
    z: Date.now(),
    agent: readerAt(x + p.w / 2, y + nh(id) / 2),
    edited: { at: Date.now(), fields: ['new'] },
  };
  if (w) card.w = w;
  else delete card.w;
  emit({ type: 'place', by: 'user', card });
  let snap = null;
  did(
    '复制便签',
    () => {
      snap = snapshot(n);
      emit({ type: 'remove', by: 'user', id: n });
    },
    () => emit({ type: 'restore', by: 'user', ...snap }),
  );
  board.sel = n;
  renderAll();
  if (at && board.els[n]) board.els[n].getAnimations().forEach((x) => x.finish());
  say('已复制', true);
  return n; // 是拖出来的那张，已经在手底下了，不再冒一次
}

export function noteTop(id) {
  const c = board.state.cards[id];
  if (!c || !c.free) return;
  moveCard(id, { ...placeNow(id), z: Date.now() }, '置于顶层');
  say('已置于顶层', true);
}

/* ---------- 方向键微调：一口气按的几下，算一次 ---------- */
export let NUDGE = null;

export function nudgeNote(id, dx, dy) {
  const c = board.state.cards[id],
    p = board.pos[id];
  if (!c || !p) return;
  if (NUDGE && NUDGE.id !== id) flushNudge();
  offerOff();
  const n = NUDGE || (NUDGE = { id, b: board, was: putWas(c), w: c.free ? 0 : p.w, x: p.x, y: p.y });
  n.x = tenth(n.x + dx);
  n.y = tenth(n.y + dy);
  putNote(id, n.x, n.y, n.w);
  if (ui.lines || ui.hover) board.edgesDirty = true;
  clearTimeout(n.tm);
  n.tm = setTimeout(flushNudge, 700);
}

export function flushNudge() {
  const n = NUDGE;
  if (!n) return;
  NUDGE = null;
  clearTimeout(n.tm);
  if (app.boards[n.b.id] !== n.b) return;
  inBoard(n.b, () => {
    if (!board.state.cards[n.id]) return;
    unput(n.id, n.was);
    moveCard(
      n.id,
      { x: n.x, y: n.y, agent: readerAt(n.x + board.pos[n.id].w / 2, n.y + nh(n.id) / 2), ...(n.w ? { w: n.w } : {}) },
      '移动便签',
    );
  });
}

/* ---------- 改宽：右下角的手柄。高度跟着内容走 ---------- */
export let RZ = null;

export function placeGrip() {
  const g = $('#nrz'),
    fit = (id) => {
      const c = id && board.state.cards[id];
      return c && c.kind === 'note' && c.free ? id : null;
    },
    on =
      live() &&
      app.mode === 'board' &&
      !ui.lens &&
      !board.edit &&
      !ui.tour &&
      !(board.drag && board.drag.moved) &&
      CAM.z >= 0.45,
    id = on ? (RZ ? RZ.id : (ui.noteHover[0] === board && fit(ui.noteHover[1])) || fit(board.sel)) : null,
    b = id && anchorRect({ card: id });
  if (g.hidden !== !b) g.hidden = !b;
  if (!b) return;
  g._id = id;
  const t = `translate(${(b.x + b.w).toFixed(1)}px,${(b.y + b.h).toFixed(1)}px)`;
  if (g._t !== t) {
    g.style.transform = t;
    g._t = t;
  }
}

function widen(id, w) {
  const c = board.state.cards[id],
    el = board.els[id];
  if (!c || !el) return;
  if (w) c.w = w;
  else delete c.w;
  w = cardW(c);
  if (el._w !== w) {
    el.style.width = w + 'px';
    el._w = w;
    board.pos[id].w = w;
    measure([id]);
    board.edgesDirty = true;
  }
}

export function gripStart(e) {
  const id = $('#nrz')._id,
    c = board.state.cards[id];
  if (!c || e.button) return;
  e.preventDefault();
  e.stopPropagation();
  flushNudge();
  offerOff();
  closePop();
  tipHide();
  RZ = { id, sx: e.clientX, w0: board.pos[id].w, was: putWas(c), t: performance.now() };
  ui.press = performance.now();
  e.currentTarget.setPointerCapture(e.pointerId);
  $('#app').classList.add('sizing');
}

export function gripMove(e) {
  if (!RZ) return;
  const w = clamp(Math.round(RZ.w0 + (e.clientX - RZ.sx) / CAM.z), ...NOTE_W);
  if (w !== RZ.w) {
    RZ.w = w;
    widen(RZ.id, w);
  }
}

export function gripEnd(ok) {
  const z = RZ;
  if (!z) return;
  RZ = null;
  $('#app').classList.remove('sizing');
  setTimeout(() => {
    ui.press = 0;
  }, 0);
  if (!board.state.cards[z.id]) return;
  unput(z.id, z.was);
  if (!ok || !z.w || z.w === z.w0) {
    widen(z.id, z.was.w);
    relayout();
    return;
  }
  moveCard(z.id, { ...placeNow(z.id), w: z.w }, '调整宽度');
  board.sel = z.id;
}

export function gripAuto() {
  const id = $('#nrz')._id,
    c = board.state.cards[id];
  if (!c || !c.w) return;
  moveCard(id, { ...placeNow(id), w: null }, '恢复宽度');
  say('已恢复自动宽度', true);
}

/* ---------- 松手后的建议：压在一张卡或一个“＋”上，可能是想附加、想转成任务。只问一句，不替你做 ---------- */
let OFFER = null;

function offer(id) {
  offerOff();
  const c = board.state.cards[id],
    n = box(id);
  if (!c || !n || !(c.text || (c.media || []).length)) return;
  const lap = (b) =>
      (Math.max(0, Math.min(n.x + n.w, b.x + b.w) - Math.max(n.x, b.x)) *
        Math.max(0, Math.min(n.y + n.h, b.y + b.h) - Math.max(n.y, b.y))) /
      Math.min(n.w * n.h, b.w * b.h),
    L = [];
  for (const x in board.view.cards) {
    if (x === id || board.view.cards[x].kind === 'note' || !board.els[x] || board.fl.by[x]) continue;
    const b = box(x),
      k = b ? lap(b) : 0;
    if (k >= 0.5) L.push({ k, to: x });
  }
  if (c.text)
    for (const a of board.allLanes)
      if (!board.frameEls[a].tile.hidden) {
        const k = lap(board.tiles[a]);
        if (k >= 0.5) L.push({ k, lane: a, kind: board.laneDef[a].kind });
      }
  const near = boardAt(toU((n.x + n.w / 2) * CAM.z + CAM.x, (n.y + n.h / 2) * CAM.z + CAM.y)),
    o = near && near !== board ? { away: near } : L.sort((p, q) => q.k - p.k)[0];
  if (!o) return;
  const T = o.to && board.state.cards[o.to],
    who = T && agentOf(T); // 整张都到旁边那块看板上了，问的是要不要归过去
  const t = o.away
      ? `移动到「${near.name}」`
      : T
        ? `附加到「${what(T)}」`
        : { plan: `转为「${nameOf(o.lane)}」的任务`, decision: '转为决策', constraint: '转为约束' }[o.kind],
    why = o.away
      ? '便签将归入该看板'
      : T
        ? who
          ? `${nameOf(who)}执行时将读取`
          : '显示在该卡片中'
        : '便签将移入该工作线';
  OFFER = { ...o, id, b: board };
  const el = $('#nsg');
  show(el, Offer, {
    ic: o.away ? 'send' : T ? 'mind' : { plan: 'task', decision: 'decision', constraint: 'constraint' }[o.kind],
    t,
    why,
  });
  el.hidden = false;
  el._t = '';
  placeOffer();
  if (!CALM)
    el.animate(
      [
        { opacity: 0, translate: '0 -4px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 160, easing: 'ease-out' },
    );
  offerWait(5200);
}

export const offerWait = (ms) => {
  if (!OFFER) return;
  clearTimeout(OFFER.tm);
  if (ms) OFFER.tm = setTimeout(() => offerOff(true), ms);
};

export function offerOff(slow?) {
  const o = OFFER,
    el = $('#nsg');
  if (!o) return;
  OFFER = null;
  clearTimeout(o.tm);
  if (!slow || CALM) {
    el.hidden = true;
    return;
  }
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
  setTimeout(() => {
    el.getAnimations().forEach((x) => x.cancel());
    if (!OFFER) el.hidden = true;
  }, 180);
}

export function offerDo() {
  const o = OFFER;
  offerOff();
  if (!o || !board.state.cards[o.id] || !live()) return;
  if (board.sel === o.id) board.sel = null;
  if (o.away) sendCard(o.id, o.away);
  else if (o.to) {
    if (board.state.cards[o.to]) stickNote(o.id, o.to);
  } else convertNote(o.id, o.kind, o.lane);
}

export function placeOffer() {
  if (!OFFER) return;
  const b = box(OFFER.id),
    el = $('#nsg');
  if (!b || OFFER.b !== board || ui.lens || app.mode !== 'board' || (board.drag && board.drag.moved)) {
    offerOff();
    return;
  }
  const r = vpRect(),
    w = el.offsetWidth,
    h = el.offsetHeight,
    x = clamp((b.x + b.w / 2) * CAM.z + CAM.x - w / 2, 8, Math.max(8, r.width - w - 8));
  let y = (b.y + b.h) * CAM.z + CAM.y + 12;
  if (y + h > r.height - 72) y = clamp(b.y * CAM.z + CAM.y - h - 68, 8, r.height - h - 72);
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  if (el._t !== t) {
    el.style.transform = t;
    el._t = t;
  }
}
