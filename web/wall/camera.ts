import { app, board, inBoard, live } from '../../core/context.ts';
import { CAM, isFit } from '../canvas/camera.ts';
import { regauge } from '../canvas/cards.ts';
import { $, $$, vp, vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { ui } from '../state.ts';
import { setText } from '../ui/patch.ts';
import { activate, setMode } from './switch.ts';
import {
  boardAt,
  cover,
  detail,
  labelScale,
  nearest,
  redress,
  staysAt,
  TH,
  toU,
  TW,
  U,
  WALL,
  wallText,
} from './wall.ts';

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

/* 上次离开时的位置。上次看的是全貌，或者窗口大小差太多，就重新看全貌 */
export function lastCam(b) {
  const c = b.cam,
    r = vpRect(),
    far = (p, q) => !(Math.abs(Math.log(p / q)) < 0.5);
  return !c || c.fit || far(r.width, c.w) || far(r.height, c.h)
    ? null
    : { z: c.z, x: c.x + (r.width - c.w) / 2, y: c.y + (r.height - c.h) / 2 };
}

export function paintCam() {
  const tf = `translate(${U.x.toFixed(2)}px,${U.y.toFixed(2)}px) scale(${U.z.toFixed(6)})`,
    sheets = $('#sheets'),
    r = vpRect(),
    v = vp();
  $('#world').style.transform = tf;
  sheets.style.transform = tf;
  const fly = ui.camAnim && ui.camAnim.hop ? ui.camAnim : null;
  if (!fly) {
    labelScale(U.z);
    wallText(U.z);
  }
  for (const id in app.boards) {
    const b = app.boards[id],
      x = U.x + b.P.x * U.z,
      y = U.y + b.P.y * U.z;
    const on = b === board || (x < r.width + 60 && x + TW * U.z > -60 && y < r.height + 90 && y + TH * U.z > -60);
    if (on !== b.shown) {
      b.shown = on;
      b.dom.el.style.display = on ? '' : 'none';
      if (on) inBoard(b, regauge);
    }
    if (!on) continue;
    // 飞行途中只动镜头，不改内容，这样每一帧都不用重画；飞到一半时一次换成到达后的样子
    if (!fly) detail(b, U.z);
    else if (fly.wall ? U.z < WALL.z * 1.7 : U.z > (fly.t.z / board.T.s) * 0.5 && staysAt(b, fly.t))
      detail(b, fly.wall ? WALL.z : fly.t.z / board.T.s);
  }
  let s = 17 * U.z;
  while (s < 14) s *= 3;
  v.style.backgroundSize = `${s}px ${s}px`;
  v.style.backgroundPosition = `${U.x}px ${U.y}px`;
  setText($('#zoom-val'), Math.round((app.mode === 'wall' ? U.z : CAM.z) * 100) + '%');
  ui.minimapDirty = true;
}

function followView() {
  if (!app.started || board.edit || board.drag || ui.tileDrag) return;
  const c = cover(),
    r = vpRect(),
    m = toU(r.width / 2, r.height / 2);
  if (app.mode === 'board') {
    if (c < 0.6 && !ui.playing && live()) {
      setMode('wall');
      redress();
      return;
    } // 回放刚开始时卡片少、纸也小，别当成你在缩小
    const b = boardAt(m);
    if (b && b !== board) activate(b);
  } else if (c > 0.74) {
    activate(boardAt(m) || nearest(m));
    setMode('board');
    redress();
    ui.cameIn = true;
  }
}

/* 飞行时标题跟着镜头缩放会忽大忽小：飞向墙时后半程才浮现，飞进看板时先淡出，落定再出来 */
export function fadeLabels(out, dur) {
  ui.labels.forEach((a) => a.cancel());
  ui.labels = [];
  if (CALM) return;
  ui.labels = $$('.sheet-hd, .plabel, #new-proj, .on>.ring', $('#sheets')).map((el) =>
    el.animate(
      out
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }]
        : [{ opacity: app.mode === 'wall' ? 1 : 0 }, { opacity: 0, offset: 0.22 }, { opacity: 0 }],
      { duration: dur, fill: 'forwards' },
    ),
  );
}

export function landLabels() {
  ui.labels.forEach((a) => a.cancel());
  ui.labels = [];
  labelScale(U.z);
  if (!CALM)
    $$('.sheet-hd', $('#sheets')).forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 }));
}
