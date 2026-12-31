import Inline from '../ui/Inline.svelte';
import { pauseAgent } from '../../core/actions.ts';
import { pickUp, putDown, whenPicks } from '../../core/calls.ts';
import {
  allBoards,
  app,
  archivedProjects,
  board,
  boardArchived,
  inBoard,
  laneSetup,
  later,
  nameOf,
  projOf,
  panelProjects,
  panelShelf,
  projectPanel,
  projectArchived,
  panelArchived,
} from '../../core/context.ts';
import { bIcon, guessIcon, pIcon } from '../../core/icons.ts';
import { LX } from '../../core/layout.ts';
import { emit, project, setRead, snapshot } from '../../core/log.ts';
import { shapesFor } from '../../core/looks.ts';
import { agentOf, stanceOf } from '../../core/lookup.ts';
import { makeBoard } from '../../core/make.ts';
import { AGENT_C, PROJ_C } from '../../core/palette.ts';
import { availablePanels, MAIN_PANEL } from '../../core/panels.ts';
import { relOf } from '../../core/recap.ts';
import { STANCE } from '../../core/stance.ts';
import { cloneState, emptyState } from '../../core/state.ts';
import { threadsOf } from '../../core/threads.ts';
import { fmtThen } from '../../core/time.ts';
import { did } from '../../core/undo.ts';
import { clone, shortT, uid } from '../../core/util.ts';
import { wDid, wUndo } from '../actions/undo.ts';
import { CAM, camForBox, flyTo } from '../canvas/camera.ts';
import { $ } from '../dom.ts';
import { CALM } from '../env.ts';
import { saveBoard, saveIndex } from '../main/boot.ts';
import { renderAll } from '../main/loop.ts';
import { enterPanel } from '../panels/navigation.ts';
import { moveProject } from '../panels/menu.ts';
import { openMenu } from '../popover/menu.ts';
import { closePop } from '../popover/pop.ts';
import { openThread } from '../popover/thread.ts';
import { openStance } from '../sidebar/keep.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { ic, tag } from '../ui/views.ts';
import { layoutBoardLite, unmountBoard } from './make.ts';
import { paintSheets } from './paint.ts';
import { pickFor, renameBoard, renameLane, renameProj } from './rename.ts';
import { activate, goWall, switchTo } from './switch.ts';
import { closeSwitch, renderSwitch } from './switcher.ts';
import { PLT, tileFit, wallLayout } from './wall.ts';

export const TPL = {
  研究: ['数据', '实验', '文献'],
  开发: ['前端', '后端', '测试'],
  写作: ['提纲', '写作', '校对'],
  空白: ['助手'],
};

export function putBoard(b, p, i) {
  app.boards[b.id] = b;
  p.boards.splice(i, 0, b.id);
  if (!b.dom.hd.isConnected) $('#sheets').append(b.dom.hd);
  b.hdDirty = true;
  if (!b.mounted) layoutBoardLite(b);
  wallLayout();
  app.wallDirty = true;
  app.wallAt = 0;
  ui.wallCanvasDirty = true;
  saveBoard(b);
  if (board.emptyPanel && projectPanel(p.id) === app.panels.current) enterPanel(app.panels.current, b, 'wall');
}

export function takeBoard(b) {
  const p = projOf(b);
  if (!p) return;
  if (b === board) {
    const a = allBoards(),
      i = a.indexOf(b);
    if (a.length > 1) activate(a[i + 1] || a[i - 1]);
  }
  p.boards.splice(p.boards.indexOf(b.id), 1);
  delete app.boards[b.id];
  if (b === board) enterPanel(app.panels.current, undefined, 'wall');
  unmountBoard(b);
  b.dom.hd.remove();
  wallLayout();
  app.wallDirty = true;
  app.wallAt = 0;
  ui.wallCanvasDirty = true;
}

