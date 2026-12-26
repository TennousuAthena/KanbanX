import Brief from './Brief.svelte';
import { briefRows, FEW, goneAll, lookName, moreLook, tending, whyLook } from '../../core/brief.ts';
import { putDown, whenPicks } from '../../core/calls.ts';
import { allBoards, app, board, live, projOf } from '../../core/context.ts';
import { bIcon } from '../../core/icons.ts';
import { pending } from '../../core/inbox.ts';
import { fmtSpan, HOUR, MIN } from '../../core/time.ts';
import { CH } from '../chat/chat.ts';
import { $ } from '../dom.ts';
import { openLens } from '../lens/lens.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { refreshWall } from '../wall/paint.ts';
import { goWall, switchTo } from '../wall/switch.ts';
import { checkAway, markCard, renderAway, renderPrev } from './away.ts';

export function renderBrief() {
  const el = $('#away'),
    on = !!ui.brief && app.mode === 'wall' && !ui.lens && app.started;
  $('#brf').hidden = on || app.mode !== 'wall' || !app.started;
  if (!on) {
    el.hidden = true;
    return;
  }
  const { top, some, none } = briefRows(),
    many = tending(),
    lv = (x) => Math.floor(x.w / 20),
    drop =
      many > FEW
        ? [...none, ...some]
            .filter((x) => !x.r.down && x.r.st === 'reg' && x.b !== board)
            .sort((x, y) => lv(x) - lv(y) || y.r.gone - x.r.gone)[0]
        : null,
    all = allBoards().reduce((n, b) => n + pending(b), 0);
  el.hidden = false;
  el.className = 'bk bk-w';
  show(el, Brief, {
    gone: ui.brief.gone > HOUR ? `上次查看：${fmtSpan(ui.brief.gone)}前` : '',
    top: top.map((x) => ({
      b: x.b.id,
      c: projOf(x.b).color,
      ic: bIcon(x.b),
      name: x.b.name,
      t: x.t,
      bad: !!x.bad,
      d: moreLook(x),
    })),
    some: some.map(lookName).join('、'),
    none: none.map(lookName).join('、'),
    drop: drop ? { n: many, b: drop.b.id, t: drop.b.name } : null,
    todo: all,
  });
}

export type BriefView = {
  gone: string;
  top: { b: string; c: string; ic: string; name: string; t: string; bad: boolean; d: string }[];
  some: string;
  none: string;
  drop: { n: number; b: string; t: string } | null;
  todo: number;
};

export function openBrief(gone?) {
  ui.brief = { gone: gone || goneAll() };
  renderAway();
}

export function briefDo(k, id?) {
  if (k === 'open') {
    if (ui.brief) {
      ui.brief = null;
      renderAway();
    } else openBrief();
    return;
  }
  if (k === 'drop') {
    putDown(app.boards[id], whenPicks().find((x) => x[0] === '下周一')[1]);
    refreshWall(performance.now());
    renderAway();
    return;
  }
  ui.brief = null;
  renderAway();
  if (k === 'go') goLook(app.boards[id]);
  if (k === 'round') startRound();
  if (k === 'todo') openLens('todo', { cur: ' ' });
}

/* ---------- 看一圈 ---------- */
function goLook(b, done?) {
  if (!b) return;
  const id = whyLook(b).id;
  switchTo(b, { card: id, done });
}

export function startRound() {
  const ids = briefRows().top.map((x) => x.b.id);
  if (!ids.length) {
    say('暂无需要处理的事项');
    return;
  }
  ui.round = { ids, i: 0 };
  goLook(app.boards[ids[0]], renderPrev);
}

export function nextRound() {
  const R = ui.round;
  if (!R) return;
  R.i++;
  while (R.i < R.ids.length && !app.boards[R.ids[R.i]]) R.i++;
  if (R.i < R.ids.length) {
    goLook(app.boards[R.ids[R.i]], renderPrev);
    return;
  }
  const n = R.ids.length;
  ui.round = null;
  goWall();
  say(`已查看 ${n} 个看板`);
}

export const roundOn = () => !!ui.round && app.mode === 'board' && board.id === ui.round.ids[ui.round.i];

/* ---------- 人在不在：十分钟没动过，再动就算回来了。页面开着、人走开了，也一样 ---------- */
export function stillHere() {
  const t = Date.now(),
    gap = t - ui.hereAt;
  ui.hereAt = t;
  if (gap < 10 * MIN || !app.started || app.inBack) return;
  const t0 = t - gap;
  if (app.mode === 'board' && live() && !ui.lens && !board.edit) {
    if (!board.mark || board.mark.t < t0 - MIN)
      board.mark = {
        t: t0,
        k: board.log.reduce((a, e, i) => (e.t <= t0 ? i : a), 0),
        id: markCard(t0 - HOUR),
        half: CH.q.trim(),
        note: '',
      };
    app.back = app.away = null;
    checkAway(board);
  } else if (app.mode === 'wall' && gap > 3 * HOUR) openBrief(gap);
}
