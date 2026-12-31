import Away from './Away.svelte';
import Mark from './Mark.svelte';
import Moment from '../canvas/Moment.svelte';
import Inline from '../ui/Inline.svelte';
import { markNow } from '../../core/away.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, boardArchived, panelOf, inBoard, later, live } from '../../core/context.ts';
import { isAsk } from '../../core/graph.ts';
import { inboxItems } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { nh } from '../../core/layout.ts';
import { diffSince, myLast } from '../../core/recap.ts';
import { DAY, fmtShort, fmtSpan, fmtWhen, HOUR, MIN } from '../../core/time.ts';
import { CAM, fitAll, focusCard } from '../canvas/camera.ts';
import { flashCard } from '../canvas/cards.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { saveSoon } from '../canvas/folds.ts';
import { kindVar } from '../canvas/minimap.ts';
import { enterHistory, exitHistory } from '../canvas/timeline.ts';
import { CH, openChat } from '../chat/chat.ts';
import { $, vpRect } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { openLens } from '../lens/lens.ts';
import { todoKey } from '../lens/todo.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { ic, tag } from '../ui/views.ts';
import { switchTo } from '../wall/switch.ts';
import { nextRound, renderBrief, roundOn } from './brief.ts';
import { endTour } from './tour.ts';

/* ---------- 离开时自动留的书签 ---------- */
/* 停在哪张：选中的、正在处理的、刚动过的；都没有就是画面正中那张 */
export function markCard(from) {
  if (board.sel && board.state.cards[board.sel]) return board.sel;
  if (
    ui.lens &&
    ui.lens.k === 'todo' &&
    ui.lens.cur &&
    ui.lens.cur.startsWith(board.id + '/') &&
    board.state.cards[ui.lens.cur.split('/')[1]]
  )
    return ui.lens.cur.split('/')[1];
  const m = myLast(1, from).find((x) => x.id && board.state.cards[x.id]);
  if (m) return m.id;
  if (CAM.z < 0.45) return null;
  const r = vpRect(),
    x = (r.width / 2 - CAM.x) / CAM.z,
    y = (r.height / 2 - CAM.y) / CAM.z;
  let best = null,
    d = 1e9;
  for (const id in board.state.cards) {
    const p = board.pos[id];
    if (!p || p.in) continue;
    const e = Math.hypot(p.x + p.w / 2 - x, p.y + nh(id) / 2 - y);
    if (e < d) {
      d = e;
      best = id;
    }
  }
  return d < 420 ? best : null;
}

export function markHere() {
  if (
    !app.started ||
    app.inBack ||
    !board.id ||
    app.mode !== 'board' ||
    !live() ||
    !Object.keys(board.state.cards).length
  )
    return null;
  const t = Date.now(),
    from = board.came || t,
    stay = t - from,
    did = myLast(3, from).length,
    q = CH.q.trim();
  board.hq = CH.q;
  if (
    board.mark &&
    !did &&
    !q &&
    (stay < 8000 || (app.back && app.back.b === board.id && app.back.open && stay < 20000))
  )
    return null; // 只是路过，或者还没补上课：原来的书签不动
  const id = markCard(from),
    dr = Object.values(board.drafts)
      .map((v) => String(v || '').trim())
      .find(Boolean),
    c = board.state.cards[id],
    half = q || dr || '';
  board.mark = { t, k: board.log.length - 1, id, half, note: '' };
  board.seen = t;
  saveSoon();
  return {
    b: board,
    m: board.mark,
    open: !!half || did > 0 || (!!c && !!board.sel && (isAsk(c) || c.status === 'failed')),
    stay,
  };
}

let SEEN_AT = 0; // AWAY { b, t }：离开的那段时间，别处按它筛；BACK：正在给哪块看板做前情提要

export let FF = null;

let FFT: Timer = 0; // 刚才在哪块；正在快进