/* 首个项目可以来自 agent，也可以从其他面板移入。 */
export function dismissPlaceholder() {
  const g = app.boards.ghost;
  if (!g || !allBoards(MAIN_PANEL).some((b) => b !== g)) return;
  takeBoard(g);
  app.projects = app.projects.filter((p) => p.id !== 'ghost');
  wallLayout();
}

export function addBoard(p, tpl) {
  closeSwitch();
  closePop();
  const b = makeBoard({
      id: uid('b'),
      name: tpl === '空白' ? '新看板' : tpl,
      agents: TPL[tpl].map((n, i) => ({ id: uid('a') + i, name: n, c: AGENT_C[i] })),
    }),
    from = PLT[p.id],
    i = p.boards.length;
  layoutBoardLite(b);
  putBoard(b, p, i);
  b.P = { x: from.x, y: from.y };
  b.F = { ...tileFit(b), s: tileFit(b).s * 0.3 }; // 从“＋”那里长出来
  wDid(
    '新建看板',
    () => takeBoard(b),
    () => putBoard(b, p, i),
  );
  switchTo(b, { fit: true, done: () => renameBoard(b) });
}

export const boardOf = (id) => app.boards[id] || (app.shelf[id] ? app.shelf[id].b : null);

const offWall = (b) => {
  const p = projOf(b);
  if (!p || app.shelf[b.id]) return;
  // 位置包括已归档的同级看板，按任意次序恢复都能回到原位。
  let i = p.boards.indexOf(b.id);
  for (const x of Object.values(app.shelf)
    .filter((x) => x.p === p.id)
    .sort((a, b) => a.i - b.i))
    if (x.i <= i) i++;
  app.shelf[b.id] = { b, p: p.id, i, t: Date.now() };
  takeBoard(b);
  saveBoard(b);
  saveIndex();
  paintShelf();
};

export const onWall = (id) => {
  const x = app.shelf[id];
  if (!x || projectArchived(x.p) || panelArchived(projectPanel(x.p))) return null;
  const p = app.projects.find((p) => p.id === x.p) || panelProjects()[0];
  if (!p) return null;
  delete app.shelf[id];
  const before = Object.values(app.shelf).filter((y) => y.p === x.p && y.i < x.i).length;
  putBoard(x.b, p, Math.max(0, x.i - before));
  saveIndex();
  paintShelf();
  return x.b;
};

export function shelve(b, quiet?) {
  if (!b || b.id === 'ghost' || boardArchived(b) || !allBoards().includes(b)) return;
  closeSwitch();
  if (app.mode === 'board' && b === board) goWall();
  offWall(b);
  wDid(
    '归档' + b.name,
    () => onWall(b.id),
    () => offWall(b),
  );
  if (!quiet) say('看板「' + b.name + '」已归档', wUndo);
}

export function unshelve(id, done?) {
  const b = onWall(id);
  if (!b) return;
  wDid(
    '恢复' + b.name,
    () => offWall(b),
    () => onWall(id),
  );
  switchTo(b, { fit: true, done });
}

function setProjectArchive(p, time: number) {
  if (time) app.panels.archivedProjects[p.id] = time;
  else delete app.panels.archivedProjects[p.id];
  const target = time ? board : app.boards[p.boards[0]];
  enterPanel(app.panels.current, target, 'wall');
}

export function archiveProject(p) {
  if (!p || p.id === 'ghost' || !panelProjects().includes(p)) return;
  const time = Date.now();
  setProjectArchive(p, time);
  wDid(
    '归档' + p.name,
    () => setProjectArchive(p, 0),
    () => setProjectArchive(p, time),
  );
  say('项目「' + p.name + '」已归档', wUndo);
}

export function restoreProject(id: string) {
  const p = archivedProjects().find((p) => p.id === id);
  if (!p) return;
  const time = app.panels.archivedProjects[id];
  setProjectArchive(p, 0);
  wDid(
    '恢复' + p.name,
    () => setProjectArchive(p, time),
    () => setProjectArchive(p, 0),
  );
  say('项目「' + p.name + '」已恢复');
}

