import {
  copyCard,
  pauseTask,
  rechoose,
  removeCard,
  resumeTask,
  shiftTask,
  userAnswer,
  userUnlink,
} from '../../core/actions.ts';
import { endCall, pickUp, putDown } from '../../core/calls.ts';
import { allBoards, app, board, inBoard, live, nameOf, nowView } from '../../core/context.ts';
import { bIcon } from '../../core/icons.ts';
import { setStance } from '../../core/stance.ts';
import { setPolicy } from '../../core/tells.ts';
import { fmtDur, fmtSpan } from '../../core/time.ts';
import { undoOn } from '../../core/undo.ts';
import { sceneMenu, setSpeed } from '../../demo/scenes.ts';
import { redoLast, undoLast } from '../actions/undo.ts';
import { CAM, fitCam, flyTo, focusCard, isFit, zoomAt } from '../canvas/camera.ts';
import { aimNow, canDrag, endDrag, placeDrag, startDrag } from '../canvas/drag.ts';
import { hoverRel, setLines } from '../canvas/edges.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { toggleFold } from '../canvas/folds.ts';
import { leaveCard, openCard, shutCard } from '../canvas/open.ts';
import { MM } from '../canvas/minimap.ts';
import { enterHistory, exitHistory, stopPlay, togglePlay } from '../canvas/timeline.ts';
import { critMenu } from '../cards/crits.ts';
import { tellDo } from '../cards/tell.ts';
import { ask, CH, chatClick, copyText, openChat } from '../chat/chat.ts';
import { $, $$, isTyping, vp, vpRect } from '../dom.ts';
import { closeDrawer, drawerOpen, openDrawer } from '../drawer/drawer.ts';
import { copyDoc, openFile } from '../drawer/file.ts';
import { renderSummary } from '../drawer/summary.ts';
import { autosize, cancelEdit, commitEdit, editClick, editKey, gripDown, sizeEdit, startEdit } from '../edit/form.ts';
import { newCard } from '../edit/new.ts';
import { openPolicy, paintPolicy } from '../lens/know.ts';
import { closeLens, LENS_KEYS, lensClick, lensKey, openLens, renderLens } from '../lens/lens.ts';
import { lvOpen, openLive } from '../live/live.ts';
import { adjacentPanel, bindPanels, openArchives } from '../panels/menu.ts';
import { setLook } from '../mates/look.ts';
import { copyNote, flushNudge, gripEnd, NUDGE, nudgeNote, offerOff, placeFree, RZ } from '../notes/free.ts';
import { bindFree, newNoteAt, noteSpot, toneTo } from '../notes/place.ts';
import { openMedia } from '../notes/viewer.ts';
import { cardMenu, edgeList, edgeMenu, newMenu, openMenu } from '../popover/menu.ts';
import { closePop, placePop, worldOf } from '../popover/pop.ts';
import { openRel, relChoose, renderRel, startPick } from '../popover/rel.ts';
import { openThread, openTid, popClick, sendComment } from '../popover/thread.ts';
import { cardOp } from '../popover/toolbar.ts';
import { keepLine, openStance, paintStance, tickCalls } from '../sidebar/keep.ts';
import { ui } from '../state.ts';
import { setNotes } from '../ui/notes.ts';
import { setQuiet } from '../ui/quiet.ts';
import { bindTips } from '../ui/tips.ts';
import { say, SAY_UNDO } from '../ui/toast.ts';
import { backDo, backTo, FF, markSeen, noteMark, stopFF } from '../views/away.ts';
import { briefDo, roundOn, stillHere } from '../views/brief.ts';
import { seeThen } from '../views/check.ts';
import { closeHelp, openHelp } from '../views/help.ts';
import { endTour, peek, stepTour } from '../views/tour.ts';
import { applyCam, scheduleCam } from '../wall/camera.ts';
import { wallMateAt } from '../wall/canvas.ts';
import { dragSheet, dropSheet } from '../wall/drag.ts';
import {
  addProj,
  boardOf,
  delBoard,
  laneMenu,
  projMenu,
  sheetMenu,
  startEmptyPanel,
  tplMenu,
  unshelve,
} from '../wall/manage.ts';
import { refreshWall } from '../wall/paint.ts';
import { pickFor, renameBoard, renameLane, renameProj } from '../wall/rename.ts';
import { startWith } from '../wall/start.ts';
import { activate, goWall, hop, stepOut, switchTo } from '../wall/switch.ts';
import { closeSwitch, goHit, moveSwitch, openSwitch, renderSwitch } from '../wall/switcher.ts';
import { enterAt, tipAt, tipOff } from '../wall/tip.ts';
import { boardAt, toU, U, WALL, wallCam, wallLayout } from '../wall/wall.ts';
import { cardAct, laneAct, switchAct } from './actions.ts';
import { bindBars, toggleSide, toggleTop } from './bars.ts';
import { RAF, STARTED_LOOP, wake } from './loop.ts';
import { setTheme } from './theme.ts';
import { zoomInAt, zoomKey, zoomStep } from './zoom.ts';

