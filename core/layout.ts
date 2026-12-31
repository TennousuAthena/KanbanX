import { app, board, LANE_VER, later, live } from './context.ts';
import { itemW } from './folds.ts';
import { page } from './page.ts';
import { cardW } from './sizes.ts';
import type { Board, State } from './types.ts';
import { last } from './util.ts';

/* ---------- 布局：每个 agent 一条工作线，从左往右按先后排 ---------- */
export const LX = 384;

export const PAD = 24;

export const TOP = 62;

export const GAP = 26;

export const LGAP = 50;

export const ANCHOR = { x: 0, w: 344, gap: 16 };

export const nh = (id) => board.natural[id] || 120;

const REST = 20e3;

function laneH(k, need) {
  const L = board.rest || (board.rest = {}),
    x = L[k],
    now = Date.now();
  if (!x || need >= x.h || !live() || now - app.touchedAt < 1200 || !board.shown) {
    L[k] = { h: need, low: 0 };
    return need;
  }
  if (!x.low) {
    x.low = now;
    later(page.scheduleRender, REST + 50);
  } else if (now - x.low >= REST) {
    L[k] = { h: need, low: 0 };
    return need;
  }
  return x.h;
}

const LAYOUT_CACHE = new WeakMap();

export function layout(s: State) {
  const fl = board.fl,
    rev = s._rev || 0,
    hnRev = board.hnRev || 0,
    ed = (board.edit && board.edit.id) || '';
  let c = LAYOUT_CACHE.get(s);
  if (
    !c ||
    c.rev !== rev ||
    c.fl !== fl ||
    c.hnRev !== hnRev ||
    c.ed !== ed ||
    c.lv !== LANE_VER ||
    board._restPending
  ) {
    const shape = arrange(s, fl, nh, laneH);
    board._restPending = board.laneKeys.some((k) => fl.flow[k][0]?.k !== 'bar' && board.rest?.[k]?.low);
    c = { rev, fl, hnRev, ed, lv: LANE_VER, shape };
    LAYOUT_CACHE.set(s, c);
  }
  const { pos, laneBox, tiles, anchorH, frameW } = c.shape;
  Object.assign(board, { laneBox, tiles, anchorH, frameW });
  return pos;
}

/* 详情和缩略图共用排版规则，各自传入卡片高度。只有详情需要延迟收窄工作线。 */
export function arrange(s: State, fl, height: (id: string) => number, keepHeight?: typeof laneH) {
  const P: Record<string, { x: number; y: number; w: number; in?: string }> = {};
  const tiles: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const laneBox: Record<string, { y: number; h: number }> = {};
  const flow = fl.flow;
  // 收着的卡和代表它们的那一叠放在同一处，连线自然就接到那一叠上
  const put = (it, x, y, w) => {
    P[it.id] = { x, y, w };
    if (it.k === 'stack' || it.k === 'bar') for (const id of it.ids) P[id] = { x, y, w, in: it.id };
  };
  let y = TOP;
  for (const it of flow.anchor) {
    put(it, ANCHOR.x + PAD, y, itemW(s, it));
    y += height(it.id) + ANCHOR.gap;
  }
  tiles.anchor = { x: ANCHOR.x + PAD, y, w: 296, h: 42 };
  const anchorEnd = y + 42 + PAD;
  let ly = 0,
    maxX = LX + 900;
  for (const k of board.laneKeys) {
    if (flow[k][0] && flow[k][0].k === 'bar') {
      // 整行收起：只剩标题和一排小色块
      const it = flow[k][0],
        w = itemW(s, it);
      put(it, LX + 300, ly + 14, w);
      tiles[k] = { x: LX + 300 + w, y: ly + 14, w: 0, h: 30 };
      laneBox[k] = { y: ly, h: 58 };
      ly += 58 + 26;
      maxX = Math.max(maxX, LX + 360 + w);
      continue;
    }
    let x = LX + PAD,
      mh = 0;
    for (const it of flow[k]) {
      const w = itemW(s, it);
      put(it, x, ly + TOP, w);
      x += w + (it.k === 'grip' ? 12 : GAP);
      mh = Math.max(mh, height(it.id));
    }
    tiles[k] = { x, y: ly + TOP, w: 92, h: 72 };
    const need = flow[k].length ? Math.max(board.laneDef[k].min, TOP + mh + 40) : 160;
    laneBox[k] = { y: ly, h: keepHeight ? keepHeight(k, need) : need };
    ly += laneBox[k].h + LGAP;
    maxX = Math.max(maxX, x + 92 + 60);
  }
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.free) P[id] = { x: c.x, y: c.y, w: cardW(c) };
  }
  const end = laneBox[last(board.laneKeys)],
    bottom = end.y + end.h;
  tiles['+'] = { x: LX, y: bottom + 22, w: 132, h: 40 };
  const anchorH = Math.max(bottom, anchorEnd);
  const frameW = Math.max(maxX, anchorH * 1.86) - LX; // 看板大致保持宽屏比例，摆在一起才整齐
  return { pos: P, laneBox, tiles, anchorH, frameW };
}

type Geometry = Board | ReturnType<typeof arrange>;

export const frameBox = (k, shape: Geometry = board) =>
  k === 'anchor'
    ? { x: ANCHOR.x, y: 0, w: ANCHOR.w, h: shape.anchorH }
    : { x: LX, y: shape.laneBox[k].y, w: shape.frameW, h: shape.laneBox[k].h };

export function layoutBounds(s: State, shape: Geometry, height: (id: string) => number, tight = true) {
  // tight：只算内容，给墙上的格子用
  let x0 = 0,
    y0 = tight ? 0 : -60,
    x1 = tight ? LX + shape.frameW : Math.max(...board.laneKeys.map((k) => shape.tiles[k].x + shape.tiles[k].w)) + 60,
    y1 = tight || !shape.tiles['+'] ? shape.anchorH : Math.max(shape.anchorH, shape.tiles['+'].y + 40);
  for (const id in s.cards)
    if (s.cards[id].free && shape.pos[id]) {
      const p = shape.pos[id];
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + p.w);
      y1 = Math.max(y1, p.y + height(id));
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
