import Moment from './Moment.svelte';
import Ticks from './Ticks.svelte';
import Inline from '../ui/Inline.svelte';
import { board, live } from '../../core/context.ts';
import { verb } from '../../core/describe.ts';
import { project } from '../../core/log.ts';
import { fmtWhen } from '../../core/time.ts';
import { clamp, shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { setText } from '../ui/patch.ts';
import { show } from '../ui/show.svelte.ts';
import { verbIc } from '../ui/verbs.ts';
import { avatar, type AvatarView, ic } from '../ui/views.ts';
import { endTour } from '../views/tour.ts';
import { fitAll } from './camera.ts';
import { scheduleRender } from './flags.ts';

export function renderTimeline() {
  const r = $('#tl-range');
  r.max = Math.max(0, board.log.length - 1);
  r.value = live() ? r.max : board.histAt;
  setText($('#tl-label'), live() ? '现在' : fmtWhen(board.log[board.histAt].t));
  const n = Math.max(1, board.log.length - 1),
    T = [];
  board.log.forEach((e, i) => {
    const k =
      e.type === 'update' && e.op === 'answer'
        ? ['--dec', '决策 ' + e.patch.title]
        : e.type === 'place' && e.card.kind === 'decision'
          ? ['--dec', '决策 ' + e.card.title]
          : e.type === 'place' && e.card.kind === 'result'
            ? ['--res', '结果 ' + e.card.title]
            : e.type === 'update' && e.patch.status === 'failed'
              ? ['--warn', '出错 ' + board.state.names[e.id]]
              : null;
    if (k) T.push([i, ...k]);
  });
  show(
    $('#tl-ticks'),
    Ticks,
    T.slice(-80).map(([i, c, t]) => ({
      at: i,
      t: shortT(t, 22),
      when: fmtWhen(board.log[i].t),
      left: ((i / n) * 100).toFixed(2),
      c,
    })),
  );
}

export type TickView = { at: number; t: string; when: string; left: string; c: string };
export type MomentView = { at: string; did: { who: AvatarView; ic: string; t: string } | null };

export function enterHistory(k) {
  k = clamp(k | 0, 0, board.log.length - 1);
  if (k >= board.log.length - 1 && !ui.playing) {
    exitHistory();
    return;
  }
  if (live()) {
    if (board.edit) commitEdit();
    closePop();
    endTour();
  }
  board.histAt = k;
  board.view = project(k);
  $('#app').classList.add('history');
  const e = board.log[k],
    id =
      e.type === 'link' || e.type === 'unlink'
        ? e.from
        : e.id || (e.card && e.card.id) || (board.state.threads[e.tid] || {}).card,
    c = id && (board.view.cards[id] || board.state.cards[id]);
  show($('#hb-text'), Moment, {
    at: fmtWhen(e.t),
    did: {
      who: avatar(e.by, true),
      ic: verbIc(e),
      t: verb(e) + (c ? ' ' + shortT(c.short || c.title || c.text, 14) : ''),
    },
  });
  $('#history-banner').hidden = false;
  scheduleRender();
}

export function exitHistory() {
  stopPlay();
  board.histAt = null;
  board.view = board.state;
  $('#app').classList.remove('history');
  $('#history-banner').hidden = true;
  scheduleRender();
}

export function stopPlay() {
  if (ui.playing) {
    clearInterval(ui.playing);
    ui.playing = null;
    show($('#tl-play'), Inline, [ic('play', true)]);
  }
}

export function togglePlay() {
  if (ui.playing) {
    stopPlay();
    return;
  }
  let k = live() ? 0 : board.histAt;
  if (k >= board.log.length - 1) k = 0;
  show($('#tl-play'), Inline, [ic('pause', true)]);
  ui.playing = -1;
  enterHistory(k);
  fitAll(500);
  ui.playing = setInterval(() => {
    if (live() || board.histAt >= board.log.length - 1) exitHistory();
    else enterHistory(board.histAt + 1);
  }, 240);
}
