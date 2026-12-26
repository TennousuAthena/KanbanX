import { board, live } from '../../core/context.ts';
import { describe, verb } from '../../core/describe.ts';
import { fmtSec } from '../../core/time.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { verbIc } from '../ui/verbs.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import Calls from './Calls.svelte';

export type CallsView = { i: number; fresh: boolean; at: string; who: AvatarView; ic: string; t: string; d: string }[];
export function renderCalls(force = false) {
  const rows: CallsView = [];
  for (let i = live() ? board.log.length - 1 : board.histAt; i >= 0 && rows.length < 160; i--) {
    const e = board.log[i];
    if (['link', 'ack'].includes(e.type) && board.agentIds.includes(e.by)) continue; // 顺带连的线、读过的记号，不单独占一行
    const fresh = i >= ui.callsSeen && !force;
    rows.push({ i, fresh, at: fmtSec(e.t), who: avatar(e.by, true), ic: verbIc(e), t: verb(e), d: describe(e)[1] });
  }
  ui.callsSeen = board.log.length;
  show($('#pane-calls'), Calls, rows);
}