export function startEmptyPanel() {
  let p = panelProjects()[0];
  if (!p) {
    p = { id: uid('p'), name: '新项目', color: PROJ_C[app.projects.length % PROJ_C.length], boards: [] };
    app.panels.owners[p.id] = app.panels.current;
    app.projects.push(p);
    wallLayout();
  }
  addBoard(p, '空白');
}

export function paintShelf() {
  const n = panelShelf().length + archivedProjects().length,
    el = $('#shelf');
  const empty = !!board.emptyPanel && app.mode === 'wall';
  $('#app').classList.toggle('empty-panel', empty);
  $('#empty-panel').hidden = !empty;
  $('#empty-archives').hidden = !n && !app.panels.list.some((p) => p.archivedAt);
  el.hidden = !n || app.mode !== 'wall' || empty;
  if (n) show(el, Inline, [ic('park'), tag('span', '已归档'), String(n), tag('span', '个')]);
}

export function delBoard(b) {
  if (allBoards().length < 2) {
    say('至少保留一个');
    return;
  }
  const p = projOf(b),
    i = p.boards.indexOf(b.id);
  takeBoard(b);
  wDid(
    '删除' + b.name,
    () => putBoard(b, p, i),
    () => takeBoard(b),
  );
  say('已删除' + b.name, wUndo);
  if (ui.switcher) renderSwitch();
}

export function addProj() {
  closeSwitch();
  closePop();
  const p = { id: uid('p'), name: '新项目', color: PROJ_C[app.projects.length % PROJ_C.length], boards: [] },
    on = () => {
      app.panels.owners[p.id] = app.panels.current;
      app.projects.push(p);
      wallLayout();
      app.wallDirty = true;
      app.wallAt = 0;
    },
    off = () => {
      app.projects.splice(app.projects.indexOf(p), 1);
      wallLayout();
    };
  on();
  wDid('新建项目', off, on);
  paintSheets();
  goWall();
  ui.camAnim.done = () => renameProj(p);
}

export function delProj(p) {
  if (Object.values(app.shelf).some((x) => x.p === p.id)) return say('项目中有已归档的看板，可将项目一起归档');
  const bs = p.boards.map((id) => app.boards[id]),
    at = app.projects.indexOf(p);
  if (allBoards().length <= bs.length) {
    say('至少保留一个');
    return;
  }
  const off = () => {
      bs.forEach(takeBoard);
      app.projects.splice(app.projects.indexOf(p), 1);
      wallLayout();
    },
    on = () => {
      app.projects.splice(at, 0, p);
      bs.forEach((b, i) => putBoard(b, p, i));
      wallLayout();
    };
  off();
  wDid('删除' + p.name, on, off);
  say('已删除' + p.name, wUndo);
}

export const tplMenu = (p, pt) =>
  openMenu(
    pt,
    [
      { h: '新看板' },
      ...Object.keys(TPL).map((t) => ({ i: guessIcon(t, 'Kanban'), t, d: TPL[t].join(' '), f: () => addBoard(p, t) })),
    ],
    'tpl' + p.id,
  );

export const sheetMenu = (b, pt) =>
  openMenu(
    pt,
    [
      { i: 'open', t: '打开', f: () => switchTo(b, { fit: true }) },
      { i: 'edit', t: '重命名', f: () => renameBoard(b) },
      { i: bIcon(b), t: '图标', f: () => pickFor('b:' + b.id, pt) },
      { s: 1 },
      {
        i: STANCE[stanceOf(b.state)][1],
        t: '关注级别',
        d: STANCE[stanceOf(b.state)][0],
        f: () => openStance(b),
      },
      ...(relOf(b).down
        ? [{ i: 'undo', t: '恢复', f: () => pickUp(b) }]
        : [
            { h: '搁置，并定时提醒' },
            ...whenPicks()
              .filter((x) => /早上|下周|一个月/.test(x[0]))
              .map(([t, at]) => ({ i: 'park', t, d: fmtThen(at), f: () => putDown(b, at) })),
          ]),
      ...(b.id !== 'ghost' ? [{ i: 'park', t: '归档看板', d: '可恢复', f: () => shelve(b) }] : []),
      { s: 1 },
      { i: 'trash', t: '删除', danger: 1, f: () => delBoard(b) },
    ],
    'sh' + b.id,
  );

