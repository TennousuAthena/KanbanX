import { agentState } from '../../core/agents.ts';
import { allBoards, app, board, inBoard, panelProjects, currentPanel, projOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon, pIcon } from '../../core/icons.ts';
import { pending } from '../../core/inbox.ts';
import { frameBox } from '../../core/layout.ts';
import { nowLine, relLine1 } from '../../core/recap.ts';
import { isRan, recordedView } from '../samples.ts';
import { cssv, kindVar } from '../canvas/minimap.ts';
import { $ } from '../dom.ts';
import { renderLens } from '../lens/lens.ts';
import { elsewhere, renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import Inline from '../ui/Inline.svelte';
import { setText } from '../ui/patch.ts';
import { show, together } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { previewOf } from './preview.ts';
import ProjectHead from './ProjectHead.svelte';
import SheetHead from './SheetHead.svelte';
import { renderStart } from './start.ts';
import { renderSwitch } from './switcher.ts';
import { PDOM } from './wall.ts';

export function refreshWall(now) {
  if (!app.wallDirty || now - app.wallAt < 260 || (ui.camAnim && ui.camAnim.hop)) return;
  app.wallDirty = false;
  app.wallAt = now;
  paintSheets();
  if (app.mode === 'wall') paintSim();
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
  const bs = allBoards();
  together(() => {
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      const hd = b.dom && b.dom.hd;
      if (!hd || hd.hidden || renaming(hd)) continue;
      if (b.hdDirty === false && !b.wallDirty && hd.firstChild) continue;
      show(hd, SheetHead, sheetView(b));
      hd.style.setProperty('--pc', projOf(b).color);
      b.hdDirty = false;
      b.wallDirty = false;
    }
    for (const p of panelProjects()) {
      const el = PDOM[p.id];
      if (el && !el.hidden && !renaming(el)) {
        show(el, ProjectHead, { id: p.id, c: p.color, ic: pIcon(p), t: p.name });
      }
    }
  });
}

export function renderBadge() {
  const n = app.mode === 'wall' ? 0 : elsewhere(),
    el = $('#cr-n');
  el.hidden = !n;
  setText(el, n);
  paintTitle();
}

/* 左上角那块牌子：现在看的是模拟的，还是真 agent 跑出来的 */
export function paintSim() {
  const b = $('#btn-scene');
  if (app.live || !b) return;
  const on = recordedView();
  const mixed = !on && app.mode === 'wall' && (board.emptyPanel || allBoards().some(isRan));
  const label = on ? '真实记录' : mixed ? '演示菜单' : '模拟演示';
  b.classList.toggle('ran', on);
  $('#btn-sim').hidden = on || !!board.emptyPanel;
  b.parentNode.classList.toggle('ran', on);
  show(b, Inline, [ic(on ? 'agent' : 'Clapperboard'), label]);
  b.dataset.tip = label;
  b.dataset.why = on
    ? 'Agent 在测试任务中提交的记录与成品。点击可回放或切换到模拟场景'
    : '切换运行记录和模拟场景，调整模拟速度';
  b.removeAttribute('title');
}

export function paintTitle() {
  const n = allBoards().reduce((a, b) => a + pending(b), 0),
    t = `${n ? `(${n}) ` : ''}${app.mode === 'wall' ? '全部看板' : board.name} · ${app.panels.list.length > 1 ? currentPanel().name + ' · ' : ''}Agent 项目白板`;
  if (document.title !== t) document.title = t;
}

/* 缩略图：和远景里看到的一样，一张卡一个色块（缓存主题色，复用 canvas 缓冲） */
export function paintThumb(cv, b) {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (!W || !H || !b?.view) return;
  const pw = Math.round(W * dpr);
  const ph = Math.round(H * dpr);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = pw;
    cv.height = ph;
  }
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, W, H);
  const frameLine = cssv('--frame-line');
  const ink3 = cssv('--ink3');
  const colCache: Record<string, string> = {};
  const colOf = (v: string) => colCache[v] || (colCache[v] = cssv(v));
  const preview = previewOf(b);
  const c = preview.box,
    s = Math.min((W - 12) / c.w, (H - 12) / c.h),
    ox = (W - c.w * s) / 2 - c.x * s,
    oy = (H - c.h * s) / 2 - c.y * s;
  const rr = (X, Y, w, h, r) => {
    x.beginPath();
    x.roundRect(X, Y, w, h, r);
    x.fill();
  };
  x.fillStyle = frameLine;
  x.globalAlpha = 0.55;
  for (const k of b.allLanes) {
    if (!preview.laneBox[k] && k !== 'anchor') continue;
    const f = frameBox(k, preview);
    rr(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s, 2.5);
  }
  x.globalAlpha = 1;
  for (const id in b.view.cards) {
    const p = preview.pos[id];
    if (!p || p.in) continue;
    x.fillStyle = colOf(kindVar(b.view.cards[id]));
    rr(ox + p.x * s, oy + p.y * s, Math.max(2, p.w * s), Math.max(2, preview.heights[id] * s), 1.5);
  }
  x.fillStyle = ink3;
  x.globalAlpha = 0.55;
  for (const id in preview.fl.items) {
    const p = preview.pos[id];
    if (p && preview.fl.items[id].k !== 'grip')
      rr(ox + p.x * s, oy + p.y * s, Math.max(3, p.w * s), Math.max(2, preview.heights[id] * s), 1.5);
  }
}
