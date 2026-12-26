import { what } from '../../core/cards.ts';
import { app, board, live, nameOf } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { emit, setRead } from '../../core/log.ts';
import { laneThreads, openOnly, threadsOf, toOf } from '../../core/threads.ts';
import { did } from '../../core/undo.ts';
import { esc, last, uid } from '../../core/util.ts';
import { CAM, flyLane, focusCard, inView } from '../canvas/camera.ts';
import { redraw } from '../canvas/cards.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { $ } from '../dom.ts';
import { msgHTML } from '../drawer/detail.ts';
import { autosize, commitEdit } from '../edit/form.ts';
import { lvOn } from '../live/live.ts';
import { av } from '../mates/face.ts';
import { closePop, openPop, placePop } from './pop.ts';
import { setHTML } from '../ui/patch.ts';
import { say } from '../ui/toast.ts';
import { switchTo } from '../wall/switch.ts';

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
    html: `<div class="pop-hd"><span class="pop-t"></span>${o.card ? `<button class="mini" data-ask="" data-id="${o.card}" title="打开对话" data-why="在右侧对话中进一步了解">${icon('chat')}</button>` : ''}<button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div><div class="th-list"></div><div class="th-new"><div class="th-top"></div><textarea rows="1"></textarea><div class="th-bar"></div></div>`,
  });
  if (!el) return;
  if (o.card) {
    board.sel = o.card;
    scheduleRender();
  }
  const ta = $('textarea', el);
  ta.value = board.drafts[key] || '';
  renderThread();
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

function threadHTML(t) {
  const wait = last(t.msgs).by === 'user' && board.agentIds.includes(t.to) && t.status === 'open';
  return (
    `<div class="th${t.status === 'open' ? '' : ' closed'}"><div class="th-hd">${t.label ? `<span class="at" title="${esc(t.label)}">${esc(t.label)}</span>` : ''}<button class="mini" data-pop="solve" data-tid="${t.id}" title="${t.status === 'open' ? '解决' : '重新打开'}">${icon(t.status === 'open' ? 'done' : 'undo')}</button><button class="mini" data-pop="del" data-tid="${t.id}" title="删除">${icon('trash')}</button></div>` +
    t.msgs
      .map((m) => {
        const c = m.ref && board.state.cards[m.ref];
        return (
          msgHTML(m).replace(/<\/div>$/, '') +
          (c
            ? `<button class="ref" data-focus="${c.id}">${icon(kindInfo(c)[0])}${esc(what(c))}${icon('go')}</button>`
            : '') +
          '</div>'
        );
      })
      .join('') +
    (wait
      ? `<div class="msg">${av(t.to, true)}${board.state.meta[t.to].paused ? '<div class="mt">已暂停，恢复后回复</div>' : app.live && !lvOn(t.to) ? '<div class="mt">当前离线，上线后将查看</div>' : '<div class="dots" title="正在查看"><i></i><i></i><i></i></div>'}</div>`
      : '') +
    '</div>'
  );
}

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

export function renderThread() {
  if (!board.pop || !board.pop.th) return;
  const h = board.pop.th,
    el = $('#pop'),
    c = h.card && board.state.cards[h.card];
  if ((h.card && !c) || (h.lane && !board.laneDef[h.lane])) {
    closePop();
    return;
  } // 卡删了，或者这条线撤掉了
  const scope = (h.card ? threadsOf(board.state, h.card) : laneThreads(board.state, h.lane)).sort(
      (a, b) => a.at - b.at,
    ),
    shown = scope.filter((t) => h.all || t.part === h.part),
    rest = scope.length - shown.length;
  if (
    h.tid &&
    (!board.state.threads[h.tid] || board.state.threads[h.tid].gone || board.state.threads[h.tid].status !== 'open')
  )
    h.tid = null;
  setHTML(
    $('.pop-t', el),
    (c ? icon(kindInfo(c)[0]) : board.laneDef[h.lane].agent ? av(h.lane, true) : icon('comment')) +
      esc(c ? c.title || c.text : board.state.meta[h.lane].title),
  );
  const list = $('.th-list', el),
    html =
      shown.map(threadHTML).join('') + (rest > 0 ? `<button class="lnk" data-pop="all">另有 ${rest} 条</button>` : '');
  if (setHTML(list, html)) list.scrollTop = list.scrollHeight;
  shown.forEach(markRead);
  const t = h.tid && board.state.threads[h.tid],
    many = shown.filter((x) => x.status === 'open').length;
  const ctx = t
    ? many
      ? `<div class="th-ctx"><span class="at">${t.label ? '回复 ' + esc(t.label) : '回复'}</span><button class="mini" data-pop="new" title="新建评论">${icon('plus')}</button></div>`
      : ''
    : h.label
      ? `<div class="th-ctx"><span class="at">${esc(h.label)}</span><button class="mini" data-pop="unpart" title="改为评论整张卡片">${icon('x')}</button></div>`
      : '';
  const q = quickOf(h);
  setHTML(
    $('.th-top', el),
    ctx +
      (q.length
        ? `<div class="chips">${q.map((x) => `<button data-pop="quick">${esc(x)}</button>`).join('')}</div>`
        : ''),
  );
  $('textarea', el).placeholder = h.ph || (t ? '回复…' : h.lane ? '留言…' : '评论…');
  setHTML(
    $('.th-bar', el),
    (t
      ? av(t.to || 'board', true)
      : board.agentIds
          .map(
            (a) =>
              `<button class="to${h.to === a ? ' on' : ''}" data-pop="to" data-v="${a}" title="发给${nameOf(a)}">${av(a, true)}</button>`,
          )
          .join('') +
        `<button class="to-none${h.to ? '' : ' on'}" data-pop="to" data-v="" title="仅记录，无需回复">${icon('mark')}</button>`) +
      `<button class="btn on icon send" data-pop="send" title="发送 ↵">${icon('up')}</button>`,
  );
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
