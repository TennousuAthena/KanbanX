import { board } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { mates } from '../../core/tells.ts';
import { esc, last, shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { msgHTML } from './detail.ts';
import { none } from '../sidebar/inbox.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';

export function ctHTML(t) {
  const c = t.card && board.view.cards[t.card];
  return `<div class="ct${t.status === 'open' ? '' : ' closed'}" data-open="${t.id}"><div class="ct-h">${c ? icon(kindInfo(c)[0]) : ''}${esc(c ? shortT(c.title || c.text, 18) : board.view.meta[t.lane] ? board.view.meta[t.lane].title : '')}${t.label ? `<span class="at">${esc(t.label)}</span>` : ''}</div>${t.msgs.slice(-3).map(msgHTML).join('')}</div>`;
}

export function renderCmts() {
  const all = Object.values(board.view.threads)
      .filter((t) => !t.gone && !t.cardGone)
      .sort((x, y) => last(y.msgs).at - last(x.msgs).at),
    a = all.filter((t) => !mates(t)),
    M = all.filter(mates),
    o = a.filter((t) => t.status === 'open'),
    d = a.filter((t) => t.status !== 'open');
  setHTML(
    $('#pane-cmts'),
    (o.length ? o.map(ctHTML).join('') : none('comment', '暂无评论')) +
      (d.length
        ? `<div class="dr-sec"><h4>${icon('done')}已解决 ${d.length}</h4>${d.map(ctHTML).join('')}</div>`
        : '') +
      (M.length
        ? `<details class="tech"><summary>agent 之间 ${M.length}</summary>${note('agent 之间的协调信息，无需处理')}${M.map(ctHTML).join('')}</details>`
        : ''),
  );
}
