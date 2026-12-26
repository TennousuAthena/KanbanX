import Inline from '../ui/Inline.svelte';
import { allBoards, app, bind, board, inBoard, LISTENERS, unbind } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { project } from '../../core/log.ts';
import { makeBoard } from '../../core/make.ts';
import { cloneState } from '../../core/state.ts';
import { DAY, HOUR } from '../../core/time.ts';
import { openScene, SCENES, setSpeed } from '../../demo/scenes.ts';
import { seedAll } from '../../demo/seed.ts';
import { undoUI, WREDO, WUNDO } from '../actions/undo.ts';
import { CAM, camForBox, fitCam } from '../canvas/camera.ts';
import { renderChat, waitLate } from '../chat/chat.ts';
import { $ } from '../dom.ts';
import { openLens } from '../lens/lens.ts';
import { bootLive, liveGo, LV, lvBye, lvSave } from '../live/live.ts';
import { mediaSweep } from '../notes/store.ts';
import { closePop } from '../popover/pop.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { get, HOSTED, LS, openBank, pushOut, pushSoon, put, savedKeys, unsave } from '../store/store.ts';
import { HELD } from '../ui/quiet.ts';
import { clear, drop, show } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { markHere } from '../views/away.ts';
import { openBrief } from '../views/brief.ts';
import { applyCam, camFromU, paintCam } from '../wall/camera.ts';
import { renderCrumb } from '../wall/crumb.ts';
import { renderBoard, settle } from '../wall/make.ts';
import { paintShelf } from '../wall/manage.ts';
import { paintSheets } from '../wall/paint.ts';
import { activate, setMode, switchTo } from '../wall/switch.ts';
import { stepTiles, U, wallCam, wallLayout } from '../wall/wall.ts';
import { bindUI } from './bind.ts';
import { frame, renderAll } from './loop.ts';
import { setTheme } from './theme.ts';

/* =========================================================
   第 10 部分：自动保存，以及启动
   ========================================================= */
/* 每个看板单独存一份，只存改过的；刷新页面，你的改动还在 */
const DEMO_NOW = 15; // 示例内容改过就加一：存档里的示例比它旧，开场会提示换新的

let DEMO_AT = 0;

export const KEY = 'agent-board/3';

const OLD_KEY = 'agent-board/2';

export const DIRTY = new Set<string>();

export function saveBoard(b) {
  if (app.started && !app.live)
    put(
      KEY + ':' + b.id,
      b === board ? { log: board.log, read: board.read, chat: b.chat } : { log: b.log, read: b.read, chat: b.chat },
    );
}