export const projMenu = (p, pt) =>
  openMenu(
    pt,
    [
      { i: 'plus', t: '新看板', f: () => tplMenu(p, pt) },
      { i: 'edit', t: '重命名', f: () => renameProj(p) },
      ...(p.id !== 'ghost' && availablePanels(app.panels).length > 1
        ? [{ i: 'send', t: '移至面板', f: () => moveProject(p) }]
        : []),
      { i: pIcon(p), t: '图标', f: () => pickFor('p:' + p.id, pt) },
      ...(p.id !== 'ghost' ? [{ i: 'park', t: '归档项目', d: '包含下属看板', f: () => archiveProject(p) }] : []),
      { s: 1 },
      { i: 'trash', t: '删除', danger: 1, f: () => delProj(p) },
    ],
    'pj' + p.id,
  );

/* ---------- 把一张卡送到另一个看板 ---------- */
export function sendMenu(id, anchor) {
  openMenu(
    anchor,
    panelProjects().flatMap((p) => {
      const bs = p.boards.map((x) => app.boards[x]).filter((b) => b !== board);
      return bs.length
        ? [{ h: p.name }, ...bs.map((b) => ({ i: bIcon(b), c: p.color, t: b.name, f: () => sendCard(id, b) }))]
        : [];
    }),
    'send' + id,
  );
}

export function sendCard(id, to) {
  const from = board,
    c = clone(board.state.cards[id]),
    snap = snapshot(id),
    nid = uid('u'),
    msgs = threadsOf(board.state, id).map(clone),
    ag = agentOf(c) && nameOf(agentOf(c));
  shrinkAway(board.els[id], c.title || c.text);
  const go = () => {
    inBoard(to, () => {
      const lane =
          c.kind === 'decision'
            ? 'decision'
            : ['goal', 'constraint', 'note'].includes(c.kind)
              ? 'anchor'
              : board.agentIds.find((a) => nameOf(a) === ag) || board.agentIds[0],
        busy = c.kind === 'activity' && c.status !== 'done';
      const card: Record<string, any> = {
        id: nid,
        lane,
        kind: busy ? 'plan' : c.kind,
        status: busy ? 'todo' : c.status === 'blocked' ? 'todo' : c.status,
        edited: { at: Date.now(), fields: ['new'] },
        origin: from.name,
      };
      for (const k of [
        'title',
        'text',
        'short',
        'why',
        'sub',
        'body',
        'crit',
        'rejected',
        'steps',
        'metrics',
        'chart',
        'look',
        'files',
        'summary',
        'review',
        'doneLine',
        'doneWarn',
        'progress',
        'started',
        'finished',
        'decidedAt',
        'mind',
        'metric',
        'tool',
        'media',
        'tone',
        'w',
      ])
        if (c[k] != null) card[k] = c[k];
      if (busy && card.steps)
        card.steps.forEach((s) => {
          if (s.s === 'run') s.s = 'todo';
        });
      emit({ type: 'place', by: 'user', card });
      msgs.forEach((t, i) =>
        t.msgs.forEach((m, j) =>
          emit({
            type: 'comment',
            by: m.by === 'user' ? 'user' : 'board',
            tid: nid + 't' + i,
            text: m.text,
            t: m.at,
            ...(j ? {} : { card: nid, part: t.part, label: t.label, to: board.agentIds[0] }),
          }),
        ),
      );
      for (const t of Object.values(board.state.threads)) if (t.card === nid) setRead(t.id, t.msgs.length);
    });
    inBoard(from, () => emit({ type: 'remove', by: 'user', id }));
  };
  if (board.sel === id) board.sel = null;
  go();
  did(
    '移动到' + to.name,
    () => {
      inBoard(to, () => board.state.cards[nid] && emit({ type: 'remove', by: 'user', id: nid, forget: true }));
      inBoard(from, () => emit({ type: 'restore', by: 'user', ...snap }));
    },
    go,
  );
  say('已移动到' + to.name, true);
}

