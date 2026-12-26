import Thread from './Thread.svelte';
import { app, board, live } from '../../core/context.ts';
import { kindInfo } from '../../core/labels.ts';
import { emit, setRead } from '../../core/log.ts';
import { laneThreads, openOnly, threadsOf, toOf } from '../../core/threads.ts';
import { did } from '../../core/undo.ts';
import { last, uid } from '../../core/util.ts';
import { CAM, flyLane, focusCard, inView } from '../canvas/camera.ts';
import { redraw } from '../canvas/cards.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { $ } from '../dom.ts';
import { message } from '../drawer/comments.ts';
import { autosize, commitEdit } from '../edit/form.ts';
import { lvOn } from '../live/live.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar } from '../ui/views.ts';
import { switchTo } from '../wall/switch.ts';
import { closePop, openPop, placePop } from './pop.ts';

export function openThread(o) {
  if (!live() || app.inBack) return;
  if (app.mode === 'wall') {
    switchTo(board, { card: o.card, side: 130, done: () => openThread(o) });
    return;
  }
  if (board.edit) commitEdit();
  if (o.card) reveal(o.card);
  const open = openOnly(o.card ? threadsOf(board.state, o.card) : laneThreads(board.state, o.lane));
  const own = open.filter((t) => (t.part || null) === (o.part || null));
  const tid = o.tid || (!o.ph && own.length ? last(own).id : null);
  const key = `th:${o.card || o.lane}:${o.part || ''}`;
  let dy = 0;
  if (o.el && o.card && board.els[o.card])
    dy = (o.el.getBoundingClientRect().top - board.els[o.card].getBoundingClientRect().top) / CAM.z - 20;
  const el = openPop({
    key,
    cls: 'thread',
    side: o.card ? 'side' : 'below',
    dy,
    anchor: o.card ? { card: o.card } : { lane: o.lane },
    th: {
      card: o.card || null,
      lane: o.lane || null,
      part: o.part || null,
      label: o.label || null,
      to: tid ? board.state.threads[tid].to : toOf(o),
      tid,
      ph: o.ph || null,
      all: !o.part,
      key,
    },
    draw: renderThread,
  });
  if (!el) return;
  if (o.card) {
    board.sel = o.card;
    scheduleRender();
  }
  const ta = $('textarea', el);
  ta.value = board.drafts[key] || '';
  autosize(ta);
  placePop();
  ta.focus({ preventScroll: true });
}

export const threadShown = (t) =>
  !!(
    board.pop &&
    board.pop.th &&
    (t.card ? board.pop.th.card === t.card : board.pop.th.lane === t.lane) &&
    (board.pop.th.all || board.pop.th.part === t.part)
  );

export function openTid(tid) {
  const t = board.state.threads[tid];
  if (!t) return;
  if (t.card) {
    if (!board.state.cards[t.card]) return;
    if (!inView(t.card, 30) || CAM.z < 0.7) focusCard(t.card, false, 130);
    openThread({ card: t.card, part: t.part, label: t.label, tid });
  } else {
    flyLane(t.lane);
    openThread({ lane: t.lane, tid });
  }
}

function markRead(t) {
  if ((board.read[t.id] || 0) === t.msgs.length) return;
  setRead(t.id, t.msgs.length);
  if (t.card) redraw(t.card);
  else scheduleRender();
}

/* 等着谁回：在线就画三个点，离线、暂停的写明 */
const waiting = (t) => ({
  who: avatar(t.to, true),
  t: board.state.meta[t.to].paused ? '已暂停，恢复后回复' : app.live && !lvOn(t.to) ? '当前离线，上线后将查看' : '',
});
const talkOf = (t) => ({
  id: t.id as string,
  open: t.status === 'open',
  label: (t.label || '') as string,
  msgs: t.msgs.map((m) => message(m, true)),
  wait: last(t.msgs).by === 'user' && board.agentIds.includes(t.to) && t.status === 'open' ? waiting(t) : null,
});

function quickOf(h) {
  const t = h.tid && board.state.threads[h.tid];
  if (t && last(t.msgs).by === 'user') return [];
  const c = h.card && board.state.cards[h.card];
  if (!c) return board.laneDef[h.lane].agent ? [board.state.meta[h.lane].paused ? '继续' : '暂停'] : [];
  const asked = threadsOf(board.state, c.id)
      .filter((x) => !h.part || x.part === h.part)
      .flatMap((x) => x.msgs.map((m) => m.text)),
    fresh = (a) => a.filter((x) => !asked.includes(x)).slice(0, 3);
  if (h.part)
    return fresh(
      h.part.startsWith('step:')
        ? ['执行原因是什么？', '跳过此步骤']
        : /^(bar|metric)/.test(h.part)
          ? ['此数值的依据是什么？']
          : [],
    );
  if (c.kind === 'assumption' && c.status === 'rejected') return ['按晚划分', '再按年龄分层'];
  return fresh([
    ...(board.qa[c.id] || []).map((x) => x[0]),
    ...({
      activity: c.status === 'done' ? ['重做'] : c.status === 'paused' ? ['继续'] : ['暂停'],
      plan: ['优先处理'],
      result: ['重做'],
      decision: ['理由是什么？'],
      assumption: ['理由是什么？'],
    }[c.kind] || []),
  ]);
}