const lvOf = (gone) => (gone > 5 * DAY ? 3 : gone > 3 * HOUR ? 2 : gone > 10 * MIN ? 1 : 0);

export function checkAway(b) {
  if (app.back && app.back.b !== b.id) {
    app.back = app.away = null;
    if (FF) stopFF();
  }
  if (app.back || app.mode !== 'board' || !app.started || !live()) {
    renderAway();
    return;
  }
  const m = b.mark,
    t = m ? m.t : b.seen;
  b.came = Date.now();
  if (!t) {
    renderAway();
    return;
  }
  const gone = Date.now() - t,
    lv = lvOf(gone),
    k = m ? Math.min(m.k, board.log.length - 1) : board.log.reduce((a, e, i) => (e.t <= t ? i : a), 0),
    D = diffSince(k),
    big = D.rows.filter((r) => r.w >= 60);
  if (!lv ? !big.length || gone < MIN : !D.n && !(m && (m.note || m.half)) && lv < 2) {
    renderAway();
    return;
  }
  app.away = { b: b.id, t };
  app.back = { b: b.id, t, gone, k, lv, m, rows: D.rows, by: D.by, n: D.n, open: lv > 1, off: false, all: false };
  board.needSync = true;
  renderAway();
  if (!app.back.open) {
    const R = app.back;
    later(() => {
      if (app.back === R && !R.open && !R.touch && !lv) backDo('x');
    }, 9000);
  }
}

export function renderAway() {
  if (app.mode === 'wall') {
    renderBrief();
    return;
  }
  $('#brf').hidden = true;
  const el = $('#away'),
    R = app.back,
    on = !!R && !R.off && app.mode === 'board' && R.b === board.id && !ui.lens && live() && !FF && !ui.tour;
  el.hidden = !on;
  if (!on) return;
  el.className = R.open ? 'bk' : 'bk min';
  show(el, Away, awayView(R));
}

export type AwayView = {
  gone: string;
  at: { id: string; t: string; now: string } | null; // 上次停在哪张，现在怎样
  go: boolean;
  n: number;
  open: {
    goal: string;
    note: string;
    half: string;
    did: string;
    list: { id: string; c: string; ic: string; t: string; was: string; now: string; bad: boolean }[];
    more: string;
    top: { id: string; t: string; d: string } | null;
  } | null;
};
function awayView(R): AwayView {
  const S = board.state.cards,
    m = R.m,
    x = markNow(m),
    base = {
      gone: fmtSpan(R.gone),
      at: x ? { id: m.id, t: what(x.c), now: x.now } : null,
      go: !!R.lv,
      n: R.n,
    };
  if (!R.open) return { ...base, open: null };
  // 之前做过的，按时间排、写原话：人靠这个最容易想起来
  const did = m ? myLast(3, m.t - 3 * DAY, m.k) : [],
    rows = R.rows.filter((r) => r.w >= 20),
    top = inboxItems(board.state)[0],
    goal = R.lv > 2 && Object.values<any>(S).find((c) => c.kind === 'goal');
  return {
    ...base,
    open: {
      goal: goal ? goal.title : '',
      note: (m && m.note) || '',
      half: m && m.half ? oneLine(m.half, 40) : '',
      did: did.map((d) => `${fmtShort(d.at)} ${d.t}`).join('　'),
      list: (R.all ? rows : rows.slice(0, 4))
        .filter((r) => S[r.id])
        .map((r) => {
          const c = S[r.id];
          return { id: r.id, c: kindVar(c), ic: kindInfo(c)[0], t: what(c), was: r.a || '', now: r.z, bad: !!r.bad };
        }),
      more: rows.length > 4 ? (R.all ? '收起' : `其余 ${rows.length - 4} 处`) : '',
      top: top
        ? {
            id: S[top.id] ? top.id : '',
            t: S[top.id] ? what(S[top.id]) : oneLine(top.t, 20),
            d: top.label + (top.hold ? `，阻塞 ${top.hold} 项` : ''),
          }
        : null,
    },
  };
}