/* 卡片缩进左上角的入口，告诉你它去了哪 */
function shrinkAway(el, text) {
  if (!el || CALM) return;
  const a = el.getBoundingClientRect(),
    b = $('#btn-switch').getBoundingClientRect(),
    g = document.createElement('div');
  g.className = 'ghost';
  g.textContent = shortT(text, 16);
  Object.assign(g.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  document.body.append(g);
  g.animate(
    [
      { transform: 'none', opacity: 0.9 },
      {
        transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.08)`,
        opacity: 0.25,
      },
    ],
    { duration: 520, easing: 'cubic-bezier(.5,0,.2,1)' },
  ).onfinish = () => {
    g.remove();
    $('#btn-switch').animate([{ scale: '1' }, { scale: '1.06' }, { scale: '1' }], { duration: 260 });
  };
}

/* ---------- 给看板加一个、减一个 agent ---------- */
export function setAgents(b, agents) {
  inBoard(b, () => {
    b.agents = agents;
    Object.assign(board, laneSetup(agents));
    board.state = board.log.length ? cloneState(project(board.log.length - 1)) : emptyState();
    board.view = board.histAt === null ? board.state : project(board.histAt); // 线变了，按新的一组从头推一遍
    for (const a of agents) {
      board.clock[a.id] = board.clock[a.id] || 0;
      board.replyClock[a.id] = board.replyClock[a.id] || 0;
    }
    board.agentCache = { n: -1, m: {} };
    board.needSync = true;
    b.mateKey = '';
  });
  app.wallDirty = true;
  saveIndex();
}

export function addAgent() {
  const b = board,
    a: Record<string, any> = {
      id: uid('a'),
      name: '助手',
      c: AGENT_C.find((c) => !b.agents.some((x) => x.c === c)) || AGENT_C[b.agents.length % AGENT_C.length],
    },
    old = b.agents,
    now = [...old, a];
  a.shape = shapesFor(now)[a.id];
  setAgents(b, now);
  did(
    '添加 Agent',
    () =>
      setAgents(
        b,
        b.agents.filter((x) => x.id !== a.id),
      ),
    () => setAgents(b, [...b.agents, a]),
  );
  renderAll();
  flyTo(
    camForBox(
      { x: LX - 20, y: board.laneBox[a.id].y - 30, w: 900, h: board.laneBox[a.id].h + 90 },
      Math.max(CAM.z, 0.8),
      60,
    ),
  );
  later(() => renameLane(a.id), 420);
}

function delAgent(a) {
  if (board.state.lanes[a].length) {
    say('请先清空该工作线');
    return;
  }
  if (board.agentIds.length < 2) {
    say('至少保留一个');
    return;
  }
  const b = board,
    old = b.agents;
  setAgents(
    b,
    old.filter((x) => x.id !== a),
  );
  did(
    '删除 Agent',
    () => setAgents(b, old),
    () =>
      setAgents(
        b,
        old.filter((x) => x.id !== a),
      ),
  );
  say('已删除', true);
}

export const laneMenu = (k, pt) =>
  openMenu(
    pt,
    [
      { i: 'edit', t: '重命名', f: () => renameLane(k) },
      ...(board.laneDef[k].agent ? [{ i: 'look2', t: '形象', f: () => pickFor('a:' + k, pt) }] : []),
      { i: 'comment', t: board.laneDef[k].agent ? '留言' : '评论', f: () => openThread({ lane: k }) },
      ...(board.laneDef[k].agent
        ? [
            {
              i: board.state.meta[k].paused ? 'play' : 'pause',
              t: board.state.meta[k].paused ? '继续' : '暂停',
              f: () => pauseAgent(k),
            },
            { s: 1 },
            { i: 'trash', t: '删除', danger: 1, f: () => delAgent(k) },
          ]
        : []),
    ],
    'ln' + k,
  );
