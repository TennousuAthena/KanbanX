import { briefRows } from '../../core/brief.ts';
import { addCall, callDue, callName, callWhen, callsOf, downOf, whenPicks } from '../../core/calls.ts';
import { what } from '../../core/cards.ts';
import { checkItems } from '../../core/check.ts';
import { allBoards, app, board, inBoard, live, projOf, shelved } from '../../core/context.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { inboxItems } from '../../core/inbox.ts';
import { stanceOf } from '../../core/lookup.ts';
import { relOf } from '../../core/recap.ts';
import { STANCE } from '../../core/stance.ts';
import { DAY, MIN, agoZh, fmtThen } from '../../core/time.ts';
import { undoOn } from '../../core/undo.ts';
import { esc } from '../../core/util.ts';
import { parseWhen } from '../../core/when.ts';
import { $ } from '../dom.ts';
import { openLens } from '../lens/lens.ts';
import { todoKey } from '../lens/todo.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { setHTML } from '../ui/patch.ts';
import { flushHeld } from '../ui/quiet.ts';
import { say, toast } from '../ui/toast.ts';
import { MKT, renderPrev } from '../views/away.ts';
import { renderBrief } from '../views/brief.ts';
import { closeHelp } from '../views/help.ts';
import { onWall } from '../wall/manage.ts';
import { renderPanel } from '../wall/paint.ts';
import { activate } from '../wall/switch.ts';
import { closeSwitch } from '../wall/switcher.ts';

/* ---------- 左栏：接着做、替你记着、管多细 ---------- */
export function renderMe() {
  const wall = app.mode === 'wall',
    r = wall ? null : relOf(board),
    n = wall ? briefRows().top.length : 0,
    ck = live() ? (wall ? allBoards() : [board]).reduce((s, b) => s + inBoard(b, () => checkItems(wall).length), 0) : 0;
  setHTML(
    $('#me-row'),
    (wall
      ? `<button class="me-a" data-me="brief" title="优先事项 B" data-why="建议的查看顺序及原因">${icon('tour')}<b>优先事项</b><span>${n ? `${n} 项` : '暂无'}</span>${icon('down')}</button>`
      : `<button class="me-a" data-me="st" title="关注级别" data-why="设定查看频率，以及 agent 何时需要确认">${icon(STANCE[r.st][1])}<b>${STANCE[r.st][0]}</b><span>${r.down ? `已搁置，${fmtThen(r.down.at, true)}提醒` : STANCE[r.st][2]}</span>${icon('down')}</button>`) +
      (ck
        ? `<button class="me-c" data-me="check" title="复核" data-why="尚未确认的决策，以及需要再次确认的事项">${icon('check2')}${ck}</button>`
        : ''),
  );
  if (wall) {
    setHTML($('#brf'), `${icon('tour')}优先事项`);
    renderBrief();
  }
  // 看全部时：最近停在哪几块，一点就接上
  const ms = wall
    ? allBoards()
        .filter((b) => b.mark && Date.now() - b.mark.t < 21 * DAY && !relOf(b).down)
        .map((b) => ({
          b,
          m: b.mark,
          nm: inBoard(b, () => (board.state.cards[b.mark.id] ? what(board.state.cards[b.mark.id]) : '')),
        }))
        .filter((x) => x.nm || x.m.note)
        .sort((a, b) => b.m.t - a.m.t)
        .slice(0, 3)
    : [];
  $('#sec-cont').hidden = !ms.length;
  if (ms.length)
    setHTML(
      $('#cont-list'),
      ms
        .map(
          ({ b, m, nm }) =>
            `<button class="ct0" data-cont="${b.id}"><span style="color:${projOf(b).color}">${solid(bIcon(b))}</span><span><b>${esc(b.name)}</b>${nm ? `<small>上次位置：「${esc(nm)}」</small>` : ''}${m.note ? `<q>${esc(m.note)}</q>` : ''}</span><time>${agoZh(m.t)}</time></button>`,
        )
        .join(''),
    );
  const ks = (wall ? [...allBoards(), ...shelved()] : [board])
    .flatMap((b) =>
      inBoard(b, () =>
        callsOf(board.state)
          .filter((x) => !callDue(board.state, x))
          .map((x) => ({ b, x, nm: callName(board.state, x), when: callWhen(x) })),
      ),
    )
    .sort((a, b) => (a.x.at || 9e15) - (b.x.at || 9e15));
  $('#sec-keep').hidden = !live();
  setHTML(
    $('#keep-list'),
    ks
      .slice(0, 6)
      .map(
        ({ b, x, nm, when }) =>
          `<div class="kp" data-b="${b.id}" ${app.shelf[b.id] ? `data-shelf="${b.id}"` : x.card ? `data-focus="${x.card}"` : ''}><span title="${x.mine ? '我的提醒' : '定时提醒'}">${icon(x.whole ? 'park' : x.mine ? 'owe' : 'later')}</span><p>${esc(nm)}<small>${when}${wall && !x.whole ? ' · ' + esc(b.name) : ''}</small></p><button class="mini" data-b="${b.id}" data-kend="${x.id}/done" title="已完成">${icon('check')}</button><button class="mini" data-b="${b.id}" data-kend="${x.id}/drop" title="取消提醒">${icon('x')}</button></div>`,
      )
      .join(''),
  );
}

