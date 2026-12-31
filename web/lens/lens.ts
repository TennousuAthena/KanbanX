import { pauseAgent } from '../../core/actions.ts';
import { agentState } from '../../core/agents.ts';
import { oneLine } from '../../core/cards.ts';
import { checkItems } from '../../core/check.ts';
import { allBoards, app, board, inBoard, live, nameOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { inboxItems } from '../../core/inbox.ts';
import { emit } from '../../core/log.ts';
import { tellsOf } from '../../core/lookup.ts';
import { setStance, STANCE } from '../../core/stance.ts';
import { knowOf, toldSet } from '../../core/tells.ts';
import { inDay } from '../../core/time.ts';
import { did, undoOn } from '../../core/undo.ts';
import { shortT, uid } from '../../core/util.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { exitHistory } from '../canvas/timeline.ts';
import { tellDo } from '../cards/tell.ts';
import { $, $$ } from '../dom.ts';
import { openFile } from '../drawer/file.ts';
import { commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { cardAct } from '../main/actions.ts';
import { syncRoute } from '../main/route.ts';
import { closePop } from '../popover/pop.ts';
import { openRel } from '../popover/rel.ts';
import { openThread } from '../popover/thread.ts';
import { hasRecordedResults } from '../samples.ts';
import { paintPills } from '../sidebar/pills.ts';
import { ui } from '../state.ts';
import { putBefore } from '../ui/patch.ts';
import { clear, drop, show, together } from '../ui/show.svelte.ts';
import { tipHide } from '../ui/tips.ts';
import { say } from '../ui/toast.ts';
import { renderAway } from '../views/away.ts';
import { seeThen } from '../views/check.ts';
import { closeHelp } from '../views/help.ts';
import { endTour } from '../views/tour.ts';
import { switchTo } from '../wall/switch.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { tipOff } from '../wall/tip.ts';
import {
  boardRect,
  cardIn,
  drift,
  GLIDE,
  glide,
  lensAt,
  lensEnter,
  lensLeave,
  lensShot,
  lensSwap,
  restIn,
  RIDE_MAX,
  stillAll,
  TAB_AT,
  unitsOf,
  wasGone,
} from './glide.ts';
import { lensKnow, openPolicy } from './know.ts';
import { dayTabs, lensRes } from './results.ts';
import { lensRun } from './run.ts';
import { lensStuck, stuckDo } from './stuck.ts';
import { lensTale } from './tale.ts';
import { lensTodo, todoDo, todoKey, todoLater, todoList, todoMove } from './todo.ts';
import LensHead from './LensHead.svelte';

const LENS_DEF = {
  run: ['activity', '进行中', '各 agent 的当前任务。点击标题可在白板中定位'],
  todo: ['inbox', '待处理', '等待决策的事项，逐项处理；影响其他任务的优先'],
  stuck: ['卡住', '阻塞', '每行为一个阻塞源头，右侧为受影响的任务'],
  res: ['result', '今日结果', '提交的结果、完成的任务与作出的决策'],
  tale: ['rel', '上下游', '左侧为来源，右侧为受影响的内容。点击任一卡片可设为中心'],
};

/* 标题栏：名字、一句注释、几排选项、返回 */
export type SegView = {
  k: 'tab' | 'day' | 'scope';
  list: { v: string | number; ic?: string; t: string; n?: string | number; on: boolean }[];
};
export type HeadView = { back: boolean; ic: string; t: string; why: string; segs: SegView[] };

export const LENS_KEYS = ['run', 'stuck', 'todo', 'res'];

export const scope = () => (ui.lens.all || app.mode === 'wall' ? allBoards() : [board]);

export const each = (fn) => scope().map((b) => inBoard(b, () => fn(b)));

/* 一排选项里，高亮块从原来那格滑到现在这格 */
export function thumb(btn, was) {
  if (!btn || !was || CALM) return;
  const r = btn.getBoundingClientRect(),
    l = was.left - r.left,
    w = r.right - was.right;
  if (!r.width || Math.abs(l) + Math.abs(w) < 2) return;
  btn.animate(
    [
      { left: l.toFixed(1) + 'px', right: w.toFixed(1) + 'px' },
      { left: '0px', right: '0px' },
    ],
    { duration: 260, easing: GLIDE, pseudoElement: '::before' },
  );
}

export function openLens(k: string, o: Record<string, any> = {}) {
  if (k === 'know') {
    k = 'todo';
    o = { ...o, tab: 'know' };
  }
  if (k === 'tale' && !board.view.cards[o.id]) return;
  if (!o.keep && ui.lens && ui.lens.k === k && !o.cur && !o.day && !o.id && !o.tab && !('all' in o)) {
    closeLens();
    return;
  }
  if (!app.started || ui.tileDrag || (board.drag && board.drag.moved)) return;
  if (board.edit) commitEdit();
  closePop();
  closeSwitch();
  endTour();
  if (ui.help) closeHelp();
  if (!live() && k !== 'tale') exitHistory();
  tipOff();
  tipHide();
  const was = ui.lens,
    L = $('#lens'),
    shown = !L.hidden,
    tab = o.tab || 'act';
  if (was && was.k === k && k !== 'tale') {
    // 已经在这个视图里：只换里面那一件，不整个重来
    const nextAll = 'all' in o ? !!o.all : was.all,
      onlyCur = tab === was.tab && (!o.day || o.day === was.day) && nextAll === was.all;
    const turn = () => {
      Object.assign(ui.lens, { tab, cur: o.cur || null, day: o.day || ui.lens.day, all: nextAll });
      renderLens();
      syncRoute(onlyCur);
    };
    if (tab !== was.tab) lensSwap(TAB_AT.indexOf(tab) > TAB_AT.indexOf(was.tab) ? 1 : -1, turn);
    else {
      if (k === 'todo') {
        const a = todoList(),
          at = (x) => a.findIndex((y) => y.key === x);
        ui.lens.dir = at(o.cur) >= at(ui.lens.cur) ? 1 : -1;
      }
      turn();
    }
    return;
  }
  const shot = was && !CALM ? lensShot() : null,
    dir = o.side || (was ? Math.sign(lensAt(k) - lensAt(was.k)) || 1 : 1);
  ui.lens = {
    k,
    all: 'all' in o ? !!o.all : was ? was.all : false,
    cur: o.cur || null,
    late: was ? was.late : [],
    n: 0,
    day: o.day || (k === 'res' && hasRecordedResults() ? 'all' : 'd0'),
    tab,
    id: o.id || null,
    path: [],
  };
  ui.lensSeq++;
  board.sel = null;
  ui.hover = null;
  scheduleRender();
  stillAll(L);
  clear(L);
  L.hidden = false;
  L.style.pointerEvents = '';
  L.className = 'ls-' + k;
  if (shown) L.scrollTop = 0; // 刚显示出来的本来就在顶上；多写这一句会逼着整页先排一遍
  $('#app').classList.add('lens');
  renderAway();
  renderLens();
  if (shot) {
    lensLeave(shot, dir);
    lensEnter(dir, (x) => shot.at[x]);
  } else lensEnter(dir, boardRect, { cover: 1 });
  paintPills();
  syncRoute();
  L.focus({ preventScroll: true });
}

/* quick：接着要去别处（换看板、看某张卡），只淡出，不一张张退回 */
export function closeLens(quick?) {
  if (!ui.lens) return;
  const L = $('#lens'),
    my = ++ui.lensSeq,
    end = () => {
      if (my === ui.lensSeq && !ui.lens) {
        L.hidden = true;
        clear(L);
        L.style.pointerEvents = '';
        stillAll(L);
      }
    };
  if (document.activeElement && L.contains(document.activeElement)) (document.activeElement as any).blur();
  ui.lens = null;
  $('#app').classList.remove('lens');
  syncRoute(!!quick);
  paintPills();
  renderAway();
  scheduleRender();
  wasGone();
  stillAll(L);
  if (CALM) {
    end();
    return;
  }
  L.style.pointerEvents = 'none'; // 正在退场，点到的就是下面的白板
  if (quick) {
    L.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
    setTimeout(end, 150);
    return;
  }
  const allU = unitsOf(L);
  if (allU.length > 16) {
    L.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
    setTimeout(end, 150);
    return;
  }
  let n = 0;
  const U = allU.map((el) => {
    const f = n < RIDE_MAX && el.dataset.src && boardRect(el.dataset.src);
    if (f) n++;
    return [el, f, f && cardIn(el).getBoundingClientRect()];
  });
  L.animate([{}, { backgroundColor: 'transparent' }], {
    duration: 200,
    delay: 40,
    easing: 'ease-in-out',
    fill: 'both',
  });
  $('.ls-hd', L).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' });
  for (const [el, f, to] of U) {
    if (!f) {
      drift(el, -1, true);
      continue;
    }
    glide(cardIn(el), f, true, to);
    for (const x of restIn(el)) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: 'forwards' });
  } // 白板在菜单最左边，内容往右边退
  setTimeout(end, 310);
}

