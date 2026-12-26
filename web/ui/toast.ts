import Toast from './Toast.svelte';
import Inline from './Inline.svelte';
import { app, board, LISTENERS } from '../../core/context.ts';
import { addedText } from '../../core/describe.ts';
import { bIcon } from '../../core/icons.ts';
import { setRead } from '../../core/log.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay, TELL } from '../../core/tells.ts';
import { undoOn } from '../../core/undo.ts';
import { shortT } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { $, $$ } from '../dom.ts';
import { openLens } from '../lens/lens.ts';
import { openTid, threadShown } from '../popover/thread.ts';
import { switchTo } from '../wall/switch.ts';
import { HELD, holdIt } from './quiet.ts';
import { clear, show } from './show.svelte.ts';
import { avatar, type AvatarView, type Bit, tag } from './views.ts';

/* ---------- 提示：右上角是 agent 的消息，底部是你刚做的操作 ---------- */
/* 你正忙着就先攒着，闲下来再弹 */
export function toast(o) {
  if (holdIt(o)) {
    HELD.push(o);
    if (HELD.length > 30) HELD.shift();
  } else showToast(o);
}

export type ToastView = { ic: string; t: string; who: AvatarView; from: { ic: string; t: string } | null; d: string };
export function showToast(o) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.setProperty('--c', o.c);
  show(el, Toast, {
    ic: o.ic,
    t: o.title,
    who: avatar(o.by, true),
    from: o.at ? { ic: bIcon(o.b), t: o.at } : null,
    d: shortT(o.body, 46),
  });
  const drop = () => {
      clear(el);
      el.remove();
    },
    kill = () => {
      el.classList.add('out');
      setTimeout(drop, 300);
    };
  el.onclick = (e) => {
    const t = e.target as Element;
    if (t.closest('[data-x]')) kill();
    if (t.closest('[data-go]')) {
      kill();
      o.go();
    }
  };
  $('#toasts').prepend(el);
  setTimeout(kill, 8000);
  $$('.toast')
    .slice(3)
    .forEach((x) => {
      clear(x);
      x.remove();
    });
}

const UNDO_BTN: Bit = { undo: true };
let SAY_T = 0;

export let SAY_UNDO = null;

export function say(text, canUndo) {
  if (app.inBack) return;
  const b = board;
  SAY_UNDO =
    typeof canUndo === 'function'
      ? canUndo
      : () => {
          if (app.boards[b.id]) undoOn(b);
        }; // 哪怕已经换了看板，撤的也是当时那件事
  const el = $('#say');
  show(el, Inline, [tag('span', text), ...(canUndo ? [UNDO_BTN] : [])]);
  el.hidden = true;
  void el.offsetWidth;
  el.hidden = false;
  clearTimeout(SAY_T);
  SAY_T = setTimeout(
    () => {
      el.hidden = true;
    },
    canUndo ? 5200 : 2200,
  );
}

/* 又做了别的事，上一条提示里的“撤销”就过时了：再点会撤错，先收起来 */
export function sayStale() {
  const el = $('#say');
  if (el && !el.hidden && el.querySelector('[data-undo]')) {
    clearTimeout(SAY_T);
    el.hidden = true;
  }
}

export function watchToasts() {
  LISTENERS.push((e) => {
    if (app.seeding || !board.agentIds.includes(e.by)) return;
    const b = board,
      at = app.inBack ? b.name : '',
      base = { by: e.by, at, b },
      card = (id) => () => (b === board && app.mode === 'board' ? focusCard(id) : switchTo(b, { card: id }));
    if (e.type === 'place') {
      const c = e.card;
      if (c.kind === 'question')
        toast({ ...base, ic: 'question', c: 'var(--q)', title: '提问', body: c.title, go: card(c.id) });
      if (c.kind === 'result' && !app.inBack)
        toast({ ...base, ic: 'result', c: 'var(--res)', title: '新结果', body: c.title, go: card(c.id) }); // 后台看板只在要你拍板时打扰
      if (c.kind === 'assumption' && !app.inBack)
        toast({ ...base, ic: 'assumption', c: 'var(--asm)', title: '假设', body: c.title, go: card(c.id) });
    }
    if (e.type === 'tell' && !e.mute && !app.inBack)
      toast({
        ...base,
        ic: e.k,
        c: 'var(--ink2)',
        title: TELL[e.k][0],
        body: mdPlain(firstSay(e.text)[0]),
        go: e.id ? card(e.id) : () => openLens('know'),
      });
    if (e.type === 'suggest' && !app.inBack)
      toast({
        ...base,
        ic: 'suggest',
        c: 'var(--act)',
        title: '建议',
        body: addedText(board.state.cards[e.id] && board.state.cards[e.id][e.field], e.value),
        go: card(e.id),
      });
    if (e.type === 'comment') {
      const t = board.state.threads[e.tid];
      if (!app.inBack && threadShown(t)) setRead(t.id, t.msgs.length);
      else
        toast({
          ...base,
          ic: 'comment',
          c: 'var(--ink2)',
          title: '回复',
          body: e.text,
          go: () =>
            b === board && app.mode === 'board'
              ? openTid(t.id)
              : switchTo(b, { card: t.card, done: () => openTid(t.id) }),
        });
    }
  });
}
