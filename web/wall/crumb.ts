import Crumb from './Crumb.svelte';
import { app, board, projOf } from '../../core/context.ts';
import { bIcon, pIcon } from '../../core/icons.ts';
import { $ } from '../dom.ts';
import { CALM } from '../env.ts';
import { paintPanelName } from '../panels/navigation.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { paintSim, paintTitle, renaming, renderBadge } from './paint.ts';

/* ---------- 左上角：现在在哪，点开换看板 ---------- */
export function renderCrumb(dx = 0, dy = 0) {
  paintPanelName();
  const el = $('#cr-in'),
    p = projOf(board),
    wall = app.mode === 'wall';
  if (renaming(el)) return;
  $('#topbar').style.setProperty('--pc', wall ? 'var(--ink)' : p.color);
  $('#btn-wall').classList.toggle('on', wall);
  $('#btn-wall').setAttribute('aria-pressed', String(wall));
  show(el, Crumb, wall ? null : { pic: pIcon(p), p: p.name, ic: bIcon(board), t: board.name });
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