export function renderLens() {
  if (!ui.lens) return;
  if (ui.lens.day === 'away' && !app.away) ui.lens.day = 'd0';
  const L = $('#lens'),
    [ic, t, why0] = LENS_DEF[ui.lens.k],
    wall = app.mode === 'wall',
    why =
      ui.lens.k === 'todo'
        ? { act: why0, know: '无需处理，供了解', check: '尚未确认的决策，以及需要再次确认的事项' }[ui.lens.tab]
        : why0,
    know = ui.lens.k === 'todo' && ui.lens.tab === 'know',
    chk = ui.lens.k === 'todo' && ui.lens.tab === 'check',
    cnt = (k): ((b?: any) => number) =>
      k === 'run'
        ? () => board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length
        : k === 'stuck'
          ? () => graphOf(board.state).stuck.size
          : know
            ? () => tellsOf(board.state).length
            : chk
              ? () => checkItems(wall || ui.lens.all).length
              : k === 'todo'
                ? () => inboxItems(board.state).length
                : () => inDay(ui.lens.day, board.state).res.length;
  const tale = ui.lens.k === 'tale',
    f = cnt(ui.lens.k),
    sum = (f: (b?: any) => number) => scope().reduce((n, b) => n + inBoard(b, () => f(b)), 0),
    here = tale ? 0 : f(board),
    all = tale ? 0 : allBoards().reduce((n, b) => n + inBoard(b, () => f(b)), 0);
  if (!$('.ls-hd', L)) L.innerHTML = '<div class="ls-hd"></div><div class="ls-b"></div>';
  const segs = $$('.ls-hd .seg2', L).map((s) => {
    const x = $('.on', s);
    return x && x.getBoundingClientRect();
  });
  const todo = ui.lens.k === 'todo',
    pick = (k, list): SegView => ({ k, list });
  together(() => {
    show($('.ls-hd', L), LensHead, {
      back: ui.lens.path.length > 0,
      ic,
      t:
        ui.lens.k === 'res'
          ? { d0: '今日结果', d1: '昨日结果', d7: '近 7 天的结果', all: '全部结果', away: '上次查看后的结果' }[
              ui.lens.day
            ]
          : t,
      why,
      segs: [
        ...(todo
          ? [
              pick(
                'tab',
                [
                  ['act', '待决策', sum(() => inboxItems(board.state).length)],
                  ['know', '知会', sum(() => knowOf(board.state).length)],
                  ['check', '复核', sum(() => checkItems(wall || ui.lens.all).length)],
                ].map(([v, t, n]) => ({ v, t, n: n || '', on: ui.lens.tab === v })),
              ),
            ]
          : []),
        ...(ui.lens.k === 'res'
          ? [
              pick(
                'day',
                dayTabs().map(([v, t]) => ({ v, t, on: ui.lens.day === v })),
              ),
            ]
          : []),
        ...(wall || tale
          ? []
          : [
              pick('scope', [
                { v: 0, ic: bIcon(board), t: board.name, n: here, on: !ui.lens.all },
                { v: 1, ic: 'wall', t: '全部', n: all, on: ui.lens.all },
              ]),
            ]),
      ],
    } as HeadView);
    $$('.ls-hd .seg2', L).forEach((s, i, A) => {
      if (A.length === segs.length) thumb($('.on', s), segs[i]);
    });
    L.classList.toggle('know', know);
    let host = $('.ls-b', L);
    const mode = ui.lens.k + (know ? '/know' : chk ? '/check' : '');
    if (host._m !== mode) {
      if (host._m) {
        const n = host.cloneNode(false);
        host.after(n);
        drop(host);
        host = n;
      }
      host._m = mode;
    }
    (know ? lensKnow : { run: lensRun, stuck: lensStuck, todo: lensTodo, res: lensRes, tale: lensTale }[ui.lens.k])(
      host,
    );
  });
}

