import { app, board, inBoard } from '../../core/context.ts';
import { layout } from '../../core/layout.ts';
import { isRan, tickSim } from '../../demo/sim.ts';
import { CAM, contentBox, stepCam } from '../canvas/camera.ts';
import { view } from '../canvas/cards.ts';
import { stepDrag } from '../canvas/drag.ts';
import { renderEdges } from '../canvas/edges.ts';
import { renderFrames } from '../canvas/frames.ts';
import { drawMinimap } from '../canvas/minimap.ts';
import { applyVis, stepVis } from '../canvas/motion.ts';
import { renderTimeline } from '../canvas/timeline.ts';
import { renderDrawer } from '../drawer/drawer.ts';
import { commitEdit } from '../edit/form.ts';
import { stepMates } from '../mates/mates.ts';
import { placePop } from '../popover/pop.ts';
import { renderRel } from '../popover/rel.ts';
import { renderThread } from '../popover/thread.ts';
import { placeToolbar, renderToolbar } from '../popover/toolbar.ts';
import { tickCalls } from '../sidebar/keep.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { HT, tipHide } from '../ui/tips.ts';
import { markSeen } from '../views/away.ts';
import { applyCam, camFromU, landLabels, paintCam, uFromCam } from '../wall/camera.ts';
import { renderBoard } from '../wall/make.ts';
import { refreshWall } from '../wall/paint.ts';
import { seatPlus, stepTiles } from '../wall/wall.ts';

export function relayout() {
  board.needLayout = false;
  board.pos = layout(view());
  board.box = contentBox(true);
  seatPlus();
  renderFrames();
  board.edgesDirty = true;
  ui.minimapDirty = true;
}

/* ---------- 主循环 ---------- */
export function renderAll() {
  renderBoard();
  if (app.inBack) return;
  renderPanel();
  renderTimeline();
  renderDrawer();
  renderToolbar();
  renderThread();
  renderRel();
  ui.minimapDirty = true;
}

/* 后台看板：看得见的才重画，慢慢滑到位 */
function paintBack(dt, now) {
  if (board.needSync) renderBoard();
  board.moving = stepVis(dt, now);
  if (board.moving || board.edgesDirty) {
    applyVis();
    renderEdges();
    board.edgesDirty = false;
  }
}

let MMAT = 0;

export let RAF = 0;

export let STARTED_LOOP = false;

let AWAKE = 0; // 至少醒到什么时候：刚发生的事，要等下一轮才知道有没有后续

export function wake() {
  if (!STARTED_LOOP) return;
  const n = performance.now();
  AWAKE = n + 300;
  if (!RAF) {
    ui.lastFrame = n;
    RAF = requestAnimationFrame(frame);
  }
}

function matesBusy(now) {
  if (now < AWAKE || (app.speed > 0 && !app.live)) return true; // 模拟在走，就不能睡
  for (const id in app.boards) {
    const A = app.boards[id] === board ? board.armed : app.boards[id].armed;
    for (const k in A) if (A[k].r) return true;
  } // 演示暂停了，评论也照样要回
  for (const id in app.boards) {
    const b = app.boards[id];
    if (!b.shown) continue;
    for (const a in b.mates) {
      const m = b.mates[a];
      if (m.hop || (m.react && m.react.until > now) || (m.st === 'run' && app.speed > 0)) return true;
    }
  }
  return false;
}

export function frame(now) {
  RAF = 0;
  STARTED_LOOP = true;
  const dt = Math.min(80, now - ui.lastFrame);
  ui.lastFrame = now;
  tickSim(dt, now);
  const still = app.mode === 'board' && isRan(board);
  let budget = 1,
    backBusy = false;
  for (const id in app.boards) {
    const b = app.boards[id];
    if (b === board) continue;
    b.acc += dt;
    if (b.acc > 150) {
      const d = b.acc;
      b.acc = 0;
      if (!still) inBoard(b, () => tickSim(d, now));
    }
    if (b.shown && (b.moving || (b.needSync && budget-- > 0 && !(ui.camAnim && ui.camAnim.hop)))) {
      inBoard(b, () => paintBack(dt, now));
      if (b.moving || b.needSync) backBusy = true;
    }
  }
  stepDrag(dt, now);
  if (ui.camAnim) stepCam(now);
  else if (ui.labels.length) landLabels();
  const tilesMv = stepTiles(dt);
  if (tilesMv) {
    if (app.mode === 'wall') camFromU();
    else uFromCam();
    paintCam();
  }
  if (board.edit && CAM.z < 0.45 && !ui.camAnim) commitEdit();
  if (board.needSync && !ui.press && !(ui.camAnim && ui.camAnim.hop)) renderAll();
  if (board.needLayout && !board.needSync) relayout();
  const hid = board.edit ? board.edit.id : board.pop && board.pop.anchor.card,
    h0 = hid && board.vis[hid] ? { x: board.vis[hid].x, y: board.vis[hid].y } : null;
  const visMv = stepVis(dt, now);
  if (visMv || board.edgesDirty) {
    if (
      h0 &&
      board.vis[hid] &&
      !ui.camAnim &&
      !board.drag &&
      (board.vis[hid].x !== h0.x || board.vis[hid].y !== h0.y)
    ) {
      CAM.x -= (board.vis[hid].x - h0.x) * CAM.z;
      CAM.y -= (board.vis[hid].y - h0.y) * CAM.z;
      applyCam(true);
    }
    applyVis();
    renderEdges();
    board.edgesDirty = false;
    ui.minimapDirty = true;
  }
  refreshWall(now);
  markSeen(now);
  tickCalls(now);
  stepMates(now);
  if (HT.el && !HT.el.isConnected) tipHide();
  if (board.pop) placePop();
  placeToolbar();
  if (ui.minimapDirty && app.mode === 'board' && !ui.lens && now - MMAT > 70) {
    ui.minimapDirty = false;
    MMAT = now;
    drawMinimap();
  }
  // 智能休眠：无动画、无拖拽、无待处理重画且模拟暂停时停止 60fps 空转
  if (
    !ui.ready ||
    ui.camAnim ||
    backBusy ||
    tilesMv ||
    visMv ||
    board.drag ||
    ui.tileDrag ||
    board.needSync ||
    board.needLayout ||
    board.edgesDirty ||
    app.wallDirty ||
    ui.minimapDirty ||
    ui.labels.length ||
    matesBusy(now)
  ) {
    if (!RAF) RAF = requestAnimationFrame(frame); // 这一帧里可能已经有人唤醒过了，只排一次
  }
}
