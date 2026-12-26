import type { State } from './types.ts';
import { app, board, LANE_VER, later, live } from './context.ts';
import { itemW } from './folds.ts';
import { page } from './page.ts';
import { cardW } from './sizes.ts';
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
  const c = LAYOUT_CACHE.get(s);
  if (
    c &&
    c.rev === rev &&
    c.fl === fl &&
    c.hnRev === hnRev &&
    c.ed === ed &&
    c.lv === LANE_VER &&
    !board._restPending
  ) {
    board.laneBox = c.laneBox;
    board.tiles = c.tiles;
    board.anchorH = c.anchorH;
    board.frameW = c.frameW;
    return c.P;
  }
  const P = {},
    flow = fl.flow;
  let restPending = false;
  // 收着的卡和代表它们的那一叠放在同一处，连线自然就接到那一叠上
  const put = (it, x, y, w) => {
    P[it.id] = { x, y, w };
    if (it.k === 'stack' || it.k === 'bar') for (const id of it.ids) P[id] = { x, y, w, in: it.id };
  };
  let y = TOP;
  for (const it of flow.anchor) {
    put(it, ANCHOR.x + PAD, y, itemW(s, it));
    y += nh(it.id) + ANCHOR.gap;
  }
  board.tiles.anchor = { x: ANCHOR.x + PAD, y, w: 296, h: 42 };
  const anchorEnd = y + 42 + PAD;
  let ly = 0,
    maxX = LX + 900;
  for (const k of board.laneKeys) {
    if (flow[k][0] && flow[k][0].k === 'bar') {
      // 整行收起：只剩标题和一排小色块
      const it = flow[k][0],
        w = itemW(s, it);
      put(it, LX + 300, ly + 14, w);
      board.tiles[k] = { x: LX + 300 + w, y: ly + 14, w: 0, h: 30 };
      board.laneBox[k] = { y: ly, h: 58 };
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
      mh = Math.max(mh, nh(it.id));
    }
    board.tiles[k] = { x, y: ly + TOP, w: 92, h: 72 };
    board.laneBox[k] = { y: ly, h: laneH(k, flow[k].length ? Math.max(board.laneDef[k].min, TOP + mh + 40) : 160) }; // 没活的线矮一点
    if (board.rest && board.rest[k] && board.rest[k].low) restPending = true;
    ly += board.laneBox[k].h + LGAP;
    maxX = Math.max(maxX, x + 92 + 60);
  }
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.free) P[id] = { x: c.x, y: c.y, w: cardW(c) };
  }
  const end = board.laneBox[last(board.laneKeys)],
    bottom = end.y + end.h;
  board.tiles['+'] = { x: LX, y: bottom + 22, w: 132, h: 40 };
  board.anchorH = Math.max(bottom, anchorEnd);
  board.frameW = Math.max(maxX, board.anchorH * 1.86) - LX; // 看板大致保持宽屏比例，摆在一起才整齐
  board._restPending = restPending;
  LAYOUT_CACHE.set(s, {
    rev,
    fl,
    hnRev,
    ed,
    lv: LANE_VER,
    P,
    laneBox: { ...board.laneBox },
    tiles: { ...board.tiles },
    anchorH: board.anchorH,
    frameW: board.frameW,
  });
  return P;
}

export const frameBox = (k) =>
  k === 'anchor'
    ? { x: ANCHOR.x, y: 0, w: ANCHOR.w, h: board.anchorH }
    : { x: LX, y: board.laneBox[k].y, w: board.frameW, h: board.laneBox[k].h };
