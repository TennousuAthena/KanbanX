import { agentState } from '../../core/agents.ts';
import { downOf } from '../../core/calls.ts';
import { allBoards, app, board, inBoard, LANE_VER, live, projOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { inboxItems, pending } from '../../core/inbox.ts';
import { knowOf, mates } from '../../core/tells.ts';
import { DAY, inDay } from '../../core/time.ts';
import { $ } from '../dom.ts';
import { hasRecordedResults } from '../samples.ts';
import { ui } from '../state.ts';
import Inline from '../ui/Inline.svelte';
import { setText } from '../ui/patch.ts';
import { show, together } from '../ui/show.svelte.ts';
import { ic, tag } from '../ui/views.ts';
/* 左栏：看一块看板时是它自己的，看全部时把所有看板的合在一起 */
import Agents from './Agents.svelte';
import Boards from './Boards.svelte';
import Inbox from './Inbox.svelte';
import { renderMe } from './keep.ts';
import Know from './Know.svelte';
import Legend from './Legend.svelte';
import { paintPills } from './pills.ts';
import { agentView, IB_MAX, type InboxItem, inboxItem, inboxView, knowView, legendView } from './view.ts';

/* 别的看板上还有几件等着 */
export const elsewhere = () => allBoards().reduce((n, b) => n + (b === board ? 0 : pending(b)), 0);

export function renderPanel() {
  if (app.mode === 'wall') renderWall();
  else renderBoardPanel();
}

function paintInbox(items: InboxItem[], total = items.length) {
  const n = $('#inbox-count');
  setText(n, total);
  n.classList.toggle('zero', !total);
  $('#side-tab').classList.toggle('dot', !!total);
  const v = total > items.length ? { list: items, more: total - items.length } : inboxView(items);
  show($('#inbox-list'), Inbox, v);
}
function paintKnow(rows) {
  $('#sec-know').hidden = !rows.length;
  if (!rows.length) return;
  setText($('#know-count'), rows.length);
  show($('#know-list'), Know, knowView(rows));
}

function renderBoardPanel() {
  const s = board.view,
    on = live(),
    allResults = hasRecordedResults(),
    items = inboxItems(s),
    know = knowOf(s),
    other = elsewhere();
  together(() => {
    paintInbox(
      items.slice(0, IB_MAX).map((it) => inboxItem(it, on)),
      items.length,
    );
    $('#ib-rest').hidden = !other && !ui.quiet;
    show($('#ib-more'), Inline, [ic('wall'), '其他看板', tag('b', other || '')]);
    show($('#ib-hush'), Inline, [ic(ui.quiet ? 'hush' : '提醒')]);
    $('#ib-hush').classList.toggle('on', ui.quiet);
    renderMe();
    show(
      $('#agent-list'),
      Agents,
      board.agentIds.map((a) => agentView(a, on)),
    );
    show($('#legend'), Legend, legendView());
    paintKnow(on ? know.map((n) => ({ n })) : []);
    show($('#lines'), Inline, [ic('rel'), tag('span', ui.lines ? '始终显示关联' : '悬停时显示关联'), tag('i')]);
    $('#lines').classList.toggle('on', ui.lines);
    paintPills({
      run: board.agentIds.filter((a) => agentState(s, a).state === 'run').length,
      stuck: graphOf(s).stuck.size,
      todo: items.length,
      allResults,
      res: inDay(allResults ? 'all' : 'd0', s).res.length,
      know: know.length,
    });
    const open = Object.values<any>(s.threads).filter(
      (t) => t.status === 'open' && !t.gone && !t.cardGone && !mates(t),
    );
    setText($('#cmt-n'), open.length || '');
  });
}

const WALL_AG_CAP = 10;

function wallRowOf(b: any, dayBk: number, allResults: boolean) {
  const rev = (b.state && b.state._rev) || 0;
  const key = `${rev}|${app.readVer}|${LANE_VER}|${dayBk}|${allResults}|${b.name}|${b.icon || ''}`;
  const c = b._sideCache;
  if (c && c.key === key) return c.row;
  const row = inBoard(b, () => {
    const down = !!downOf(board.state);
    const rawItems = down ? [] : inboxItems(board.state).map((it) => ({ it, b }));
    const know = knowOf(board.state).map((n) => ({ n, b }));
    const agents = board.agentIds.map((a) => agentView(a, false));
    const run = board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length;
    const stuck = graphOf(board.state).stuck.size;
    const res = inDay(allResults ? 'all' : 'd0', board.view).res.length;
    const busy =
      rawItems.length * 100 +
      stuck * 50 +
      run * 10 +
      agents.filter((x) => x.st.cls === 'st-wait' || x.st.cls === 'st-fail').length * 80;
    return { b, rawItems, know, agents, run, stuck, res, busy };
  });
  b._sideCache = { key, row };
  return row;
}

function renderWall() {
  const dayBk = Math.floor(Date.now() / DAY);
  const bs = allBoards();
  const allResults = hasRecordedResults();
  const rows = bs.map((b) => wallRowOf(b, dayBk, allResults));
  let run = 0,
    stuck = 0,
    res = 0;
  const rawAll: { it: any; b: any }[] = [];
  const know: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    run += r.run;
    stuck += r.stuck;
    res += r.res;
    for (let j = 0; j < r.rawItems.length; j++) rawAll.push(r.rawItems[j]);
    for (let j = 0; j < r.know.length; j++) know.push(r.know[j]);
  }
  rawAll.sort(({ it: a }, { it: b }) => a.pr - b.pr || b.hold - a.hold || a.at - b.at);
  know.sort((a, b) => b.n.at - a.n.at);

  const topCount = rawAll.length > IB_MAX ? IB_MAX - 1 : rawAll.length;
  const topItems = rawAll.slice(0, topCount).map(({ it, b }) => inBoard(b, () => inboxItem(it, true, b)));

  const sortedRows = rows.slice().sort((a, b) => b.busy - a.busy);
  const cap = ui.wallAllAgents || sortedRows.length <= WALL_AG_CAP ? sortedRows.length : WALL_AG_CAP;
  const shownRows = sortedRows.slice(0, cap);
  const more = sortedRows.length - shownRows.length;

  together(() => {
    paintKnow(know);
    paintInbox(topItems, rawAll.length);
    show($('#agent-list'), Boards, {
      list: shownRows.map(({ b, agents }) => ({ b: b.id, c: projOf(b).color, ic: bIcon(b), t: b.name, agents })),
      more,
      all: !!ui.wallAllAgents && sortedRows.length > WALL_AG_CAP,
    });
    renderMe();
    $('#ib-rest').hidden = true;
    paintPills({ run, stuck, todo: rawAll.length, res, allResults, know: know.length });
  });
}
