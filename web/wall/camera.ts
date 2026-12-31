import { allBoards, app, board, live } from '../../core/context.ts';
import { CAM, isFit } from '../canvas/camera.ts';
import { $, vpRect } from '../dom.ts';
import { wake } from '../main/loop.ts';
import { ui } from '../state.ts';
import { setText } from '../ui/patch.ts';
import { ensureMounted } from './make.ts';
import { activate, setMode } from './switch.ts';
import { boardAt, cover, detail, nearest, NPV, PDOM, PLT, PLV, TH, toU, TW, U } from './wall.ts';

/* ---------- 镜头：当前看板的坐标和大画布的坐标互换 ---------- */
export const uFromCam = () => {
  const T = board.T;
  U.z = CAM.z / T.s;
  U.x = CAM.x - U.z * T.x;
  U.y = CAM.y - U.z * T.y;
};

export const camFromU = () => {
  const T = board.T;
  CAM.z = U.z * T.s;
  CAM.x = U.x + U.z * T.x;
  CAM.y = U.y + U.z * T.y;
};

/* still：不是你在动画布（右栏开合、镜头自己飞到位），这时候不跟着视野换看板 */
export function applyCam(still?) {
  uFromCam();
  paintCam();
  if (!ui.camAnim) {
    if (!still) followView();
    if (app.mode === 'board' && cover() > 0.8) {
      const r = vpRect();
      board.cam = { ...CAM, w: r.width, h: r.height, fit: isFit() };
    }
  }
}

/* 合并高频滚轮/平移/捏合输入到下一帧 rAF 一次 paintCam() */
export function scheduleCam(still?) {
  uFromCam();
  ui.camDirty = true;
  if (!still) ui.camNeedFollow = true;
  ui.wallCanvasDirty = true;
  wake();
}

export function flushCamFollow() {
  if (!ui.camAnim) {
    followView();
    if (app.mode === 'board' && cover() > 0.8) {
      const r = vpRect();
      board.cam = { ...CAM, w: r.width, h: r.height, fit: isFit() };
    }
  }
}

/* 上次离开时的位置。上次看的是全貌，或者窗口大小差太多，就重新看全貌 */
export function lastCam(b) {
  const c = b.cam,
    r = vpRect(),
    far = (p, q) => !(Math.abs(Math.log(p / q)) < 0.5);
  return !c || c.fit || far(r.width, c.w) || far(r.height, c.h)
    ? null
    : { z: c.z, x: c.x + (r.width - c.w) / 2, y: c.y + (r.height - c.h) / 2 };
}

/* 屏幕空间 1:1 原生像素标题层虚拟化定位：零缩放除算、零 GPU 巨型图层 */
export function positionSheets() {
  const sheets = $('#sheets');
  const fly = ui.camAnim && ui.camAnim.hop ? ui.camAnim : null;
  sheets.classList.toggle('flying', !!fly);
  // 飞行缩放期间 #sheets 已由 .flying 隐藏（opacity: 0），跳过全部标题 DOM 定位与 maxWidth 布局扰动
  if (fly) return;
  const r = vpRect();

  const isWall = app.mode === 'wall';
  const showPeekHeads = !isWall && U.z < 0.55;
  const uz = U.z;

  const bs = allBoards();
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    const hd = b.dom && b.dom.hd;
    if (!hd || !b.P) continue;
    const sx = U.x + b.P.x * uz;
    const sy = U.y + b.P.y * uz;
    const tw = TW * uz;
    const th = TH * uz;
    const inVp = sx < r.width + 60 && sx + tw > -60 && sy < r.height + 90 && sy + th > -60;
    const show = inVp && (isWall || (showPeekHeads && b !== board));
    if (hd.hidden === show) hd.hidden = !show;
    if (!show) continue;
    const tf = `translate(${(sx + 3).toFixed(1)}px,${(sy - 7).toFixed(1)}px) translateY(-100%)`;
    if (hd._tf !== tf) {
      hd._tf = tf;
      hd.style.transform = tf;
    }
    const mw = Math.max(112, Math.round((tw - 6) / 48) * 48) + 'px';
    if (hd._mw !== mw) {
      hd._mw = mw;
      hd.style.maxWidth = mw;
    }
    if (b.hdDirty) {
      app.wallDirty = true;
      if (!hd.firstChild) app.wallAt = 0;
    }
  }

  for (const id in PDOM) {
    const el = PDOM[id];
    const v = PLV[id] || PLT[id];
    if (!v) {
      el.hidden = true;
      continue;
    }
    const sx = U.x + v.x * uz;
    const sy = U.y + v.y * uz;
    const show = isWall && (!!board.emptyPanel || (sx < r.width + 160 && sx > -200 && sy < r.height + 80 && sy > -120));
    if (el.hidden === show) el.hidden = !show;
    if (!show) continue;
    const tf = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
    if (el._tf !== tf) {
      el._tf = tf;
      el.style.transform = tf;
    }
  }

  const np = $('#new-proj');
  if (np) {
    const v = NPV.y !== undefined ? NPV : { x: 0, y: 0 };
    const sx = U.x + (v.x || 0) * uz;
    const sy = U.y + (v.y || 0) * uz;
    const show = isWall && sx < r.width + 160 && sx > -160 && sy < r.height + 60 && sy > -80;
    if (np.hidden === show) np.hidden = !show;
    if (show) {
      const tf = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      if (np._tf !== tf) {
        np._tf = tf;
        np.style.transform = tf;
      }
    }
  }
}