export type ThreadView = ReturnType<typeof threadView>;
function threadView(h, shown, rest: number) {
  const c = h.card && board.state.cards[h.card],
    t = h.tid && board.state.threads[h.tid],
    many = shown.some((x) => x.status === 'open'),
    lane = h.lane && board.laneDef[h.lane];
  return {
    ic: c ? kindInfo(c)[0] : 'comment',
    who: lane && lane.agent ? avatar(h.lane, true) : null,
    t: (c ? c.title || c.text : board.state.meta[h.lane].title) as string,
    card: (h.card || '') as string,
    list: shown.map(talkOf),
    rest,
    ctx: t
      ? many
        ? { t: t.label ? '回复 ' + t.label : '回复', reply: true }
        : null
      : h.label
        ? { t: h.label as string, reply: false }
        : null,
    quick: quickOf(h) as string[],
    ph: (h.ph || (t ? '回复…' : h.lane ? '留言…' : '评论…')) as string,
    to: t ? avatar(t.to || 'board', true) : null,
    pick: board.agentIds.map((a) => ({ a, on: h.to === a, who: avatar(a, true) })),
    memo: !h.to,
  };
}

export function renderThread() {
  if (!board.pop || !board.pop.th) return;
  const h = board.pop.th;
  if ((h.card && !board.state.cards[h.card]) || (h.lane && !board.laneDef[h.lane])) {
    closePop();
    return;
  } // 卡删了，或者这条线撤掉了
  const scope = (h.card ? threadsOf(board.state, h.card) : laneThreads(board.state, h.lane)).sort(
      (a, b) => a.at - b.at,
    ),
    shown = scope.filter((t) => h.all || t.part === h.part),
    t = h.tid && board.state.threads[h.tid];
  if (h.tid && (!t || t.gone || t.status !== 'open')) h.tid = null;
  const el = $('#pop'),
    m = threadView(h, shown, scope.length - shown.length),
    seen = JSON.stringify([m.list, m.rest]);
  show(el, Thread, m);
  if (h.seen !== seen) {
    const L = $('.th-list', el);
    L.scrollTop = L.scrollHeight; // 有新的就滚到最下面
    h.seen = seen;
  }
  shown.forEach(markRead);
}

export function sendComment(text) {
  const h = board.pop && board.pop.th;
  text = String(text || '').trim();
  if (!h || !text) return;
  if (!h.tid) h.tid = uid('t');
  const fresh = !board.state.threads[h.tid];
  emit({
    type: 'comment',
    by: 'user',
    tid: h.tid,
    text,
    ...(fresh ? { card: h.card, lane: h.lane, part: h.part, label: h.label, to: h.to } : {}),
  });
  h.ph = null;
  delete board.drafts[h.key];
  const ta = $('#pop textarea');
  ta.value = '';
  autosize(ta);
  renderThread();
  ta.focus({ preventScroll: true });
}

export function popClick(b) {
  const h = board.pop && board.pop.th,
    k = b.dataset.pop,
    tid = b.dataset.tid;
  if (k === 'close') closePop();
  if (!h) return;
  if (k === 'send') sendComment($('#pop textarea').value);
  if (k === 'quick') sendComment(b.textContent);
  if (k === 'new') {
    h.tid = null;
    renderThread();
    $('#pop textarea').focus({ preventScroll: true });
  }
  if (k === 'unpart') {
    h.part = h.label = null;
    h.all = true;
    renderThread();
  }
  if (k === 'all') {
    h.all = true;
    renderThread();
  }
  if (k === 'to') {
    h.to = b.dataset.v || null;
    renderThread();
  }
  if (k === 'solve') {
    const to = board.state.threads[tid].status === 'open' ? 'resolved' : 'open',
      go = (v) => emit({ type: 'thread', by: 'user', tid, patch: { status: v } });
    go(to);
    did(
      to === 'open' ? '重新打开' : '解决',
      () => go(to === 'open' ? 'resolved' : 'open'),
      () => go(to),
    );
    renderThread();
  }
  if (k === 'del') {
    const go = (v) => emit({ type: 'thread', by: 'user', tid, patch: { gone: v } });
    go(true);
    did(
      '删除评论',
      () => go(false),
      () => go(true),
    );
    say('已删除', true);
    renderThread();
  }
}
