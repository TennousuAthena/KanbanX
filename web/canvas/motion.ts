import { app, board } from '../../core/context.ts';
import { rep } from '../../core/folds.ts';
import { frameBox, nh } from '../../core/layout.ts';

/* ---------- 位置平滑移动 ---------- */
export function easeTo(o, t, k, eps = 0.3) {
  let mv = false;
  for (const p in t) {
    if (o[p] === undefined || Math.abs(t[p] - o[p]) < eps) {
      if (o[p] !== t[p]) {
        o[p] = t[p];
        mv = true;
      }
    } else {
      o[p] += (t[p] - o[p]) * k;
      mv = true;
    }
  }
  return mv;
}

export function stepVis(dt, now) {
  let mv = false;
  const kf = 1 - Math.exp((-dt / 1000) * 9);
  for (const id in board.pos) {
    if (!board.els[id]) continue;
    const p = board.pos[id],
      v = board.vis[id] || (board.vis[id] = {});
    if (easeTo(v, { x: p.x, y: p.y }, board.slow[id] > now ? 1 - Math.exp((-dt / 1000) * 2.6) : kf)) mv = true;
  }
  for (const k of board.allLanes) {
    if (easeTo(board.frameVis[k] || (board.frameVis[k] = {}), frameBox(k), kf)) mv = true;
    if (easeTo(board.tileVis[k] || (board.tileVis[k] = {}), board.tiles[k], kf)) mv = true;
  }
  if (easeTo(board.tileVis['+'] || (board.tileVis['+'] = {}), board.tiles['+'], kf)) mv = true;
  if (mv) app.visRev++;
  return mv;
}

export function applyVis() {
  const put = (el, t) => {
    if (el._p !== t) {
      el.style.cssText = t;
      el._p = t;
    }
  }; // 没挪窝的不碰
  for (const id in board.els) {
    const v = board.vis[id],
      el = board.els[id];
    if (!v) continue;
    const t = `translate(${v.x.toFixed(1)}px,${v.y.toFixed(1)}px)${el._tilt ? ' rotate(var(--tilt))' : ''}`;
    if (el._p !== t) {
      el.style.transform = t;
      el._p = t;
    }
  }
  for (const k of board.allLanes) {
    const f = board.frameEls[k],
      b = board.frameVis[k],
      t = board.tileVis[k];
    if (!f || !b || !t) continue;
    put(f.el, `left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px`);
    put(f.tile, `transform:translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px);width:${t.w}px;height:${t.h}px`);
  }
  const a = board.frameEls['+'],
    t = board.tileVis['+'];
  if (a && t)
    put(a.tile, `transform:translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px);width:${t.w}px;height:${t.h}px`);
}

/* ---------- 连线 ---------- */
export function box(id) {
  const i = rep(id),
    v = board.vis[i],
    p = board.pos[i];
  if (!v || !p || v.x === undefined) return null;
  return { x: v.x, y: v.y, w: p.w, h: board.heights[i] || nh(i) };
} // 收着的卡，位置就是那一叠