/* 按键更新一组元素：内容没变的不动，动画和输入框都不会被打断 */
export function keyed(host, list) {
  const old = Object.fromEntries([...host.children].map((e) => [e.dataset.key, e]));
  let at = null;
  together(() => {
    for (const { key, cls, src, C, m } of list) {
      let el = old[key];
      delete old[key];
      if (!el) {
        el = document.createElement('div');
        el.dataset.key = key;
      }
      if (el.className !== cls) el.className = cls;
      if (src && el.dataset.src !== src) el.dataset.src = src;
      const f = document.activeElement;
      if (!(el.contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName))) show(el, C, m);
      const next = at ? at.nextSibling : host.firstChild;
      if (next !== el) putBefore(host, el, next);
      at = el;
    }
  });
  for (const k in old) {
    drop(old[k]);
  }
}

/* ---------- 进行中：每个 agent 一格，看得到做到哪、刚做了什么、接着做什么 ---------- */
/* 这个 agent 最近几件事，说成短句 */
export function trail(a, n = 3) {
  const out = [];
  let seen = '';
  for (let i = board.log.length - 1; i >= 0 && out.length < n && board.log.length - i < 400; i--) {
    const e = board.log[i];
    if (e.by !== a) continue;
    const p = e.patch || {},
      nm = (x) => '「' + shortT(board.state.names[x] || '', 14) + '」';
    let t = '';
    if (e.type === 'place')
      t = `${{ question: '提问', result: '提交', assumption: '假设' }[e.card.kind] || '新增'}${nm(e.card.id)}`;
    else if (e.type === 'comment') t = '回复：' + oneLine(e.text, 20);
    else if (e.type === 'ack') t = '查看' + nm(e.id);
    else if (e.type === 'suggest') t = '建议修改' + nm(e.id);
    else if (e.type === 'update' && p.status)
      t = `${{ running: '开始', done: '完成', waiting: '等待决策', blocked: '等待', paused: '暂停', failed: '出错' }[p.status] || ''}${nm(e.id)}`;
    else if (e.type === 'update' && p.stepNote) t = `进行至「${p.stepNote}」`;
    if (!t.trim() || t === seen) continue;
    seen = t;
    out.push([e.t, t]);
  }
  return out;
}

