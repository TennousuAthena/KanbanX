import { allBoards, app, board, panelProjects } from '../../core/context.ts';
import { clamp } from '../../core/util.ts';
import { flyTo } from '../canvas/camera.ts';
import { blend, regauge } from '../canvas/cards.ts';
import { easeTo } from '../canvas/motion.ts';
import { $, vpRect } from '../dom.ts';
import { ui } from '../state.ts';
import { drop } from '../ui/show.svelte.ts';
import { previewOf } from './preview.ts';

/* =========================================================
   第 8 部分：多项目、多看板
   所有看板摆在同一张大画布上：一行一个项目，一格一个看板。
   切换看板就是镜头飞过去；一直缩小能看到全部，放大就走进某一个。
   同一时间只有一个看板能操作（B），别的在后台照常干活。
   ========================================================= */
export const TW = 1600;

export const TH = 900;

const SPAD = 44; // 墙上一格的大小，看板四周的留白

const GX = 120; // 格子间距

export const U = { x: 0, y: 0, z: 0.2 }; // 大画布的镜头

export const WALL: Record<string, any> = { z: 0.2, w: TW, h: TH }; // 全部看板摆好后的总大小，和正好看全时的缩放

/* “＋Agent”骑在这张纸的下边线上 */
export function seatPlus() {
  const f = tileFit(board),
    t = board.tiles['+'];
  t.y = (TH - f.dy) / f.s - t.h / 2;
}

/* ---------- 墙：每个看板摆在哪 ---------- */
export const PLT = {};

export const PLV = {};

export const PSPAN = {};

export const PDOM = {}; // 项目名的目标位置、当前位置、这个项目占的高度、DOM

export const NPT = { x: 0, y: 0 };

export const NPV: Record<string, any> = {}; // “＋项目”

export const tileFit = (b) => {
  const c = b.box,
    s = Math.min((TW - SPAD * 2) / c.w, (TH - SPAD * 2) / c.h);
  return { s, dx: (TW - c.w * s) / 2 - c.x * s, dy: (TH - c.h * s) / 2 - c.y * s };
};

/* 缩略图的缩放和原点只由预览尺寸、格子位置决定，与详情镜头无关。 */
export function tilePreview(b) {
  const preview = previewOf(b);
  const { dx, dy, s } = tileFit(preview);
  return { preview, x: b.P.x + dx, y: b.P.y + dy, s };
}

