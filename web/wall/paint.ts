import { agentState } from '../../core/agents.ts';
import { allBoards, app, board, inBoard, projOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon, pIcon } from '../../core/icons.ts';
import { pending } from '../../core/inbox.ts';
import { frameBox, nh } from '../../core/layout.ts';
import { nowLine, relLine1, relOf } from '../../core/recap.ts';
import { isRan } from '../../demo/sim.ts';
import { cssv, kindVar } from '../canvas/minimap.ts';
import { $ } from '../dom.ts';
import { renderLens } from '../lens/lens.ts';
import { elsewhere, renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { setText } from '../ui/patch.ts';
import { show } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { renderStart } from './start.ts';
import { renderSwitch } from './switcher.ts';
import { PDOM } from './wall.ts';
import ProjectHead from './ProjectHead.svelte';
import SheetHead from './SheetHead.svelte';
import Inline from '../ui/Inline.svelte';

export function refreshWall(now) {
  if (!app.wallDirty || now - app.wallAt < 260) return;
  app.wallDirty = false;
  app.wallAt = now;
  paintSheets();
  renderBadge();
  renderPanel();
  renderStart();
  if (ui.switcher) renderSwitch();
  if (ui.lens) renderLens();
}

export const renaming = (el) => !!$('[contenteditable=true]', el);

/* 每块看板头上写着：几个在做、几件受阻、几件等你，下面一行是上次停在哪 */
export type SheetView = {
  id: string;
  ic: string;
  t: string;
  run: number;
  stuck: number;
  todo: number;
  me: { cls: string; ic: string; t: string; go: boolean } | null;
};
function sheetView(b): SheetView {
  const l: any = relLine1(b) || nowLine(b);
  return inBoard(b, () => ({
    id: b.id,
    ic: bIcon(b),
    t: b.name,
    run: board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length,
    stuck: graphOf(board.state).stuck.size,
    todo: pending(b),
    me: l ? { cls: l[0], ic: l[1], t: l[2], go: !l[3] } : null,
  }));
}
export function paintSheets() {
  for (const b of allBoards()) {
    if (renaming(b.dom.hd)) continue;
    show(b.dom.hd, SheetHead, sheetView(b));
    b.dom.sheet.style.setProperty('--pc', projOf(b).color);
    for (const el of [b.dom.sheet, b.dom.el]) el.classList.toggle('down', !!relOf(b).down);
  }
  for (const p of app.projects)
    if (PDOM[p.id] && !renaming(PDOM[p.id]))
      show(PDOM[p.id], ProjectHead, { id: p.id, c: p.color, ic: pIcon(p), t: p.name });
}

export function renderBadge() {
  const n = app.mode === 'wall' ? 0 : elsewhere(),
    el = $('#cr-n');
  el.hidden = !n;
  setText(el, n);
  paintTitle();
}

/* 浏览器标签上也写着一共几件等你，不用切过来看 */
/* 左上角那块牌子：现在看的是模拟的，还是真 agent 跑出来的 */
export function paintSim() {
  const b = $('#btn-scene');
  if (app.live || !b) return;
  const on = app.mode === 'board' && isRan(board);
  b.classList.toggle('ran', on);
  $('#btn-sim').hidden = on;
  b.parentNode.classList.toggle('ran', on);
  show(b, Inline, [ic(on ? 'agent' : 'Clapperboard'), on ? '真实记录' : '模拟演示']);
  b.dataset.tip = on ? '真实记录' : '模拟演示';
  b.dataset.why = on
    ? '由真实 agent 生成，未作修改。点击可切换看板'
    : '内容与 agent 均为脚本模拟。点击可切换场景、调整速度';
  b.removeAttribute('title');
}

export function paintTitle() {
  const n = allBoards().reduce((a, b) => a + pending(b), 0),
    t = `${n ? `(${n}) ` : ''}${app.mode === 'wall' ? '全部看板' : board.name} · Agent 项目白板`;
  if (document.title !== t) document.title = t;
}

/* 缩略图：和远景里看到的一样，一张卡一个色块 */
export function paintThumb(cv, b) {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    dpr = devicePixelRatio || 1;
  if (!W) return;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const x = cv.getContext('2d');
  x.scale(dpr, dpr);
  inBoard(b, () => {
    const c = b.box,
      s = Math.min((W - 12) / c.w, (H - 12) / c.h),
      ox = (W - c.w * s) / 2 - c.x * s,
      oy = (H - c.h * s) / 2 - c.y * s;
    const rr = (X, Y, w, h, r) => {
      x.beginPath();
      x.roundRect(X, Y, w, h, r);
      x.fill();
    };
    x.fillStyle = cssv('--frame-line');
    x.globalAlpha = 0.55;
    for (const k of board.allLanes) {
      if (!board.laneBox[k] && k !== 'anchor') continue;
      const f = frameBox(k);
      rr(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s, 2.5);
    }
    x.globalAlpha = 1;
    for (const id in board.view.cards) {
      const p = board.pos[id];
      if (!p || p.in) continue;
      x.fillStyle = cssv(kindVar(board.view.cards[id]));
      rr(ox + p.x * s, oy + p.y * s, Math.max(2, p.w * s), Math.max(2, nh(id) * s), 1.5);
    }
    x.fillStyle = cssv('--ink3');
    x.globalAlpha = 0.55;
    for (const id in board.fl.items) {
      const p = board.pos[id];
      if (p && board.fl.items[id].k !== 'grip')
        rr(ox + p.x * s, oy + p.y * s, Math.max(3, p.w * s), Math.max(2, nh(id) * s), 1.5);
    }
  });
}