export const RANK = { wait: 0, fail: 1, stuck: 1.5, run: 2, ext: 2.5, blocked: 3, off: 4, idle: 5 };

/* 高矮不一的卡片往上填满，不留空洞 */
export function packGrid(g) {
  const kids = [...g.children] as any[];
  const hs = kids.map((el) => Math.ceil((el.offsetHeight + 16) / 4));
  for (let i = 0; i < kids.length; i++) {
    if (kids[i]._n !== hs[i]) {
      kids[i]._n = hs[i];
      kids[i].style.gridRowEnd = 'span ' + hs[i];
    }
  }
}

/* ---------- 视角里的点击和按键 ---------- */
export function lensClick(e) {
  const q = (s) => e.target.closest(s);
  let b;
  const on = (x) => app.boards[x.dataset.b] || board;
  if (q('[data-ask]')) return false;
  if ((b = q('[data-tab]'))) {
    const v = b.dataset.tab;
    if (v !== ui.lens.tab)
      lensSwap(TAB_AT.indexOf(v) > TAB_AT.indexOf(ui.lens.tab) ? 1 : -1, () => {
        ui.lens.tab = v;
        ui.lens.cur = null;
        $('#lens').scrollTop = 0;
        renderLens();
        syncRoute();
      });
    return true;
  }
  if ((b = q('[data-told]'))) {
    const t = on(b),
      m = inBoard(t, () => tellDo(b.dataset.told, b.dataset.v));
    app.wallDirty = true;
    renderLens();
    if (m)
      say(m, () => {
        undoOn(t);
        if (ui.lens) renderLens();
      });
    return true;
  }
  if (q('[data-knowall]')) {
    const done = scope()
      .map((t) =>
        inBoard(t, () => {
          const ids = knowOf(board.state).map((n) => n.id);
          if (!ids.length) return null;
          const go = (v) => ids.forEach((nid) => toldSet(nid, v));
          go('ok');
          did(
            '全部已知悉',
            () => go('new'),
            () => go('ok'),
          );
          return t;
        }),
      )
      .filter(Boolean);
    app.wallDirty = true;
    renderLens();
    say('已全部标记为知悉', () => {
      done.forEach(undoOn);
      if (ui.lens) renderLens();
    });
    return true;
  }
  if ((b = q('[data-sdo]'))) {
    stuckDo(on(b), b.dataset.sid, b.dataset.sdo);
    return true;
  }
  if (q('[data-more]')) {
    ui.lens.more = !ui.lens.more;
    renderLens();
    return true;
  }
  if ((b = q('[data-wide]'))) {
    ui.lens.wide = { ...ui.lens.wide, [b.dataset.wide]: 1 };
    renderLens();
    return true;
  }
  if (q('[data-taleback]')) {
    ui.lens.id = ui.lens.path.pop();
    ui.lens.wide = null;
    renderLens();
    syncRoute();
    return true;
  }
  if ((b = q('[data-tale]'))) {
    if (b.dataset.tale !== ui.lens.id) {
      ui.lens.path.push(ui.lens.id);
      ui.lens.id = b.dataset.tale;
      ui.lens.wide = null;
      $('#lens').scrollTop = 0;
      renderLens();
      syncRoute();
    }
    return true;
  }
  if ((b = q('[data-addrel]'))) {
    const id = b.dataset.addrel;
    closeLens(true);
    switchTo(board, { card: id, done: () => openRel(id, true) });
    return true;
  }
  if ((b = q('[data-todo2]'))) {
    const t = on(b),
      id = b.dataset.todo2;
    closeLens(true);
    switchTo(t, { card: id, done: () => openThread({ card: id, ph: '希望采用什么方案？' }) });
    return true;
  }
  if (q('[data-policy]')) {
    openPolicy();
    return true;
  }
  if ((b = q('[data-stance]'))) {
    setStance(b.dataset.stance);
    renderLens();
    say('已调整为' + STANCE[b.dataset.stance][0], true);
    return true;
  }
  if ((b = q('[data-then]'))) {
    const k = ui.lens.cur,
      t = app.boards[k.split('/')[0]];
    seeThen(t, b.dataset.then);
    return true;
  }
  if ((b = q('[data-day]'))) {
    const v = b.dataset.day,
      at = (x) => dayTabs().findIndex((d) => d[0] === x);
    if (v !== ui.lens.day)
      lensSwap(at(v) > at(ui.lens.day) ? 1 : -1, () => {
        ui.lens.day = v;
        $('#lens').scrollTop = 0;
        renderLens();
        syncRoute();
      });
    return true;
  }
  if ((b = q('[data-scope]'))) {
    const v = b.dataset.scope === '1',
      go = () => {
        ui.lens.all = v;
        ui.lens.cur = null;
        renderLens();
        syncRoute();
      };
    if (v === ui.lens.all) return true;
    if (ui.lens.k === 'todo') {
      ui.lens.dir = v ? 1 : -1;
      go();
    } else lensSwap(v ? 1 : -1, go);
    return true;
  }
  if ((b = q('[data-to]'))) {
    const a = todoList();
    ui.lens.dir = a.findIndex((x) => x.key === b.dataset.to) > a.findIndex((x) => x.key === ui.lens.cur) ? 1 : -1;
    ui.lens.cur = b.dataset.to;
    renderLens();
    syncRoute(true);
    return true;
  }
  if ((b = q('[data-mv]'))) {
    todoMove(+b.dataset.mv);
    return true;
  }
  if (q('[data-late]')) {
    todoLater();
    return true;
  }
  if ((b = q('[data-do]'))) {
    todoDo(b.dataset.do, b.dataset.v);
    return true;
  }
  if ((b = q('[data-todo]'))) {
    const t = on(b),
      id = b.dataset.todo,
      it = inBoard(t, () => inboxItems(board.state).find((x) => x.id === id));
    if (t !== board && !ui.lens.all) ui.lens.all = true;
    openLens('todo', { cur: it ? todoKey(t, it) : ' ' });
    return true;
  }
  if ((b = q('[data-lp]'))) {
    const t = on(b);
    inBoard(t, () => pauseAgent(b.dataset.lp));
    if (t !== board)
      say(
        inBoard(t, () => nameOf(b.dataset.lp) + (board.state.meta[b.dataset.lp].paused ? '已暂停' : '已继续')),
        () => undoOn(t),
      );
    app.wallDirty = true;
    renderLens();
    return true;
  }
  if ((b = q('[data-lt2]'))) {
    const t = on(b),
      a = b.dataset.lt2;
    closeLens(true);
    switchTo(t, { fit: true, done: () => openThread({ lane: a }) });
    return true;
  }
  if ((b = q('[data-goto]'))) {
    const t = on(b);
    closeLens(true);
    switchTo(t, { fit: true });
    return true;
  }
  if ((b = q('[data-file]'))) {
    openFile(b.dataset.id, +b.dataset.file, on(b));
    return true;
  }
  if ((b = q('[data-go]'))) {
    const t = on(b),
      id = b.dataset.go;
    closeLens(true);
    if (id) switchTo(t, { card: id });
    else switchTo(t, { fit: true, done: () => b.dataset.lane && openThread({ lane: b.dataset.lane }) });
    return true;
  }
  if ((b = q('[data-act]')) && b.dataset.b) {
    inBoard(on(b), () => cardAct(b));
    if (on(b) !== board && b.dataset.act === 'review') say('已认可', () => undoOn(on(b)));
    app.wallDirty = true;
    renderLens();
    return true;
  }
  return false;
}