export function wallLayout() {
  const projects = panelProjects();
  // 屏幕够宽时项目名放在行首；窄屏放在每行上面
  const r = vpRect(),
    wide = r.width >= 700,
    cols = r.width < 560 ? 2 : wide ? 4 : 3,
    side = wide ? 128 : 0,
    lines = [],
    mvd = ui.tileDrag && ui.tileDrag.moved,
    idsOf = (p) => {
      const ids = p.boards.filter((id) => !(mvd && ui.tileDrag.b.id === id));
      if (mvd && ui.tileDrag.over && ui.tileDrag.over.p === p) ids.splice(ui.tileDrag.over.i, 0, ui.tileDrag.b.id);
      return ids;
    };
  for (const p of projects) {
    const ids = idsOf(p);
    for (let i = 0; i === 0 || i < ids.length; i += cols)
      lines.push({ p, first: i === 0, ids: ids.slice(i, i + cols) });
  }
  const W = Math.max(TW, ...lines.map((l) => l.ids.length * (TW + GX) - GX));
  // 标题按屏幕像素定高，先从可用高度里扣掉，剩下的给看板分
  const hd = (l) => (wide ? (l.first ? 66 : 58) : l.first ? 98 : 58),
    px = lines.reduce((a, l) => a + hd(l), 0) + 50;
  const zw = (r.width - (wide ? 56 : 28) - side) / W,
    least = Math.min(zw, (wide ? 200 : 150) / TW),
    top = 0.56 * Math.min(r.width / TW, r.height / TH) + (wide ? 0 : 1); // 格子最小也要看得清；看板太多一屏放不下，就上下滚
  const z1 = clamp(Math.max(least, Math.min(zw, (r.height - 74 - px) / (Math.max(1, lines.length) * TH))), 0.045, top),
    long = lines.length * TH * z1 + px > r.height - 60,
    was = WALL.z + ':' + WALL.w + ':' + WALL.h;
  let y = 0;
  /* 项目多、每个只有一两块：几个项目并排，不拉成一长条 */
  const fl = mvd ? WALL.fl : long && projects.length > 3 && r.width >= 340 ? wallFlow(r, top, wide, projects) : null;
  if (fl) {
    const z = mvd ? WALL.z : fl.z;
    let line = null,
      x = 0,
      rows = 1;
    const C = fl.C,
      next = () => {
        if (line) y += rows * TH + (98 + (rows - 1) * 58) / z;
        line = 1;
        x = 0;
        rows = 1;
      };
    for (const p of projects) {
      const ids = idsOf(p),
        n = Math.max(1, Math.min(C, ids.length)),
        k = Math.max(1, Math.ceil(ids.length / C));
      if (!line || x + n > C || k > 1) next();
      rows = Math.max(rows, k);
      const X = x * (TW + GX);
      PLT[p.id] = { x: X, y: y + 16 / z };
      PSPAN[p.id] = { y0: y, x0: X - GX / 2, x1: X + n * (TW + GX) - GX / 2 };
      ids.forEach((id, i) => {
        app.boards[id].PT = { x: X + (i % C) * (TW + GX), y: y + 98 / z + Math.floor(i / C) * (TH + 58 / z) };
      });
      PSPAN[p.id].y1 = y + 98 / z + k * TH + ((k - 1) * 58) / z;
      x += k > 1 ? C : n;
    }
    next();
    NPT.y = y + 20 / z;
    Object.assign(WALL, { z, w: C * (TW + GX) - GX, h: y + 50 / z, fl });
  } else {
    const z = mvd ? WALL.z : z1,
      x0 = side / z;
    for (const l of lines) {
      if (l.first) {
        PLT[l.p.id] = { x: 0, y: y + (wide ? hd(l) : 18) / z };
        PSPAN[l.p.id] = { y0: y };
      }
      y += hd(l) / z;
      l.ids.forEach((id, k) => {
        app.boards[id].PT = { x: x0 + k * (TW + GX), y };
      });
      y += TH;
      PSPAN[l.p.id].y1 = y;
    }
    NPT.y = y + 20 / z;
    Object.assign(WALL, { z, w: x0 + W, h: y + 50 / z, fl: null });
  }
  $('#sheets').classList.toggle('side', wide && !fl);
  $('#sheets').classList.toggle('rows', !!fl);
  $('#sheets').style.setProperty('--tw', Math.round(WALL.z * TW) + 'px');
  if (
    app.mode === 'wall' &&
    app.started &&
    !mvd &&
    !(ui.camAnim && ui.camAnim.hop) &&
    was !== WALL.z + ':' + WALL.w + ':' + WALL.h
  ) {
    flyTo(wallCam(), 420, { wall: true });
  }
  for (const p of projects)
    if (!PDOM[p.id]) {
      const el = document.createElement('div');
      el.className = 'plabel';
      el.hidden = true;
      $('#sheets').append(el);
      PDOM[p.id] = el;
    }
  for (const id in PDOM)
    if (!projects.some((p) => p.id === id)) {
      drop(PDOM[id]);
      delete PDOM[id];
      delete PLV[id];
      delete PLT[id];
      delete PSPAN[id];
    }
  ui.wallCanvasDirty = true;
}

/* 一行并排摆几块最合适：一屏放得下就选看得最大的；放不下就保证每块看得清，上下滚 */
function wallFlow(r, top, wide, projects) {
  let best = null;
  const N = projects.map((p) => Math.max(1, p.boards.length));
  for (let C = 2; C <= 8; C++) {
    let x = 0,
      rows = [],
      cur = 0;
    for (const n of N) {
      const w = Math.min(n, C),
        k = Math.ceil(n / C);
      if (!rows.length || x + w > C || k > 1) {
        rows.push(k);
        x = 0;
      } else rows[rows.length - 1] = Math.max(rows[rows.length - 1], k);
      x += k > 1 ? C : w;
    }
    const nr = rows.reduce((a, k) => a + k, 0),
      px = rows.reduce((a, k) => a + 98 + (k - 1) * 58, 0) + 50,
      zw = (r.width - (wide ? 72 : 28)) / (C * (TW + GX) - GX),
      zh = (r.height - 74 - px) / (nr * TH),
      z = Math.min(zw, zh, top),
      low = wide ? 180 : 140,
      fit = z * TW >= low,
      zz = fit ? z : Math.min(zw, top),
      s = fit ? 1e3 + z : zz * TW >= (wide ? 210 : 140) ? 100 - nr : zz;
    if (zz * TW < (wide ? 150 : 130)) continue;
    if (!best || s > best.s) best = { C, z: Math.max(zz, 0.045), s };
  }
  return best;
}

