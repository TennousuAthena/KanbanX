import Intro from './Intro.svelte';
import {
  allBoards,
  app,
  bind,
  board,
  boardArchived,
  currentPanel,
  everyBoard,
  inBoard,
  LISTENERS,
  panelOf,
  projOf,
  storedBoards,
  unbind,
} from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { initialPanels } from '../../core/panels.ts';
import { project } from '../../core/log.ts';
import { makeBoard } from '../../core/make.ts';
import { cloneState } from '../../core/state.ts';
import { DAY, HOUR } from '../../core/time.ts';
import { introView } from '../../demo/background.ts';
import { collaborationKey, reportKey, runId, seedRuns } from '../../demo/runs.ts';
import { openScene, setSpeed } from '../../demo/scenes.ts';
import { seedExamples } from '../../demo/seed.ts';
import { undoUI } from '../actions/undo.ts';
import { CAM } from '../canvas/camera.ts';
import { renderChat, waitLate } from '../chat/chat.ts';
import { $ } from '../dom.ts';
import { openFile } from '../drawer/file.ts';
import { openLens } from '../lens/lens.ts';
import { bootLive, liveGo, LV, lvBye, lvSave } from '../live/live.ts';
import { mediaSweep } from '../notes/store.ts';
import { enterPanel, panelTarget } from '../panels/navigation.ts';
import { closePop } from '../popover/pop.ts';
import { isRan, runOf, samples } from '../samples.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { get, HOSTED, LS, openBank, pushOut, pushSoon, put, savedKeys, unsave } from '../store/store.ts';
import { HELD } from '../ui/quiet.ts';
import { clear, drop, show } from '../ui/show.svelte.ts';
import { markHere } from '../views/away.ts';
import { openBrief } from '../views/brief.ts';
import { applyCam, camFromU, paintCam } from '../wall/camera.ts';
import { renderCrumb } from '../wall/crumb.ts';
import { ensureMounted, layoutBoardLite, renderBoard, settle, unmountBoard } from '../wall/make.ts';
import { paintShelf } from '../wall/manage.ts';
import { paintSheets } from '../wall/paint.ts';
import { activate, setMode, switchTo } from '../wall/switch.ts';
import { stepTiles, U, wallCam, wallLayout } from '../wall/wall.ts';
import { bindUI } from './bind.ts';
import { frame, renderAll } from './loop.ts';
import { applyHashRoute, hasInitialRouteHash, initRoute, syncRoute } from './route.ts';
import { setTheme } from './theme.ts';

/* =========================================================
   第 10 部分：自动保存，以及启动
   ========================================================= */
/* 每个看板单独存一份，只存改过的；刷新页面，你的改动还在 */
const DEMO_NOW = 16; // 示例内容改过就加一：存档里的示例比它旧，开场会提示换新的

let DEMO_AT = 0;

export const KEY = 'agent-board/3';

const OLD_KEY = 'agent-board/2';

export const DIRTY = new Set<string>();

const boardData = (b) => ({ log: b.log, read: b.read, chat: b.chat });

export function saveBoard(b) {
  if (app.started && !app.live && !b.emptyPanel) put(KEY + ':' + b.id, boardData(b));
}

function boardIndex(boards = storedBoards()) {
  return {
    demo: DEMO_AT,
    mode: app.mode,
    projects: app.projects,
    active: board.emptyPanel ? '' : board.id,
    here: ui.hereAt,
    panels: app.panels,
    shelf: Object.values(app.shelf).map((x) => [x.b.id, x.p, x.i, x.t]),
    boards: boards.map((b) => ({
      id: b.id,
      name: b.name,
      icon: b.icon,
      agents: b.agents,
      story: b.story,
      cam: b.cam,
      open: b.open,
      shut: b.shut,
      seen: b.seen,
      mark: b.mark,
      ckq: b.ckq,
    })),
  };
}

export function saveIndex() {
  if (app.live) return lvSave();
  if (app.started) put(KEY, boardIndex());
}

function saveAll() {
  if (!app.started) return;
  if (app.live) {
    DIRTY.clear();
    lvSave();
    return;
  }
  saveIndex();
  for (const id of DIRTY) if (app.boards[id]) saveBoard(app.boards[id]);
  DIRTY.clear();
  if (ui.hurry) {
    ui.hurry = false;
    pushSoon(50);
  }
}