export function saveIndex() {
  if (app.live) return lvSave();
  if (app.started)
    put(KEY, {
      demo: DEMO_AT,
      projects: app.projects,
      active: board.id,
      here: ui.hereAt,
      wchat: ui.wallChat,
      shelf: Object.values(app.shelf).map((x) => [x.b.id, x.p, x.i, x.t]),
      boards: [...allBoards(), ...Object.values(app.shelf).map((x) => x.b)].map((b) => ({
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
    });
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

function clearSaved() {
  savedKeys()
    .filter((k) => k.startsWith(KEY))
    .forEach(unsave);
}

/* 上次的看板；没有的话，看看有没有第二版只有一个看板时存下的改动 */
function loadSaved() {
  if (app.live) return LV.first;
  const d = get(KEY);
  if (d && Array.isArray(d.projects) && d.boards && d.boards.length) {
    // 有一块读坏了，别的照样留着
    const L = d.boards.map((b) => [b, get(KEY + ':' + b.id)]).filter(([, l]) => l && Array.isArray(l.log)),
      ok = new Set(L.map(([b]) => b.id));
    if (L.length)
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
    drop(b.dom.el);
    drop(b.dom.sheet);
  }
  clear($('#mates'));
  app.boards = {};
  app.shelf = {};
  ui.prev = app.back = app.away = ui.brief = ui.round = null;
  HELD.length = 0;
  app.projects = [];
  unbind();
  WUNDO.length = WREDO.length = 0;
  DEMO_AT = d && d.projects ? d.demo || 0 : DEMO_NOW;
  ui.wallChat = (d && d.wchat) || [];
  if (d && d.projects) {
    app.projects = d.projects;
    d.boards.forEach((b, i) => makeBoard({ ...b, ...(d.logs[i] || {}) }));
  } else {
    seedAll();
    ((d && d.mine) || []).forEach((m) => {
      let p = app.projects.find((x) => x.id === m.p.id);
      if (!p) app.projects.push((p = { ...m.p, boards: [] }));
      makeBoard({ ...m.b, ...m.l });
      p.boards.push(m.b.id);
    });
    if (d && d.old) {
      const b = app.boards.b1;
      inBoard(b, () => {
        board.log = d.old.log;
        board.read = d.old.read || {};
        board.state = board.view = cloneState(project(board.log.length - 1));
        board.needSync = true;
      });
    }
  }
  for (const [id, p, i, t] of (d && d.shelf) || []) {
    const b = app.boards[id];
    if (!b) continue;
    b.dom.el.remove();
    b.dom.sheet.remove();
    delete app.boards[id];
    app.shelf[id] = { b, p, i, t };
  } // 收起来的：读进来，但不摆上墙
  const first = app.boards[d && d.active] || allBoards()[0];
  bind(first);
  for (const el of [board.dom.el, board.dom.sheet]) el.classList.add('on');
  // 懒渲染：启动时只同步渲染并测量当前看板，其余看板在墙面/切换时按需绘制
  inBoard(first, () => {
    renderBoard();
    settle();
  });
  for (const b of allBoards())
    if (b !== first) {
      b.needSync = true;
      b.shown = false;
      b.dom.el.style.display = 'none';
    }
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
  undoUI();
  renderPanel();
  renderCrumb();
  paintSheets();
}

/* 从墙上推近到第一个看板正在做的地方：问题马上会冒出来 */
export const start = () => {
  app.started = true;
  $('#intro').hidden = true;
  for (const L of [ui.wallChat, ...allBoards().map((b) => b.chat)])
    for (const m of L)
      if (m.a && m.st !== 'done') {
        m.st = 'done';
        delete m._t;
        if (m.a.text === '') m.a.text = '*回答未完成，请重新提问。*';
      }
  for (const b of allBoards())
    inBoard(b, () =>
      b.chat
        .filter((m) => m.a && m.a.wait && !m.a.got)
        .slice(-3)
        .forEach(waitLate),
    );
  for (const b of allBoards()) DIRTY.add(b.id);
}; // 没动过的看板也要先存一份，不然刷新后是空的

function enterFirst() {
  start();
  const b = app.boards.b1;
  if (!b) {
    switchTo(board);
    return;
  }
  switchTo(b, {
    dur: 1700,
    cam: () => {
      const x = board.pos.da2,
        y = board.pos.da5;
      return x && y
        ? camForBox(
            { x: x.x - 10, y: board.laneBox.data.y, w: y.x + y.w + 330 - x.x, h: board.laneBox.data.h + 40 },
            1,
            24,
          )
        : fitCam();
    },
  });
}

export function restart(mine?) {
  app.started = false;
  clearSaved();
  closePop();
  setMode('wall');
  build(Array.isArray(mine) ? { mine } : null);
  enterFirst();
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
    .filter((x) => !/^(b[1-6]|x_.+)$/.test(x.b.id));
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
  $('#intro-resume').hidden = !old;
  const stale = !!old && !!old.projects && (old.demo || 0) < DEMO_NOW; // 存的是旧示例
  if (old) {
    show($('#intro-go'), Inline, [ic('again'), stale ? '载入新示例' : '重新开始']);
    $('#intro-go').classList.toggle('on', stale);
    $('#intro-resume').classList.toggle('on', !stale);
    $('#intro-new').hidden = !stale;
    $('#intro').classList.toggle('stale', stale);
  }
  $('#intro-go').onclick = () => {
    if (stale) restart(ownBoards(old));
    else if (old) restart();
    else enterFirst();
  };
  $('#intro-back').onclick = () => {
    start();
    openScene('back');
  };
  {
    const k = Object.keys(SCENES).find((k) => SCENES[k].real);
    $('#intro-real').hidden = !k;
    $('#intro-real').onclick = () => {
      start();
      openScene(k);
    };
  }
  $('#intro-resume').onclick = () => {
    const t = old.here || Math.max(0, ...allBoards().map((b) => Math.max(b.seen || 0, b.mark ? b.mark.t : 0))),
      gone = Date.now() - t;
    ui.hereAt = Date.now();
    start();
    if (t && gone > 3 * HOUR) {
      app.wallDirty = true;
      app.wallAt = 0;
      paintShelf();
      openBrief(gone);
    } else switchTo(board);
  }; // 隔了半天才来：先说从哪开始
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
    if (!d || !d.on || !old || app.started || !app.boards[d.b]) return;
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
