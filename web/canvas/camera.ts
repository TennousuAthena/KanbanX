import { app, board, later } from '../../core/context.ts';
import { frameBox, LX, nh } from '../../core/layout.ts';
import { isTask } from '../../core/state.ts';
import { clamp } from '../../core/util.ts';
import { vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { closeLens } from '../lens/lens.ts';
import { wake } from '../main/loop.ts';
import { ui } from '../state.ts';
import { applyCam, camFromU, paintCam } from '../wall/camera.ts';
import { switchTo } from '../wall/switch.ts';
import { U, WALL } from '../wall/wall.ts';
import { flashCard } from './cards.ts';
import { reveal } from './folds.ts';
import { box } from './motion.ts';

/* ---------- 镜头 ---------- */
/* CAM 是相对当前看板的镜头，卡片坐标直接拿来用；U 是整面大画布的镜头，两者在 11 里互换 */
export const CAM = { x: 0, y: 0, z: 0.5 };

/* 先拉远、再平移、再推近的最省眼路径（van Wijk & Nuij, 2003）：飞得再远也看得清是从哪到哪 */
function zoomPath(a, b, rho = 1.28) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d = Math.hypot(dx, dy),
    r2 = rho * rho;
  if (d < 1e-3 * Math.min(a.w, b.w)) {
    const L = Math.log(b.w / a.w);
    return { len: Math.abs(L) / rho, at: (t) => ({ x: a.x + dx * t, y: a.y + dy * t, w: a.w * Math.exp(L * t) }) };
  }
  const b0 = (b.w * b.w - a.w * a.w + r2 * r2 * d * d) / (2 * a.w * r2 * d),
    b1 = (b.w * b.w - a.w * a.w - r2 * r2 * d * d) / (2 * b.w * r2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0),
    r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1),
    len = (r1 - r0) / rho,
    ch = Math.cosh(r0),
    sh = Math.sinh(r0);
  return {
    len,
    at: (t) => {
      const s = t * len,
        u = (a.w / (r2 * d)) * (ch * Math.tanh(rho * s + r0) - sh);
      return { x: a.x + u * dx, y: a.y + u * dy, w: (a.w * ch) / Math.cosh(rho * s + r0) };
    },
  };
}

/* 和 CSS cubic-bezier 一样的缓动：起步快，收尾慢 */
function bezEase(x1, y1, x2, y2) {
  const f = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t,
    g = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (x) => {
    let t = x;
    for (let i = 0; i < 6; i++) {
      const s = g(x1, x2, t);
      if (Math.abs(s) < 1e-4) break;
      t -= (f(x1, x2, t) - x) / s;
    }
    return f(y1, y2, clamp(t, 0, 1));
  };
}

const EASE = bezEase(0.4, 0, 0.12, 1);

const QUICK = (t) => 1 - (1 - t) ** 3;

/* 围着一个点缩放：那个点在屏幕上纹丝不动 */
const zoomLine = (a, b) => ({
  len: 0,
  at: (t) => {
    const w = a.w * Math.exp(Math.log(b.w / a.w) * t),
      k = b.w === a.w ? t : (w - a.w) / (b.w - a.w);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w };
  },
});

/* o.wall：目标按大画布坐标给；o.hop：跨看板飞行；o.zoom：一档一档缩放，立刻就动 */
export function flyTo(t, dur?, o: Record<string, any> = {}) {
  if (app.inBack) return;
  const r = vpRect(),
    K = o.wall ? U : CAM,
    q = (c) => ({ x: (r.width / 2 - c.x) / c.z, y: (r.height / 2 - c.y) / c.z, w: r.width / c.z });
  const p = (o.zoom ? zoomLine : zoomPath)(q(K), q(t));
  ui.camAnim = {
    p,
    t,
    ease: o.zoom ? QUICK : EASE,
    wall: !!o.wall,
    hop: !!o.hop,
    zoom: !!o.zoom,
    done: o.done,
    t0: performance.now(),
    dur: CALM ? 0 : dur || clamp(p.len * 460, 360, o.hop ? 1300 : 950),
  };
  wake();
}

export function stepCam(now) {
  const a = ui.camAnim,
    K = a.wall ? U : CAM,
    k = a.dur ? clamp((now - a.t0) / a.dur, 0, 1) : 1;
  if (k >= 1) {
    K.x = a.t.x;
    K.y = a.t.y;
    K.z = a.t.z;
    ui.camAnim = null;
  } else {
    const q = a.p.at(a.ease(k)),
      r = vpRect();
    K.z = r.width / q.w;
    K.x = r.width / 2 - q.x * K.z;
    K.y = r.height / 2 - q.y * K.z;
  }
  if (a.wall) {
    camFromU();
    paintCam();
  } else applyCam(!a.zoom);
  if (k >= 1 && a.done) a.done();
}

export function zoomAt(sx, sy, nz) {
  nz = clamp(nz, WALL.z * 0.86 * board.T.s, Math.max(2.2, CAM.z)); // 放得很大时平移到隔壁，比例可能已经超过上限，别往回跳
  const wx = (sx - CAM.x) / CAM.z,
    wy = (sy - CAM.y) / CAM.z;
  CAM.z = nz;
  CAM.x = sx - wx * nz;
  CAM.y = sy - wy * nz;
  ui.camAnim = null;
  applyCam();
}

