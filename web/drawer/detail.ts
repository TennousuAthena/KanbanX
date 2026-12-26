import { board, live, nameOf } from '../../core/context.ts';
import { LIST_GET, describe, editFields, listDiff, verb } from '../../core/describe.ts';
import { icon } from '../../core/icons.ts';
import { FIELD_ZH, kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { md } from '../../core/md.ts';
import { isTask } from '../../core/state.ts';
import { TELL } from '../../core/tells.ts';
import { threadsOf } from '../../core/threads.ts';
import { fmtDur, fmtShort, fmtWhen } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { kindVar } from '../canvas/minimap.ts';
import { outHTML } from '../cards/card.ts';
import { diffHTML, kd } from '../cards/parts.ts';
import { tellBtns } from '../cards/tell.ts';
import { para } from '../cards/old-text.ts';
import { $ } from '../dom.ts';
import { ctHTML } from './comments.ts';
import { av } from '../mates/face.ts';
import { noteFull, stripHTML } from '../notes/note.ts';
import { relRows } from '../popover/rel.ts';
import { none } from '../sidebar/inbox.ts';
import { solid } from '../ui/icon.ts';
import { WHY, note, word } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { verbIc } from '../ui/verbs.ts';

export const msgHTML = (m) =>
  `<div class="msg">${av(m.by, true)}<div class="mt"><b>${nameOf(m.by)}</b>${fmtShort(m.at)}</div><div class="mb md">${md(m.text)}</div></div>`;

/* 一次修改改了什么：旧字划掉、新字标出 */
function changeHTML(e) {
  return editFields(e)
    .map((f) =>
      LIST_GET[f]
        ? `${FIELD_ZH[f]}　${esc(listDiff(e.before && e.before[f], e.patch[f], LIST_GET[f]))}`
        : `${FIELD_ZH[f]}　${diffHTML(e.before && e.before[f], e.patch[f])}`,
    )
    .join('<br>');
}

export function renderDetail() {
  const p = $('#pane-detail'),
    c = board.sel && board.view.cards[board.sel];
  if (!c) {
    setHTML(p, none('info', '未选择卡片'));
    return;
  }
  const [ik, label] = kindInfo(c),
    on = live(),
    rich = (t) => (t ? `<div class="md">${md(t)}</div>` : ''),
    row = (i, k, v) => (v ? `<dt title="${k}">${icon(i)}${word(k)}</dt><dd>${v}</dd>` : ''),
    sec = (i, t, h) => `<div class="dr-sec"><h4>${icon(i)}${t}</h4>${h}</div>`;
  const rels = relRows(board.view, c.id, on),
    said = Object.values(board.view.tells)
      .filter((n) => n.card === c.id)
      .sort((a, b) => b.at - a.at);
  const hist = c.hist
    .filter((i) => board.log[i] && (on || i <= board.histAt))
    .slice()
    .reverse()
    .map((i) => {
      const e = board.log[i],
        d =
          e.type === 'edit'
            ? changeHTML(e)
            : ['link', 'unlink', 'comment', 'relane', 'suggest'].includes(e.type) ||
                (e.type === 'update' && e.patch.progress != null && !e.patch.status)
              ? esc(describe(e)[1])
              : '';
      return `<div class="hi"><span class="hi-i" title="${verb(e)}">${icon(verbIc(e))}</span><div>${av(e.by, true)}<b>${verb(e)}</b><time>${fmtWhen(e.t)}</time>${d ? `<p>${d}</p>` : ''}</div></div>`;
    })
    .join('');
  const ts = threadsOf(board.view, c.id);
  setHTML(
    p,
    `<div class="card-hd" style="--acc:var(${kindVar(c)});--tint:var(--hover)">${kd(ik, label)}${av(isTask(c) ? agentOf(c) || c.by : c.owner || c.by, true)}</div>
    ${c.kind === 'note' ? noteFull(c) : `<div class="title" style="font-size:18px">${esc(c.title)}</div>${stripHTML(c)}`}${note(WHY[label] || '')}
    ${on ? `<div class="dr-acts"><button class="btn" data-act="edit" data-id="${c.id}">${icon('edit')}编辑</button><button class="btn" data-act="thread" data-whole="1" data-id="${c.id}">${icon('comment')}评论</button></div>` : ''}
    <div class="dr-sec"><dl class="kv">${row('body', '说明', rich(c.summary || c.body))}${row('out', '原文', c.out ? outHTML(c) : '')}${row('checked', '核对', rich(c.checked))}${row('doubt', '存疑', rich(c.doubt))}${row('crit', '标准', rich(c.crit))}${row('why', '理由', rich(c.why))}${row('context', '背景', rich(c.context))}${row('mind', '注意', rich(c.mind))}${row('rejected', '未选', esc((c.rejected || []).join('、')))}${row('sub', '备注', rich(c.sub))}${row('failed', '错误', c.error ? `<code>${esc(c.error)}</code>` : '')}${row('origin', '来自', esc(c.origin || ''))}${row('created', '创建', fmtWhen(c.at))}${c.upd !== c.at ? row('updated', '更新', fmtWhen(c.upd)) : ''}${row('used', '用时', c.finished && c.started ? fmtDur(c.finished - c.started) : '')}${row('calls', '命令', c.tool ? `<span class="file">${esc(c.tool)}</span>` : '')}</dl></div>
    ${c.detail ? `<details class="dr-sec tech"><summary>${icon('calls')}技术细节</summary><div class="md">${md(c.detail)}</div></details>` : ''}
    ${c.steps && c.steps.length ? sec('steps', '步骤', `<ul class="steps">${c.steps.map((s) => `<li class="${s.s}">${s.s === 'done' ? solid('done') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? solid('failed') : icon('plan')}${esc(s.t)}</li>`).join('')}</ul>`) : ''}
    ${said.length ? sec('tell', '知会记录', said.map((n) => `<div class="tl"><div class="tl-h">${icon(n.k)}<b>${TELL[n.k][0]}</b>${av(n.by, true)}<span class="when">${fmtWhen(n.at)}</span></div><p>${para(n.text)}</p>${n.st === 'new' && on ? `<div class="acts">${tellBtns(n)}</div>` : ''}</div>`).join('')) : ''}
    ${rels ? sec('rel', '关联', `<div class="rl-b">${rels}</div><button class="btn" data-tale="${c.id}">${icon('rel')}上下游</button>`) : ''}
    ${ts.length ? sec('comment', '评论', ts.map(ctHTML).join('')) : ''}
    ${sec('history', '历史', `<div class="hist">${hist}</div>`)}`,
  );
}
