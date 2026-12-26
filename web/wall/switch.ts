import { app, bind, board, live, projOf } from '../../core/context.ts';
import { clamp } from '../../core/util.ts';
import { undoUI } from '../actions/undo.ts';
import { camForCard, fitAll, fitCam, flyTo, isFit } from '../canvas/camera.ts';
import { flashCard, regauge } from '../canvas/cards.ts';
import { reveal } from '../canvas/folds.ts';
import { exitHistory } from '../canvas/timeline.ts';
import { CH } from '../chat/chat.ts';
import { $, $$ } from '../dom.ts';
import { closeDrawer } from '../drawer/drawer.ts';
import { autosize, commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closeLens } from '../lens/lens.ts';
import { renderAll, wake } from '../main/loop.ts';
import { closePop } from '../popover/pop.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { backSide, checkAway, leftHere, markHere } from '../views/away.ts';
import { endTour } from '../views/tour.ts';
import { camFromU, fadeLabels, landLabels, lastCam } from './camera.ts';
import { renderCrumb } from './crumb.ts';
import { freshen } from './make.ts';
import { paintShelf } from './manage.ts';
import { closeSwitch } from './switcher.ts';
import { tipOff } from './tip.ts';
import { detail, dressPath, labelScale, TH, TW, U, WALL, wallCam, wallLayout, wallText } from './wall.ts';

/* 换当前看板：画面一点不动，只是换谁能操作 */
export function activate(b) {
  if (b === board) return;
  if (ui.round && ui.round.ids[ui.round.i] !== b.id) ui.round = null;
  leftHere(markHere());
  const old = board,
    dx = Math.sign(Math.round((b.PT.x - old.PT.x) / TW)),
    dy = Math.sign(Math.round((b.PT.y - old.PT.y) / TH));
  if (board.edit) commitEdit();
  closePop();
  endTour();
  if (!live()) exitHistory();
  board.sel = board.filter = null;
  ui.hover = null;
  CH.ctx = [];
  CH.to = null;
  CH.q = b.hq || '';
  {
    const t = $('#ch-q');
    if (t && t.value !== CH.q) {
      t.value = CH.q;
      autosize(t);
    }
  }
  board.needSync = true;
  for (const el of [old.dom.el, old.dom.sheet]) el.classList.remove('on');
  bind(b);
  for (const el of [b.dom.el, b.dom.sheet]) el.classList.add('on');
  if (!b.shown) {
    b.shown = true;
    b.dom.el.style.display = '';
    regauge();
  }
  camFromU();
  detail(b, U.z);
  renderAll();
  undoUI();
  renderCrumb(dx, dy);
  if (app.mode === 'board') slideIn(dx, dy);
  checkAway(b);
  wake();
}

/* 进某个看板。o.card 直接落在某张卡上；o.fit 看全貌；否则回到上次离开时的位置 */
export function switchTo(b, o: Record<string, any> = {}) {
  if (!b || app.inBack) return;
  closeSwitch();
  tipOff();
  if (ui.lens) closeLens(true);
  const hop = b !== board || app.mode === 'wall',
    near = b !== board && app.mode === 'board';
  freshen();
  if (hop) fadeLabels(false, 420);
  if (b !== board) activate(b);
  setMode('board');
  if (board.needSync) renderAll();
  const card = o.card && board.pos[o.card] ? o.card : null;
  if (card) reveal(card);
  flyTo(card ? camForCard(card, o.side || backSide()) : o.cam ? o.cam() : (!o.fit && lastCam(b)) || fitCam(), o.dur, {
    hop,
    done: () => {
      if (hop) landLabels();
      if (card) flashCard(card);
      if (o.done) o.done();
    },
  });
  if (near) dressPath();
}

export function goWall() {
  if (ui.lens) closeLens(true);
  closeSwitch();
  freshen();
  wallLayout();
  setMode('wall');
  labelScale(WALL.z);
  wallText(WALL.z);
  flyTo(wallCam(), 0, {
    wall: true,
    hop: true,
    done: () => {
      ui.labels = [];
    },
  });
  fadeLabels(true, ui.camAnim.dur);
}

export function setMode(m) {
  if (m === app.mode) return;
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
  board.needSync = true;
  app.wallDirty = true;
  checkAway(board);
  paintShelf();
  undoUI();
  renderPanel();
  renderCrumb(0, m === 'wall' ? -1 : 1);
  slideIn(0, m === 'wall' ? -1 : 1);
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
  ui.pointer = null; // 改用键盘选了，鼠标停在哪就不算数
  const ps = app.projects.filter((p) => p.boards.length),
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
