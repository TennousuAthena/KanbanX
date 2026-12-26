import { board, live } from '../../core/context.ts';
import { describe, verb } from '../../core/describe.ts';
import { icon } from '../../core/icons.ts';
import { fmtSec } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { verbIc } from '../ui/verbs.ts';

const TOOLS = [
  ['board_open', '启动', 'open'],
  ['board_plan', '安排任务', 'task'],
  ['board_update', '更新进度', 'activity'],
  ['board_result', '提交结果', 'result'],
  ['board_ask', '提问', 'question'],
  ['board_wait', '等待决策', 'wait'],
  ['board_decide', '记录决策', 'decision'],
  ['board_tell', '知会', 'tell'],
  ['board_reply', '回复', 'comment'],
  ['board_read', '查看详情', 'summary'],
];

export function renderCalls(force) {
  const rows = [];
  for (let i = live() ? board.log.length - 1 : board.histAt; i >= 0 && rows.length < 160; i--) {
    const e = board.log[i],
      d = describe(e)[1];
    if (['link', 'ack'].includes(e.type) && board.agentIds.includes(e.by)) continue; // 顺带连的线、读过的记号，不单独占一行
    rows.push(
      `<div class="call${i >= ui.callsSeen && !force ? ' new' : ''}"><time>${fmtSec(e.t)}</time>${av(e.by, true)}<div><b class="cv">${icon(verbIc(e))}${verb(e)}</b><div class="cd">${esc(d)}</div></div></div>`,
    );
  }
  ui.callsSeen = board.log.length;
  setHTML(
    $('#pane-calls'),
    `<div class="dr-sec">${note('按时间倒序显示各方操作')}${rows.join('')}</div><details class="tech"><summary>agent 用的工具</summary><div class="tools-list">${TOOLS.map(([a, b, i]) => `<span>${icon(i)}</span><code>${a}</code><span>${b}</span>`).join('')}</div></details>`,
  );
}