export const wallCam = () => {
  const r = vpRect(),
    z = WALL.z;
  return { z, x: (r.width - WALL.w * z) / 2, y: Math.max(-6, (r.height - 62 - WALL.h * z) / 2) };
};

export function snapTile(b) {
  if (!b || !b.P || b.P.x === undefined) return;
  b.F = tileFit(b);
  b.T = { x: b.P.x + b.F.dx, y: b.P.y + b.F.dy, s: b.F.s };
  if (b.mounted && b.dom && b.dom.el) {
    b.dom.el.style.transform = `translate(${b.T.x.toFixed(2)}px,${b.T.y.toFixed(2)}px) scale(${b.T.s.toFixed(5)})`;
  }
}

/* 看板在墙上挪动、缩放都是平滑的；返回这一帧有没有动 */
export function stepTiles(dt) {
  const k = 1 - Math.exp((-dt / 1000) * 9);
  let mv = false;
  for (const b of allBoards()) {
    let ch = ui.tileDrag && ui.tileDrag.moved && ui.tileDrag.b === b ? true : easeTo(b.P, b.PT, k);
    if (easeTo(b.F, tileFit(b), k, 0.0004)) ch = true;
    if (!ch) continue;
    mv = true;
    b.T = { x: b.P.x + b.F.dx, y: b.P.y + b.F.dy, s: b.F.s };
    if (b.mounted && b.shown) {
      b.dom.el.style.transform = `translate(${b.T.x.toFixed(2)}px,${b.T.y.toFixed(2)}px) scale(${b.T.s.toFixed(5)})`;
    }
  }
  for (const id in PDOM) if (easeTo(PLV[id] || (PLV[id] = {}), PLT[id], k)) mv = true;
  if (easeTo(NPV, NPT, k)) mv = true;
  if (mv) ui.wallCanvasDirty = true;
  return mv;
}

/* 镜头停在 t 时，这个看板还在不在画面里 */
export function staysAt(b, t) {
  const r = vpRect(),
    T = board.T,
    z = t.z / T.s,
    x = t.x - z * T.x + b.P.x * z,
    y = t.y - z * T.y + b.P.y * z;
  return b === board || (x < r.width && x + TW * z > 0 && y < r.height && y + TH * z > 0);
}

/* 离得越远，卡片画得越简单：zm 收起细节，zf 只剩大字标题和排得下的正文。
   --z 是样式里算字号用的比例，每一级固定一个，缩放时字跟着画布一起变大变小，不重新算字号、不重新折行。
   跟着实际比例一档一档改，字会先变大再突然缩回去，看起来就是抖。
   进出同一级的分界错开一点，停在分界附近时不来回换 */
const LOD_Z = { zf: '0.34', zm: '0.5', '': '1' };
const lodOf = (z: number, was?: string) => {
  const at = (t: number, below: boolean) => t * (was === undefined ? 1 : below ? 1.03 : 0.97);
  return z < at(0.45, was === 'zf') ? 'zf' : z < at(0.7, was !== '') ? 'zm' : '';
};

export function detail(b, uz) {
  if (b !== board || !b.mounted || app.mode !== 'board') return;
  const was = b.lod,
    k = lodOf(uz * b.T.s, was),
    el = b.dom.el;
  if (was === k) return;
  const swap = () => {
    if (was) el.classList.remove(was);
    if (k) el.classList.add(k);
    el.style.setProperty('--z', LOD_Z[k]);
    b.lod = k;
    if (b.shown) regauge();
  };
  if (was === undefined || !b.shown) swap();
  else blend(swap);
}

export const redress = () => {
  if (app.mode === 'board' && board.mounted) detail(board, U.z);
};

export const cover = () => {
  const r = vpRect();
  return Math.max((TW * U.z) / r.width, (TH * U.z) / r.height);
}; // 一格看板占画面多大

export const toU = (sx, sy) => ({ x: (sx - U.x) / U.z, y: (sy - U.y) / U.z });

export function boardAt(p) {
  for (const b of allBoards()) {
    if (b.P && p.x >= b.P.x && p.x <= b.P.x + TW && p.y >= b.P.y && p.y <= b.P.y + TH) return b;
  }
  return null;
}

export const nearest = (p) =>
  allBoards().reduce((m, b) => {
    const d = Math.hypot(b.P.x + TW / 2 - p.x, b.P.y + TH / 2 - p.y);
    return !m || d < m.d ? { b, d } : m;
  }, null)?.b;
