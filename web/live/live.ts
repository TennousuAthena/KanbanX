import Online from './Online.svelte';
import Upload from './Upload.svelte';
import Inline from '../ui/Inline.svelte';
import {
  allBoards,
  app,
  board,
  boardArchived,
  everyBoard,
  inBoard,
  LISTENERS,
  nameOf,
  panelOf,
  storedBoards,
} from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { emit, project, setRead } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { makeBoard } from '../../core/make.ts';
import { MAIN_PANEL } from '../../core/panels.ts';
import { cloneState, emptyState } from '../../core/state.ts';
import { agoZh, HOUR } from '../../core/time.ts';
import { shortT, uid } from '../../core/util.ts';
import { saveSoon } from '../canvas/folds.ts';
import { CH, chatOpen, chatPing, keepChat, renderChat } from '../chat/chat.ts';
import { $ } from '../dom.ts';
import { inDoc, renderFile } from '../drawer/file.ts';
import { boot, start } from '../main/boot.ts';
import { applyHashRoute, initRoute, syncRoute } from '../main/route.ts';
import { enterPanel } from '../panels/navigation.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { drop, show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar, type AvatarView, ic } from '../ui/views.ts';
import { openBrief } from '../views/brief.ts';
import { closeHelp } from '../views/help.ts';
import { renderBoard, settle, unmountBoard } from '../wall/make.ts';
import { dismissPlaceholder, paintShelf, setAgents } from '../wall/manage.ts';
import { redrawNames } from '../wall/rename.ts';
import { switchTo } from '../wall/switch.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { wallLayout } from '../wall/wall.ts';

/* =========================================================
   接真的 agent。
   页面由本机的看板服务打开时走这条路：内容不再是模拟的，agent 一动这边就跟着变，你做的事它们也收得到。
   你做的事先在页面上生效，再送过去；次序由服务那边排，两边对不上时听它的
   ========================================================= */
export const LV: Record<string, any> | null = app.live
  ? {
      id: uid('w'),
      q: [],
      busy: false,
      hear: false,
      on: {},
      idx: '',
      known: [],
      fix: new Set(),
      down: 0,
      saved: '',
      t: 0,
      told: 0,
    }
  : null;

const lvReq = (p, method = 'GET', v?) =>
  fetch(p, {
    method,
    headers: { 'X-Board-Key': app.live.k, ...(v ? { 'Content-Type': 'application/json' } : {}) },
    body: v ? JSON.stringify(v) : undefined,
  }).then(async (r) => {
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r.json();
  });

const boardAny = (id) => app.boards[id] || (app.shelf[id] ? app.shelf[id].b : null);

export const isGhost = (b) => !!b && b.id === 'ghost';

export const lvOn = (a, b = board) => ((LV.on[b.id] || {})[a] || {}).on === true;

const sizeOf = (b) => b.log.length;

export function watchLive() {
  /* ---------- 你做的事：送过去 ---------- */
  if (app.live)
    LISTENERS.push((e) => {
      if (LV.hear || !app.started || board.emptyPanel || isGhost(board)) return;
      if (e.by !== 'user' && e.by !== 'board') return;
      LV.q.push({ b: board.id, e, at: e.i });
      setTimeout(lvPush, 0);
      if (e.by === 'user') lvAbsent(e);
    });
}

async function lvPush() {
  if (LV.busy || !LV.q.length) return;
  LV.busy = true;
  try {
    while (LV.q.length) {
      const b = LV.q[0].b,
        k = LV.q.findIndex((x) => x.b !== b),
        part = LV.q.slice(0, k < 0 ? LV.q.length : k),
        r = await lvReq('/api/emit', 'POST', { b, at: part[0].at, id: LV.id, events: part.map((x) => x.e) });
      LV.q.splice(0, part.length);
      if (!r.ok || LV.fix.has(b)) await lvSync(b);
    }
    lvLink(true);
  } catch (e) {
    lvLink(false);
    setTimeout(lvPush, 1500);
  } finally {
    LV.busy = false;
  }
}

