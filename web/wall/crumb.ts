import { app, board, projOf } from '../../core/context.ts';
import { bIcon, icon, pIcon } from '../../core/icons.ts';
import { esc } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { CALM } from '../env.ts';
import { ui } from '../state.ts';
import { setHTML } from '../ui/patch.ts';
import { paintSim, paintTitle, renaming, renderBadge } from './paint.ts';

/* ---------- 左上角：现在在哪，点开换看板 ---------- */
export function renderCrumb(dx = 0, dy = 0) {
  const el = $('#cr-in'),
    p = projOf(board),
    wall = app.mode === 'wall';
  if (renaming(el)) return;
  $('#topbar').style.setProperty('--pc', wall ? 'var(--ink)' : p.color);
  $('#btn-wall').classList.toggle('on', wall);
  setHTML(
    el,
    wall
      ? '<span class="cr-b">全部看板</span>'
      : `<span class="cr-p">${icon(pIcon(p))}<span class="cr-t">${esc(p.name)}</span></span>${icon(bIcon(board), 'cr-i')}<span class="cr-b" data-crb="1">${esc(board.name)}</span>`,
  );
  paintTitle();
  paintSim();
  renderBadge();
  if ((dx || dy) && !CALM && ui.ready)
    el.animate(
      [
        { opacity: 0, transform: `translate(${dx * 22}px,${dy * 14}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}
