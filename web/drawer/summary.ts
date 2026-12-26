import { board } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { md } from '../../core/md.ts';
import { agentSummary } from '../../core/summary.ts';
import { esc } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';

export function renderSummary() {
  const t = agentSummary(board.view);
  setHTML(
    $('#pane-agent'),
    `<div class="rd-hd"><div class="seg2">${[
      ['', '排版', 'summary'],
      ['1', '原文', 'calls'],
    ]
      .map(
        ([v, n, i]) => `<button data-raw="${v}" class="${!!v === ui.rawSummary ? 'on' : ''}">${icon(i)}${n}</button>`,
      )
      .join(
        '',
      )}</div><span class="rd-n">${t.replace(/\s/g, '').length} 字</span><button class="btn icon" data-copy="sum" title="复制原文">${icon('copy')}</button></div>` +
      note('agent 开始工作前读取此页，内容随白板实时更新') +
      (ui.rawSummary ? `<pre class="mc raw">${esc(t)}</pre>` : `<div class="md">${md(t)}</div>`),
  );
}