/* 次序对不上：把服务那边的整份拿来，再把还没送出去的接在后面 */
async function lvSync(id) {
  const b = boardAny(id);
  if (!b) return;
  const { log } = await lvReq('/api/log?b=' + id);
  LV.fix.delete(id);
  LV.hear = true;
  try {
    inBoard(b, () => {
      board.log = log;
      board.state = board.log.length ? cloneState(project(board.log.length - 1)) : emptyState();
      if (board.histAt === null || board.histAt >= board.log.length) {
        board.histAt = null;
        board.view = board.state;
      }
      board.agentCache = { n: -1, m: {} };
      b.gr = null;
      board.needSync = true;
      for (const x of LV.q)
        if (x.b === id) {
          delete x.e.i;
          emit(x.e);
          x.at = x.e.i;
        }
    });
  } finally {
    LV.hear = false;
  }
  app.wallDirty = true;
}

/* 你让一个不在线的 agent 做事：说清楚它什么时候才会看到 */
function lvAbsent(e) {
  const c =
      board.state.cards[e.id || (e.card && e.card.id) || e.card] ||
      (e.type === 'comment' && board.state.threads[e.tid] && board.state.cards[board.state.threads[e.tid].card]),
    t = e.type === 'comment' ? board.state.threads[e.tid]?.to : null,
    a = t && board.agentIds.includes(t) ? t : c ? (c.kind === 'decision' ? c.by : agentOf(c)) : null;
  if (!a || !board.agentIds.includes(a) || lvOn(a) || Date.now() - LV.told < 30e3) return;
  if (!(
    e.type === 'comment' ||
    (e.type === 'place' && e.card.kind === 'plan') ||
    (e.type === 'update' && ['answer', 'gave', 'redo', 'retry', 'nudge', 'came', 'unpark', 'resume'].includes(e.op))
  ))
    return;
  LV.told = Date.now();
  const b = board,
    n = nameOf(a);
  setTimeout(() => {
    if (b === board) say(`${n}当前离线，上线后将查看`);
  }, 2400);
}

/* ---------- 那边发生的事：接过来 ---------- */
function lvHear(m) {
  if (m.t === 'ev') {
    const b = boardAny(m.b);
    if (!b) return;
    const n = sizeOf(b);
    if (m.i === n && !LV.q.some((x) => x.b === m.b)) {
      LV.hear = true;
      try {
        inBoard(b, () => emit(m.e));
      } finally {
        LV.hear = false;
      }
      app.wallDirty = true;
    } else if (LV.q.some((x) => x.b === m.b) || LV.busy) LV.fix.add(m.b);
    else if (m.i >= n) lvSync(m.b).catch(() => {});
    return;
  }
  if (m.t === 'index') {
    lvIndex(m.index).catch(() => {});
    return;
  }
  if (m.t === 'on') lvOnline(m.on);
}

/* 谁在线：没变就不重画 */
function lvOnline(on) {
  const k = (x) => JSON.stringify(x, (n, v) => (n === 'at' ? undefined : v)),
    was = k(LV.on);
  LV.on = on;
  if (k(on) === was) return;
  board.needSync = true;
  app.wallDirty = true;
  lvBadge();
}

/* 取完整份看板，到真正连上之间，这一小段里发生的事补上 */
function lvLate(m) {
  if (m.on) lvOnline(m.on);
  for (const id in m.n || {}) {
    const b = boardAny(id);
    if (b && sizeOf(b) < m.n[id] && !LV.busy && !LV.q.some((x) => x.b === id)) lvSync(id).catch(() => {});
  }
}

let lvES = null;

let lvN = 0;

function lvListen() {
  const es = (lvES = new EventSource(`/api/stream?id=${LV.id}&k=${encodeURIComponent(app.live.k)}`));
  es.onmessage = (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch (e) {
      return;
    }
    if (m.t === 'hi') {
      if (lvN++) lvAgain(m);
      else lvLate(m);
      lvLink(true);
      return;
    }
    lvHear(m);
  };
  es.onerror = () => lvLink(false);
}

/* 断开过又连上：把漏掉的补齐；服务换了新版，页面也跟着换 */
async function lvAgain(m) {
  if (LV.ver && m.ver !== LV.ver && !board.edit && !CH.q && !LVUP.size) {
    location.reload();
    return;
  }
  try {
    const d = await lvReq('/api/state');
    LV.on = d.on;
    await lvIndex(d.index);
    for (const id in d.logs) {
      const b = boardAny(id);
      if (b && sizeOf(b) !== d.logs[id].length) await lvSync(id);
    }
  } catch (e) {
    /* 过一会儿还会再连 */
  }
}