/* 把一块区域放进画面：左边让开新建栏，下面让开时间轴 */
export function camForBox(b, maxZ = 1, pad = 50, left = 80) {
  const r = vpRect(),
    L = r.width > 620 ? Math.max(pad, left) : Math.min(pad, 16),
    W = r.width - L - Math.min(pad, L),
    H = r.height - pad * 2 - 44;
  const z = clamp(Math.min(W / b.w, H / b.h), 0.08, maxZ);
  return { z, x: L + W / 2 - (b.x + b.w / 2) * z, y: pad + H / 2 - (b.y + b.h / 2) * z };
}

export function contentBox(tight?) {
  // tight：只算内容，给墙上的格子用
  let x0 = 0,
    y0 = tight ? 0 : -60,
    x1 = tight ? LX + board.frameW : Math.max(...board.laneKeys.map((k) => board.tiles[k].x + board.tiles[k].w)) + 60,
    y1 = tight || !board.tiles['+'] ? board.anchorH : Math.max(board.anchorH, board.tiles['+'].y + 40);
  for (const id in board.view.cards)
    if (board.view.cards[id].free && board.pos[id]) {
      const p = board.pos[id];
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + p.w);
      y1 = Math.max(y1, p.y + nh(id));
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* 看板全貌：整张纸放得下就居中，放不下就靠左。每个看板的“目标”都停在同一处，切换时不左右跳。
   字小到看不清就不再缩了，右边的自己拖过去看；想看完整的有全部看板 */
export function fitCam() {
  const b = contentBox(),
    c = camForBox(b, 1.2, 34, 112),
    r = vpRect(),
    wide = r.width > 620,
    L = wide ? 112 : 16,
    H = r.height - 112;
  c.z = Math.max(c.z, wide ? 0.3 : 0.34);
  const w = (Math.max(b.x + b.w, LX + board.frameW) - b.x) * c.z;
  c.x = L + Math.max(0, r.width - L - Math.min(34, L) - w) / 2 - b.x * c.z;
  c.y = 34 + Math.max(0, H - b.h * c.z) / 2 - b.y * c.z;
  if (w > r.width * 1.5) {
    // 做久了，一屏远远放不下：停在它正在做的、最近动过的那件，不停在最早那头
    const C = Object.values(board.view.cards).filter(
        (x) => (board.pos[x.id] && isTask(x)) || (board.pos[x.id] && x.kind === 'result'),
      ),
      hot =
        C.filter((x) => x.kind === 'activity' && x.status === 'running').sort(
          (p, q) => (q.focus || q.upd) - (p.focus || p.upd),
        )[0] || C.sort((p, q) => q.upd - p.upd)[0];
    if (hot && (board.pos[hot.id].x + board.pos[hot.id].w) * c.z + c.x > r.width * 0.9)
      c.x = Math.max(r.width - 60 - (b.x + b.w) * c.z, r.width * 0.62 - board.pos[hot.id].x * c.z);
  }
  return c;
}

export const isFit = () => {
  const f = fitCam();
  return Math.abs(f.z / CAM.z - 1) < 0.04 && Math.hypot(f.x - CAM.x, f.y - CAM.y) < 16;
};

export const fitAll = (dur?) => flyTo(fitCam(), dur);

/* 把一张卡移到画面中间；高卡片让它顶部对齐，别把标题挤出去 */
export function camForCard(id, side = 0) {
  const p = board.pos[id],
    r = vpRect(),
    h = nh(id),
    z = clamp(app.mode === 'wall' ? 0.92 : CAM.z, 0.92, 1.08),
    tall = h * z > r.height - 170;
  return {
    z,
    x: r.width / 2 - side - (p.x + p.w / 2) * z,
    y: tall ? 78 - p.y * z : (r.height - 40) / 2 - (p.y + h / 2) * z,
  };
}

export function focusCard(id, flash = true, side = 0) {
  if (app.inBack || !board.pos[id]) return;
  if (ui.lens) closeLens(true);
  if (app.mode === 'wall') {
    switchTo(board, { card: id, side });
    return;
  }
  reveal(id);
  flyTo(camForCard(id, side));
  if (flash) later(() => flashCard(id), 380);
}

/* 把两张卡都放进画面 */
export function showBoth(p, q) {
  const a = board.pos[p],
    b = board.pos[q] || a,
    x0 = Math.min(a.x, b.x) - 40,
    y0 = Math.min(a.y, b.y) - 66,
    x1 = Math.max(a.x + a.w, b.x + b.w) + 40,
    y1 = Math.max(a.y + nh(p), b.y + (b === a ? 0 : nh(q))) + 30;
  flyTo(camForBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, Math.max(CAM.z, 0.8), 30), 1000);
}

export function flyLane(k) {
  const b = frameBox(k),
    z = clamp(CAM.z, 0.8, 1);
  flyTo({ z, x: 84 - b.x * z, y: 74 - b.y * z });
}

export const inView = (id, m = 20) => {
  const b = box(id),
    r = vpRect();
  if (!b || app.mode === 'wall') return false;
  const x = b.x * CAM.z + CAM.x,
    y = b.y * CAM.z + CAM.y;
  return x > m && y > m && x + b.w * CAM.z < r.width - m && y + Math.min(b.h * CAM.z, r.height * 0.7) < r.height - m;
};
