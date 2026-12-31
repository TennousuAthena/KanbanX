import { app, bind, board, boardArchived, live, panelOf, panelProjects, projOf } from '../../core/context.ts';
import { clamp } from '../../core/util.ts';
import { undoUI } from '../actions/undo.ts';
import { camForCard, fitAll, fitCam, flyTo, isFit } from '../canvas/camera.ts';
import { flashCard } from '../canvas/cards.ts';
import { reveal } from '../canvas/folds.ts';
import { shutCard } from '../canvas/open.ts';
import { exitHistory, renderTimeline } from '../canvas/timeline.ts';
import { restoreChatDraft } from '../chat/chat.ts';
import { $, $$ } from '../dom.ts';
import { closeDrawer, renderDrawer } from '../drawer/drawer.ts';
import { commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closeLens } from '../lens/lens.ts';
import { renderAll, wake } from '../main/loop.ts';
import { enterPanel } from '../panels/navigation.ts';
import { syncRoute } from '../main/route.ts';
import { closePop } from '../popover/pop.ts';
import { renderRel } from '../popover/rel.ts';
import { renderThread } from '../popover/thread.ts';
import { renderToolbar } from '../popover/toolbar.ts';
import { isRan } from '../samples.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { backSide, checkAway, leftHere, markHere } from '../views/away.ts';
import { endTour } from '../views/tour.ts';
import { camFromU, lastCam } from './camera.ts';
import { renderCrumb } from './crumb.ts';
import { ensureMounted, freshen } from './make.ts';
import { paintShelf } from './manage.ts';
import { closeSwitch } from './switcher.ts';
import { tipOff } from './tip.ts';
import { detail, snapTile, TH, TW, U, wallCam, wallLayout } from './wall.ts';

/* 换当前看板：画面一点不动，只是换谁能操作 */
export function activate(b, quiet = false) {
  if (!b || b === board || boardArchived(b)) return;
  if (panelOf(b) !== app.panels.current) return enterPanel(panelOf(b), b, 'board');
  if (ui.round && ui.round.ids[ui.round.i] !== b.id) ui.round = null;
  leftHere(markHere());
  shutCard();
  const old = board,
    dx = Math.sign(Math.round((b.PT.x - old.PT.x) / TW)),
    dy = Math.sign(Math.round((b.PT.y - old.PT.y) / TH));
  if (board.edit) commitEdit();
  if (ui.doc && ui.doc.b !== b.id && (isRan(old) || isRan(b))) {
    if (ui.drawerTab === 'file') closeDrawer();
    ui.doc = null;
  }
  closePop();
  endTour();
  if (!live()) exitHistory();
  board.sel = board.filter = null;
  ui.hover = null;
  restoreChatDraft(b.hq);
  board.needSync = app.mode === 'board' && (!b.mounted || b.domStale);
  old.dom.el.classList.remove('on');
  bind(b);
  b.dom.el.classList.add('on');
  if (app.mode === 'board') {
    old.shown = false;
    old.dom.el.style.display = 'none';
    ensureMounted(b);
    b.shown = true;
    b.dom.el.style.display = '';
    camFromU();
    detail(b, U.z);
  } else {
    camFromU();
    ui.wallCanvasDirty = true;
  }
  if (!quiet) {
    renderAll();
    undoUI();
    renderCrumb(dx, dy);
    if (app.mode === 'board') slideIn(dx, dy);
    checkAway(b);
    syncRoute();
    wake();
  }
}