/* 随手记一句：“周五上午问财务”，听得出时间就到时候叫你 */
export function keepLine(v) {
  v = v.trim();
  if (!v) return;
  const w = parseWhen(v);
  if (!w) {
    say('请补充时间，例如“明天下午”');
    return false;
  }
  const o = app.mode === 'wall' ? allBoards().find((b) => v.includes(b.name)) || board : board;
  inBoard(o, () => addCall({ text: w.rest || v, at: w.at, mine: true, id: null }));
  say(`已设置，${fmtThen(w.at)} 提醒`, () => undoOn(o));
  renderPanel();
  return true;
}

/* 到点了：出现在待处理最上面，别的看板的也会叫你 */
let CALLED = new Set();

let CALLT = 0;

export function tickCalls(now) {
  if (now - CALLT < 1000 || !app.started) return;
  CALLT = now;
  if (!ui.camAnim && !ui.tileDrag)
    for (const b of shelved())
      if (inBoard(b, () => callsOf(board.state).some((x) => callDue(board.state, x)))) onWall(b.id); // 收起来的，到点了自己回来
  for (const b of allBoards())
    inBoard(b, () => {
      for (const x of callsOf(board.state)) {
        const key = b.id + x.id + (x.at || ''),
          t = callDue(board.state, x);
        if (!t || CALLED.has(key)) continue;
        CALLED.add(key);
        app.wallDirty = true;
        if (Date.now() - t < 5 * MIN)
          toast({
            by: 'board',
            at: app.inBack ? b.name : '',
            b,
            ic: x.mine ? 'owe' : 'later',
            c: 'var(--q)',
            title: x.mine ? '我的提醒' : '已到期',
            body: callName(board.state, x),
            urgent: 1,
            go: () => {
              const it = inBoard(b, () => inboxItems(board.state).find((i) => i.cid === x.id));
              if (b !== board) activate(b);
              openLens('todo', { cur: it ? todoKey(b, it) : ' ' });
            },
          });
      }
    });
  if (!$('#mkc').hidden && now > MKT && !$('#mkc').matches(':hover,:focus-within')) $('#mkc').hidden = true;
  renderPrev();
  flushHeld(now);
}

/* ---------- 管多细：选一档；或者整块先放下 ---------- */
export function paintStance() {
  const v = stanceOf(board.state),
    dn = downOf(board.state);
  $('#help').innerHTML =
    `<div class="hp st3"><header><h2>「${esc(board.name)}」的关注级别</h2><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><div class="st-g">${Object.entries(
      STANCE,
    )
      .map(
        ([k, [t, ic, d, L]]) =>
          `<button class="st-c${k === v ? ' on' : ''}" data-stance="${k}" aria-pressed="${k === v}">${icon(ic)}<b>${t}</b><span>${d}</span><ul>${L.map((x) => `<li>${x}</li>`).join('')}</ul></button>`,
      )
      .join('')}</div><footer><span>${icon('park')}${dn ? `已搁置，${fmtThen(dn.at)}提醒` : '暂时搁置此看板'}</span>${
      dn
        ? `<button class="btn" data-down="0">${icon('undo')}立即恢复</button>`
        : whenPicks()
            .filter((x) => /早上|下周|一个月/.test(x[0]))
            .map(([t, at]) => `<button class="btn" data-down="${at}">${t}</button>`)
            .join('')
    }</footer></div>`;
  $('#help').hidden = false;
}

export function openStance(b) {
  if (b && b !== board) activate(b);
  if (ui.help) closeHelp();
  closePop();
  closeSwitch();
  ui.help = 'stance';
  paintStance();
}