/* 前情提要开在右边时，镜头把卡片放在左边空着的地方，不被它盖住 */
export const backSide = () =>
  app.back && app.back.open && !app.back.off && app.back.b === board.id && vpRect().width >= 900 ? 298 : 0;

export function backDo(k, id?) {
  const R = app.back;
  if (!R) return;
  R.touch = true;
  if (k === 'x') {
    R.off = true;
    if (board.mark) board.mark.read = 1;
    board.came = Date.now();
    board.needSync = true;
  }
  if (k === 'open') R.open = true;
  if (k === 'fold') R.open = false;
  if (k === 'all') R.all = !R.all;
  if (k === 'card' && board.state.cards[id]) {
    R.open = innerWidth > 1200 && R.open;
    focusCard(id, true, backSide());
  }
  if (k === 'go') {
    R.open = false;
    goMark();
  }
  if (k === 'top') {
    R.open = false;
    const it = inboxItems(board.state)[0];
    openLens('todo', { cur: it ? todoKey(board, it) : ' ' });
  }
  if (k === 'ff') {
    R.open = false;
    startFF();
    return;
  }
  if (k === 'story') {
    R.open = false;
    openChat({ ctx: [], q: '项目回顾' });
  }
  renderAway();
}

/* 回到停下的地方：镜头到那张卡，没发完的话也还在 */
export function goMark() {
  const m = board.mark || (app.back && app.back.m);
  if (!m) return;
  if (board.state.cards[m.id]) {
    board.sel = m.id;
    focusCard(m.id);
    scheduleRender();
  }
  if (m.half && CH.q.trim() === m.half) openChat();
}

/* 看着这块看板的时候，随时记下“看到这里” */
export function markSeen(now) {
  if (now - SEEN_AT < 4000 || !app.started || Date.now() - ui.hereAt > 2 * MIN) return;
  SEEN_AT = now;
  if (
    app.mode === 'board' &&
    document.visibilityState === 'visible' &&
    !(app.back && app.back.b === board.id && !app.back.off)
  )
    board.seen = Date.now();
}

/* ---------- 快进：从你走的那一刻放到现在 ---------- */
function startFF() {
  const R = app.back;
  if (!R || !live()) return;
  closePop();
  if (board.edit) commitEdit();
  endTour();
  board.sel = null;
  const say1 = (i) => {
    const e = board.log[i],
      p = e.patch || {};
    if (e.by === 'user') return 0;
    return e.type === 'place'
      ? ['question', 'result', 'assumption', 'decision'].includes(e.card.kind)
        ? 3
        : 1
      : e.type === 'update'
        ? p.kind === 'decision' || p.status === 'failed' || p.quietAt
          ? 3
          : p.status === 'done'
            ? 2
            : p.status === 'running' && !p.progress
              ? 1
              : 0
        : e.type === 'tell' && !e.mute
          ? 2
          : 0;
  };
  let ks = [];
  for (let i = R.k + 1; i < board.log.length; i++) {
    const w = say1(i);
    if (w) ks.push([i, w]);
  }
  for (const w of [1, 2]) if (ks.length > 14) ks = ks.filter((x) => x[1] > w);
  if (ks.length > 14) {
    const n = ks.length;
    ks = ks.filter((x, i) => Math.floor((i * 14) / n) !== Math.floor(((i - 1) * 14) / n));
  }
  FF = { ks: ks.map((x) => x[0]), i: -1, b: board };
  $('#app').classList.add('ff');
  renderAway();
  fitAll(420);
  stepFF();
}