export function paintCam() {
  const world = $('#world');
  const fly = ui.camAnim && ui.camAnim.hop ? ui.camAnim : null;
  const isWall = app.mode === 'wall';

  if (isWall) {
    // 在镜头移动的中途交给缩略图。固定字号比例会让小看板一直显示详情，直到最后一帧才换图。
    const showFlyWorld = fly?.wall && board.mounted && world.style.display !== 'none' && fly.progress < 0.5;
    if (showFlyWorld) {
      if (world.style.display !== '') world.style.display = '';
      if (world.style.opacity !== '') world.style.opacity = '';
      world.style.transform = `translate(${U.x.toFixed(2)}px,${U.y.toFixed(2)}px) scale(${U.z.toFixed(6)})`;
    } else {
      if (world.style.display !== 'none') world.style.display = 'none';
      if (world.style.opacity !== '') world.style.opacity = '';
    }
  } else {
    // 放大和缩小在同一位置交接。中途折返时，尚未显示的详情也不会闪现。
    const hideFarZoomIn = fly?.fromWall && fly.progress < 0.5;
    if (hideFarZoomIn) {
      if (world.style.display !== 'none') world.style.display = 'none';
      if (world.style.opacity !== '') world.style.opacity = '';
    } else {
      if (world.style.display !== '') world.style.display = '';
      if (world.style.opacity !== '') world.style.opacity = '';
      if (app.started) ensureMounted(board);
      world.style.transform = `translate(${U.x.toFixed(2)}px,${U.y.toFixed(2)}px) scale(${U.z.toFixed(6)})`;
      for (const id in app.boards) {
        const b = app.boards[id];
        if (!b.mounted) continue;
        const on = b === board;
        const want = on ? '' : 'none';
        if (b.dom.el.style.display !== want) b.dom.el.style.display = want;
        b.shown = on;
      }
      if (!fly) detail(board, U.z);
    }
  }

  positionSheets();
  setText($('#zoom-val'), Math.round((isWall ? U.z : CAM.z) * 100) + '%');
  ui.wallCanvasDirty = true;
  ui.minimapDirty = true;
}

function followView() {
  if (!app.started || board.emptyPanel || board.edit || board.drag || ui.tileDrag) return;
  const c = cover(),
    r = vpRect(),
    m = toU(r.width / 2, r.height / 2);
  if (app.mode === 'board') {
    if (c < 0.6 && !ui.playing && live()) {
      setMode('wall');
      return;
    } // 回放刚开始时卡片少、纸也小，别当成你在缩小
    const b = boardAt(m);
    if (b && b !== board) activate(b);
  } else if (c > 0.74) {
    activate(boardAt(m) || nearest(m));
    setMode('board');
    ui.cameIn = true;
  }
}
