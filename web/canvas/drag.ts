import Dragged from './Dragged.svelte';
import Tray from './Tray.svelte';
import { giveTo, goTo, moveCard, parkTask, removeCard, userLink } from '../../core/actions.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, later, live, nameOf } from '../../core/context.ts';
import { graphOf, isAsk, openTask, reaches, relFor, relLine } from '../../core/graph.ts';
import { kindInfo } from '../../core/labels.ts';
import { ANCHOR, GAP, LX, nh, TOP } from '../../core/layout.ts';
import { act, emit, snapshot } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { isTask } from '../../core/state.ts';
import { did } from '../../core/undo.ts';
import { clamp, last, shortT } from '../../core/util.ts';
import { locked } from '../../demo/sim.ts';
import { CH, openChat } from '../chat/chat.ts';
import { $, $$, vp, vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { endFree, placeFree, startFree } from '../notes/free.ts';
import { closePop, worldOf } from '../popover/pop.ts';
import { renderToolbar } from '../popover/toolbar.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';
import { tipHide } from '../ui/tips.ts';
import { say } from '../ui/toast.ts';
import { applyCam } from '../wall/camera.ts';
import { sendMenu } from '../wall/manage.ts';
import { CAM } from './camera.ts';
import { flashCard } from './cards.ts';
import { HOVT } from './edges.ts';
import { scheduleRender } from './flags.ts';
import { kindVar } from './minimap.ts';

/* =========================================================
   拖动：拖一张卡，就是下一句指令。便签不算，它想放哪就放哪，见 09c。
   位置本身对 agent 没有意义，所以不能随手乱放：能放的地方会亮，手边写着放下会怎样，放不下就回到原处。
   一张卡在自己那行里是改先后，拖到别人那行是换人；在另一张卡上停一下，是让两张卡有关系。
   拖得出来的事，菜单和键盘也都能做
   ========================================================= */
export const canDrag = (c) =>
  !!c &&
  live() &&
  !locked(c.id) &&
  (['note', 'constraint', 'result'].includes(c.kind) ||
    isTask(c) ||
    (c.kind === 'decision' && c.status !== 'superseded'));

const DWELL = 460; // 在一张卡上停这么久，才当成是要和它建立关系

const TRAY = { park: ['park', '搁置'], send: ['send', '其他看板'], del: ['trash', '删除'] };

const inkVar = (c) => (c.kind === 'plan' ? '--con' : kindVar(c));

export function startDrag() {
  const d = board.drag,
    c = board.state.cards[d.id],
    el = board.els[d.id];
  if (!c || !el) {
    board.drag = null;
    return;
  }
  if (c.kind === 'note') return startFree();
  d.moved = true;
  d.t = performance.now();
  board.sel = null;
  ui.hover = null;
  clearTimeout(HOVT);
  clearTimeout(ui.holdTimer);
  tipHide();
  closePop();
  renderToolbar();
  board.edgesDirty = true;
  try {
    vp().setPointerCapture(d.pid);
  } catch (e) {
    /* 手指已经抬起来了 */
  }
  if (d.touch && navigator.vibrate) navigator.vibrate(12);
  el.classList.add('lifted');
  el._cls = '';
  const G = $('#dragger'),
    T = $('#tray'),
    r = el.getBoundingClientRect(),
    many = Object.keys(app.boards).length > 1;
  clear(G);
  show(G, Dragged, { c: inkVar(c), ic: kindInfo(c)[0], t: shortT(c.title || oneLine(c.text, 24), 18) });
  G.hidden = false;
  placeDrag();
  show(
    T,
    Tray,
    [openTask(c) && !c.parked && 'park', many && 'send', 'del']
      .filter(Boolean)
      .map((k) => ({ k, ic: TRAY[k][0], t: TRAY[k][1] })),
  );
  T.hidden = false;
  $('#app').classList.add('dragging');
  $('#app').classList.toggle('to-card', !openTask(c));
  // 哪里能放，先亮出来
  if (openTask(c)) for (const a of board.agentIds) board.frameEls[a].el.classList.add('can');
  if (!openTask(c))
    for (const id in board.els)
      if (board.view.cards[id] && openTask(board.view.cards[id])) board.els[id].classList.add('can');
  if (!CALM)
    $('.dg-c', G).animate(
      [
        {
          transform: `translate(${(r.left - d.cx).toFixed(0)}px,${(r.top - d.cy).toFixed(0)}px) scale(${clamp(r.width / 180, 0.6, 1.8).toFixed(2)})`,
          opacity: 0.3,
        },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 170, easing: 'cubic-bezier(.2,.9,.3,1)' },
    );
  aimNow();
}

export const placeDrag = () => {
  const d = board.drag,
    w = innerWidth,
    G = $('#dragger');
  G.style.transform = `translate(${d.cx}px,${d.cy}px)`;
  G.classList.toggle('flip', d.cx > w - 300);
  G.classList.toggle('up', d.cy > innerHeight - 170);
};

/* ---------- 放在这里会怎样 ---------- */
type Aim = { k: string; t: string; d?: string; [k: string]: any };
function aimAt(cx: number, cy: number): Aim {
  const d = board.drag,
    c = board.state.cards[d.id],
    hit = document.elementsFromPoint(cx, cy).filter((x) => !x.closest('.mate')),
    on = (s: string) => hit.map((x) => x.closest<HTMLElement>(s)).find(Boolean),
    tr = on('[data-tray]');
  if (tr) {
    const k = tr.dataset.tray;
    return {
      k,
      el: tr,
      t: { park: '搁置，暂不执行', send: '移动到其他看板', del: '删除此卡片' }[k],
      d: k === 'park' && (c.steps || []).some((s) => s.s === 'done') ? '保留已完成的步骤' : k === 'del' ? '可撤销' : '',
    };
  }
  if (on('#drawer'))
    return ui.drawerTab === 'chat'
      ? { k: 'chat', t: '就此卡片提问', d: '添加到对话' }
      : { k: 'no', t: '松开后返回原位' };
  const back = { k: 'no', t: '松开后返回原位' };
  if (!hit[0] || !hit[0].closest('#viewport') || hit[0].closest('#palette, #zoombar, #timeline, #minimap, #tray'))
    return back;
  const p = worldOf(cx, cy),
    el = hit.map((x) => x.closest<HTMLElement>('.card')).find((x) => x && !x.classList.contains('lifted')),
    T = el && board.state.cards[el.dataset.id];
  if (c.kind === 'constraint' && p.x > ANCHOR.x && p.x < ANCHOR.x + ANCHOR.w && p.y > 0 && p.y < board.anchorH)
    return ruleAim(c, p.y) || back;
  if (!openTask(c))
    return T
      ? relAim(c, T) || back
      : {
          ...back,
          d: ['decision', 'constraint'].includes(c.kind) ? '拖到任务上，可设为执行依据' : '拖到任务上，可设为参考',
        };
  const k =
      p.x >= LX && p.x <= LX + board.frameW
        ? board.agentIds.find((a) => p.y >= board.laneBox[a].y && p.y <= board.laneBox[a].y + board.laneBox[a].h)
        : null,
    line = k && orderAim(c, k, p.x),
    rel = T && relAim(c, T);
  if (!line || !rel) return rel || line || back;
  if (!d.over || d.over.id !== T.id) d.over = { id: T.id, t: performance.now() };
  return performance.now() - d.over.t > DWELL ? rel : { ...line, wait: T.id };
}

/* 排进某一行：只在还没开始的任务之间排，前面做完的、正在做的不动 */
function orderAim(c, k, x) {
  const own = agentOf(c) === k,
    q = board.state.lanes[k].filter(
      (y) => y !== c.id && board.state.cards[y].kind === 'plan' && !board.state.cards[y].parked,
    ),
    F = board.fl.flow[k],
    z = F.find((it) => it.type === 'z');
  let before = null,
    bx = z && board.pos[z.id] ? board.pos[z.id].x - GAP / 2 : board.tiles[k].x - GAP / 2;
  for (const it of F) {
    const ids = it.k === 'card' ? [it.id] : it.ids;
    if (it.id === c.id || it.k === 'grip' || !q.includes(ids[0])) continue;
    const P = board.pos[it.id];
    if (x < P.x + P.w / 2) {
      before = ids[0];
      bx = P.x - GAP / 2;
      break;
    }
  }
  const n = before ? q.indexOf(before) + 1 : q.length + 1,
    w = (graphOf(board.state).wait[c.id] || []).find((y) => q.indexOf(y) >= n - 1),
    bar = { x: bx, y: board.laneBox[k].y + TOP, h: clamp(board.laneBox[k].h - TOP - 34, 70, 200) };
  const hint = w
    ? `需先完成「${what(board.state.cards[w])}」`
    : board.state.meta[k].paused
      ? `${nameOf(k)}已暂停，暂不执行`
      : !own && (c.steps || []).some((s) => s.s === 'done')
        ? '将从中断的步骤继续'
        : '';
  if (own && c.kind === 'activity')
    return {
      k: 'no',
      lane: k,
      t: c.status === 'running' ? '正在执行，无需排序' : '松开后返回原位',
      d: '拖到其他 agent 的工作线可转交',
    };
  if (own && !c.parked) {
    const i = board.state.lanes[k]
      .filter((y) => board.state.cards[y].kind === 'plan' && !board.state.cards[y].parked)
      .indexOf(c.id);
    if (i === n - 1) return { k: 'no', lane: k, t: '位置未变' };
  }
  return own
    ? {
        k: 'order',
        lane: k,
        before,
        bar,
        t: c.parked ? `恢复，排在第 ${n} 位` : n === 1 ? '排为下一项' : `排至第 ${n} 位`,
        d: hint,
      }
    : {
        k: 'give',
        lane: k,
        before,
        bar,
        t: `转交给${nameOf(k)}，${n === 1 ? '排为下一项' : `排在第 ${n} 位`}`,
        d: hint,
      };
}

/* 约束排前后：靠前的 agent 先看 */
function ruleAim(c, y) {
  const q = board.state.lanes.anchor.filter((x) => x !== c.id && board.state.cards[x].kind === 'constraint'),
    all = board.state.lanes.anchor.filter((x) => board.state.cards[x].kind === 'constraint');
  if (!q.length) return null;
  const vis = board.fl.flow.anchor.filter((it) => it.k === 'card' && q.includes(it.id)),
    hit = vis.find((it) => y < board.pos[it.id].y + nh(it.id) / 2),
    n = hit ? q.indexOf(hit.id) : vis.length ? q.indexOf(last(vis).id) + 1 : 0,
    P = hit ? board.pos[hit.id] : vis.length ? board.pos[last(vis).id] : null;
  if (!P || all.indexOf(c.id) === n) return { k: 'no', t: '位置未变' };
  return {
    k: 'order',
    lane: 'anchor',
    before: hit ? hit.id : null,
    after: hit ? null : last(vis).id,
    bar: { x: P.x, y: hit ? P.y - ANCHOR.gap / 2 : P.y + nh(last(vis).id) + ANCHOR.gap / 2, w: P.w },
    t: `排至第 ${n + 1} 条`,
    d: '靠前的优先读取',
  };
}

/* 放到一张卡上：两张卡从此有关系 */
function relAim(c, T) {
  const g = graphOf(board.state),
    near = [...(g.up[c.id] || []), ...(g.down[c.id] || [])].some((x) => x.id === T.id);
  if (openTask(c)) {
    if (openTask(T) || isAsk(T)) {
      if ((g.wait[c.id] || []).includes(T.id)) return { k: 'no', to: T.id, t: '已设为前置' };
      if (reaches(board.state, T.id, c.id))
        return { k: 'no', bad: 1, to: T.id, t: '无法关联：将形成循环依赖', d: `「${what(T)}」依赖此卡片` };
      return { k: 'wait', to: T.id, t: `待「${what(T)}」${isAsk(T) ? '决策' : '完成'}后执行` };
    }
    if (['goal', 'assumption'].includes(T.kind) || T.status === 'superseded') return null;
    return near ? { k: 'no', to: T.id, t: '已设为参考' } : { k: 'use', to: T.id, t: `执行时参考「${what(T)}」` };
  }
  if (!openTask(T)) return null;
  const law = ['decision', 'constraint'].includes(c.kind);
  return near
    ? { k: 'no', to: T.id, t: law ? '已设为执行依据' : '已设为参考' }
    : {
        k: 'ref',
        to: T.id,
        t: `「${what(T)}」将${law ? '据此执行' : '参考此项'}`,
        d: agentOf(T) ? `${nameOf(agentOf(T))}将读取` : '',
      };
}

/* 把“会怎样”画出来：手边一句话，落点亮起来 */
export function aimNow() {
  const d = board.drag;
  if (!d || !d.moved) return;
  const a = aimAt(d.cx, d.cy),
    was = d.aim;
  d.aim = a;
  const key =
    a.k + (a.to || '') + (a.lane || '') + (a.before || '') + (a.after || '') + a.t + (a.d || '') + (a.wait || '');
  if (d.key === key) return;
  d.key = key;
  for (const s of ['aim', 'near', 'nope'])
    for (const x of $$('.' + s, board.dom.el).concat($$('#tray .aim'))) x.classList.remove(s);
  if (a.to && board.els[a.to]) board.els[a.to].classList.add(a.k === 'no' ? 'nope' : 'aim');
  if (a.wait && board.els[a.wait]) board.els[a.wait].classList.add('near');
  if (a.el) a.el.classList.add('aim');
  for (const k of board.allLanes)
    board.frameEls[k].el.classList.toggle('over', a.lane === k && a.k !== 'no' && a.k !== 'turn');
  let ins = board.dom.ins;
  if (!ins) {
    ins = board.dom.ins = document.createElement('i');
    ins.className = 'ins';
    board.dom.cards.append(ins);
  }
  ins.hidden = !a.bar;
  if (a.bar)
    ins.style.cssText = a.bar.w
      ? `left:${a.bar.x}px;top:${a.bar.y - 3}px;width:${a.bar.w}px;height:6px`
      : `left:${a.bar.x - 3}px;top:${a.bar.y}px;width:6px;height:${a.bar.h}px`;
  const G = $('#dragger'),
    s = $('.dg-s', G);
  s.hidden = false;
  $('b', s).textContent = a.t;
  $('small', s).textContent = a.d || '';
  G.className = (G.className.replace(/ ?is-\w+/g, '') + ' is-' + (a.bad ? 'bad' : a.k)).trim();
  if (was && was.k === 'no' && a.k !== 'no' && !CALM)
    s.animate([{ scale: '.94' }, { scale: '1' }], { duration: 140, easing: 'ease-out' });
}

/* 每一帧：靠近边缘自动滚；停在卡上够久了，换成“建立关系” */
export function stepDrag(dt, now) {
  const d = board.drag;
  if (!d || !d.moved) return;
  const r = vpRect(),
    v = (p, a, b) => (p < a + 54 ? (a + 54 - p) / 54 : p > b - 54 ? (b - 54 - p) / 54 : 0),
    tray = d.aim && TRAY[d.aim.k],
    vx = tray ? 0 : clamp(v(d.cx, r.left, r.right), -1.4, 1.4),
    vy = tray ? 0 : clamp(v(d.cy, r.top, r.bottom), -1.4, 1.4);
  if ((vx || vy) && now - d.t > 350) {
    CAM.x += vx * dt * 0.7;
    CAM.y += vy * dt * 0.7;
    ui.camAnim = null;
    applyCam();
    if (!d.free) aimNow();
  }
  if (d.free) {
    placeFree();
    return;
  } // 画布自己滚、滚轮滚，便签都还在手底下
  if (d.aim && d.aim.wait && now - d.over.t > DWELL) aimNow();
}

export function endDrag(ok) {
  const d = board.drag;
  board.drag = null;
  clearTimeout(ui.holdTimer);
  if (!d || !d.moved) return;
  if (d.free) return endFree(d, ok);
  const el = board.els[d.id],
    G = $('#dragger'),
    chip = $('.dg-c', G),
    a = d.aim;
  $('#app').classList.remove('dragging', 'to-card');
  $('#tray').hidden = true;
  clear($('#tray'));
  if (board.dom.ins) board.dom.ins.hidden = true;
  for (const s of ['can', 'over', 'aim', 'near', 'nope'])
    for (const x of $$('.' + s, board.dom.el)) x.classList.remove(s);
  if (el) {
    el.classList.remove('lifted');
    el._cls = '';
  }
  const good = ok && a && a.k !== 'no' && board.state.cards[d.id];
  if (chip && !CALM) {
    // 放成了就地消失；没放成，回到原来那张卡
    const r = el && el.getBoundingClientRect();
    $('.dg-s', G).hidden = true;
    chip.animate(
      good || !r
        ? [
            { opacity: 1, scale: '1' },
            { opacity: 0, scale: '.8' },
          ]
        : [
            { transform: 'none', opacity: 1 },
            { transform: `translate(${(r.left - d.cx).toFixed(0)}px,${(r.top - d.cy).toFixed(0)}px)`, opacity: 0 },
          ],
      { duration: good ? 130 : 200, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' },
    ).onfinish = () => {
      if (!board.drag) G.hidden = true;
    };
  } else G.hidden = true;
  if (good) dropIt(d.id, a);
  scheduleRender();
}

function dropIt(id, a) {
  const c = board.state.cards[id],
    link = (x, y, rel) => {
      const e = userLink(x, y, rel);
      say(relLine(board.state, board.state.edges[e]), true);
      later(() => {
        flashCard(a.to);
        flashCard(id);
      }, 60);
    };
  if (a.k === 'order') {
    if (c.parked) {
      const s0 = snapshot(id);
      act('unpark', id, { parked: null });
      goTo(id, a);
      const s1 = snapshot(id);
      did(
        '恢复',
        () => emit({ type: 'restore', by: 'user', ...s0 }),
        () => emit({ type: 'restore', by: 'user', ...s1 }),
      );
    } else moveCard(id, a, '调整顺序');
    say(a.t, true);
  }
  if (a.k === 'give') giveTo(id, a.lane, a.before);
  if (a.k === 'wait') link(id, a.to, '依赖');
  if (a.k === 'use') link(a.to, id, relFor(board.state.cards[a.to]));
  if (a.k === 'ref') link(id, a.to, relFor(c));
  if (a.k === 'park') parkTask(id);
  if (a.k === 'del') removeCard(id);
  if (a.k === 'send') sendMenu(id, { card: id });
  if (a.k === 'chat') {
    CH.ctx = [...CH.ctx.filter((x) => x !== id), id].slice(-3);
    openChat({ ctx: CH.ctx });
  }
}
