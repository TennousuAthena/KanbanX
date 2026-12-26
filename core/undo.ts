import { app, board, inBoard, live } from './context.ts';
import { page } from './page.ts';
import { last } from './util.ts';

export function did(label, back, again) {
  page.sayStale();
  board.undo.push({ label, back, again, t: performance.now(), wall: app.mode === 'wall' });
  if (board.undo.length > 80) board.undo.shift();
  board.redo.length = 0;
  page.undoUI();
}

export function undoBoard() {
  if (!live()) return;
  if (board.edit) page.commitEdit();
  const u = board.undo.pop();
  if (!u) {
    page.say('无可撤销');
    return;
  }
  u.back();
  board.redo.push(u);
  page.undoUI();
  page.say('已撤销：' + u.label);
}

export function redoBoard() {
  if (!live()) return;
  const u = board.redo.pop();
  if (!u) return;
  u.again();
  board.undo.push(u);
  page.undoUI();
  page.say('已重做：' + u.label);
}

export function undoOn(b) {
  const u = last(b.undo);
  inBoard(b, undoBoard);
  if (u) page.say('已撤销：' + u.label);
}