/* ---------- 绑定 ---------- */
export function bindUI() {
  bindTips();
  bindPanels();
  bindBars();
  const V_ = vp(),
    IGN = 'button, input, textarea, a, [data-act], [data-edge], [data-file], [contenteditable=true]';
  const chrome = (t) =>
    t.closest &&
    t.closest(
      '#zoombar, #timeline, #minimap, #toasts, #history-banner, #ctb, #pop, #say, #palette, #lens, #start, #empty-panel, #away, #tour, #nrz, #nsg',
    );
  let PAN = null,
    GZ = null,
    SPACE = false,
    TAP = { k: '', t: 0, x: 0, y: 0 },
    PINCH = null,
    HELD = 0;
  bindFree();
  const PTS = new Map();
  /* 隔多久按事件发生的时刻算，不按处理到它的时刻：页面正忙时，双击也不会被当成两次单击 */
  const tap = (k, e) => {
    const n = e.timeStamp,
      x = e.clientX,
      y = e.clientY,
      d = TAP.k === k && n - TAP.t < (e.pointerType === 'touch' ? 380 : 500) && Math.hypot(x - TAP.x, y - TAP.y) < 26;
    TAP = { k: d ? '' : k, t: n, x, y };
    return d;
  }; // 返回 true 表示这是双击的第二下；两下离得远，是点了两处
  const pinch = () => {
    const [a, b] = [...PTS.values()],
      r = vpRect();
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
  };
  let BOX = null;
  new ResizeObserver(() => {
    const was = BOX,
      fit = ui.viewRect && app.started && app.mode === 'board' && !ui.camAnim && !board.edit && !board.pop && isFit(); // 窗口变大小、右栏开合：原来看的是全貌，就还是全貌
    ui.viewRect = null;
    BOX = vpRect();
    wallLayout();
    ui.minimapDirty = true;
    if (ui.lens) renderLens();
    if (app.mode === 'wall') {
      flyTo(wallCam(), 260, { wall: true });
    } else if (fit) {
      Object.assign(CAM, fitCam());
      applyCam(true);
    } else if (was && !ui.camAnim && (was.left !== BOX.left || was.top !== BOX.top)) {
      // 左栏、顶栏收放时，画布的左上角在动；卡片留在屏幕上原来的地方
      CAM.x += was.left - BOX.left;
      CAM.y += was.top - BOX.top;
      applyCam(true);
    }
  }).observe(V_);

  // 松手后自己摆正：缩小到底就回到全部看板正中；从墙上一路放大进来的，停在看板全貌
  let SNAP: Timer = 0;
  const snap = () => {
    clearTimeout(SNAP);
    SNAP = setTimeout(() => {
      if (ui.camAnim || ui.tileDrag) return;
      if (app.mode === 'wall') {
        if (U.z < WALL.z * 1.15) flyTo(wallCam(), 420, { wall: true });
      } else if (ui.cameIn) {
        const f = fitCam();
        if (CAM.z < f.z * 1.3) flyTo(f, 420);
      }
      ui.cameIn = false;
    }, 170);
  };
  const mid = () => {
      const r = vpRect();
      return { x: r.width / 2, y: r.height / 2 };
    },
    pinchBy = (e) => Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.009));
  addEventListener('keydown', zoomKey, true); // 抢在输入框和别的快捷键前面
  // 触控板捏合在网页里是“按着 Ctrl 的滚轮”。在左栏、顶栏、弹层上捏合，缩放的也是白板
  addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (app.started && !(e.target as any).closest('#viewport')) {
        const p = mid();
        zoomAt(p.x, p.y, CAM.z * pinchBy(e), true);
        snap();
      }
    },
    { passive: false, capture: true },
  );
  V_.addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest('#lens')) return; // 视角里正常上下滚
      if (!e.ctrlKey && e.target.closest('.th-list, #pop textarea')) return;
      e.preventDefault();
      if (!e.ctrlKey && e.target.closest('#pop')) return;
      const r = vpRect();
      tipOff();
      if (e.ctrlKey || e.metaKey) {
        if (GZ === null) zoomAt(e.clientX - r.left, e.clientY - r.top, CAM.z * pinchBy(e), true);
        snap();
      } else {
        ui.camAnim = null;
        CAM.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        CAM.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        scheduleCam();
      }
    },
    { passive: false },
  );
  // Safari 的捏合是另一套事件，整个网页都接
  const gAt = (e) => {
    const r = vpRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    return x >= 0 && y >= 0 && x <= r.width && y <= r.height ? { x, y } : mid();
  };
  document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    GZ = CAM.z;
  });
  document.addEventListener('gesturechange', (e: any) => {
    e.preventDefault();
    if (!app.started) return;
    const p = gAt(e),
      b = board;
    zoomAt(p.x, p.y, GZ * e.scale, true);
    if (board !== b) GZ = CAM.z / e.scale;
  }); // 缩放途中换了看板，基准也跟着换
  document.addEventListener('gestureend', (e) => {
    e.preventDefault();
    GZ = null;
    snap();
  });
  V_.addEventListener('scroll', () => {
    V_.scrollTop = 0;
    V_.scrollLeft = 0;
  }); // 输入时浏览器会想滚动画布，拦住

  V_.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (e.pointerType === 'touch' && !chrome(t)) {
      PTS.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (PTS.size === 2) {
        if (board.drag && board.drag.moved) endDrag(false);
        clearTimeout(ui.holdTimer);
        board.drag = PAN = null;
        if (ui.tileDrag) {
          const d = ui.tileDrag;
          ui.tileDrag = null;
          dropSheet(d, true);
        }
        PINCH = { ...pinch(), z: CAM.z, b: board };
        return;
      }
    }
    if ((e.button !== 0 && e.button !== 1) || (e.ctrlKey && e.button === 0) || chrome(t)) return;
    // 双击卡片的第二下：第一下已经让镜头动了，手底下可能换成了别的，仍算点在原来那张上
    if (
      e.button === 0 &&
      TAP.k[0] === 'c' &&
      e.timeStamp - TAP.t < 500 &&
      Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < 26 &&
      t.closest('.card')?.dataset.id !== TAP.k.slice(1)
    ) {
      e.preventDefault();
      AGAIN = TAP.k.slice(1);
      return;
    }
    const vr = vpRect(),
      sx = e.clientX - vr.left,
      sy = e.clientY - vr.top,
      cardEl = t.closest('.card'),
      id = cardEl && cardEl.dataset.id,
      hitHd = t.closest('.sheet-hd'),
      hitPl = t.closest('.plabel, #new-proj'),
      hitMate = app.mode === 'wall' && !hitHd && !hitPl ? wallMateAt(sx, sy) : null,
      hitBoard =
        (hitHd && app.boards[hitHd.dataset.b]) || (!hitPl && !t.closest('.board.on') ? boardAt(toU(sx, sy)) : null),
      nm = t.closest('[data-nm]');
    if (board.drag && board.drag.moved) {
      endDrag(false);
      return;
    }
    if (board.pop && board.pop.can && id && id !== board.pop.rel) {
      e.preventDefault();
      ui.press = performance.now();
      PICKED = id;
      return;
    } // 正在挑“和谁有关”：点哪张就是哪张
    if (board.pop) {
      ui.popClosed = { key: board.pop.key, t: performance.now() };
      closePop();
    }
    flushNudge();
    offerOff();
    if (board.edit) {
      if (id === board.edit.id) {
        const g = t.closest('.grip');
        if (g) gripDown(e, g);
        return;
      }
      commitEdit();
    }
    ui.press = performance.now();
    // 便签上哪儿都能抓：按在链接、勾选框、图片上也一样，拖了就是拖，没拖才算点它
    const nt = !!cardEl && !!board.state.cards[id] && board.state.cards[id].kind === 'note',
      ctl = t.closest(IGN);
    if (
      !SPACE &&
      e.button === 0 &&
      ctl &&
      !(nt && !t.closest('input:not([type=checkbox]), textarea, audio, [contenteditable=true]'))
    )
      return;
    if (hitMate && !SPACE && e.button === 0) {
      ui.wallMateDown = hitMate;
      return;
    }
    if (app.mode === 'wall' && hitBoard && !nm && !t.closest('.sheet-hd button') && !SPACE && e.button === 0) {
      ui.tileDrag = {
        b: hitBoard,
        sx: e.clientX,
        sy: e.clientY,
        px: hitBoard.P.x,
        py: hitBoard.P.y,
        moved: false,
        over: null,
      };
      return;
    }
    if (cardEl && !SPACE && e.button === 0 && board.vis[id]) {
      const f = t.closest('[data-f]'),
        m = t.closest('[data-m]'),
        tapped = { id, field: f && f.dataset.f, m: m && m.dataset.m, ctl: !!ctl && !m },
        touch = e.pointerType === 'touch' && !(nt && board.sel === id),
        w = worldOf(e.clientX, e.clientY); // 触屏上，选中的便签直接就能拖，不用再按住等
      if (nt && t.closest('video') && e.clientY > t.getBoundingClientRect().bottom - 44) return; // 拖的是进度条，不是便签
      if (canDrag(board.state.cards[id])) {
        board.drag = {
          ...tapped,
          sx: e.clientX,
          sy: e.clientY,
          cx: e.clientX,
          cy: e.clientY,
          gx: w.x - board.vis[id].x,
          gy: w.y - board.vis[id].y,
          moved: false,
          touch,
          pid: e.pointerId,
          alt: e.altKey,
        };
        clearTimeout(ui.holdTimer);
        if (touch)
          ui.holdTimer = setTimeout(() => {
            if (board.drag && board.drag.id === id && !board.drag.moved) startDrag();
          }, 380);
        return;
      }
      PAN = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, card: tapped };
      ui.camAnim = null;
      return; // 拖不动的卡（问题、假设、目标），拖它就是挪画布
    }
    const lt = t.closest('[data-lt]');
    PAN = {
      sx: e.clientX,
      sy: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      moved: false,
      lt: lt && lt.dataset.lt,
      nm: nm && nm.dataset.nm,
      sh: hitBoard ? hitBoard.id : null,
    };
    ui.camAnim = null;
    V_.classList.add('panning');
    // 触屏没有右键：在空白处按住不动，出同一个菜单
    if (
      e.pointerType === 'touch' &&
      app.mode === 'board' &&
      live() &&
      !PAN.lt &&
      !PAN.nm &&
      (!PAN.sh || app.boards[PAN.sh] === board)
    ) {
      clearTimeout(ui.holdTimer);
      ui.holdTimer = setTimeout(() => {
        if (!PAN || PAN.moved || PTS.size > 1) return;
        PAN = null;
        V_.classList.remove('panning');
        HELD = performance.now();
        if (navigator.vibrate) navigator.vibrate(12);
        newMenu(worldOf(e.clientX, e.clientY));
      }, 480);
    }
  });
  V_.addEventListener('pointermove', (e) => {
    {
      const r = vpRect();
      ui.pointer =
        e.pointerType === 'mouse' && !chrome(e.target) ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
    }
    if (PTS.has(e.pointerId)) PTS.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (PINCH) {
      if (PTS.size < 2) return;
      const p = pinch();
      CAM.x += p.x - PINCH.x;
      CAM.y += p.y - PINCH.y;
      PINCH.x = p.x;
      PINCH.y = p.y;
      zoomAt(p.x, p.y, (PINCH.z * p.d) / PINCH.d, true);
      if (board !== PINCH.b) {
        PINCH.z = (CAM.z * PINCH.d) / p.d;
        PINCH.b = board;
      }
      return;
    }
    if (ui.wallMateDown) {
      if (Math.hypot(e.clientX - ui.wallMateDown.cx, e.clientY - ui.wallMateDown.cy) > 20) ui.wallMateDown = null;
      else return;
    }
    if (ui.tileDrag) {
      if (!ui.tileDrag.moved) {
        if (Math.hypot(e.clientX - ui.tileDrag.sx, e.clientY - ui.tileDrag.sy) < 6) return;
        ui.tileDrag.moved = true;
        tipOff();
        V_.setPointerCapture(e.pointerId);
        ui.tileDrag.b.dom.hd.classList.add('drag');
        ui.wallCanvasDirty = true;
      }
      dragSheet(e);
      return;
    }
    if (board.drag) {
      board.drag.cx = e.clientX;
      board.drag.cy = e.clientY;
      board.drag.alt = e.altKey;
      if (!board.drag.moved) {
        const far = Math.hypot(e.clientX - board.drag.sx, e.clientY - board.drag.sy);
        if (far < (board.drag.touch ? 9 : 5)) return;
        if (!board.drag.touch) {
          startDrag();
          return;
        }
        clearTimeout(ui.holdTimer);
        PAN = { sx: board.drag.sx, sy: board.drag.sy, lx: board.drag.sx, ly: board.drag.sy, moved: true };
        board.drag = null;
        V_.setPointerCapture(e.pointerId); // 手指一碰就滑：是想挪画布
      } else if (board.drag.free) {
        placeFree();
        return;
      } else {
        placeDrag();
        aimNow();
        return;
      }
    }
    if (PAN) {
      if (!PAN.moved) {
        if (Math.hypot(e.clientX - PAN.sx, e.clientY - PAN.sy) < 4) return;
        PAN.moved = true;
        if (PAN.card && PAN.card.ctl) ui.dragged = true;
        V_.setPointerCapture(e.pointerId);
      }
      CAM.x += e.clientX - PAN.lx;
      CAM.y += e.clientY - PAN.ly;
      PAN.lx = e.clientX;
      PAN.ly = e.clientY;
      scheduleCam();
      return;
    }
    if (app.mode === 'wall' && e.pointerType === 'mouse' && !ui.camAnim) tipAt(e);
  });
  V_.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || app.mode === 'wall' || ui.lens || board.drag || PAN) return;
    if (e.target.closest('#nrz')) return;
    const c = e.target.closest('.card, .fd'),
      id = c ? c.dataset.id || c.dataset.fid : null;
    ui.noteHover = c && c.classList.contains('k-note') ? [board, id] : [];
    hoverRel(id);
  });
  // 聊天里提到哪张，指着就在白板上描个边
  $('#pane-chat').addEventListener('pointerover', (e) => {
    const x = e.target.closest('[data-focus]'),
      id = x ? x.dataset.focus : null;
    if (CH.pk === id || ui.tour) return;
    CH.pk = id;
    peek(id && app.mode === 'board' && !ui.lens ? [id] : []);
    hoverRel(id && app.mode === 'board' && !ui.lens ? id : null);
  });
  $('#pane-chat').addEventListener('pointerleave', () => {
    CH.pk = null;
    if (!ui.tour) {
      peek([]);
      hoverRel(null);
    }
  });
  V_.addEventListener('pointerleave', () => {
    ui.pointer = null;
    ui.noteHover = [];
    tipOff();
    hoverRel(null);
  });
  const up = (e) => {
    PTS.delete(e.pointerId);
    if (PTS.size < 2) {
      if (PINCH) snap();
      PINCH = null;
    }
    setTimeout(() => {
      ui.press = 0;
    }, 0); // 等 click 派发完再重画，不然按钮会在手底下被换掉
    clearTimeout(ui.holdTimer);
    if (AGAIN) {
      const x = AGAIN;
      AGAIN = null;
      if (e.type !== 'pointercancel') tapCard(x, null, TAPM, e);
      return;
    }
    if (PICKED) {
      const x = PICKED;
      PICKED = null;
      if (board.pop && board.pop.can && e.type !== 'pointercancel') relChoose(x);
      return;
    }
    if (ui.wallMateDown) {
      const m = ui.wallMateDown;
      ui.wallMateDown = null;
      if (e.type !== 'pointercancel') switchTo(m.b, m.card ? { card: m.card } : { fit: true });
      return;
    }
    if (ui.tileDrag) {
      const d = ui.tileDrag;
      ui.tileDrag = null;
      if (d.moved) dropSheet(d, e.type === 'pointercancel');
      else enterAt(d.b, e);
      return;
    }
    if (board.drag) {
      const d = board.drag,
        ok = e.type !== 'pointercancel';
      if (d.moved) {
        d.cx = ok ? e.clientX : d.cx;
        d.cy = ok ? e.clientY : d.cy;
        if (ok) d.free ? placeFree() : aimNow();
        endDrag(ok);
        return;
      }
      board.drag = null;
      if (ok && !d.ctl) tapCard(d.id, d.field, d.m, e);
    }
    if (PAN) {
      const p = PAN;
      PAN = null;
      V_.classList.remove('panning');
      if (p.moved) return;
      if (p.card) {
        if (e.type !== 'pointercancel' && !p.card.ctl) tapCard(p.card.id, p.card.field, p.card.m, e);
        return;
      }
      if (e.type === 'pointercancel') return;
      if (p.nm) {
        if (tap('n' + p.nm, e)) {
          const [k, id] = [p.nm[0], p.nm.slice(2)];
          if (k === 'b') renameBoard(app.boards[id]);
          else renameProj(app.projects.find((x) => x.id === id));
        }
        return;
      }
      if (p.sh && app.boards[p.sh] !== board) {
        switchTo(app.boards[p.sh], { fit: true });
        return;
      }
      if (app.mode === 'wall') {
        if (tap('wall', e)) zoomInAt(e.clientX, e.clientY, e.altKey);
        return;
      }
      if (p.lt) {
        if (tap('l' + p.lt, e)) renameLane(p.lt);
        return;
      }
      if (tap('bg', e)) zoomInAt(e.clientX, e.clientY, e.altKey);
      else if (board.sel) {
        shutCard();
        board.sel = null;
        scheduleRender();
      }
    }
  };
  /* 单击一张卡：放大并写出详情；双击：打开来改；双击图片：看大图 */
  const tapCard = (id, f, m, e) => {
    if (!tap('c' + id, e)) {
      TAPM = m;
      openCard(id);
    } else if (m) openMedia(id, m);
    else if (live()) startEdit(id, f);
    board.needLayout = true;
    scheduleRender();
  };
  let AGAIN = null,
    TAPM = null; // 第一下点在哪张图上
  let PICKED = null;
  V_.addEventListener('pointerup', up);
  V_.addEventListener('pointercancel', up);
  addEventListener('blur', () => {
    ui.press = 0;
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (ui.switcher && !(e.target as any).closest('#switch, #btn-switch')) closeSwitch();
    },
    true,
  );
  V_.addEventListener('contextmenu', (e) => {
    if (e.target.closest('textarea, input, [contenteditable=true], #lens')) return;
    e.preventDefault();
    if (board.drag && board.drag.moved) {
      if (!board.drag.touch) endDrag(false);
      return;
    }
    if (chrome(e.target) || performance.now() - HELD < 1200) return; // 安卓按住不动也会报一次右键，别和按住拖动、按住出菜单打架
    const vr = vpRect(),
      sx = e.clientX - vr.left,
      sy = e.clientY - vr.top,
      c = e.target.closest('.card'),
      g = e.target.closest('[data-edge]'),
      hd = e.target.closest('.frame-hd'),
      shHd = e.target.closest('.sheet-hd'),
      pl = e.target.closest('.plabel [data-nm]'),
      mt = e.target.closest('.mate'),
      pt = worldOf(e.clientX, e.clientY);
    if (app.mode === 'wall') {
      if (pl)
        projMenu(
          app.projects.find((p) => 'p:' + p.id === pl.dataset.nm),
          pt,
        );
      else {
        const wm = !shHd && !e.target.closest('.plabel, #new-proj') ? wallMateAt(sx, sy) : null;
        const wb = wm ? wm.b : shHd ? app.boards[shHd.dataset.b] : boardAt(toU(sx, sy));
        if (wb) sheetMenu(wb, pt);
        else openMenu(pt, [{ i: 'project', t: '新项目', f: addProj }], 'wall');
      }
      return;
    }
    if (!live() || (c && board.edit && board.edit.id === c.dataset.id)) return;
    if (board.edit) commitEdit();
    if (c) {
      board.sel = c.dataset.id;
      scheduleRender();
      cardMenu(board.sel, pt);
    } else if (g) edgeMenu(g.dataset.edge, pt);
    else if (mt && mt.dataset.mb === board.id) laneMenu(mt.dataset.mate, pt);
    else if (hd) laneMenu(hd.parentNode.dataset.fr, pt);
    else newMenu(pt);
  });

  document.addEventListener('click', (e) => {
    const q = (s) => (e.target as any).closest(s);
    let b;
    if ((e.target as any).isContentEditable) return;
    if (ui.help && (q('[data-hp]') || !q('.hp'))) return closeHelp();
    if (!$('#chto').hidden && !q('#chto, [data-chto]')) $('#chto').hidden = true;
    if (q('#pane-chat, #chto') && chatClick(e)) return;
    if ((b = q('[data-tour]'))) return stepTour(+b.dataset.tour);
    if ((b = q('[data-ask]')))
      return openChat({ b: b.dataset.b, ctx: b.dataset.id ? [b.dataset.id] : [], q: b.dataset.ask });
    if (q('[data-notes]')) {
      setNotes(!ui.notes);
      if (ui.help) {
        closeHelp();
        openHelp();
      }
      return;
    }
    if (q('#btn-help')) return openHelp();
    if ((b = q('[data-bk]'))) return backDo(b.dataset.bk, b.dataset.id);
    if (q('#bkto')) return backTo();
    if ((b = q('[data-br]'))) return briefDo(b.dataset.br, b.dataset.v);
    if (q('#brf')) return briefDo('open');
    if (q('#empty-new')) return startEmptyPanel();
    if (q('#empty-archives')) return openArchives();
    if (q('#shelf')) {
      openSwitch();
      const x = $('.sw-sh');
      if (x) x.scrollIntoView({ block: 'end' });
      return;
    }
    if ((b = q('[data-shelf]')) && !q('[data-kend]')) {
      closeSwitch();
      return unshelve(b.dataset.shelf);
    }
    if (q('[data-mkx]')) {
      $('#mkc').hidden = true;
      return;
    }
    if ((b = q('[data-me]'))) {
      const k = b.dataset.me;
      if (k === 'brief') {
        if (ui.lens) closeLens();
        return briefDo('open');
      }
      if (k === 'st') return openStance();
      return openLens('todo', { tab: 'check', side: -1 });
    }
    if (q('#ib-hush')) return setQuiet(!ui.quiet);
    if ((b = q('[data-cont]')) && app.boards[b.dataset.cont]) {
      const t = app.boards[b.dataset.cont],
        id = t.mark && t.mark.id;
      return switchTo(t, id ? { card: inBoard(t, () => (board.state.cards[id] ? id : null)) } : {});
    }
    if ((b = q('[data-kend]'))) {
      const t = boardOf(b.dataset.b) || board,
        [cid, st] = b.dataset.kend.split('/');
      inBoard(t, () => endCall(cid, st));
      say(st === 'done' ? '已完成' : '取消提醒', () => undoOn(t));
      app.wallAt = 0;
      return ui.lens ? renderLens() : undefined;
    }
    if ((b = q('[data-cid]')) && !q('.ib-q') && !(ui.lens && ui.lens.k === 'todo')) {
      if (b.dataset.b && app.boards[b.dataset.b] !== board) activate(app.boards[b.dataset.b]);
      return openLens('todo', { cur: b.dataset.key, side: -1 });
    }
    if (ui.help === 'stance' && (b = q('[data-stance]'))) {
      setStance(b.dataset.stance);
      paintStance();
      return;
    }
    if (ui.help === 'stance' && (b = q('[data-down]'))) {
      closeHelp();
      return +b.dataset.down ? putDown(board, +b.dataset.down) : pickUp(board);
    }
    if ((b = q('[data-crit]'))) return critMenu(b);
    if ((b = q('[data-then]'))) return seeThen(board, b.dataset.then);
    if (q('#btn-scene')) return app.live ? openLive() : sceneMenu(q('#btn-scene'));
    if ((b = q('[data-lvcopy]'))) return copyText(b.dataset.lvcopy);
    if ((b = q('[data-lvgo]')) && app.boards[b.dataset.lvgo]) {
      closeHelp();
      return switchTo(app.boards[b.dataset.lvgo], { fit: true });
    }
    if ((b = q('[data-lens]'))) {
      const k = b.dataset.lens;
      if (k === 'board') closeLens();
      else if (ui.lens && ui.lens.k === k && b.closest('#pills')) $('#lens').scrollTo({ top: 0, behavior: 'smooth' });
      else openLens(k, b.closest('#inbox') ? { side: -1 } : {});
      return;
    } // 已经在这个视图里，再点一下菜单只回到顶部，连点两下不会一开一关
    if (ui.lens && q('#lens')) {
      if (lensClick(e)) return;
    }
    if (ui.lens && ui.lens.k === 'todo' && (b = q('#inbox [data-key]')) && !q('.ib-q')) {
      ui.lens.dir = 1;
      ui.lens.cur = b.dataset.key;
      if (b.dataset.b && b.dataset.b !== board.id) ui.lens.all = true;
      return renderLens();
    }
    if ((b = q('#tl-ticks [data-at]'))) {
      stopPlay();
      return enterHistory(+b.dataset.at);
    }
    if (q('[data-start]')) return startWith($('#st-q').value);
    if ((b = q('[data-idea]'))) return startWith(b.textContent);
    if ((b = q('[data-fold]'))) return toggleFold(b.dataset.fold);
    if ((b = q('[data-file]')) && !q('.pin')) return openFile(b.dataset.id, +b.dataset.file);
    if ((b = q('[data-raw]'))) {
      ui.rawSummary = b.dataset.raw === '1';
      return renderSummary();
    }
    if ((b = q('#pane-file [data-focus]')) && ui.doc && ui.doc.b !== board.id)
      return switchTo(app.boards[ui.doc.b], { card: b.dataset.focus });
    // 看全部时，左栏里的条目属于别的看板：先换过去再处理
    if ((b = q('#inbox [data-b]')) && app.boards[b.dataset.b]) {
      if (app.boards[b.dataset.b] !== board) activate(app.boards[b.dataset.b]);
      if (b.dataset.go) return switchTo(board, { fit: true });
    }
    if ((b = q('[data-hit]'))) return goHit(b.dataset.hit);
    if ((b = q('[data-sw]'))) return switchAct(b);
    // 点小家伙：在墙上是去找它，在看板里是跟它说话
    if ((b = q('[data-mate]'))) {
      const bd = app.boards[b.dataset.mb],
        a = b.dataset.mate,
        m = bd && bd.mates[a];
      if (!m) return;
      if (app.mode === 'wall' || bd !== board) return switchTo(bd, m.card ? { card: m.card } : { fit: true });
      return live() ? openChat({ to: a, ctx: m.card && board.state.cards[m.card] ? [m.card] : [] }) : undefined;
    }
    if ((b = q('[data-look]')))
      return board.pop && board.pop.look && setLook(board.pop.look, b.dataset.look, b.dataset.v);
    if (q('#btn-wall')) return app.mode === 'wall' ? switchTo(board) : goWall();
    if (q('[data-agmore]')) {
      ui.wallAllAgents = !ui.wallAllAgents;
      app.wallDirty = true;
      app.wallAt = 0;
      wake();
      return;
    }
    if (q('#btn-switch')) return openSwitch();
    if (q('#ib-more')) return goWall();
    if (q('#new-proj')) return addProj();
    if ((b = q('[data-addb]'))) {
      const p = app.projects.find((x) => x.id === b.dataset.addb),
        r = b.getBoundingClientRect();
      return tplMenu(p, worldOf(r.left, r.top + 40));
    }
    if ((b = q('[data-ed]'))) return editClick(b);
    if ((b = q('[data-pop]'))) return popClick(b);
    if ((b = q('[data-ic]'))) {
      const set = board.pop && board.pop.pick;
      closePop();
      if (set) set(b.dataset.ic);
      return;
    }
    if ((b = q('[data-pick]'))) {
      const r = b.getBoundingClientRect();
      return live() ? pickFor(b.dataset.pick, worldOf(r.left, r.bottom)) : undefined;
    }
    if ((b = q('[data-mi]'))) {
      const m = board.pop && board.pop.items && board.pop.items[+b.dataset.mi];
      closePop();
      if (m && m.f) m.f();
      return;
    }
    if ((b = q('[data-ntone]'))) {
      const id = board.pop && board.pop.key.startsWith('m:tone') ? board.pop.key.slice(6) : board.sel;
      closePop();
      return toneTo(id, b.dataset.ntone);
    }
    if ((b = q('[data-tb]'))) {
      if (board.sel) cardOp(b.dataset.tb, board.sel, b);
      return;
    }
    if (q('[data-undo]')) {
      $('#say').hidden = true;
      return SAY_UNDO && SAY_UNDO();
    }
    if ((b = q('[data-relv]'))) return startPick(b.dataset.relv);
    if ((b = q('[data-relto]'))) return relChoose(b.dataset.relto);
    if ((b = q('[data-tale]'))) return openLens('tale', { id: b.dataset.tale });
    if ((b = q('[data-told]'))) {
      const m = tellDo(b.dataset.told, b.dataset.v);
      if (m) say(m, true);
      return;
    }
    if (q('[data-policy]')) return openPolicy();
    if ((b = q('[data-pol]'))) {
      setPolicy(b.dataset.pol, b.dataset.v);
      if (ui.help === 'policy') paintPolicy();
      return;
    }
    if ((b = q('[data-lines]'))) return setLines(!ui.lines);
    if ((b = q('.card [data-rel], #pop [data-rel]'))) return openRel(b.dataset.rel);
    if ((b = q('[data-stuck]')) && !q('#lens')) return openLens('stuck', { cur: b.dataset.stuck });
    if ((b = q('[data-new]'))) {
      const k = b.dataset.new,
        r = b.getBoundingClientRect();
      if (k === 'plan')
        openMenu(
          worldOf(r.right + 10, r.top - 7),
          board.agentIds.map((a) => ({ a, t: nameOf(a), f: () => newCard('plan', { lane: a }) })),
          'plan',
        );
      else if (k === 'note') newNoteAt(null);
      else newCard(k);
      return;
    }
    if ((b = q('[data-leg]'))) {
      board.filter = board.filter === b.dataset.leg ? null : b.dataset.leg;
      return scheduleRender();
    }
    if (q('#btn-chat')) return openChat();
    if ((b = q('[data-dr]'))) {
      if (b.closest('#topbar') && drawerOpen() && ui.drawerTab === b.dataset.dr) closeDrawer();
      else openDrawer(b.dataset.dr);
      return;
    }
    if ((b = q('[data-copyout]'))) {
      const o = app.boards[b.dataset.b] || board,
        c = o.state.cards[b.dataset.copyout];
      if (c && navigator.clipboard)
        navigator.clipboard.writeText(c.out).then(
          () => say('已复制'),
          () => say('复制失败'),
        );
      return;
    }
    if ((b = q('[data-copy]'))) return copyDoc(b.dataset.copy);
    if (app.live && (b = q('[data-lvopen]'))) return lvOpen(b.dataset.lvopen);
    if ((b = q('[data-unlink]'))) return userUnlink(b.dataset.unlink);
    if ((b = q('[data-lact]'))) return laneAct(b.dataset.lact, b.dataset.lane);
    if ((b = q('[data-act]'))) return cardAct(b);
    if ((b = q('[data-open]'))) return live() ? openTid(b.dataset.open) : undefined;
    if ((b = q('.edges [data-edge]'))) {
      const pt = worldOf(e.clientX, e.clientY);
      if (b.dataset.es) edgeList(b.dataset.es.split(' '), pt);
      else if (live()) edgeMenu(b.dataset.edge, pt);
      return;
    }
    if ((b = q('[data-focus]'))) {
      const id = b.dataset.focus;
      if (!id || !board.view.cards[id]) return;
      if (b.closest('#pop')) closePop();
      if (b.closest('#pane-detail')) board.sel = id;
      focusCard(id);
      scheduleRender();
    }
  });
  $('#btn-switch').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (app.mode !== 'board') return;
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(
      worldOf(r.left, r.bottom),
      [
        { i: 'edit', t: '重命名', f: () => renameBoard(board) },
        { i: bIcon(board), t: '图标', f: () => pickFor('b:' + board.id, worldOf(r.left, r.bottom)) },
        { i: 'wall', t: '全部看板', f: goWall },
        { s: 1 },
        {
          i: 'trash',
          t: '删除',
          danger: 1,
          f: () => {
            const b = board;
            goWall();
            delBoard(b);
          },
        },
      ],
      'crumb',
    );
  });
  document.addEventListener('input', (e) => {
    const t = e.target as any;
    if (t.id === 'sw-q') {
      ui.switcher.q = t.value;
      renderSwitch();
      return;
    }
    if (t.id === 'ch-q') {
      CH.q = t.value;
      autosize(t);
      return;
    }
    if (t.id === 'rl-q' && board.pop) {
      board.pop.q = t.value;
      renderRel();
      placePop();
      return;
    }
    if (t.tagName !== 'TEXTAREA') return;
    autosize(t);
    if (t.closest('.card')) sizeEdit();
    else if (board.pop && board.pop.th) {
      board.drafts[board.pop.th.key] = t.value;
      placePop();
    }
  });
  document.addEventListener('focusout', () => scheduleRender());

  for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel'])
    addEventListener(k, stillHere, { capture: true, passive: true });
  addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return; // 中文输入法正在选字
    const t = e.target as any,
      k = e.key.toLowerCase(),
      mod = e.metaKey || e.ctrlKey,
      hit = (f) => {
        e.preventDefault();
        f();
      };
    const ar = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k] as [number, number];
    if (!$('#intro').hidden) {
      if (k === 'enter' && !t.closest?.('button, summary')) hit(() => $('.intro-act .btn.on')?.click());
      return;
    }
    if ($('#panels').matches(':popover-open')) return;
    if (ui.help) {
      if (k === 'escape' || k === '?') hit(closeHelp);
      return;
    }
    ui.typedAt = isTyping() ? performance.now() : ui.typedAt;
    if (t.id === 'mk-q') {
      if (k === 'enter') hit(() => noteMark(t.value));
      if (k === 'escape')
        hit(() => {
          $('#mkc').hidden = true;
        });
      return;
    }
    if (t.id === 'keep-q') {
      if (k === 'enter')
        hit(() => {
          if (keepLine(t.value)) t.value = '';
        });
      if (k === 'escape') hit(() => t.blur());
      return;
    }
    if (FF && k === 'escape') return hit(() => stopFF());
    if (t.id === 'ch-q') {
      if (k === 'enter' && !e.shiftKey) hit(() => ask(t.value));
      if (k === 'escape')
        hit(() => {
          t.blur();
          if (!t.value) closeDrawer();
        });
      return;
    }
    if (ui.tour && !isTyping()) {
      if (k === 'arrowright' || k === 'enter' || k === ' ') return hit(() => stepTour(1));
      if (k === 'arrowleft') return hit(() => stepTour(-1));
      if (k === 'escape') return hit(() => endTour());
    }
    if ((k === '/' || k === '／') && !isTyping() && !mod && !ui.switcher) return hit(() => openChat());
    if (ui.lens && !ui.switcher && !(t.closest && t.closest('#drawer')) && lensKey(e)) return;
    if (mod && k === 'k') return hit(() => openSwitch());
    if (ui.switcher && !t.isContentEditable) {
      if (k === 'escape') return hit(closeSwitch);
      if (k === 'enter' && t.closest('button')) return;
      if (k === 'enter') return hit(() => ui.switcher.cur && goHit(ui.switcher.cur));
      if (ar && !(ar[0] && t.value)) return hit(() => moveSwitch(...ar));
      return;
    }
    if (t.id === 'st-q') {
      if (k === 'enter') hit(() => startWith(t.value));
      if (k === 'escape') t.blur();
      return;
    }
    if (isTyping()) {
      const own = t.dataset && (t.dataset.own || t.dataset.re);
      if (own) {
        if (k === 'enter' && t.value.trim()) {
          e.preventDefault();
          t.dataset.own ? userAnswer(own, -1, t.value.trim()) : rechoose(own, -1, t.value.trim());
        }
        if (k === 'escape') {
          t.blur();
          closePop();
        }
      } else if (t.closest('.card')) editKey(e);
      else if (t.id === 'rl-q') {
        if (k === 'enter') {
          const x = $('#pop [data-relto]');
          if (x) hit(() => relChoose(x.dataset.relto));
        }
        if (k === 'escape') hit(closePop);
      } else if (t.closest('#pop')) {
        if (k === 'enter' && !e.shiftKey) {
          e.preventDefault();
          sendComment(t.value);
        }
        if (k === 'escape') closePop();
      }
      return;
    }
    const c = app.mode === 'board' && board.sel && live() ? board.state.cards[board.sel] : null;
    if (NUDGE && !ar && k !== 'shift') flushNudge();
    if (mod && k === 'z') return hit(e.shiftKey ? redoLast : undoLast);
    if (mod && k === 'd' && c && !['question', 'result', 'goal'].includes(c.kind))
      return hit(() => (c.kind === 'note' ? copyNote(board.sel) : copyCard(board.sel)));
    if (e.altKey && e.shiftKey && ar?.[0] && !ui.tileDrag && !board.drag) return hit(() => adjacentPanel(ar[0]));
    if (e.altKey && ar) return hit(() => hop(...ar));
    if (e.altKey && /^Digit[1-9]$/.test(e.code))
      return hit(() => {
        const b = allBoards()[+e.code[5] - 1];
        if (b) switchTo(b);
      });
    if (board.drag && board.drag.free && k === 'alt') {
      board.drag.alt = true;
      return;
    }
    if (mod || e.altKey) return;
    if (board.pop && board.pop.items && ar && ar[1])
      return hit(() => {
        const m = $$('#pop .mi'),
          i = m.indexOf(document.activeElement);
        m[(i + ar[1] + m.length) % m.length].focus();
      });
    if (k === 'enter' && t.closest && t.closest('button')) return;
    if (app.mode === 'wall') {
      if (ar) return hit(() => hop(...ar));
      if (k === 'enter') return hit(() => switchTo(board, { fit: true }));
      if (k === 'escape') return hit(() => (board.pop ? closePop() : ui.brief ? briefDo('x') : switchTo(board)));
      if (k === 'b') return hit(() => briefDo('open'));
    }
    if (k === ' ' && !(t.closest && t.closest('button')))
      return hit(() => {
        SPACE = true;
        V_.style.cursor = 'grab';
      });
    if (c && c.kind === 'note' && ar && !board.pop && !board.drag)
      return hit(() => nudgeNote(board.sel, ar[0] * (e.shiftKey ? 40 : 8), ar[1] * (e.shiftKey ? 40 : 8)));
    if (k === 'escape')
      return hit(() => {
        if (board.drag && board.drag.moved) endDrag(false);
        else if (RZ) gripEnd(false);
        else if (board.pop) closePop();
        else if (board.edit) cancelEdit();
        else if (!live()) exitHistory();
        else if (leaveCard()) return;
        else if (board.sel || board.filter) {
          board.sel = board.filter = null;
          scheduleRender();
        } else if (drawerOpen()) closeDrawer();
        else goWall();
      });
    if (c) {
      if (k === 'e' || k === 'enter') return hit(() => startEdit(board.sel));
      if (k === 'c') return hit(() => openThread({ card: board.sel }));
      if (k === 'l') return hit(() => openRel(board.sel));
      if (k === 'r') return hit(() => openLens('tale', { id: board.sel }));
      if ((k === '[' || k === ']') && c.kind === 'plan') return hit(() => shiftTask(board.sel, k === '[' ? -1 : 1));
      if (k === 'p' && c.kind === 'activity' && !['done', 'failed'].includes(c.status))
        return hit(() => (c.status === 'paused' ? resumeTask(board.sel) : pauseTask(board.sel)));
      if (k === 'backspace' || k === 'delete') return hit(() => removeCard(board.sel));
    }
    if (k === 'f') hit(stepOut);
    if (k === 'b' && (ui.prev || roundOn())) hit(backTo);
    if (k === 'n' && app.mode === 'board') hit(() => newNoteAt(noteSpot()));
    if (k === '=' || k === '+') hit(() => zoomStep(1, e.repeat));
    if (k === '-') hit(() => zoomStep(-1, e.repeat));
    if (/^[1234]$/.test(k)) hit(() => openLens(LENS_KEYS[+k - 1]));
    if (k === 'g' && app.mode === 'board') hit(() => setLines(!ui.lines));
    if (k === 't') hit(() => setNotes(!ui.notes));
    if (k === 's') hit(toggleSide);
    if (k === 'h') hit(toggleTop);
    if (k === '?') hit(openHelp);
  });
  addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      SPACE = false;
      V_.style.cursor = '';
    }
    if (e.key === 'Alt' && board.drag) board.drag.alt = false;
  });

  const mm = $('#minimap');
  let MMD = false;
  const mmGo = (e) => {
    if (!MM) return;
    const a = mm.getBoundingClientRect(),
      r = vpRect(),
      wx = (e.clientX - a.left - MM.ox) / MM.s,
      wy = (e.clientY - a.top - MM.oy) / MM.s;
    ui.camAnim = null;
    CAM.x = r.width / 2 - wx * CAM.z;
    CAM.y = r.height / 2 - wy * CAM.z;
    scheduleCam();
  };
  mm.addEventListener('pointerdown', (e) => {
    MMD = true;
    mm.setPointerCapture(e.pointerId);
    mmGo(e);
  });
  mm.addEventListener('pointermove', (e) => {
    if (MMD) mmGo(e);
  });
  mm.addEventListener('pointerup', () => {
    MMD = false;
  });

  $('#z-in').onclick = () => zoomStep(1);
  $('#z-out').onclick = () => zoomStep(-1);
  $('#zoom-val').onclick = () => zoomStep(0);
  $('#z-fit').onclick = stepOut;
  $('#z-undo').onclick = undoLast;
  $('#z-redo').onclick = redoLast;
  $('#btn-sim').onclick = () => {
    setSpeed(app.speed ? 0 : 1);
    ui.wallCanvasDirty = true;
    wake();
  };
  $('#dr-close').onclick = closeDrawer;
  $('#btn-theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#tl-range').addEventListener('input', (e) => {
    stopPlay();
    enterHistory(+e.target.value);
  });
  $('#tl-play').onclick = togglePlay;
  $('#hb-back').onclick = exitHistory;
  for (const k of ['pointerdown', 'keydown'])
    addEventListener(
      k,
      () => {
        app.touchedAt = Date.now();
      },
      true,
    );
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize'])
    addEventListener(ev, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });
  setInterval(() => {
    if (!document.hidden && STARTED_LOOP && !RAF) {
      const n = performance.now();
      markSeen(n);
      tickCalls(n);
      if (app.wallDirty) refreshWall(n);
    }
  }, 1000);
  setInterval(() => {
    const n = nowView();
    $$('[data-since]').forEach((s) => {
      const t = (s.dataset.sp ? fmtSpan : fmtDur)(n - +s.dataset.since),
        x = s.firstChild;
      if (x && x.nodeType === 3) {
        if (x.data !== t) x.data = t;
      } else s.textContent = t;
    });
  }, 1000);
}
