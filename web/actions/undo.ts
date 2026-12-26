import { allBoards, app, board } from '../../core/context.ts';
import { redoBoard, undoBoard, undoOn } from '../../core/undo.ts';
import { last } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { saveIndex } from '../main/boot.ts';
import { say } from '../ui/toast.ts';

export function undoUI() {
  if (app.inBack) return;
  if (app.mode === 'wall') {
    $('#z-undo').disabled =
      !WUNDO.length &&
      !allBoards().some((b) => {
        const u = last(b.undo);
        return u && u.wall;
      });
    $('#z-redo').disabled = !WREDO.length;
    return;
  }
  $('#z-undo').disabled = !board.undo.length;
  $('#z-undo').title = (board.undo.length ? '撤销 ' + last(board.undo).label : '撤销') + ' ⌘Z';
  $('#z-redo').disabled = !board.redo.length;
  $('#z-redo').title = (board.redo.length ? '重做 ' + last(board.redo).label : '重做') + ' ⇧⌘Z';
}

/* 看全部时，撤销的是你最近在墙上做的那件事，不管它属于墙还是某个看板 */
export function undoLast() {
  if (app.mode !== 'wall') {
    undoBoard();
    return;
  }
  const w = last(WUNDO),
    b = allBoards()
      .map((b) => ({ b, u: last(b.undo) }))
      .filter((x) => x.u && x.u.wall)
      .sort((x, y) => y.u.t - x.u.t)[0];
  if (b && (!w || b.u.t > w.t)) undoOn(b.b);
  else wUndo();
}

export function redoLast() {
  if (app.mode === 'wall') wRedo();
  else redoBoard();
}

/* ---------- 新建、删除、搬动看板；这些操作单独一条撤销记录 ---------- */
export const WUNDO = [];

export const WREDO = [];

export function wDid(label, back, again) {
  WUNDO.push({ label, back, again, t: performance.now() });
  if (WUNDO.length > 40) WUNDO.shift();
  WREDO.length = 0;
  undoUI();
  saveIndex();
}

export function wUndo() {
  const u = WUNDO.pop();
  if (!u) {
    say('无可撤销');
    return;
  }
  u.back();
  WREDO.push(u);
  undoUI();
  saveIndex();
  say('已撤销：' + u.label);
}

function wRedo() {
  const u = WREDO.pop();
  if (!u) return;
  u.again();
  WUNDO.push(u);
  undoUI();
  saveIndex();
  say('已重做：' + u.label);
}
