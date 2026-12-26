import { agentState } from '../../core/agents.ts';
import { downOf } from '../../core/calls.ts';
import { allBoards, app, board, inBoard, projOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon, icon, pIcon } from '../../core/icons.ts';
import { inboxItems, pending, resultsToday } from '../../core/inbox.ts';
import { frameBox, nh } from '../../core/layout.ts';
import { nowLine, relLine1, relOf } from '../../core/recap.ts';
import { knowOf } from '../../core/tells.ts';
import { esc } from '../../core/util.ts';
import { isRan } from '../../demo/sim.ts';
import { cssv, kindVar } from '../canvas/minimap.ts';
import { $ } from '../dom.ts';
import { pillsOn, renderLens } from '../lens/lens.ts';
import {
  agentHTML,
  EMPTY_INBOX,
  IB_MAX,
  inboxHTML,
  knowList,
  moreInbox,
  pillsHTML,
  renderInbox,
} from '../sidebar/inbox.ts';
import { renderMe } from '../sidebar/keep.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { setHTML, setText } from '../ui/patch.ts';
import { renderStart } from './start.ts';
import { renderSwitch } from './switcher.ts';
import { PDOM } from './wall.ts';

export const elsewhere = () => allBoards().reduce((n, b) => n + (b === board ? 0 : pending(b)), 0);

export function refreshWall(now) {
  if (!app.wallDirty || now - app.wallAt < 260) return;
  app.wallDirty = false;
  app.wallAt = now;
  paintSheets();
  renderBadge();
  renderPanel();
  renderStart();
  if (ui.switcher) renderSwitch();
  if (ui.lens) renderLens();
}

export const renaming = (el) => !!$('[contenteditable=true]', el);

export function paintSheets() {
  for (const b of allBoards()) {
    if (renaming(b.dom.hd)) continue;
    const n = pending(b),
      k = inBoard(b, () => graphOf(board.state).stuck.size),
      run = inBoard(b, () => board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length);
    setHTML(
      b.dom.hd,
      `<button class="bi" data-pick="b:${b.id}" title="更换图标">${icon(bIcon(b))}</button><span class="sheet-nm" data-nm="b:${b.id}" title="双击重命名">${esc(b.name)}</span>${run ? `<span class="s-run" title="进行中">${icon('activity')}${run}</span>` : ''}${k ? `<span class="s-k" title="阻塞">${icon('卡住')}${k}</span>` : ''}${n ? `<span class="s-n" title="待处理">${icon('inbox')}${n}</span>` : ''}${((x) => (x ? `<span class="sheet-me ${x[0]}"${x[3] ? '' : ` data-me="${b.id}"`}>${icon(x[1])}<span>${esc(x[2])}</span></span>` : ''))(relLine1(b) || nowLine(b))}`,
    );
    b.dom.sheet.style.setProperty('--pc', projOf(b).color);
    for (const el of [b.dom.sheet, b.dom.el]) el.classList.toggle('down', !!relOf(b).down);
  }
  for (const p of app.projects)
    if (PDOM[p.id] && !renaming(PDOM[p.id]))
      setHTML(
        PDOM[p.id],
        `<div><button class="pi" data-pick="p:${p.id}" title="更换图标" style="color:${p.color}">${solid(pIcon(p))}</button><span data-nm="p:${p.id}" title="双击重命名">${esc(p.name)}</span></div><button data-addb="${p.id}" title="新看板">${icon('plus')}</button>`,
      );
}

/* 看全部时的左栏：所有看板的待处理，和所有 agent 在干什么 */
export function renderPanel() {
  if (app.mode === 'wall') renderWall();
  else renderInbox();
}

