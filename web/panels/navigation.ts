import { allBoards, app, board, currentPanel, panelOf } from '../../core/context.ts';
import { makeBoard } from '../../core/make.ts';
import { onColor, panelColor, panelIcon } from './appearance.ts';
import type { Panel } from '../../core/panels.ts';
import type { Board } from '../../core/types.ts';
import { undoUI } from '../actions/undo.ts';
import { CAM, fitCam } from '../canvas/camera.ts';
import { CH, chatBadge, restoreChatDraft } from '../chat/chat.ts';
import { $, $$ } from '../dom.ts';
import { closeDrawer, drawerOpen } from '../drawer/drawer.ts';
import { closeLens } from '../lens/lens.ts';
import { saveIndex } from '../main/boot.ts';
import { renderAll, wake } from '../main/loop.ts';
import { syncRoute } from '../main/route.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { clear } from '../ui/show.svelte.ts';
import { sayStale } from '../ui/toast.ts';
import { checkAway } from '../views/away.ts';
import { applyCam, camFromU, lastCam, paintCam } from '../wall/camera.ts';
import { renderCrumb } from '../wall/crumb.ts';
import { ensureMounted, freshen, layoutBoardLite, settle } from '../wall/make.ts';
import { paintShelf } from '../wall/manage.ts';
import { paintSheets } from '../wall/paint.ts';
import { renderStart } from '../wall/start.ts';
import { activate, setMode } from '../wall/switch.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { tipOff } from '../wall/tip.ts';
import { snapTile, stepTiles, U, wallCam, wallLayout } from '../wall/wall.ts';

const wallDrafts = new WeakMap<Panel, string>();

export function paintPanelName() {
  const panel = currentPanel(),
    name = panel.name,
    color = panelColor(panel);
  const root = document.documentElement.style;
  root.setProperty('--panel-accent', color);
  root.setProperty('--panel-on', onColor(color));
  $('#btn-panels .panel-icon use').setAttribute('href', '#r-' + panelIcon(panel));
  const trigger = $('#btn-panels');
  $('#panel-name').textContent = name;
  trigger.setAttribute('aria-label', '切换面板，当前为' + name);
  trigger.dataset.tip = '切换面板 · ' + name;
}

/* 空面板只给画布提供绘制所需的上下文，不建项目、写入存档或计入统计。 */
export function panelTarget(id: string, preferred?: Board): Board {
  const boards = allBoards(id);
  if (boards.includes(preferred)) return preferred;
  const active = app.panels.list.find((p) => p.id === id)?.active;
  if (boards.length) return boards.find((b) => b.id === active) || boards[0];
  if (board.emptyPanel === id) return board;
  const empty: Board = makeBoard({ id: 'empty-' + id, name: '', agents: [], temporary: true });
  empty.dom.hd.remove();
  empty.emptyPanel = id;
  layoutBoardLite(empty);
  Object.assign(empty.P, empty.PT);
  Object.assign(empty.F, empty.T);
  return empty;
}

/* 面板间没有一张共用的平面。先把目标画布排好，再整体移入，避免镜头掠过其他面板。 */
export function enterPanel(id: string, target?: Board, mode?: 'board' | 'wall') {
  const dest = app.panels.list.find((p) => p.id === id);
  if (!dest || dest.archivedAt || app.inBack) return;
  const next = panelTarget(id, target);
  const view = next.emptyPanel ? 'wall' : mode || dest.mode || 'board';
  const prev = currentPanel();
  if (prev !== dest) {
    prev.active = !board.emptyPanel && panelOf(board) === prev.id ? board.id : allBoards(prev.id)[0]?.id;
    prev.mode = app.mode;
    if (app.mode === 'wall' && !ui.lens) wallDrafts.set(prev, CH.q);
  }
  closeSwitch();
  closePop();
  tipOff();
  if (ui.lens) closeLens(true);
  if (drawerOpen()) closeDrawer();
  ui.doc = ui.brief = ui.round = ui.wallHover = ui.pointer = null;
  ui.wallAllAgents = false;
  ui.camDirty = ui.camNeedFollow = false;
  if (view === 'wall') setMode('wall', true);
  app.panels.current = id;
  freshen();
  for (const hd of $$('.sheet-hd:not([hidden])')) hd.hidden = true;
  wallLayout();
  ui.camAnim = null;
  stepTiles(9e3);
  if (next !== board) activate(next, true);
  if (view === 'board') setMode('board', true);
  else if (prev !== dest) restoreChatDraft(wallDrafts.get(dest));
  ui.prev = null;
  $('#mkc').hidden = $('#bkto').hidden = true;
  $('#inbox').scrollTop = 0;
  clear($('#toasts'));
  sayStale();
  if (view === 'wall') {
    Object.assign(U, wallCam());
    camFromU();
    paintCam();
  } else {
    ensureMounted(next);
    snapTile(next);
    Object.assign(CAM, lastCam(next) || fitCam());
    applyCam(true);
  }
  app.wallDirty = true;
  app.wallAt = 0;
  checkAway(next);
  renderAll();
  if (view === 'board') settle();
  paintSheets();
  paintShelf();
  renderCrumb();
  chatBadge();
  renderStart();
  undoUI();
  syncRoute();
  saveIndex();
  wake();
}