function lvLink(ok) {
  if (ok === !LV.down) return;
  LV.down = ok ? 0 : Date.now();
  if (ok) {
    lvBadge();
    for (const j of [...LVUP.values()]) if (j.go) j.go();
  } else
    setTimeout(() => {
      if (LV.down) lvBadge();
    }, 2500);
}

/* ---------- 名单：哪些项目、哪些看板、谁在里面 ---------- */
const lvShape = () => ({
  projects: app.projects
    .filter((p) => p.id !== 'ghost')
    .map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      icon: p.icon || null,
      boards: p.boards.filter((id) => id !== 'ghost'),
    })),
  boards: storedBoards()
    .filter((b) => !isGhost(b))
    .map((b) => ({
      id: b.id,
      name: b.name,
      icon: b.icon || null,
      agents: b.agents.map((a) => ({ id: a.id, name: a.name, c: a.c, job: a.job || '', shape: a.shape })),
    })),
  shelf: Object.values(app.shelf).map((x) => [x.b.id, x.p, x.i, x.t]),
});

const lvKnow = () => {
  const x = lvShape();
  LV.idx = JSON.stringify(x);
  LV.known = [
    ...x.projects.map((p) => p.id),
    ...x.boards.flatMap((b) => [b.id, ...b.agents.map((a) => b.id + '/' + a.id)]),
  ];
};

async function lvIndex(ix) {
  const looks = (a) => JSON.stringify(a.map((x) => [x.id, x.name, x.c, x.job || '', x.shape]));
  LV.on = LV.on || {};
  let fresh = null;
  for (const m of ix.boards) {
    const b = boardAny(m.id);
    if (!b) {
      const { log } = await lvReq('/api/log?b=' + m.id);
      if (!boardAny(m.id)) {
        const nb = makeBoard({ ...m, story: 'free', log });
        inBoard(nb, () => {
          renderBoard();
          settle();
        });
        fresh = nb;
      }
      continue;
    }
    if (looks(b.agents) !== looks(m.agents)) {
      LV.hear = true;
      try {
        setAgents(b, m.agents);
      } finally {
        LV.hear = false;
      }
    }
    if (b.name !== m.name || (b.icon || null) !== (m.icon || null)) {
      b.name = m.name;
      b.icon = m.icon;
      redrawNames();
    }
  }
  // 先留住原实例。项目中的编号可能刚移到归档，或刚从归档恢复。
  const known = new Map(
    [...Object.values(app.boards), ...Object.values(app.shelf).map((x) => x.b)].map((b) => [b.id, b]),
  );
  const keep = new Set(ix.boards.map((b) => b.id));
  const away = new Map<string, any[]>(ix.shelf.map((r) => [r[0], r]));
  const was = JSON.stringify(app.projects);
  LV.hear = true;
  try {
    for (const [id, b] of known) {
      if (isGhost(b)) continue;
      const r = away.get(id);
      if (r || !keep.has(id)) {
        unmountBoard(b);
        b.dom.hd.remove();
        delete app.boards[id];
        if (r && keep.has(id)) app.shelf[id] = { b, p: r[1], i: r[2], t: r[3] };
        else delete app.shelf[id];
      } else if (app.shelf[id]) {
        delete app.shelf[id];
        app.boards[id] = b;
        b.dom.hd.hidden = b.hdDirty = true;
        $('#sheets').append(b.dom.hd);
      }
    }
    const old = new Map(app.projects.map((p) => [p.id, p]));
    app.projects = ix.projects.map((p) =>
      Object.assign(old.get(p.id) || {}, {
        id: p.id,
        name: p.name,
        color: p.color,
        icon: p.icon,
        boards: p.boards.filter((id) => app.boards[id]),
      }),
    );
    if (old.has('ghost')) app.projects.unshift(old.get('ghost'));
    if (was !== JSON.stringify(app.projects)) wallLayout();
    const ghost = app.boards.ghost;
    if (ghost && allBoards(MAIN_PANEL).some((b) => b !== ghost)) {
      if (board === ghost && fresh && !boardArchived(fresh) && panelOf(fresh) === MAIN_PANEL) {
        switchTo(fresh, { fit: true });
        setTimeout(dismissPlaceholder, 900);
      } else dismissPlaceholder();
    } else if (fresh && !boardArchived(fresh) && panelOf(fresh) === app.panels.current) {
      say('新看板「' + fresh.name + '」已创建');
    }
    const visible = allBoards();
    if (board.emptyPanel ? visible.length : !visible.includes(board)) enterPanel(app.panels.current, undefined, 'wall');
    paintShelf();
    app.wallDirty = ui.wallCanvasDirty = true;
    app.wallAt = 0;
    lvKnow();
  } finally {
    LV.hear = false;
  }
  lvBadge();
}