export function watchSaves() {
  LISTENERS.push((e) => {
    if (app.started && board) DIRTY.add(board.id);
    if (e.by === 'user') ui.hurry = true;
  }); // 你改的马上存，它们干活的动静攒一攒
  setInterval(() => {
    if (DIRTY.size && !ui.camAnim) saveAll();
  }, 1200);
  for (const [o, t] of [
    [window, 'pagehide'],
    [document, 'visibilitychange'],
  ] as [EventTarget, string][])
    o.addEventListener(t, () => {
      if (t === 'pagehide' || document.hidden) {
        if (board.id && !app.inBack && app.mode === 'board') {
          const m = board.mark;
          markHere();
          if (board.mark !== m && board.mark && m && m.note && !m.read) board.mark.note = m.note;
        }
        saveAll();
        if (app.live) lvBye();
        else pushOut();
      } else if (board.id) board.came = Date.now();
    });
}

const exampleId = (id: string) => /^(b[1-6]|x_.+)$/.test(id);

/* 上次的看板；没有的话，看看有没有第二版只有一个看板时存下的改动 */
function loadSaved() {
  if (app.live) return LV.first;
  const d = get(KEY);
  if (d && Array.isArray(d.projects) && Array.isArray(d.boards)) {
    // 有一块读坏了，别的照样留着
    const L = d.boards.map((b) => [b, get(KEY + ':' + b.id)]).filter(([, l]) => l && Array.isArray(l.log)),
      ok = new Set(L.map(([b]) => b.id));
    if (L.length || (!d.boards.length && d.panels?.list?.length))
      return {
        ...d,
        projects: d.projects.map((p) => ({ ...p, boards: p.boards.filter((id) => ok.has(id)) })),
        boards: L.map((x) => x[0]),
        logs: L.map((x) => x[1]),
      };
  }
  const o = get(OLD_KEY);
  return o && Array.isArray(o.log) && o.log.length ? { old: o } : null;
}

function build(d) {
  for (const id in app.boards) {
    const b = app.boards[id];
    unmountBoard(b);
    drop(b.dom.hd);
  }
  clear($('#mates'));
  app.boards = {};
  app.shelf = {};
  ui.prev = app.back = app.away = ui.brief = ui.round = null;
  HELD.length = 0;
  app.projects = [];
  unbind();
  DEMO_AT = d?.projects || d?.old ? d.demo || 0 : DEMO_NOW;

  if (d && d.projects) {
    app.projects = d.projects;
    d.boards.forEach((b, i) => makeBoard({ ...b, ...(d.logs[i] || {}) }));
  } else {
    if (d?.old)
      seedExamples(); // 单看板旧存档使用原有的工作线和角色
    else seedRuns();
    ((d && d.mine) || []).forEach((m) => {
      let p = app.projects.find((x) => x.id === m.p.id);
      if (!p) app.projects.push((p = { ...m.p, boards: [] }));
      makeBoard({ ...m.b, ...m.l });
      if (!d.shelf?.some(([id]) => id === m.b.id)) p.boards.push(m.b.id);
    });
    if (d && d.old) {
      const b = app.boards.b1;
      inBoard(b, () => {
        board.log = d.old.log;
        board.read = d.old.read || {};
        app.readVer++;
        board.state = board.view = cloneState(project(board.log.length - 1));
        board.needSync = true;
      });
    }
  }
  for (const [id, p, i, t] of (d && d.shelf) || []) {
    const b = app.boards[id];
    if (!b) continue;
    unmountBoard(b);
    b.dom.hd.remove();
    delete app.boards[id];
    app.shelf[id] = { b, p, i, t };
  } // 收起来的：读进来，但不摆上墙
  app.panels = initialPanels(d?.panels, app.projects, d?.wchat);
  // 本机尚未接入项目时，主面板仍可独立打开。占位看板不写入服务。
  if (app.live && !app.projects.length && !storedBoards().length) {
    app.projects.unshift({ id: 'ghost', name: '开始', color: '#6b6f78', boards: ['ghost'] });
    makeBoard({ id: 'ghost', name: '开始', agents: [{ id: 'x', name: '助手', c: '#0f9d8a' }] });
  }
  const first = panelTarget(app.panels.current, app.boards[d?.active]);
  bind(first);
  first.dom.el.classList.add('on');
  // 启动默认处于墙面视图：所有看板全部走纯 JS 布局，零 DOM 卡片挂载
  for (const b of everyBoard()) layoutBoardLite(b);
  ui.viewRect = null;
  wallLayout();
  for (const b of allBoards()) {
    b.P = {};
    b.F = {};
  }
  stepTiles(9e3);
  Object.assign(U, wallCam());
  camFromU();
  paintCam();
  app.wallDirty = true;
  app.wallAt = 0;
  ui.wallCanvasDirty = true;
  undoUI();
  renderPanel();
  renderCrumb();
  paintSheets();
  paintShelf();
}