export function lensKey(e) {
  const k = e.key.toLowerCase(),
    t = e.target,
    hit = (f) => {
      e.preventDefault();
      f();
      return true;
    },
    inp = /^(INPUT|TEXTAREA)$/.test(t.tagName);
  if (inp) {
    if (k === 'escape') return hit(() => t.blur());
    if (k !== 'enter' || !t.value.trim()) return true;
    if (t.dataset.say)
      return hit(() => {
        const v = t.value.trim();
        t.blur();
        todoDo(t.dataset.say, v);
      });
    if (t.dataset.give)
      return hit(() => {
        const [bid, a] = t.dataset.give.split('/'),
          v = t.value.trim();
        t.value = '';
        t.blur();
        giveNew(app.boards[bid], a, v);
      });
    return true;
  }
  if (e.metaKey || e.ctrlKey) {
    if (k === 'z' && ui.lens.back)
      return hit(() => {
        const b = app.boards[ui.lens.back.split('/')[0]],
          key = ui.lens.back;
        ui.lens.back = null;
        if (b) undoOn(b);
        ui.lens.cur = key;
        app.wallDirty = true;
        renderLens();
      });
    return false;
  }
  if (e.altKey) return false;
  if (k === 'escape') return hit(() => closeLens());
  if (ui.lens.k === 'tale' && (k === 'backspace' || k === 'arrowleft') && ui.lens.path.length)
    return hit(() => {
      ui.lens.id = ui.lens.path.pop();
      ui.lens.wide = null;
      renderLens();
      syncRoute();
    });
  if (ui.lens.k === 'todo' && ui.lens.tab !== 'know') {
    if (/^[1-9]$/.test(k))
      return hit(() => {
        const x = $$('.td:not([inert]) .bo')[+k - 1];
        if (x) x.click();
      });
    if (k === 'enter' && !t.closest('button'))
      return hit(() => {
        const x = $('.td:not([inert]) .bo.rec') || $('.td:not([inert]) .bo');
        if (x) x.click();
      });
    if (k === 'arrowright' || k === 'j') return hit(() => todoMove(1));
    if (k === 'arrowleft' || k === 'k') return hit(() => todoMove(-1));
    if (k === 's') return hit(todoLater);
    if (k === 'c' || k === '/')
      return hit(() => {
        const x = $('.td:not([inert]) .td-say input');
        if (x) x.focus();
      });
  } else if (/^[1234]$/.test(k)) return hit(() => openLens(LENS_KEYS[+k - 1]));
  return (
    ['f', 'n', 'l', 'e', 'p', 'g', 'r', '[', ']', '=', '-', '+', ' ', 'backspace', 'delete'].includes(k) &&
    !t.closest('button')
  ); // 白板上的单键在这里不起作用
}

/* 直接派一个活 */
function giveNew(b, a, text) {
  inBoard(b, () => {
    const id = uid('u'),
      go = () =>
        emit({
          type: 'place',
          by: 'user',
          card: {
            id,
            kind: 'plan',
            lane: a,
            agent: a,
            status: 'todo',
            title: shortT(text, 40),
            short: shortT(text, 12),
            edited: { at: Date.now(), fields: ['new'] },
          },
        });
    go();
    did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go);
  });
  app.wallDirty = true;
  renderLens();
  say('已分配给' + inBoard(b, () => nameOf(a)), () => undoOn(b));
}
