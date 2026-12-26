import { board } from '../../core/context.ts';
import { md } from '../../core/md.ts';
import { agentSummary } from '../../core/summary.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import Summary from './Summary.svelte';

export type SummaryView = { raw: boolean; n: number; text: string };
export function renderSummary() {
  const t = agentSummary(board.view);
  show($('#pane-agent'), Summary, {
    raw: ui.rawSummary,
    n: t.replace(/\s/g, '').length,
    text: ui.rawSummary ? t : md(t),
  });
}