/* 开场的各个入口共用这一段，恢复保存和交互。 */
export const start = () => {
  app.started = true;
  $('#intro').hidden = true;
  $('#app').inert = false;
  for (const L of [...app.panels.list.map((p) => p.chat), ...everyBoard().map((b) => b.chat)])
    for (const m of L)
      if (m.a && m.st !== 'done') {
        m.st = 'done';
        delete m._t;
        if (m.a.text === '') m.a.text = '*回答未完成，请重新提问。*';
      }
  for (const b of everyBoard())
    inBoard(b, () =>
      b.chat
        .filter((m) => m.a && m.a.wait && !m.a.got)
        .slice(-3)
        .forEach(waitLate),
    );
  for (const b of everyBoard()) DIRTY.add(b.id);
}; // 没动过的看板也要先存一份，不然刷新后是空的

const firstRun = () => {
  const report = app.boards[runId(reportKey)];
  return report && !boardArchived(report) ? report : everyBoard().find((b) => isRan(b) && !boardArchived(b));
};

function enterFirst() {
  start();
  if (!samples.runs[reportKey]) return enterPanel(panelOf(board), board, 'wall');
  openScene('r_' + reportKey, (b) => {
    const docs = runOf(b).docs;
    for (const c of Object.values(b.view.cards)) {
      if (c.kind !== 'result' || !c.files) continue;
      const i = c.files.findIndex((f) => docs[f]);
      if (i !== -1) {
        switchTo(b, { card: c.id, done: () => openFile(c.id, i, b) });
        return;
      }
    }
    switchTo(b, { fit: true });
  });
}

export function restart(saved?) {
  if (app.started) {
    const boards = storedBoards();
    saved = { ...boardIndex(boards), logs: boards.map(boardData) };
  }
  app.started = false;
  closePop();
  setMode('wall');
  const mine = saved?.projects && ownBoards(saved);
  const shelf = mine && saved.shelf?.filter(([id]) => mine.some((x) => x.b.id === id));
  build(mine ? { mine, shelf, panels: saved.panels, wchat: saved.wchat, active: runId(reportKey) } : null);
  enterFirst();
  // 先保存新看板，再删已移除的示例。自建看板及归档文件全程保留。
  for (const x of Object.values(app.shelf)) saveBoard(x.b);
  saveAll();
  for (const k of savedKeys()) {
    if (!k.startsWith(KEY + ':')) continue;
    const id = k.slice(KEY.length + 1);
    if (exampleId(id) && !app.boards[id]) unsave(k);
  }
  mediaSweep();
}

/* 存档里你自己建的看板：换示例时留着 */
function ownBoards(d) {
  return d.boards
    .map((b, i) => ({
      b,
      l: d.logs[i],
      p: d.projects.find((p) => p.boards.includes(b.id)) ||
        d.projects.find((p) => (d.shelf || []).some((x) => x[0] === b.id && x[1] === p.id)) || {
          id: 'pm',
          name: '自建看板',
          color: '#6b6f78',
          boards: [],
        },
    }))
    .filter((x) => !exampleId(x.b.id));
}