/* 名单你动过就送过去；停在哪、镜头、聊天这些是你自己的，单独存，agent 看不到 */
export function lvSave() {
  if (!app.started || LV.hear) return;
  const x = lvShape(),
    t = JSON.stringify(x);
  if (t !== LV.idx && !LV.down) {
    const known = LV.known;
    lvReq('/api/index', 'PUT', { ...x, known, id: LV.id }).catch(() => {
      LV.idx = '';
    });
    lvKnow();
  }
  clearTimeout(LV.t);
  LV.t = setTimeout(() => {
    const me = {
        active: board.emptyPanel ? '' : board.id,
        here: ui.hereAt,
        panels: app.panels,
        boards: Object.fromEntries(
          storedBoards()
            .filter((b) => !isGhost(b))
            .map((b) => [
              b.id,
              {
                cam: b.cam,
                open: b.open,
                shut: b.shut,
                seen: b.seen,
                mark: b.mark,
                ckq: b.ckq,
                chat: b.chat,
                read: b.read,
              },
            ]),
        ),
      },
      s = JSON.stringify(me);
    if (s === LV.saved) return;
    lvReq('/api/me', 'PUT', me).then(
      () => {
        LV.saved = s;
      },
      () => {},
    );
  }, 700);
}

/* 关页面、切走的时候，来不及等的也要送到 */
export function lvBye() {
  const me = {
    active: board.emptyPanel ? '' : board.id,
    here: ui.hereAt,
    panels: app.panels,
    boards: Object.fromEntries(
      storedBoards()
        .filter((b) => !isGhost(b))
        .map((b) => [
          b.id,
          {
            cam: b.cam,
            open: b.open,
            shut: b.shut,
            seen: b.seen,
            mark: b.mark,
            ckq: b.ckq,
            chat: b.chat,
            read: b.read,
          },
        ]),
    ),
  };
  try {
    fetch('/api/me', {
      method: 'PUT',
      keepalive: true,
      headers: { 'X-Board-Key': app.live.k, 'Content-Type': 'application/json' },
      body: JSON.stringify(me),
    }).catch(() => {});
  } catch (e) {
    /* 太大就算了，刚才存过 */
  }
}

/* ---------- 左上角：谁在线，怎么接 ---------- */
function lvBadge() {
  const b = $('#btn-scene');
  if (!b || !app.live) return;
  const n = everyBoard().reduce((s, x) => s + x.agents.filter((a) => lvOn(a.id, x)).length, 0);
  b.className = 'tag-sim hk-tag' + (LV.down ? ' off' : n ? ' on' : '');
  show(b, Inline, [ic(LV.down ? 'unlink' : 'agent'), LV.down ? '连接中断' : n ? `${n} 个在线` : '无 agent 在线']);
  b.dataset.tip = LV.down ? '看板服务已断开' : '在线状态';
  b.dataset.why = LV.down ? '正在重新连接。期间的操作已保存，连接后自动同步' : '查看在线的 agent 及接入方式';
  b.removeAttribute('title');
}

export type Hookup = { t: string; cmd: string; short: string };
export const hookups = (): Hookup[] =>
  [
    ['magpie', 'magpie'],
    ['Claude Code', 'claude'],
    ['Codex', 'codex'],
    ['OpenCode', 'opencode'],
    ['Cursor', 'cursor'],
  ].map(([t, k]) => ({ t, cmd: `${app.live.run} install ${k}`, short: `node …/board.mjs install ${k}` }));

