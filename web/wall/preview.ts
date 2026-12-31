import { inBoard } from '../../core/context.ts';
import { foldsOf } from '../../core/folds.ts';
import { arrange, layoutBounds } from '../../core/layout.ts';
import { cardW } from '../../core/sizes.ts';
import type { Board, State } from '../../core/types.ts';

/* 缩略图始终用内容估算高度。打开详情后量到的高度只供详情使用。
   卡片再矮也要放得下一个图标和一行字，所以高度不低于宽度的 FLOOR 倍 */
const FLOOR = 0.62;
function estLines(s: any, w: number, fs = 14) {
  if (!s) return 0;
  const text = String(s);
  const cpl = Math.max(8, Math.floor((w - 28) / (fs * 0.92)));
  let n = 0;
  const parts = text.split('\n');
  for (let i = 0; i < parts.length; i++) n += Math.max(1, Math.ceil(parts[i].length / cpl));
  return n;
}

function estItemH(R: State, id: string, foldItem?: any) {
  if (foldItem) {
    if (foldItem.k === 'bar') return 32;
    if (foldItem.k === 'grip') return foldItem.lane === 'anchor' ? 32 : 112;
    return foldItem.lane === 'anchor' ? 44 : foldItem.day ? 94 : 112;
  }
  const c = R.cards[id];
  if (!c) return 110;
  const w = cardW(c);
  if (c.kind === 'note') {
    const pics = (c.media || []).filter((m: any) => m.t === 'image' || m.t === 'video').length;
    const tx = estLines(c.text, w, 13.5);
    return Math.max(w * FLOOR, Math.min(460, 48 + (pics ? 140 : 0) + tx * 21));
  }
  let h = 58 + Math.min(4, Math.max(1, estLines(c.title || c.text, w, 15))) * 22;
  if (c.sub) h += Math.min(3, estLines(c.sub, w, 13)) * 20;
  if (c.why) h += Math.min(3, estLines(c.why, w, 13)) * 21;
  if (c.context) h += Math.min(4, estLines(c.context, w, 13)) * 20;
  if (c.look) h += Math.min(3, estLines(c.look, w, 13.5)) * 22;
  if (c.steps && c.steps.length) h += Math.min(5, c.steps.length) * 26 + 18;
  if (c.options && c.options.length) h += c.options.length * 42 + 12;
  if (c.metrics && c.metrics.length) h += 54;
  if (c.chart) h += 130;
  if (c.files && c.files.length) h += 28;
  if (c.kind === 'result') h += 88;
  if (c.kind === 'activity' && c.status !== 'done') h += 30;
  return Math.max(h, w * FLOOR);
}

function buildPreview(s: State, fl: ReturnType<typeof foldsOf>) {
  const heights: Record<string, number> = {};
  for (const id in s.cards) if (!fl.by[id]) heights[id] = estItemH(s, id);
  for (const id in fl.items) heights[id] = estItemH(s, id, fl.items[id]);
  const height = (id: string) => heights[id] || 120;
  const shape = arrange(s, fl, height);
  return { ...shape, heights, fl, box: layoutBounds(s, shape, height) };
}

/* 同一份预览供总览、鼠标命中和切换菜单使用。折叠结果随事件、工作线和展开状态失效。 */
const previews = new WeakMap<Board, ReturnType<typeof buildPreview>>();
export function previewOf(b: Board) {
  return inBoard(b, () => {
    const fl = foldsOf(b.view);
    const old = previews.get(b);
    if (old?.fl === fl) return old;
    const preview = buildPreview(b.view, fl);
    previews.set(b, preview);
    return preview;
  });
}
