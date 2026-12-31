import { allBoards, app, board, currentPanel } from '../../core/context.ts';
import { redoBoard, undoBoard, undoOn } from '../../core/undo.ts';
import { last } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { saveIndex } from '../main/boot.ts';
import { say } from '../ui/toast.ts';

export function undoUI() {
  if (app.inBack) return;
  if (app.mode === 'wall') {
    $('#z-undo').disabled =
      !history().undo.length &&
      !allBoards().some((b) => {
        const u = last(b.undo);
        return u && u.wall;
      });
    $('#z-redo').disabled = !history().redo.length;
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
  const w = last(history().undo),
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
const histories = new WeakMap<object, { undo: any[]; redo: any[] }>();

function history() {
  const panel = currentPanel();
  if (!histories.has(panel)) histories.set(panel, { undo: [], redo: [] });
  return histories.get(panel)!;
}

export function clearWallHistory() {
  histories.delete(currentPanel());
}

export function wDid(label, back, again) {
  history().undo.push({ label, back, again, t: performance.now() });
  if (history().undo.length > 40) history().undo.shift();
  history().redo.length = 0;
  undoUI();
  saveIndex();
}

export function wUndo() {
  const u = history().undo.pop();
  if (!u) {
    say('无可撤销');
    return;
  }
  u.back();
  history().redo.push(u);
  undoUI();
  saveIndex();
  say('已撤销：' + u.label);
}

function wRedo() {
  const u = history().redo.pop();
  if (!u) return;
  u.again();
  history().undo.push(u);
  undoUI();
  saveIndex();
  say('已重做：' + u.label);
}
