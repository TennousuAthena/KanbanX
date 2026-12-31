import NoBoard from '../live/NoBoard.svelte';
import Start from './Start.svelte';
import { app, board, live } from '../../core/context.ts';
import { emit } from '../../core/log.ts';
import { did } from '../../core/undo.ts';
import { shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { hookups, isGhost } from '../live/live.ts';
import { renderAll } from '../main/loop.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar } from '../ui/views.ts';

export function renderStart() {
  const el = $('#start'),
    on =
      app.mode === 'board' &&
      app.started &&
      live() &&
      !ui.lens &&
      !board.edit &&
      !board.fresh &&
      !Object.keys(board.state.cards).length;
  if (el.hidden !== on && (!on || el.dataset.board === board.id)) return;
  const previous = app.boards[el.dataset.board];
  if (previous && !el.hidden && $('#st-q')) previous.goalDraft = $('#st-q').value;
  el.dataset.board = board.id;
  el.hidden = !on;
  if (!on) return;
  if (app.live && isGhost(board)) {
    show(el, NoBoard, hookups().slice(0, 2));
    return;
  }
  show(
    el,
    Start,
    board.agentIds.slice(0, 3).map((a) => avatar(a, false, '', 'attentive')),
  );
  $('#st-q').value = board.goalDraft || '';
  if (innerWidth > 760 && !$('#panels').matches(':popover-open')) $('#st-q').focus({ preventScroll: true });
}

export function startWith(t) {
  t = String(t || '').trim();
  if (!t || Object.keys(board.state.cards).length) return;
  if (document.activeElement) (document.activeElement as any).blur();
  board.goalDraft = '';
  if ($('#st-q')) $('#st-q').value = '';
  const go = () =>
    emit({
      type: 'place',
      by: 'user',
      card: {
        id: 'g1',
        kind: 'goal',
        lane: 'anchor',
        title: t,
        short: shortT(t, 10),
        edited: { at: Date.now(), fields: ['new'] },
      },
    });
  go();
  did('设定目标', () => emit({ type: 'remove', by: 'user', id: 'g1', forget: true }), go);
  renderAll();
  say('已提交，agent 正在分析');
}
