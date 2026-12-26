import Inline from '../ui/Inline.svelte';
import { agentState } from '../../core/agents.ts';
import { downOf } from '../../core/calls.ts';
import { allBoards, app, board, inBoard, live, projOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { inboxItems, pending, resultsToday } from '../../core/inbox.ts';
import { knowOf, mates } from '../../core/tells.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { setText } from '../ui/patch.ts';
import { show } from '../ui/show.svelte.ts';
import { ic, tag } from '../ui/views.ts';
import { renderMe } from './keep.ts';
import { paintPills } from './pills.ts';
import { agentView, inboxItem, type InboxItem, inboxView, knowView, legendView } from './view.ts';
/* 左栏：看一块看板时是它自己的，看全部时把所有看板的合在一起 */
import Agents from './Agents.svelte';
import Boards from './Boards.svelte';
import Inbox from './Inbox.svelte';
import Know from './Know.svelte';
import Legend from './Legend.svelte';

/* 别的看板上还有几件等着 */
export const elsewhere = () => allBoards().reduce((n, b) => n + (b === board ? 0 : pending(b)), 0);

export function renderPanel() {
  if (app.mode === 'wall') renderWall();
  else renderBoardPanel();
}

function paintInbox(items: InboxItem[]) {
  const n = $('#inbox-count');
  setText(n, items.length);
  n.classList.toggle('zero', !items.length);
  show($('#inbox-list'), Inbox, inboxView(items));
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
    items = inboxItems(s),
    know = knowOf(s),
    other = elsewhere();
  paintInbox(items.map((it) => inboxItem(it, on)));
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
    res: resultsToday(s).length,
    know: know.length,
  });
  const open = Object.values<any>(s.threads).filter((t) => t.status === 'open' && !t.gone && !t.cardGone && !mates(t));
  setText($('#cmt-n'), open.length || '');
}

function renderWall() {
  const rows = allBoards().map((b) =>
      inBoard(b, () => ({
        b,
        items: (downOf(board.state) ? [] : inboxItems(board.state)).map((it) => ({ it, m: inboxItem(it, true, b) })),
        know: knowOf(board.state).map((n) => ({ n, b })),
        agents: board.agentIds.map((a) => agentView(a, false)),
        run: board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length,
        stuck: graphOf(board.state).stuck.size,
        res: resultsToday(board.view).length,
      })),
    ),
    sum = (k: 'run' | 'stuck' | 'res') => rows.reduce((n, r) => n + r[k], 0),
    items = rows.flatMap((r) => r.items).sort(({ it: a }, { it: b }) => a.pr - b.pr || b.hold - a.hold || a.at - b.at),
    know = rows.flatMap((r) => r.know).sort((a, b) => b.n.at - a.n.at);
  paintKnow(know);
  paintInbox(items.map((x) => x.m));
  show(
    $('#agent-list'),
    Boards,
    rows.map(({ b, agents }) => ({ b: b.id, c: projOf(b).color, ic: bIcon(b), t: b.name, agents })),
  );
  renderMe();
  $('#ib-rest').hidden = true;
  paintPills({ run: sum('run'), stuck: sum('stuck'), todo: items.length, res: sum('res'), know: know.length });
}
