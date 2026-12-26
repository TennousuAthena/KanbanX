import Toolbar from './Toolbar.svelte';
import {
  cameTask,
  convertNote,
  doFirst,
  parkTask,
  pauseTask,
  redoTask,
  resumeTask,
  retryTask,
} from '../../core/actions.ts';
import { board, live } from '../../core/context.ts';
import { openTask } from '../../core/graph.ts';
import { clamp } from '../../core/util.ts';
import { openChat } from '../chat/chat.ts';
import { $, vpRect } from '../dom.ts';
import { startEdit } from '../edit/form.ts';
import { placeGrip, placeOffer } from '../notes/free.ts';
import { pickMedia, tonesOf } from '../notes/place.ts';
import { show } from '../ui/show.svelte.ts';
import { cardMenu, openMenu, rechooseMenu } from './menu.ts';
import { anchorRect, under } from './pop.ts';
import { openRel } from './rel.ts';
import { openThread } from './thread.ts';

/* ---------- 选中一张卡：上方出工具条 ---------- */
/* null 是一条分隔线 */
export type Tool = { k: string; ic: string; t: string } | null;
export function toolsOf(c): Tool[] {
  const b = (k: string, ic: string, t: string, key = ''): Tool => ({ k, ic, t: t + (key && ' ' + key) }),
    more: Tool[] = [null, b('more', 'more', '更多')];
  if (c.kind === 'note')
    return [
      b('edit', 'edit', '编辑', 'E'),
      b('img', 'Image', '添加图片或文件'),
      b('tone', 'look2', '颜色'),
      null,
      b('comment', 'comment', '评论', 'C'),
      b('conv', 'convert', '转换类型'),
      b('rel', 'rel', '关联', 'L'),
      ...more,
    ];
  const run = {
    failed: b('retry', 'again', '重试'),
    done: b('redo', 'again', '重做'),
    paused: b('resume', 'play', '继续', 'P'),
  };
  return [
    b('chat', 'chat', '提问', '/'),
    b('comment', 'comment', '评论', 'C'),
    b('edit', 'edit', '编辑', 'E'),
    ...(c.parked
      ? [b('unpark', 'undo', '恢复')]
      : c.ext && openTask(c)
        ? [b('came', 'check', '已就绪')]
        : c.kind === 'activity'
          ? [run[c.status] || b('pause', 'pause', '暂停', 'P')]
          : []),
    ...(c.kind === 'plan' && !c.parked ? [b('first', 'first', '优先')] : []),
    ...(c.kind === 'decision' && c.options ? [b('re', 'swap', '更改决定')] : []),
    b('rel', 'rel', '关联', 'L'),
    ...more,
  ];
}

export function renderToolbar() {
  const tb = $('#ctb'),
    c =
      board.sel && live() && !board.edit && !(board.pop && board.pop.rel) && !(board.drag && board.drag.moved)
        ? board.state.cards[board.sel]
        : null;
  tb.hidden = !c;
  if (c) show(tb, Toolbar, toolsOf(c));
}

export function placeToolbar() {
  placeGrip();
  placeOffer();
  const tb = $('#ctb');
  if (tb.hidden) return;
  const b = board.sel && anchorRect({ card: board.sel });
  if (!b) {
    tb.hidden = true;
    return;
  }
  const r = vpRect(),
    out = b.x + b.w < 0 || b.y + b.h < 0 || b.x > r.width || b.y > r.height;
  if (tb._out !== out) {
    tb.style.visibility = out ? 'hidden' : '';
    tb._out = out;
  }
  const w = tb.offsetWidth,
    h = tb.offsetHeight,
    x = clamp(b.x + b.w / 2 - w / 2, 8, Math.max(8, r.width - w - 8));
  let y = b.y - h - 12;
  if (y < 8) y = b.y + b.h + 12 < r.height - 70 ? b.y + b.h + 12 : 8;
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  if (tb._t !== t) {
    tb.style.transform = t;
    tb._t = t;
  }
}

export function cardOp(k, id, el) {
  const c = board.state.cards[id];
  if (!c || !live()) return;
  if (k === 'chat') openChat({ ctx: [id] });
  if (k === 'comment') openThread({ card: id });
  if (k === 'edit') startEdit(id);
  if (k === 'pause') pauseTask(id);
  if (k === 'resume') resumeTask(id);
  if (k === 'redo') redoTask(id);
  if (k === 'retry') retryTask(id, 1);
  if (k === 'first') doFirst(id);
  if (k === 're') rechooseMenu(id);
  if (k === 'rel') openRel(id);
  if (k === 'img') pickMedia({ id });
  if (k === 'tone') openMenu(under(el), [], 'tone' + id, { tones: tonesOf(c) });
  if (k === 'unpark') parkTask(id, false);
  if (k === 'came') cameTask(id);
  if (k === 'conv')
    openMenu(
      under(el),
      [
        { i: 'task', t: '任务', f: () => convertNote(id, 'plan') },
        { i: 'decision', t: '决策', f: () => convertNote(id, 'decision') },
        { i: 'constraint', t: '约束', f: () => convertNote(id, 'constraint') },
      ],
      'conv' + id,
    );
  if (k === 'more') cardMenu(id, under(el));
}

export const cardAt = (x, y) => {
  const el = document.elementsFromPoint(x, y).find((q) => !q.closest('.mate')),
    c = el && el.closest<HTMLElement>('.card');
  return c ? c.dataset.id : null;
}; // 小家伙可能正坐在卡片角上，透过它看