function renderWall() {
  const rows = allBoards().map((b) => ({
    b,
    ...inBoard(b, () => ({
      items: (downOf(board.state) ? [] : inboxItems(board.state)).map((it) => ({ ...it, h: inboxHTML(it, true, b) })),
      res: resultsToday(board.view).length,
      stuck: graphOf(board.state).stuck.size,
      tl: knowOf(board.state).map((n) => ({ n, b })),
      ags: board.agentIds.map((a) => ({
        st: agentState(board.state, a),
        h: agentHTML(a, agentState(board.state, a), false),
      })),
    })),
  }));
  const items = rows.flatMap((r) => r.items).sort((a, b) => a.pr - b.pr || b.hold - a.hold || a.at - b.at),
    tl = rows.flatMap((r) => r.tl).sort((a, b) => b.n.at - a.n.at);
  knowList(tl);
  const cnt = $('#inbox-count');
  setText(cnt, items.length);
  cnt.classList.toggle('zero', !items.length);
  setHTML(
    $('#inbox-list'),
    (items.length > IB_MAX ? items.slice(0, IB_MAX - 1) : items).map((i) => i.h).join('') + moreInbox(items.length) ||
      EMPTY_INBOX,
  );
  setHTML(
    $('#agent-list'),
    rows
      .map(
        ({ b, ags }) =>
          `<div class="ag-g" data-b="${b.id}" data-go="1"><span style="color:${projOf(b).color}">${solid(bIcon(b))}</span>${esc(b.name)}</div>` +
          ags.map((x) => x.h.replace('<div class="ag"', `<div class="ag" data-b="${b.id}"`)).join(''),
      )
      .join(''),
  );
  const run = rows.reduce((n, r) => n + r.ags.filter((x) => x.st.state === 'run').length, 0);
  renderMe();
  $('#ib-rest').hidden = true;
  setHTML(
    $('#pills'),
    pillsHTML(
      run,
      rows.reduce((n, r) => n + r.stuck, 0),
      items.length,
      rows.reduce((n, r) => n + r.res, 0),
      tl.length,
    ),
  );
  pillsOn();
}

export function renderBadge() {
  const n = app.mode === 'wall' ? 0 : elsewhere(),
    el = $('#cr-n');
  el.hidden = !n;
  setText(el, n);
  paintTitle();
}

/* 浏览器标签上也写着一共几件等你，不用切过来看 */
/* 左上角那块牌子：现在看的是模拟的，还是真 agent 跑出来的 */
export function paintSim() {
  const b = $('#btn-scene');
  if (app.live || !b) return;
  const on = app.mode === 'board' && isRan(board);
  b.classList.toggle('ran', on);
  $('#btn-sim').hidden = on;
  b.parentNode.classList.toggle('ran', on);
  setHTML(b, on ? icon('agent') + '真实记录' : icon('Clapperboard') + '模拟演示');
  b.dataset.tip = on ? '真实记录' : '模拟演示';
  b.dataset.why = on
    ? '由真实 agent 生成，未作修改。点击可切换看板'
    : '内容与 agent 均为脚本模拟。点击可切换场景、调整速度';
  b.removeAttribute('title');
}

export function paintTitle() {
  const n = allBoards().reduce((a, b) => a + pending(b), 0),
    t = `${n ? `(${n}) ` : ''}${app.mode === 'wall' ? '全部看板' : board.name} · Agent 项目白板`;
  if (document.title !== t) document.title = t;
}

/* 缩略图：和远景里看到的一样，一张卡一个色块 */
export function paintThumb(cv, b) {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    dpr = devicePixelRatio || 1;
  if (!W) return;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const x = cv.getContext('2d');
  x.scale(dpr, dpr);
  inBoard(b, () => {
    const c = b.box,
      s = Math.min((W - 12) / c.w, (H - 12) / c.h),
      ox = (W - c.w * s) / 2 - c.x * s,
      oy = (H - c.h * s) / 2 - c.y * s;
    const rr = (X, Y, w, h, r) => {
      x.beginPath();
      x.roundRect(X, Y, w, h, r);
      x.fill();
    };
    x.fillStyle = cssv('--frame-line');
    x.globalAlpha = 0.55;
    for (const k of board.allLanes) {
      if (!board.laneBox[k] && k !== 'anchor') continue;
      const f = frameBox(k);
      rr(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s, 2.5);
    }
    x.globalAlpha = 1;
    for (const id in board.view.cards) {
      const p = board.pos[id];
      if (!p || p.in) continue;
      x.fillStyle = cssv(kindVar(board.view.cards[id]));
      rr(ox + p.x * s, oy + p.y * s, Math.max(2, p.w * s), Math.max(2, nh(id) * s), 1.5);
    }
    x.fillStyle = cssv('--ink3');
    x.globalAlpha = 0.55;
    for (const id in board.fl.items) {
      const p = board.pos[id];
      if (p && board.fl.items[id].k !== 'grip')
        rr(ox + p.x * s, oy + p.y * s, Math.max(3, p.w * s), Math.max(2, nh(id) * s), 1.5);
    }
  });
}
