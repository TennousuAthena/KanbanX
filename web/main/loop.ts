import { app, board, inBoard } from '../../core/context.ts';
import { layout } from '../../core/layout.ts';
import { tickSim } from '../../demo/sim.ts';
import { recordedView } from '../samples.ts';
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
import { hasMateHop, hasMateRun, stepMates } from '../mates/mates.ts';
import { placePop } from '../popover/pop.ts';
import { renderRel } from '../popover/rel.ts';
import { renderThread } from '../popover/thread.ts';
import { placeToolbar, renderToolbar } from '../popover/toolbar.ts';
import { tickCalls } from '../sidebar/keep.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { HT, tipHide } from '../ui/tips.ts';
import { markSeen } from '../views/away.ts';
import { applyCam, camFromU, flushCamFollow, paintCam, uFromCam } from '../wall/camera.ts';
import { paintWallCanvas, wallHasAnim } from '../wall/canvas.ts';
import { layoutBoardLite, renderBoard } from '../wall/make.ts';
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
  ui.wallCanvasDirty = true;
}

/* ---------- 主循环 ---------- */
export function renderAll() {
  if (app.mode === 'wall' && !board.edit) layoutBoardLite(board);
  else renderBoard();
  if (app.inBack) return;
  renderPanel();
  renderTimeline();
  renderDrawer();
  renderToolbar();
  renderThread();
  renderRel();
  ui.minimapDirty = true;
  ui.wallCanvasDirty = true;
}

let MMAT = 0;

export let RAF = 0;

export let STARTED_LOOP = false;

let SIM_TIMER: Timer = 0;

let SLEEPING = false; // 仅在彻底空闲休眠时为 true；定时器唤醒不应丢弃已流逝的 simDt

let LAST_SPEED = -1;

let AWAKE = 0; // 至少醒到什么时候：刚发生的事，要等下一轮才知道有没有后续

export function wake() {
  if (!STARTED_LOOP) return;
  const n = performance.now();
  AWAKE = n + 260;
  if (SIM_TIMER) {
    clearTimeout(SIM_TIMER);
    SIM_TIMER = 0;
  }
  if (!RAF) {
    if (SLEEPING) {
      ui.lastFrame = n;
      SLEEPING = false;
    }
    RAF = requestAnimationFrame(frame);
  }
}

function hasArmedReplies() {
  for (const id in app.boards) {
    const A = app.boards[id] === board ? board.armed : app.boards[id].armed;
    for (const k in A) if (A[k].r) return true;
  }
  return false;
}

function simActive() {
  return !recordedView() && ((app.started && !app.live && app.speed > 0) || hasArmedReplies());
}

function scheduleSleep(delay: number) {
  if (SIM_TIMER || RAF || document.hidden) return;
  SIM_TIMER = setTimeout(() => {
    SIM_TIMER = 0;
    if (document.hidden) {
      SLEEPING = true;
      return;
    }
    if (!RAF) RAF = requestAnimationFrame(frame);
  }, delay);
}

export function frame(now) {
  RAF = 0;
  STARTED_LOOP = true;
  SLEEPING = false;
  const rawDt = Math.max(0, now - ui.lastFrame);
  const dt = Math.min(80, rawDt);
  const simDt = Math.min(500, rawDt);
  ui.lastFrame = now;

  if (LAST_SPEED !== app.speed) {
    LAST_SPEED = app.speed;
    ui.wallCanvasDirty = true;
  }

  // 后台和当前模拟照常以真实时间流速推进（墙面/后台看板只做纯 JS 布局，不碰 DOM）
  tickSim(simDt, now);
  const still = recordedView();
  let budget = 8;
  let backBusy = false;
  for (const id in app.boards) {
    const b = app.boards[id];
    if (b === board) continue;
    b.acc += simDt;
    if (b.acc > 150) {
      const d = b.acc;
      b.acc = 0;
      if (!still) inBoard(b, () => tickSim(d, now));
    }
    if (b.needSync) {
      if (budget-- > 0) layoutBoardLite(b);
      else backBusy = true;
    }
  }

  stepDrag(dt, now);

  // 合并高频滚轮/平移/捏合输入，每帧至多一次 paintCam
  const wasCamDirty = ui.camDirty;
  if (ui.camDirty && !ui.camAnim) {
    ui.camDirty = false;
    const follow = ui.camNeedFollow;
    ui.camNeedFollow = false;
    paintCam();
    if (follow) flushCamFollow();
  }
  if (ui.camAnim) stepCam(now);

  const tilesMv = stepTiles(dt);
  if (tilesMv) {
    if (app.mode === 'wall') camFromU();
    else uFromCam();
    paintCam();
  }

  if (board.edit && CAM.z < 0.45 && !ui.camAnim) commitEdit();

  if (app.mode === 'wall' && !board.edit) {
    if (board.needSync || board.needLayout) layoutBoardLite(board);
  } else {
    if (board.needSync && !ui.press && !(ui.camAnim && ui.camAnim.hop)) renderAll();
    if (board.needLayout && !board.needSync) relayout();
  }

  let visMv = false;
  if (app.mode === 'board' && board.mounted) {
    const hid = board.edit ? board.edit.id : board.pop && board.pop.anchor.card,
      h0 = hid && board.vis[hid] ? { x: board.vis[hid].x, y: board.vis[hid].y } : null;
    visMv = stepVis(dt, now);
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
      ui.wallCanvasDirty = true;
    }
  } else {
    board.edgesDirty = false;
  }

  refreshWall(now);
  markSeen(now);
  tickCalls(now);
  stepMates(now);

  const camMoving = !!(ui.camAnim || wasCamDirty || tilesMv || (ui.tileDrag && ui.tileDrag.moved));
  if (ui.wallCanvasDirty) {
    ui.wallCanvasDirty = false;
    paintWallCanvas(now, true, camMoving);
  } else if (wallHasAnim) {
    paintWallCanvas(now, false, false);
  }

  if (HT.el && !HT.el.isConnected) tipHide();
  if (board.pop) placePop();
  placeToolbar();
  if (ui.minimapDirty && app.mode === 'board' && !ui.lens && now - MMAT > 70) {
    ui.minimapDirty = false;
    MMAT = now;
    drawMinimap();
  }

  // 智能调度：
  // - 墙面全览有运行进度/小人跳动时保持 60fps（仅重绘 <0.8ms 的动态覆盖层，静态底图零重绘）
  // - 看板态 CSS 动画由 GPU 合成，低频定时器保留完整 simDt 推进模拟与小人眼神
  // - 全部静止且暂停演示时彻底休眠（0% CPU）
  const needRaf =
    !ui.ready ||
    now < AWAKE ||
    ui.camAnim ||
    ui.camDirty ||
    backBusy ||
    tilesMv ||
    visMv ||
    board.drag ||
    ui.tileDrag ||
    board.needSync ||
    board.needLayout ||
    board.edgesDirty ||
    app.wallDirty ||
    ui.wallCanvasDirty ||
    wallHasAnim ||
    (ui.minimapDirty && app.mode === 'board' && !ui.lens) ||
    hasMateHop(now);

  if (needRaf) {
    if (!RAF) RAF = requestAnimationFrame(frame);
  } else if (hasMateRun()) {
    scheduleSleep(55);
  } else if (simActive()) {
    scheduleSleep(110);
  } else {
    SLEEPING = true;
  }
}