export function boot() {
  {
    const n = get('agent-board/notes');
    ui.notes = n !== false;
    $('#app').classList.toggle('notes', ui.notes);
    $('#btn-notes').classList.toggle('on', ui.notes);
    ui.lines = get('agent-board/lines') === true;
    ui.realModel = get('agent-board/real') === true;
    ui.quiet = get('agent-board/quiet') === true;
  }
  $('#app').classList.toggle('hosted', HOSTED);
  const root = document.documentElement,
    sys = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  setTheme(root.dataset.theme || sys());
  new MutationObserver(() => {
    const t = root.dataset.theme || sys();
    if (t !== ui.theme) setTheme(t);
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); // magpie 那边换了深浅色，跟着换
  app.mode = 'wall';
  $('#app').classList.add('wall');
  const old = loadSaved();
  build(old);
  bindUI();
  initRoute(start);
  requestAnimationFrame((t) => {
    ui.lastFrame = t;
    requestAnimationFrame(frame);
    setTimeout(() => {
      ui.ready = true;
    }, 400);
  });
  if (app.live) {
    liveGo(old);
    return;
  }
  setTimeout(() => mediaSweep(DAY), 20e3);
  handOver(old);
  if (hasInitialRouteHash()) applyHashRoute(true);
  const stale = !!old && (old.demo || 0) < DEMO_NOW,
    path = old?.mode === 'wall' ? ['全部看板'] : [projOf(board)?.name, board.name],
    panel = app.panels.list.length > 1 && currentPanel().name,
    resume = old ? [panel, ...path].filter(Boolean).join(' · ') || '上次查看' : '';
  $('#app').inert = !app.started;
  show($('.intro-card'), Intro, introView(resume, stale));
  $('#intro-go').onclick = () => {
    if (stale) restart(old);
    else enterFirst();
  };
  $('#intro-real')?.addEventListener('click', () => {
    start();
    openScene('r_' + collaborationKey);
  });
  $('#intro-wall')?.addEventListener('click', () => {
    start();
    const b = firstRun() || board;
    enterPanel(panelOf(b), b, 'wall');
  });
  $('#intro-resume')?.addEventListener('click', () => {
    const t = old.here || Math.max(0, ...allBoards().map((b) => Math.max(b.seen || 0, b.mark ? b.mark.t : 0))),
      gone = Date.now() - t;
    ui.hereAt = Date.now();
    start();
    const away = t && gone > 3 * HOUR;
    if (away || old.mode === 'wall' || board.emptyPanel) {
      app.wallDirty = true;
      app.wallAt = 0;
      paintShelf();
      syncRoute(true);
      if (away && !board.emptyPanel) openBrief(gone);
    } else switchTo(board);
  }); // 隔了半天才来：先说从哪开始
  try {
    if (window.claude && claude.use)
      claude.use('sample').then(
        (s) => {
          ui.model = s || null;
          renderChat();
        },
        () => {},
      );
  } catch (e) {
    /* 不在 magpie 里打开，就只有模拟的 */
  }
}

/* 页面发布了新版本，看着的人会被自动换过去。交接一下停在哪，新的一开就接着看，不从开场面板重来 */
function handOver(old) {
  const H = !app.live && window.claude && claude.hot;
  if (!H || !H.snapshot || !H.ready) return;
  const el = $('#intro');
  el.style.visibility = 'hidden';
  setTimeout(() => {
    el.style.visibility = '';
  }, 350);
  H.snapshot(async () => {
    if (!app.started || !board.id) return {};
    saveAll();
    await Promise.race([pushOut(), new Promise((r) => setTimeout(r, 600))]);
    return {
      on: 1,
      b: board.id,
      wall: app.mode === 'wall',
      cam: { x: CAM.x, y: CAM.y, z: CAM.z },
      lens: ui.lens ? { k: ui.lens.k, tab: ui.lens.tab } : null,
      sp: app.speed,
    };
  });
  H.ready((d) => {
    if (!d || !d.on || !old || app.started || !app.boards[d.b] || boardArchived(app.boards[d.b])) return;
    ui.hereAt = Date.now();
    start();
    setSpeed(d.sp ?? 1);
    if (d.wall) {
      app.wallDirty = true;
      app.wallAt = 0;
      paintShelf();
      return;
    }
    const b = app.boards[d.b];
    if (board !== b) activate(b);
    setMode('board');
    ensureMounted(b);
    Object.assign(CAM, d.cam);
    ui.camAnim = null;
    applyCam();
    renderAll();
    settle();
    if (d.lens) openLens(d.lens.k, { tab: d.lens.tab });
  });
}

export function launch() {
  if (app.live) bootLive();
  else if (LS) boot();
  else openBank().then(boot);
}
