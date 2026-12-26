import { app, board } from '../../core/context.ts';
import { rep } from '../../core/folds.ts';
import { icon } from '../../core/icons.ts';
import { nh } from '../../core/layout.ts';
import { agentOf } from '../../core/lookup.ts';
import { mdi } from '../../core/md.ts';
import { clamp } from '../../core/util.ts';
import { CAM, fitAll, flyTo } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { $, $$, vpRect } from '../dom.ts';
import { closeDrawer } from '../drawer/drawer.ts';
import { commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closeLens } from '../lens/lens.ts';
import { av } from '../mates/face.ts';
import { cheer } from '../mates/mates.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { renderAway } from './away.ts';

export function startTour(stops, who) {
  stops = (stops || []).filter((x) => board.state.cards[x.id]);
  if (!stops.length || app.mode === 'wall') return;
  if (ui.lens) closeLens(true);
  if (board.edit) commitEdit();
  closePop();
  board.sel = null;
  const t = $('#ch-q');
  if (t && t === document.activeElement && !t.value.trim()) t.blur(); // 不然左右键都进了输入框
  if (innerWidth <= 760) closeDrawer();
  ui.tour = { stops, i: 0, b: board.id, who: who || 'board' };
  $('#app').classList.add('touring');
  renderAway();
  showStop();
}

function showStop() {
  const T = ui.tour;
  if (!T) return;
  while (T.stops[T.i] && !board.state.cards[T.stops[T.i].id]) T.stops.splice(T.i, 1);
  const s = T.stops[T.i];
  if (!s) {
    endTour();
    return;
  }
  T.id = s.id;
  reveal(s.id);
  ui.hover = s.id;
  board.edgesDirty = true;
  scheduleRender();
  const p = board.pos[s.id],
    r = vpRect(),
    z = clamp(CAM.z, 0.8, 1),
    h = Math.min(nh(s.id) * z, r.height - 250); // 字幕在底下，卡片放偏上一点
  if (p) flyTo({ z, x: r.width / 2 - (p.x + p.w / 2) * z, y: Math.max(64, (r.height - 170 - h) / 2) - p.y * z });
  const a = agentOf(board.state.cards[s.id]),
    n = T.stops.length,
    el = $('#tour');
  if (a) cheer(a, 'excited', 1100, 1);
  el.hidden = false;
  el.innerHTML = `${av(a && board.state.cards[s.id].kind !== 'goal' ? a : T.who, false, '', 'excited')}<p>${mdi(s.say)}</p><div class="to-n"><span>${T.i + 1} / ${n}</span><button class="btn icon" data-tour="-1" title="上一张 ←" ${T.i ? '' : 'disabled'}>${icon('left')}</button><button class="btn on" data-tour="1">${T.i < n - 1 ? '下一张' : '完成'}${icon(T.i < n - 1 ? 'right' : 'check')}</button><button class="mini" data-tour="0" title="结束浏览 Esc">${icon('x')}</button></div>`;
  if (!CALM)
    $('p', el).animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}

export function stepTour(d) {
  if (!ui.tour) return;
  if (!d) return endTour();
  if (ui.tour.i + d < 0) return;
  if (ui.tour.i + d >= ui.tour.stops.length) return endTour(true);
  ui.tour.i += d;
  showStop();
}

export function endTour(fit) {
  if (!ui.tour) return;
  ui.tour = null;
  ui.hover = null;
  board.edgesDirty = true;
  $('#tour').hidden = true;
  $('#app').classList.remove('touring');
  renderAway();
  scheduleRender();
  if (fit && app.mode === 'board') fitAll(700);
}

/* 指给你看：聊天里提到的卡，在白板上描个边 */
export function peek(ids) {
  for (const x of $$('.peek', $('#world'))) x.classList.remove('peek');
  for (const id of ids || []) {
    const el = board.els[rep(id)];
    if (el) el.classList.add('peek');
  }
}
