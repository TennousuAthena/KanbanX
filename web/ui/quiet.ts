import { downOf } from '../../core/calls.ts';
import { oneLine } from '../../core/cards.ts';
import { app, board, boardArchived, inBoard, panelOf } from '../../core/context.ts';
import { last } from '../../core/util.ts';
import { openLens } from '../lens/lens.ts';
import { ui } from '../state.ts';
import { put } from '../store/store.ts';
import { FF } from '../views/away.ts';
import { say, showToast } from './toast.ts';

export const HELD = [];

const busyNow = () =>
  performance.now() - ui.typedAt < 3500 ||
  (board.drag && board.drag.moved) ||
  ui.tour ||
  FF ||
  (ui.help && ui.help !== true);

export const holdIt = (o) => {
  const b = o.b || board,
    far = app.inBack > 0 || b !== board || app.mode === 'wall'; // BG：正在替后台的看板干活，那它就不是你眼前这块
  return (
    boardArchived(b) ||
    panelOf(b) !== app.panels.current ||
    busyNow() ||
    (far && inBoard(b, () => !!downOf(board.state))) ||
    (ui.quiet && far && !o.urgent)
  );
};

export function flushHeld() {
  if (!HELD.length || busyNow()) return;
  const go = HELD.filter((o) => !holdIt(o));
  if (!go.length) return;
  for (const o of go) HELD.splice(HELD.indexOf(o), 1);
  if (go.length < 3) {
    go.forEach(showToast);
    return;
  }
  const f = go.find((o) => o.urgent) || last(go);
  showToast({
    ...f,
    title: `${go.length} 条新通知`,
    body: go
      .map((o) => o.body)
      .map((x) => oneLine(x, 12))
      .slice(0, 3)
      .join('、'),
    at: '',
    go: () => openLens('todo'),
  });
}

export function setQuiet(on) {
  ui.quiet = on;
  put('agent-board/quiet', on);
  app.wallDirty = true;
  app.wallAt = 0;
  say(on ? '已开启免打扰，其他看板仅提示紧急事项' : '已关闭免打扰');
  if (!on) flushHeld();
}