export type OnlineView = {
  list: { b: string; on: boolean; who: AvatarView; t: string; d: string; st: string }[];
  hooks: Hookup[];
  home: string;
};
export function openLive() {
  if (ui.help) {
    closeHelp();
    return;
  }
  closePop();
  closeSwitch();
  ui.help = 'live';
  const on = everyBoard()
    .flatMap((b) => b.agents.map((a) => ({ b, a, x: (LV.on[b.id] || {})[a.id] || {} })))
    .sort((p, q) => +!!q.x.on - +!!p.x.on || (q.x.at || 0) - (p.x.at || 0));
  show($('#help'), Online, {
    list: on
      .filter((o) => !isGhost(o.b))
      .slice(0, 12)
      .map(({ b, a, x }) => ({
        b: b.id,
        on: !!x.on,
        who: inBoard(b, () => avatar(a.id, false, '', x.on ? '' : 'sleepy')),
        t: a.name,
        d: b.name + (x.by ? ' · ' + x.by : ''),
        st: x.on ? '在线' : x.at ? agoZh(x.at) + '离线' : '离线',
      })),
    hooks: hookups(),
    home: app.live.home || '',
  });
  $('#help').hidden = false;
}

/* ---------- 打开页面 ---------- */
export async function bootLive() {
  document.documentElement.classList.add('is-live');
  let d;
  for (;;) {
    try {
      d = await lvReq('/api/state');
      break;
    } catch (e) {
      $('#intro h1').textContent = '看板服务未启动';
      $('#intro .lead').textContent = '正在等待连接，也可在终端运行：' + app.live.run + ' open';
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  LV.ver = d.ver;
  LV.on = d.on || {};
  const me = d.me || {},
    mine = me.boards || {},
    ix = d.index;
  LV.first = {
    projects: ix.projects.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      icon: p.icon || null,
      boards: p.boards.slice(),
    })),
    boards: ix.boards.map((b) => ({ ...b, story: 'free', ...(mine[b.id] || {}) })),
    logs: ix.boards.map((b) => ({
      log: d.logs[b.id] || [],
      chat: (mine[b.id] || {}).chat || [],
      read: (mine[b.id] || {}).read || {},
    })),
    shelf: ix.shelf,
    active: me.active,
    panels: me.panels,
    wchat: me.wchat || [],
    here: me.here || 0,
  };
  boot();
}

export function liveGo(old) {
  $('#intro').hidden = true;
  const t = old.here || 0,
    gone = t ? Date.now() - t : 0;
  ui.hereAt = Date.now();
  start();
  lvKnow();
  lvListen();
  lvBadge();
  initRoute(start);
  if (!applyHashRoute(true)) {
    if (board.emptyPanel) syncRoute(true);
    else if (allBoards().length < 2) switchTo(board, { fit: true });
    else if (gone > 3 * HOUR) {
      app.wallDirty = true;
      app.wallAt = 0;
      paintShelf();
      syncRoute(true);
      openBrief(gone);
    } else {
      app.wallDirty = true;
      app.wallAt = 0;
      paintShelf();
      syncRoute(true);
    }
  }
}

/* agent 交上来的文件：真的去读 */
const FILES = {};

export function liveDoc(b, c, i) {
  const k = `${b.id}/${c.id}/${i}/${c.rev || 1}/${c.upd}`;
  if (FILES[k]) return FILES[k];
  const q = `/api/file?b=${b.id}&c=${c.id}&i=${i}`,
    f = c.files[i],
    ext = f.split('.').pop().toLowerCase(),
    o: Record<string, any> = (FILES[k] = { wait: true }),
    done = () => {
      board.needSync = true;
      renderFile();
    };
  if (/^(png|jpe?g|gif|webp|svg)$/.test(ext)) {
    fetch(q, { headers: { 'X-Board-Key': app.live.k } })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json()).error);
        const bl = await r.blob();
        o.img = URL.createObjectURL(bl);
      })
      .catch((e) => {
        o.err = e.message;
      })
      .finally(() => {
        o.wait = false;
        done();
      });
    return o;
  }
  fetch(q, { headers: { 'X-Board-Key': app.live.k } })
    .then(async (r) => {
      if (!r.ok) {
        const j = await r.json();
        o.err = j.error;
        o.path = j.path;
      } else o.text = await r.text();
    })
    .catch((e) => {
      o.err = String(e.message || e);
    })
    .finally(() => {
      o.wait = false;
      done();
    });
  return o;
}

