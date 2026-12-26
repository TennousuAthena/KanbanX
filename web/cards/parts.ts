import { readersOf, what } from '../../core/cards.ts';
import { board, live } from '../../core/context.ts';
import { diffParts } from '../../core/describe.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { idxOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';
import { isUnread, msgCount } from '../../core/threads.ts';
import { esc, shortT } from '../../core/util.ts';
import { isLong, txt } from './old-text.ts';
import { av } from '../mates/face.ts';
import { solid } from '../ui/icon.ts';
import { note, word } from '../ui/notes.ts';

/* 卡里的每一处（某一步、某个数、某个选项）都能单独评论 */
export const pa = (key, label) => `data-p="${esc(key)}" data-pl="${esc(label)}"`;

export const partThreads = (c, key) =>
  (idxOf(board.view).openThreadsByCard.get(c.id) || []).filter((t) => t.part === key);

export function pin(c, key) {
  const a = partThreads(c, key);
  if (a.length)
    return `<button class="pin has${a.some(isUnread) ? ' new' : ''}" data-act="thread" data-id="${c.id}" title="查看评论">${msgCount(a)}</button>`;
  return live()
    ? `<button class="pin add" data-act="thread" data-id="${c.id}" title="评论">${icon('comment')}</button>`
    : '';
}

export function diffHTML(x, y) {
  const { a, i, j, del, add } = diffParts(x, y);
  return (
    esc(a.slice(0, i)) +
    (del ? `<del>${esc(del)}</del>` : '') +
    (add ? `<ins>${esc(add)}</ins>` : '') +
    esc(a.slice(a.length - j))
  );
}

/* 一个“小标签 + 内容”的字段；agent 对它有建议时，直接在原文上标出改动 */
export const lbl = (f, label) => `<span class="lbl" title="${label}">${icon(f)}${word(label)}</span>`; // 图标好找，名字讲明白；关掉注释就只剩图标

export const okBtn = (a, v, id, i, t, on) =>
  `<button class="btn${on ? ' ok' : ''}" data-act="${a}" data-v="${v}" data-id="${id}">${icon(i)}${t}</button>`;

export function fld(c, f, label, cls = 'detail') {
  const g = c.suggest && c.suggest.field === f ? c.suggest : null;
  if (!c[f] && !g) return '';
  return (
    `<div class="field ${g ? '' : cls}${!g && isLong(c[f]) ? ' long' : ''}" data-f="${f}" ${pa(f, label)}>${lbl(f, label)}<span class="v">${g ? diffHTML(c[f], g.value) : txt(c, f)}</span>${pin(c, f)}</div>` +
    (g
      ? `<div class="sg"><div class="sg-h">${av(g.by, true)}<span>${esc(g.why)}</span></div>${live() ? `<div class="acts">${okBtn('sg', 1, c.id, 'check', '采纳', 1)}${okBtn('sg', 0, c.id, 'x', '忽略')}</div>` : ''}</div>`
      : '')
  );
}

/* 改动会牵动后面的卡：先问你要不要重做 */
export function impactHTML(c) {
  if (!c.impact) return '';
  const cs = c.impact.ids.map((id) => board.view.cards[id]).filter(Boolean);
  return (
    `<div class="strip"><span title="影响 ${cs.length} 张">${icon('warn')}</span>${note('此项已修改，以下内容是否需要重做？')}${cs.map((x) => `<button class="cc" data-focus="${x.id}">${icon(kindInfo(x)[0])}${esc(what(x))}</button>`).join('')}` +
    (live()
      ? `<span class="go">${okBtn('impact', 'redo', c.id, 'again', '重做')}${okBtn('impact', 'skip', c.id, 'x', '忽略')}</span>`
      : '') +
    '</div>'
  );
}

/* 你改过的卡：哪个 agent 读到了，它的头像就亮起来 */
export function footHTML(c) {
  if (!c.edited || c.kind === 'note') return '';
  const ok = c.ack && c.ack.for === c.edited.at ? c.ack.by : [],
    nw = c.edited.fields[0] === 'new';
  return `<div class="foot"><span title="${nw ? '新增' : '已修改'}">${icon(nw ? 'plus' : 'edit')}</span>${readersOf(c)
    .map((a) => av(a, true, ok.includes(a) ? '' : 'off'))
    .join('')}</div>`;
}

export const ownBox = (c) =>
  live()
    ? `<div class="own detail"><label>${icon('edit')}<input data-own="${c.id}" placeholder="其他…" autocomplete="off"></label><button class="lnk" data-act="delegate" data-id="${c.id}" title="采用推荐">${icon('auto')}采用推荐</button></div><div class="qk detail"><button data-ask="通俗说明" data-id="${c.id}">${icon('plain')}通俗说明</button><button data-ask="" data-id="${c.id}">${icon('chat')}提问</button></div>`
    : '';

const FILE_IC = {
  pdf: 'FilePdf',
  zip: 'FileZip',
  md: 'FileText',
  tex: 'CodeFile',
  tsx: 'CodeFile',
  py: 'CodeFile',
  svg: 'Image',
  png: 'Image',
  html: 'BrowserCode',
  pptx: 'Presentation2',
};

export const fileIcon = (f) => icon(FILE_IC[f.split('.').pop().toLowerCase()] || 'File');

/* 类型图标：颜色加图标，不写字；已确认、已认可的在角上打个勾 */
export const kd = (ik, label, ok) =>
  `<span class="kd" title="${label}${ok ? ' · ' + ok : ''}">${icon(ik)}${ok ? `<i>${solid('done')}</i>` : ''}</span>`;

/* 离得远时小字看不清：字多的卡在标题下面留第一句 */
export function farLead(c) {
  const t =
      c.kind === 'question'
        ? c.context
        : c.kind === 'result'
          ? c.look
          : c.kind === 'activity'
            ? c.status === 'done'
              ? c.doneLine
              : ''
            : c.why || c.sub || (c.kind === 'goal' ? c.body : ''),
    p = mdPlain(t || '');
  return p.length > 44 ? shortT(firstSay(p)[0], 42) : '';
}
