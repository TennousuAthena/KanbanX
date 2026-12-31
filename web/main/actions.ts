import {
  cameTask,
  gaveNeed,
  gotItem,
  nudgeTask,
  parkTask,
  pauseAgent,
  pauseTask,
  recOf,
  resolveImpact,
  resumeTask,
  retryTask,
  unmind,
  userAnswer,
  userAssume,
  userReview,
  userSuggest,
} from '../../core/actions.ts';
import { app, board, live, nameOf } from '../../core/context.ts';
import { emit } from '../../core/log.ts';
import { did } from '../../core/undo.ts';
import { flyLane, focusCard, inView } from '../canvas/camera.ts';
import { $, vpRect } from '../dom.ts';
import { startEdit } from '../edit/form.ts';
import { newCard } from '../edit/new.ts';
import { rechooseMenu } from '../popover/menu.ts';
import { openThread } from '../popover/thread.ts';
import { openStance } from '../sidebar/keep.ts';
import { ui } from '../state.ts';
import { say } from '../ui/toast.ts';
import {
  addAgent,
  addBoard,
  addProj,
  archiveProject,
  delBoard,
  restoreProject,
  shelve,
  unshelve,
} from '../wall/manage.ts';
import { renameBoard } from '../wall/rename.ts';
import { moveProject } from '../panels/menu.ts';
import { goWall, switchTo } from '../wall/switch.ts';
import { closeSwitch, renderSwitch } from '../wall/switcher.ts';

export function cardAct(b) {
  const { act: k, id, v } = b.dataset;
  if (!live() || !board.state.cards[id]) return;
  if (k === 'thread') {
    const p = b.dataset.whole ? null : b.closest('[data-p]');
    if (b.closest('#drawer') && !inView(id)) focusCard(id, false, 130);
    openThread({ card: id, part: p && p.dataset.p, label: p && p.dataset.pl, el: p });
  }
  if (k === 'edit') startEdit(id);
  if (k === 'answer') userAnswer(id, +b.dataset.opt);
  if (k === 'delegate') userAnswer(id, recOf(board.state.cards[id]));
  if (k === 'assume') userAssume(id, v === '1');
  if (k === 'review') userReview(id, v);
  if (k === 'sg') userSuggest(id, v === '1');
  if (k === 'impact') resolveImpact(id, v);
  if (k === 'pause') pauseTask(id);
  if (k === 'resume') resumeTask(id);
  if (k === 'nudge') nudgeTask(id, v);
  if (k === 'got') gotItem(id, +v);
  if (k === 'gave') {
    if (v === '1') gaveNeed(id);
    else openThread({ card: id, ph: '请说明无法提供的原因，或可行的替代方案' });
  }
  if (k === 'came') {
    if (v === '1') cameTask(id);
    else openThread({ card: id, ph: '希望采用什么方案？' });
  }
  if (k === 'unpark') parkTask(id, false);
  if (k === 'unmind') unmind(id);
  if (k === 'heard') {
    const c = board.state.cards[id],
      go = (o) => emit({ type: 'update', by: 'user', id, op: 'heard', patch: { owner: o, okd: null } }),
      who = c.by;
    go(who);
    did(
      '更正来源',
      () => go('user'),
      () => go(who),
    );
    say(`已更正为由${nameOf(who)}决定`);
    return;
  }
  if (k === 'okd') {
    const was = board.state.cards[id].okd || null,
      go = (x) => emit({ type: 'okd', by: 'user', id, v: x }),
      t = Date.now();
    if (v === 'swap') {
      rechooseMenu(id);
      return;
    }
    go(t);
    did(
      '复核',
      () => go(was),
      () => go(t),
    );
    if (v === 'no') openThread({ card: id, ph: '如何调整？' });
    else say('按此执行', true);
  }
  if (k === 'retry') {
    if (v === 'tell') openThread({ card: id, ph: '希望如何调整？' });
    else retryTask(id, v);
  }
}

export function laneAct(k, lane) {
  if (!live()) return;
  if (k === 'agent') addAgent();
  if (k === 'pause') pauseAgent(lane);
  if (k === 'add')
    newCard(
      lane === 'anchor' && !Object.values(board.state.cards).some((c) => c.kind === 'goal')
        ? 'goal'
        : board.laneDef[lane].kind,
      { lane },
    );
  if (k === 'comment') {
    const h = board.frameEls[lane].hd.getBoundingClientRect(),
      r = vpRect();
    if (h.left < r.left + 60 || h.top < r.top || h.left > r.right - 200 || h.top > r.bottom - 160) flyLane(lane);
    openThread({ lane });
  }
}

export function switchAct(b) {
  const k = b.dataset.sw,
    t = app.boards[b.dataset.swb],
    p = app.projects.find((x) => x.id === b.dataset.p);
  if (k === 'go') switchTo(t);
  if (k === 'wall') goWall();
  if (k === 'st') openStance();
  if (k === 'proj') addProj();
  if (k === 'move') moveProject(p);
  if (k === 'archive-project') archiveProject(p);
  if (k === 'archive-board') shelve(t);
  if (k === 'restore-project') restoreProject(b.dataset.id);
  if (k === 'restore-board') {
    closeSwitch();
    unshelve(b.dataset.id);
  }
  if (k === 'tpl') {
    ui.switcher.tpl = ui.switcher.tpl === p.id ? null : p.id;
    renderSwitch();
  }
  if (k === 'new') addBoard(p, b.dataset.t);
  if (k === 'ren') renameBoard(t, $('.sw-nm>span', b.closest('.sw-b')));
  if (k === 'del') delBoard(t);
}