function stepFF() {
  const F = FF;
  if (!F || F.b !== board || ui.lens || app.mode !== 'board') return stopFF();
  const i = F.i++;
  if (i >= F.ks.length) return stopFF(true);
  const k = i < 0 ? (app.back ? app.back.k : F.ks[0] - 1) : F.ks[i];
  if (k >= board.log.length - 1) return stopFF(true);
  ui.playing = ui.playing || -1;
  enterHistory(k);
  ui.playing = null;
  const e = board.log[k],
    id = e.id || (e.card && e.card.id) || null;
  F.id = i < 0 ? null : id;
  if (i < 0) show($('#hb-text'), Moment, { at: `上次查看时，${fmtWhen(app.back ? app.back.t : e.t)}`, did: null });
  board.needSync = true;
  clearTimeout(FFT);
  FFT = setTimeout(stepFF, i < 0 ? 1500 : 760);
}

export function stopFF(done?) {
  if (!FF) return;
  const F = FF;
  FF = null;
  clearTimeout(FFT);
  $('#app').classList.remove('ff');
  if (F.b !== board) return;
  if (!live()) exitHistory();
  board.needSync = true;
  renderAway();
  if (done) {
    say('已回到当前状态');
    const R = app.back;
    later(() => {
      if (R)
        R.rows
          .filter((r) => r.w >= 60)
          .slice(0, 5)
          .forEach((r) => flashCard(r.id));
    }, 260);
  }
}

/* ---------- 刚离开：告诉你书签留在哪，想留一句就写 ---------- */
export let MKT = 0;

export function leftHere(r) {
  if (!r) return;
  ui.prev = { b: r.b, t: Date.now(), id: r.m.id };
  if (r.open) setTimeout(() => markChip(r), 900);
}

function markChip({ b, m }) {
  const el = $('#mkc');
  if (
    !app.boards[b.id] ||
    boardArchived(b) ||
    panelOf(b) !== app.panels.current ||
    b.mark !== m ||
    (b === board && app.mode === 'board') ||
    ui.tour ||
    innerWidth <= 760
  )
    return;
  const nm = m.id && inBoard(b, () => (board.state.cards[m.id] ? what(board.state.cards[m.id]) : ''));
  clear(el); // 输入框要从空的开始
  show(el, Mark, { b: b.name, at: nm || '', half: !!m.half });
  el._b = b;
  el.hidden = false;
  MKT = performance.now() + 7000;
}

export function noteMark(v) {
  const b = $('#mkc')._b;
  if (b && b.mark && v.trim()) {
    b.mark.note = v.trim();
    saveSoon();
    app.wallDirty = true;
    app.wallAt = 0;
    say('备注已保存');
  }
  $('#mkc').hidden = true;
}

const KEY_B = tag('kbd', 'B');
/* 一键回到刚才那块，画面还是走时的样子 */
export function renderPrev() {
  if (roundOn() && !ui.lens && !FF) {
    const R = ui.round,
      nx = app.boards[R.ids.slice(R.i + 1).find((id) => app.boards[id])],
      x = $('#bkto');
    x.hidden = false;
    x.className = 'rd';
    show(x, Inline, [
      tag('em', `${R.i + 1}/${R.ids.length}`),
      tag('span', nx ? `下一个「${nx.name}」` : '完成'),
      ic(nx ? 'right' : 'check'),
      KEY_B,
    ]);
    return;
  }
  const el = $('#bkto'),
    on =
      !!ui.prev &&
      app.boards[ui.prev.b.id] === ui.prev.b &&
      ui.prev.b !== board &&
      app.mode === 'board' &&
      !ui.lens &&
      !FF &&
      Date.now() - ui.prev.t < 30 * MIN;
  el.hidden = !on;
  el.className = '';
  if (on) show(el, Inline, [ic('left'), tag('span', `返回「${ui.prev.b.name}」`), KEY_B]);
}

export function backTo() {
  if (roundOn()) return nextRound();
  if (!ui.prev || !app.boards[ui.prev.b.id] || ui.prev.b === board) return;
  const { b, id } = ui.prev;
  switchTo(b, {
    done: () => {
      if (id && board.state.cards[id]) {
        board.sel = id;
        scheduleRender();
      }
    },
  });
}