/* ---------- 便签里的图片和文件：交给服务存着，看板里只留个名字（srv:…），换文件夹、重启都不会断 ---------- */
const LVUP = new Map();

const lvBare = (ref) => String(ref || '').replace(/^srv:/, ''); // 正在传的几个

export const lvMediaURL = (ref, b = board) =>
  '/api/media?' + new URLSearchParams({ b: b.id, f: lvBare(ref), k: app.live.k });

const lvSend = (blob, q, on) =>
  new Promise((ok, no) => {
    // fetch 看不到传了多少，所以用 XHR
    const x = new XMLHttpRequest();
    x.open('POST', '/api/media?' + new URLSearchParams(q));
    x.setRequestHeader('X-Board-Key', app.live.k);
    x.upload.onprogress = (e) => on(e.total ? e.loaded / e.total : 0);
    x.onload = () => {
      let j: Record<string, any> = {};
      try {
        j = JSON.parse(x.responseText);
      } catch (e) {
        /* 不是看板服务回的 */
      }
      if (x.status === 200 && j.f) ok(j);
      else no(Object.assign(new Error(j.error || '保存失败'), { hard: x.status >= 400 && x.status < 500 }));
    };
    x.onerror = () => no(new Error('连接中断'));
    x.send(blob);
  });

/* 大图另存一份小的：白板上显示它，agent 看的也是它，原图点开才取。动图不缩，缩了就不动了 */
async function lvShrink(blob, side = 1568) {
  const vec = /svg/.test(blob.type),
    odd = /avif|bmp|svg/.test(blob.type);
  if (!vec && !/^image\/(?:png|jpe?g|webp|avif|bmp)$/.test(blob.type)) return null;
  let im,
    u = '';
  try {
    if (vec) {
      im = new Image();
      im.src = u = URL.createObjectURL(blob);
      await im.decode();
    } else im = await createImageBitmap(blob);
    const w = im.naturalWidth || im.width,
      h = im.naturalHeight || im.height,
      k = vec ? 1024 / Math.max(w, h) : Math.min(1, side / Math.max(w, h));
    if (k === 1 && blob.size < 5e5 && !odd) return null;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) =>
      c.toBlob(r, /jpe?g/.test(blob.type) ? 'image/jpeg' : 'image/webp', 0.86),
    );
    return out && (k < 1 || odd || out.size < blob.size) ? out : null;
  } catch (e) {
    return null;
  } finally {
    if (u) URL.revokeObjectURL(u);
    else if (im && im.close) im.close();
  }
}

/* 存一个：返回 { src, pre }。断了不算失败：说清哪个没传完，连上就接着传，也可以点重试；点了取消才算没传成 */
export async function lvPutMedia(blob, info: Record<string, any> = {}) {
  if (blob.size > 200e6) throw new Error('文件超过 200 MB，无法添加');
  const b = (info.b && info.b.id) || info.b || board.id,
    name = info.name || blob.name || '',
    j = { name, p: 0, n: 0, why: '', go: null, stop: null },
    k = uid('up'),
    at = (p) => {
      j.p = p;
      if (info.on) info.on(p);
      lvUpShow();
    };
  const put1 = async (x, nm1, on) => {
    for (;;) {
      try {
        return await lvSend(x, { b, name: nm1, type: x.type || '' }, on);
      } catch (e) {
        if (e.hard) throw e;
        await new Promise((ok, no) => {
          j.why = e.message;
          const t = setTimeout(() => j.go && j.go(), Math.min(20e3, 1500 * 2 ** j.n++)),
            end = (f) => () => {
              clearTimeout(t);
              j.go = j.stop = null;
              j.why = '';
              f();
              lvUpShow();
            };
          j.go = end(ok);
          j.stop = end(() => no(Object.assign(new Error('已取消上传'), { stop: true })));
          lvUpShow();
        });
      }
    }
  };
  if (!LVUP.size) LV.upAt = performance.now();
  LVUP.set(k, j);
  setTimeout(lvUpShow, 350);
  try {
    const r: any = await put1(blob, name, (p) => at(p * 0.9)),
      small = info.pre === undefined ? await lvShrink(blob) : info.pre,
      q: any =
        small && small !== blob
          ? await put1(
              small,
              small.type === 'image/jpeg' ? '预览.jpg' : small.type === 'image/png' ? '预览.png' : '预览.webp',
              (p) => at(0.9 + p * 0.1),
            )
          : null;
    at(1);
    return { src: 'srv:' + r.f, pre: q ? 'srv:' + q.f : r.pre ? 'srv:' + r.pre : null };
  } finally {
    LVUP.delete(k);
    lvUpShow();
  }
}

