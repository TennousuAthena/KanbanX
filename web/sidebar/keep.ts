import { addCall, callDue, callName, callsOf, downOf, whenPicks } from '../../core/calls.ts';
import { allBoards, app, board, inBoard, live, shelved } from '../../core/context.ts';
import { inboxItems } from '../../core/inbox.ts';
import { stanceOf } from '../../core/lookup.ts';
import { STANCE } from '../../core/stance.ts';
import { fmtThen, MIN } from '../../core/time.ts';
import { undoOn } from '../../core/undo.ts';
import { parseWhen } from '../../core/when.ts';
import { $ } from '../dom.ts';
import { openLens } from '../lens/lens.ts';
import { todoKey } from '../lens/todo.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { flushHeld } from '../ui/quiet.ts';
import { show } from '../ui/show.svelte.ts';
import { say, toast } from '../ui/toast.ts';
import { ic } from '../ui/views.ts';
import { MKT, renderPrev } from '../views/away.ts';
import { renderBrief } from '../views/brief.ts';
import { closeHelp } from '../views/help.ts';
import { onWall } from '../wall/manage.ts';
import { activate } from '../wall/switch.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { renderPanel } from './sidebar.ts';
import { continueView, keepView, meView } from './view.ts';
import Me from './Me.svelte';
import Inline from '../ui/Inline.svelte';
import Continue from './Continue.svelte';
import Keep from './Keep.svelte';
import Stance from './Stance.svelte';

/* ---------- 左栏：接着做、替你记着、管多细 ---------- */
export function renderMe() {
  const wall = app.mode === 'wall';
  show($('#me-row'), Me, meView());
  if (wall) {
    show($('#brf'), Inline, [ic('tour'), '优先事项']);
    renderBrief();
  }
  const where = wall ? continueView() : [];
  $('#sec-cont').hidden = !where.length;
  if (where.length) show($('#cont-list'), Continue, where);
  $('#sec-keep').hidden = !live();
  show($('#keep-list'), Keep, keepView());
}

/* 随手记一句：“周五上午问财务”，听得出时间就到时候叫你 */
export function keepLine(v) {
  if (board.emptyPanel) {
    say('请先新建或恢复看板');
    return false;
  }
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
  flushHeld();
}

/* ---------- 管多细：选一档；或者整块先放下 ---------- */
export type StanceView = {
  t: string;
  list: { k: string; t: string; ic: string; d: string; L: string[]; on: boolean }[];
  down: string;
  when: { t: string; at: number }[];
};
export function paintStance() {
  const v = stanceOf(board.state),
    dn = downOf(board.state);
  show($('#help'), Stance, {
    t: board.name,
    list: Object.entries<any>(STANCE).map(([k, [t, ic, d, L]]) => ({ k, t, ic, d, L, on: k === v })),
    down: dn ? fmtThen(dn.at) : '',
    when: whenPicks()
      .filter((x) => /早上|下周|一个月/.test(x[0]))
      .map(([t, at]) => ({ t, at })),
  });
  $('#help').hidden = false;
}

export function openStance(b?) {
  if (b && b !== board) activate(b);
  if (ui.help) closeHelp();
  closePop();
  closeSwitch();
  ui.help = 'stance';
  paintStance();
}
