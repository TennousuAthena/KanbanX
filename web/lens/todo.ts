import {
  gaveNeed,
  nudgeTask,
  pauseTask,
  resolveImpact,
  retryTask,
  userAnswer,
  userAssume,
  userReview,
  userSuggest,
} from '../../core/actions.ts';
import { endCall, whenPicks } from '../../core/calls.ts';
import { checkItems, CK_ZH, ckUse } from '../../core/check.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { inboxItems } from '../../core/inbox.ts';
import { act, emit, setRead, snapshot } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { did, undoOn } from '../../core/undo.ts';
import { shortT, uid } from '../../core/util.ts';
import { $$ } from '../dom.ts';
import { CALM } from '../env.ts';
import { syncRoute } from '../main/route.ts';
import { elsewhere } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { drop, show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { checkDo, checkEnd, checkGo } from '../views/check.ts';
import { focusView } from './focus.ts';
import { each, renderLens, scope } from './lens.ts';
import Focus from './Focus.svelte';
import TodoDots from './TodoDots.svelte';
import TodoEnd from './TodoEnd.svelte';
import TodoFoot from './TodoFoot.svelte';

/* ---------- 待处理：一次只看一件，处理完自动到下一件 ---------- */
export const todoKey = (b, it) => `${b.id}/${it.cid || it.tid || it.id}/${it.k}`;

export function todoList() {
  const late = ui.lens.late,
    rows = each((b) =>
      (ui.lens.tab === 'check' ? checkItems(ui.lens.all || app.mode === 'wall') : inboxItems(board.state)).map(
        (it) => ({
          ...it,
          b,
          key: todoKey(b, it),
        }),
      ),
    )
      .flat()
      .sort((x, y) => x.pr - y.pr || x.at - y.at);
  // 到点的先说；其余同一块看板的挨着，急的那块在前。一块过完再换下一块，不用来回想
  if (scope().length > 1) {
    const best: Record<string, number> = {};
    rows.forEach((x, i) => {
      if (x.k !== 'call' && !(x.b.id in best)) best[x.b.id] = i;
    });
    rows.sort(
      (x, y) =>
        +(y.k === 'call') - +(x.k === 'call') ||
        (best[x.b.id] ?? 0) - (best[y.b.id] ?? 0) ||
        x.pr - y.pr ||
        x.at - y.at,
    );
  }
  return [
    ...rows.filter((x) => !late.includes(x.key)),
    ...rows.filter((x) => late.includes(x.key)).sort((x, y) => late.indexOf(x.key) - late.indexOf(y.key)),
  ];
}

export const TODO_ZH = {
  ...CK_ZH,
  call: '已到期',
  question: '待决策',
  need: '待提供',
  failed: '出错',
  stuck: '无进展',
  impact: '是否重做',
  suggest: '建议',
  assumption: '假设',
  reply: '回复',
  result: '新结果',
};

export type DotsView = { at: number; list: { key: string; k: string; ic: string; t: string }[] };
export type FootView = {
  b: string;
  id: string;
  lane: string;
  prev: boolean;
  next: boolean;
  late: boolean;
  hint: string;
} | null;
export type EndView = {
  who: AvatarView[];
  t: string;
  d: string;
  more?: number;
  stance?: { k: string; ic: string; t: string; d: string; on: boolean }[];
  hint?: string;
};

const dotsView = (a, i): DotsView => ({
  at: i,
  list: a.map((x) => ({ key: x.key, k: x.k, ic: x.ic, t: `${TODO_ZH[x.k] || x.label} · ${shortT(x.t, 18)}` })),
});
const footView = (a, i): FootView =>
  a[i]
    ? {
        b: a[i].b.id,
        id: a[i].id || '',
        lane: a[i].lane || '',
        prev: i > 0,
        next: i < a.length - 1,
        late: a.length > 1,
        hint:
          ui.lens.tab === 'check'
            ? '数字键选择，S 移至最后，⌘Z 撤回上一项'
            : '数字键选择，回车采用推荐方案，S 移至最后',
      }
    : null;
const endView = (): EndView => ({
  who: scope()
    .flatMap((b) => inBoard(b, () => board.agentIds.map((x) => avatar(x, false, '', 'excited'))))
    .slice(0, 7),
  t: '已全部处理',
  d: `${ui.lens.n ? `本次共处理 ${ui.lens.n} 项。` : ''}新的事项将显示在此处及左侧栏。`,
  more: ui.lens.all || app.mode === 'wall' ? 0 : elsewhere(),
});

export function lensTodo(host) {
  const a = todoList();
  let i = a.findIndex((x) => x.key === ui.lens.cur);
  const was = ui.lens.i ?? 0;
  if (i < 0) {
    i = Math.min(was, a.length - 1);
    if (i >= 0 && ui.lens.late.includes(a[i].key) && a.some((x) => !ui.lens.late.includes(x.key))) i = 0;
  }
  ui.lens.i = Math.max(0, i);
  ui.lens.cur = i >= 0 ? a[i].key : null;
  if (!host._td) {
    host.innerHTML = '<div class="td-dots ls-x"></div><div class="td-w"></div><div class="td-ft ls-x"></div>';
    host._td = 1;
  }
  const [dots, w, ft] = host.children,
    cur = a[i],
    old = $$('.td', w).find((x) => !x.inert); // 正在退场的不算
  show(dots, TodoDots, dotsView(a, i));
  show(ft, TodoFoot, footView(a, i));
  if (!cur) {
    const m = ui.lens.tab === 'check' ? checkEnd() : endView();
    if (old && old.dataset.key === 'end') {
      show(old, TodoEnd, m);
      return;
    }
    if (old) drop(old);
    const el = document.createElement('div');
    el.className = 'td end';
    el.dataset.key = 'end';
    show(el, TodoEnd, m);
    w.append(el);
    if (!CALM && ui.lens.n)
      el.animate(
        [
          { opacity: 0, transform: 'translateY(14px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.1)' },
      );
    return;
  }
  const m = inBoard(cur.b, () => focusView(cur));
  if (old && old.dataset.key === cur.key) {
    const f = document.activeElement;
    if (!(old.contains(f) && f.tagName === 'INPUT')) show(old, Focus, m);
    return;
  }
  const el = document.createElement('div');
  el.className = 'td tk-' + cur.k;
  el.dataset.key = cur.key;
  el.dataset.src = cur.b.id + '/' + cur.id;
  show(el, Focus, m);
  const dir = ui.lens.dir || 1;
  ui.lens.dir = 0;
  if (old && !CALM) {
    // 处理完的往上收走，翻看的左右滑开
    const r = old.getBoundingClientRect(),
      q = w.getBoundingClientRect();
    Object.assign(old.style, {
      position: 'absolute',
      left: r.left - q.left + 'px',
      top: r.top - q.top + 'px',
      width: r.width + 'px',
      pointerEvents: 'none',
    });
    old.removeAttribute('data-src');
    old.inert = true;
    old.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: ui.lens.did ? 'translateY(-60px) scale(.94)' : `translateX(${-dir * 90}px)` },
      ],
      { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' },
    ).onfinish = () => drop(old);
    el.animate(
      [
        { opacity: 0, transform: ui.lens.did ? 'translateY(26px)' : `translateX(${dir * 90}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, delay: 60, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' },
    );
  } else if (old) drop(old);
  ui.lens.did = false;
  w.append(el);
  if (old) w.scrollTop = 0;
  app.wallDirty = true;
  app.wallAt = 0; // 左栏也跟着标出现在是哪件
}

/* 在这里做的每件事都能撤，撤了它会回到眼前 */
export function todoDo(k, v) {
  const cur = ui.lens && ui.lens.k === 'todo' && todoList().find((x) => x.key === ui.lens.cur);
  if (!cur) return;
  const { b, id, tid } = cur,
    key = cur.key;
  let msg = '';
  if (ui.lens.tab === 'check') {
    if (['edit', 'swap', 'go'].includes(v) && k === 'ck') return checkGo(cur, v);
    msg = inBoard(b, () => checkDo(cur, k, v));
    if (!msg) return;
    const q = (n) =>
      inBoard(b, () => {
        if (['old', 'spot'].includes(cur.k)) ckUse(cur.k, n);
      });
    q(1);
    ui.lens.n++;
    ui.lens.did = true;
    ui.lens.cur = null;
    ui.lens.back = key;
    app.wallDirty = true;
    renderLens();
    say(
      msg,
      v === 'down'
        ? false
        : () => {
            undoOn(b);
            q(-1);
            ui.lens && ((ui.lens.cur = key), (ui.lens.n = Math.max(0, ui.lens.n - 1)), renderLens());
          },
    );
    return;
  }
  const post = (text, o?) =>
    emit({
      type: 'comment',
      by: 'user',
      tid: (o && o.tid) || uid('t'),
      text,
      ...(o && o.tid
        ? {}
        : { card: id, part: null, label: null, to: agentOf(board.state.cards[id]) || board.agentIds[0] }),
    });
  inBoard(b, () => {
    const c = board.state.cards[id];
    if (id && !c && k !== 'called') return;
    if (k === 'answer') {
      const i = /^\d+$/.test(v) && c.options[+v] ? +v : -1;
      userAnswer(id, i, String(v));
      msg = '已决定：' + shortT(i < 0 ? v : c.options ? c.options[i].label : v, 16);
    }
    if (k === 'called') {
      const x = board.state.calls[cur.cid],
        at = v === 'later' ? whenPicks().find((p) => p[0] === '明天早上')[1] : 0;
      endCall(cur.cid, v === 'later' ? 'wait' : v, at);
      msg = v === 'later' ? '将于明天提醒' : v === 'drop' ? '已取消提醒' : x.whole ? '已恢复' : '已完成';
    }
    if (k === 'gave') {
      gaveNeed(id);
      msg = '已提供';
    }
    if (k === 'cant') {
      post(v);
      msg = '已告知';
    }
    if (k === 'assume') {
      userAssume(id, true);
      msg = '已确认';
    }
    if (k === 'deny') {
      const s0 = snapshot(id);
      act('reject', id, { status: 'rejected' });
      post(v);
      did(
        '否决',
        () => emit({ type: 'restore', by: 'user', ...s0 }),
        () => act('reject', id, { status: 'rejected' }),
      );
      msg = '已告知';
    }
    if (k === 'fix' || k === 'ask' || k === 'tell') {
      if (k === 'tell') {
        if (c.quietAt) nudgeTask(id, 1);
        else retryTask(id, 1);
      }
      post(v);
      msg = k === 'ask' ? '已提问，收到回复后将再次显示' : '已告知';
    }
    if (k === 'review') {
      userReview(id, 'ok');
      msg = '已认可';
    }
    if (k === 'sg') {
      userSuggest(id, v === '1');
      msg = v === '1' ? '已采纳' : '未采纳';
    }
    if (k === 'impact') {
      resolveImpact(id, v);
      msg = v === 'redo' ? '已安排重做' : '已标记为无需重做';
    }
    if (k === 'nudge') {
      nudgeTask(id, v);
      msg = v === 'again' ? '已从此步骤重新执行' : '已催办';
    }
    if (k === 'stop') {
      pauseTask(id);
      msg = '已暂停';
    }
    if (k === 'retry') {
      retryTask(id, v);
      msg = v === 'skip' ? '已跳过' : '已安排重试';
    }
    if (k === 'reply') {
      post(v, { tid });
      setRead(tid, board.state.threads[tid].msgs.length);
      msg = '已回复';
    }
    if (k === 'solve') {
      setRead(tid, board.state.threads[tid].msgs.length);
      const go = (x) => emit({ type: 'thread', by: 'user', tid, patch: { status: x } });
      go('resolved');
      did(
        '解决',
        () => go('open'),
        () => go('resolved'),
      );
      msg = '已关闭';
    }
  });
  ui.lens.n++;
  ui.lens.did = true;
  ui.lens.cur = null;
  ui.lens.late = ui.lens.late.filter((x) => x !== key);
  ui.lens.back = key;
  app.wallDirty = true;
  renderLens();
  say(
    msg,
    ['reply', 'ask', 'fix', 'tell', 'cant'].includes(k)
      ? false
      : () => {
          undoOn(b);
          ui.lens && ((ui.lens.cur = key), (ui.lens.n = Math.max(0, ui.lens.n - 1)), renderLens());
        },
  );
}

export function todoMove(d) {
  const a = todoList(),
    i = a.findIndex((x) => x.key === ui.lens.cur) + d;
  if (!a[i]) return;
  ui.lens.dir = d;
  ui.lens.cur = a[i].key;
  renderLens();
  syncRoute(true);
}

export function todoLater() {
  const a = todoList(),
    i = a.findIndex((x) => x.key === ui.lens.cur);
  if (a.length < 2) return;
  const key = ui.lens.cur;
  ui.lens.cur = (a[i + 1] || a[0]).key;
  ui.lens.late = [...ui.lens.late.filter((x) => x !== key), key];
  ui.lens.dir = 1;
  renderLens();
  syncRoute(true);
  say('已移至最后');
}