/* 底下一条：正在传哪个、传到多少。本机上一眨眼就传完的，不闪出来 */
function lvUpShow() {
  const L = [...LVUP.values()];
  let el = $('#lvup');
  if (!L.length) {
    if (el) drop(el);
    return;
  }
  const bad = L.filter((j) => j.why);
  if (!el && !bad.length && performance.now() - LV.upAt < 300) return;
  if (!el) {
    el = document.createElement('div');
    el.id = 'lvup';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:absolute;left:50%;bottom:116px;transform:translateX(-50%);z-index:12;display:flex;align-items:center;gap:9px;max-width:calc(100% - 28px);height:38px;padding:0 8px 0 13px;border-radius:14px;background:var(--card);color:var(--ink);font-size:13px;white-space:nowrap;box-shadow:var(--pop),0 0 0 1px var(--line2)';
    el.onpointerdown = (e) => e.stopPropagation();
    el.onclick = (e) => {
      const k = e.target.closest('[data-up]');
      if (k) for (const j of [...LVUP.values()]) if (j.go) (k.dataset.up === 'go' ? j.go : j.stop)();
    };
    $('#say').parentElement.append(el);
  }
  const M = bad.length ? bad : L,
    who = M.length > 1 ? `${M.length} 个文件` : shortT(M[0].name || '文件', 22),
    pct = Math.round((L.reduce((s, j) => s + j.p, 0) / L.length) * 100);
  show(el, Upload, { why: bad.length ? bad[0].why : '', who, pct });
}

/* 用电脑上的程序打开，或者在文件夹里指给你看 */
export function lvOpen(how) {
  const c = ui.doc && inDoc(() => board.view.cards[ui.doc.id]);
  if (!c) return;
  lvReq('/api/open', 'POST', { b: ui.doc.b, c: ui.doc.id, i: ui.doc.i, how }).then(
    () => say(how === 'show' ? '已在文件夹中显示' : '已打开'),
    (e) => say(String(e.message || e)),
  );
}

/* 聊天里问倒了，转给干活的那个：变成一句留言，它回了就接到聊天里 */
export function liveRelay(m) {
  const w = m.a.wait;
  if (!w || w.tid || m.a.got) return;
  const c = board.state.cards[w.id],
    tid = (w.tid = uid('t'));
  emit({
    type: 'comment',
    by: 'user',
    tid,
    text: w.q,
    card: c ? w.id : null,
    lane: c ? null : w.to,
    part: null,
    label: null,
    to: w.to,
  });
  keepChat();
}

export function watchLiveReplies() {
  if (app.live)
    LISTENERS.push((e) => {
      if (e.type !== 'comment' || !board.agentIds.includes(e.by)) return;
      const m = board.chat.find((x) => x.a && x.a.wait && x.a.wait.tid === e.tid && !x.a.got);
      if (!m) return;
      m.a.got = 1;
      setRead(e.tid, (board.state.threads[e.tid] || { msgs: [] }).msgs.length);
      const id = board.state.cards[m.a.wait.id] ? m.a.wait.id : null;
      board.chat.push({
        id: uid('m'),
        re: m.re,
        by: e.by,
        at: Date.now(),
        st: 'done',
        late: 1,
        a: { who: e.by, lead: e.text, p: [], acts: [], next: [], read: id ? [id] : [] },
      });
      if (!app.inBack && chatOpen()) renderChat();
      else chatPing(board, e.by, e.text);
      saveSoon();
    });
}
