import { app, board, inBoard } from '../../core/context.ts';
import { foldsOf } from '../../core/folds.ts';
import { layout } from '../../core/layout.ts';
import { contentBox } from '../canvas/camera.ts';
import { syncCards, view } from '../canvas/cards.ts';
import { renderEdges } from '../canvas/edges.ts';
import { renderFrames } from '../canvas/frames.ts';
import { applyVis, stepVis } from '../canvas/motion.ts';
import { $ } from '../dom.ts';
import { seatPlus } from './wall.ts';

/* 一块看板在画布上的几层元素 */
export function dressBoard(b) {
  const el = document.createElement('div'),
    sh = document.createElement('div');
  el.className = 'board';
  sh.className = 'sheet';
  el.dataset.bd = sh.dataset.b = b.id;
  el.innerHTML =
    '<div class="frames"></div><svg class="edges"><g></g><g class="hots"></g></svg><div class="cards"></div>';
  sh.innerHTML = '<div class="sheet-hd"></div><i class="ring"></i>';
  b.dom = {
    el,
    frames: el.children[0],
    edges: $('.edges g', el),
    hot: $('.edges .hots', el),
    cards: el.children[2],
    sheet: sh,
    hd: sh.firstChild,
  };
  $('#world').append(el);
  $('#sheets').append(sh);
}

/* ---------- 画一个看板（当前的、后台的都用它） ---------- */
export function renderBoard(was = board.fl) {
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
}

export function settle() {
  stepVis(9e3, performance.now());
  applyVis();
  renderEdges();
  board.edgesDirty = false;
  board.moving = false;
}

/* 后台攒着没画的，在需要看到它们之前一次画好，飞行途中就不会卡 */
export function freshen() {
  for (const id in app.boards) {
    const b = app.boards[id];
    if (b !== board && b.needSync)
      inBoard(b, () => {
        renderBoard();
        settle();
      });
  }
}
