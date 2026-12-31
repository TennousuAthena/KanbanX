import { app, board, inBoard } from '../../core/context.ts';
import { foldsOf } from '../../core/folds.ts';
import { frameBox, layout } from '../../core/layout.ts';
import { contentBox } from '../canvas/camera.ts';
import { syncCards, view } from '../canvas/cards.ts';
import { renderEdges } from '../canvas/edges.ts';
import { renderFrames } from '../canvas/frames.ts';
import { applyVis, stepVis } from '../canvas/motion.ts';
import { $ } from '../dom.ts';
import { dropMates } from '../mates/mates.ts';
import { ui } from '../state.ts';
import { clear } from '../ui/show.svelte.ts';
import { previewOf } from './preview.ts';
import { seatPlus } from './wall.ts';

/* LRU DOM 挂载池：同时最多挂载 4 块看板（非当前看板 display:none 零 GPU/布局开销），来回切换零冷启动 */
const MAX_MOUNTED = 4;
const MOUNTED_LRU: any[] = [];

/* 一块看板：创建轻壳 + 原生屏幕像素标题元素（不挂载卡片 DOM 到 #world） */
export function dressBoard(b) {
  const el = document.createElement('div');
  el.className = 'board';
  el.dataset.bd = b.id;
  el.innerHTML =
    '<div class="frames"></div><svg class="edges"><g></g><g class="hots"></g></svg><div class="cards"></div>';
  const hd = document.createElement('div');
  hd.className = 'sheet-hd';
  hd.dataset.b = b.id;
  hd.hidden = true;
  b.dom = {
    el,
    frames: el.children[0],
    edges: $('.edges g', el),
    hot: $('.edges .hots', el),
    cards: el.children[2],
    sheet: hd,
    hd,
  };
  b.mounted = false;
  b.domStale = false;
  b.hdDirty = true;
  b.shown = false;
  $('#sheets').append(hd);
}

/* 纯 JS 后台布局：更新折叠、坐标、纸面框与墙面 Canvas，不触碰任何 DOM */
export function layoutBoardLite(b: any) {
  inBoard(b, () => {
    const { pos, fl, laneBox, tiles, anchorH, frameW, box, heights } = previewOf(b);
    Object.assign(board, { pos, fl, laneBox, anchorH, frameW, box });
    board.tiles = { ...tiles, '+': { ...tiles['+'] } };
    // 详情复用已挂载卡片的实测值，首次挂载前仅用预览值占位。
    if (!board.mounted) {
      board.natural = { ...heights };
      board.heights = { ...heights };
    }
    seatPlus();
    for (const id in board.pos) {
      const p = board.pos[id];
      board.vis[id] = { x: p.x, y: p.y };
    }
    for (let i = 0; i < board.allLanes.length; i++) {
      const k = board.allLanes[i];
      board.frameVis[k] = { ...frameBox(k) };
      if (board.tiles[k]) board.tileVis[k] = { ...board.tiles[k] };
    }
    if (board.tiles['+']) board.tileVis['+'] = { ...board.tiles['+'] };
    board.needSync = false;
    board.needLayout = false;
    board.moving = false;
    board.domStale = true;
    board.hdDirty = true;
  });
  ui.wallCanvasDirty = true;
}

/* ---------- 画一个看板（仅限已挂载的活看板） ---------- */
export function renderBoard(was = board.fl) {
  if (!board.mounted || (app.mode === 'wall' && !board.edit)) {
    layoutBoardLite(board);
    return;
  }
  const R = view();
  board.fl = foldsOf(R);
  syncCards(R, was);
  board.pos = layout(R);
  board.needSync = board.needLayout = false;
  renderFrames();
  board.edgesDirty = true;
  board.box = contentBox(true);
  seatPlus();
  board.moving = true;
  board.domStale = false;
  board.hdDirty = true;
  ui.wallCanvasDirty = true;
}

export function settle() {
  if (!board.mounted) return;
  stepVis(9e3, performance.now());
  applyVis();
  renderEdges();
  board.edgesDirty = false;
  board.moving = false;
}

/* 按需挂载看板 DOM（LRU<=4，淘汰最久未用的非当前看板） */
export function ensureMounted(b: any, showWorld = true) {
  if (!b) return;
  const idx = MOUNTED_LRU.indexOf(b);
  if (idx >= 0) MOUNTED_LRU.splice(idx, 1);
  MOUNTED_LRU.unshift(b);

  const world = $('#world');
  if (world) {
    if (!b.dom.el.isConnected) world.append(b.dom.el);
    if (app.mode === 'board') {
      for (const o of MOUNTED_LRU) {
        if (o !== b && o.mounted) {
          o.shown = false;
          if (o.dom.el.style.display !== 'none') o.dom.el.style.display = 'none';
        }
      }
      if (showWorld && world.style.display !== '') world.style.display = '';
      if (b.dom.el.style.display !== '') b.dom.el.style.display = '';
    }
  }

  const worldVisible = !!(world && world.style.display !== 'none');
  if (!b.mounted || b.domStale) {
    b.mounted = true;
    b.domStale = false;
    b.shown = app.mode === 'board' && worldVisible;
    inBoard(b, () => {
      renderBoard();
      settle();
    });
  }
  if (app.mode === 'board') {
    if (b.dom.el.style.display !== '') b.dom.el.style.display = '';
    b.shown = worldVisible;
  }
  if (b.T) {
    b.dom.el.style.transform = `translate(${b.T.x.toFixed(2)}px,${b.T.y.toFixed(2)}px) scale(${b.T.s.toFixed(5)})`;
  }

  for (let i = MOUNTED_LRU.length - 1; i >= MAX_MOUNTED; i--) {
    const old = MOUNTED_LRU[i];
    if (old !== board && !old.edit) {
      MOUNTED_LRU.splice(i, 1);
      unmountBoard(old);
    }
  }
}

export function unmountBoard(b: any) {
  const idx = MOUNTED_LRU.indexOf(b);
  if (idx >= 0) MOUNTED_LRU.splice(idx, 1);
  if (!b || !b.mounted) return;
  clear(b.dom.cards);
  clear(b.dom.frames);
  b.dom.edges.textContent = '';
  b.dom.hot.textContent = '';
  b.els = {};
  b.frameEls = {};
  b.bel = {};
  b.dom.el.remove();
  dropMates(b);
  b.mounted = false;
  b.shown = false;
  b.domStale = true;
}

/* 后台攒着没算布局的看板，只做纯 JS 布局（48 看板 <2ms） */
export function freshen() {
  for (const id in app.boards) {
    const b = app.boards[id];
    if (b !== board && b.needSync) layoutBoardLite(b);
  }
}