/* 进某个看板。o.card 直接落在某张卡上；o.fit 看全貌；否则回到上次离开时的位置 */
export function switchTo(b, o: Record<string, any> = {}) {
  if (!b || b.emptyPanel || app.inBack || boardArchived(b)) return;
  if (panelOf(b) !== app.panels.current) {
    enterPanel(panelOf(b), b, 'board');
    if (!o.card && !o.done) return;
  }
  closeSwitch();
  tipOff();
  if (ui.lens) closeLens(true);
  const changedBoard = b !== board;
  const fromWall = app.mode === 'wall';
  const hop = changedBoard || fromWall;
  freshen();
  // 从墙面切入不同看板时避免 activate + setMode 重复渲染两遍侧栏/面包屑/面板
  if (changedBoard) activate(b, fromWall);
  setMode('board');
  // 从墙面进入时先离线挂载并经 #gauge 精确量高，同时把 b.T 立即对齐到真实高度，避免飞入过程缩放抖动
  ensureMounted(b, !fromWall);
  if (fromWall) {
    snapTile(b);
    camFromU();
  }
  if (board.needSync) renderAll();
  else if (changedBoard && fromWall) {
    renderTimeline();
    renderDrawer();
    renderToolbar();
    renderThread();
    renderRel();
    ui.minimapDirty = true;
  }
  const card = o.card && board.pos[o.card] ? o.card : null;
  if (card) reveal(card);
  syncRoute();
  flyTo(card ? camForCard(card, o.side || backSide()) : o.cam ? o.cam() : (!o.fit && lastCam(b)) || fitCam(), o.dur, {
    hop,
    fromWall,
    done: () => {
      if (card) flashCard(card);
      if (o.done) o.done();
    },
  });
}

export function goWall() {
  if (ui.lens) closeLens(true);
  closeSwitch();
  freshen();
  wallLayout();
  setMode('wall');
  syncRoute();
  ui.wallCanvasDirty = true;
  flyTo(wallCam(), 0, {
    wall: true,
    hop: true,
  });
}

export function setMode(m, quiet = false) {
  if (m === app.mode || (board.emptyPanel && m === 'board')) return;
  if (m === 'wall') {
    ui.round = null;
    if (board.edit) commitEdit();
    leftHere(markHere());
    closePop();
    if (!live()) exitHistory();
    board.sel = board.filter = null;
    endTour();
    if (ui.drawerTab !== 'chat') closeDrawer();
  }
  app.mode = m;
  tipOff();
  if (m === 'board') ui.brief = null;
  $('#app').classList.toggle('wall', m === 'wall');
  board.needSync = m === 'board' && (!board.mounted || board.domStale);
  app.wallDirty = true;
  ui.wallCanvasDirty = true;
  if (quiet) return;
  checkAway(board);
  paintShelf();
  undoUI();
  renderPanel();
  renderCrumb(0, m === 'wall' ? -1 : 1);
  slideIn(0, m === 'wall' ? -1 : 1);
  syncRoute();
  wake();
}

/* 一层一层往外退：看板里 → 看板全貌 → 全部看板 */
export function stepOut() {
  if (app.mode === 'wall') {
    switchTo(board, { fit: true });
    return;
  }
  if (isFit()) goWall();
  else fitAll();
}

/* 左右换看板，上下换项目 */
export function hop(dx, dy) {
  if (board.emptyPanel) return;
  ui.pointer = null; // 改用键盘选了，鼠标停在哪就不算数
  const ps = panelProjects().filter((p) => p.boards.length),
    p = projOf(board),
    n = ps.length;
  let pi = ps.indexOf(p),
    i = p.boards.indexOf(board.id) + dx;
  if (dy) pi = (pi + dy + n) % n;
  else if (i < 0) {
    pi = (pi - 1 + n) % n;
    i = 1e9;
  } else if (i >= p.boards.length) {
    pi = (pi + 1) % n;
    i = 0;
  }
  const q = ps[pi],
    b = app.boards[q.boards[clamp(i, 0, q.boards.length - 1)]];
  if (b === board) return;
  if (app.mode === 'wall') activate(b);
  else switchTo(b);
}

/* 左栏的内容顺着移动方向滑进来 */
function slideIn(dx, dy) {
  if (CALM || !ui.ready) return;
  $$('#inbox-list > *, #agent-list > *')
    .slice(0, 14)
    .forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: `translate(${dx * 18}px,${dy * 12 || (dx ? 0 : 8)}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, delay: 60 + i * 26, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
      ),
    );
}
