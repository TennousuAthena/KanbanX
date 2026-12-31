/* 在几块元素之间连线：从左边那块的右缘，到右边那块的左缘。
   先把所有位置量完再画，免得画一块、又逼浏览器重排一次 */
import { show, together } from '../ui/show.svelte.ts';
import Wires from './Wires.svelte';

export type Link = { a?: Element; b?: Element; cls?: string };
export type WireView = { cls: string; d: string; tip: string };

function route(svg: Element, list: Link[]): WireView[] {
  if (!list.length) return [];
  const o = svg.parentElement.getBoundingClientRect(),
    n = (v: number) => v.toFixed(1);
  return list.flatMap(({ a, b, cls = '' }) => {
    if (!a || !b) return [];
    const p = a.getBoundingClientRect(),
      q = b.getBoundingClientRect(),
      x1 = p.right - o.left,
      x2 = q.left - o.left - 7;
    if (x2 - x1 < 12) return [];
    const y1 = p.top + p.height / 2 - o.top,
      y2 = q.top + q.height / 2 - o.top,
      k = (x2 - x1) * 0.5;
    return {
      cls,
      d: `M${n(x1)},${n(y1)} C${n(x1 + k)},${n(y1)} ${n(x2 - k)},${n(y2)} ${n(x2)},${n(y2)}`,
      tip: `${n(x2 + 7)},${n(y2)} ${n(x2 - 1)},${n(y2 - 4.5)} ${n(x2 - 1)},${n(y2 + 4.5)}`,
    };
  });
}

/* 每一项：画在哪个 <svg class="wires"> 里，连哪些 */
export function wires(all: { svg: Element; list: Link[] }[]) {
  const ways = all.map((x) => route(x.svg, x.list));
  // 晚一步再写：视角刚打开时，接着还要量卡片的位置，夹在中间写会多排一次版。画面出来之前就写好了
  queueMicrotask(() =>
    together(() => {
      all.forEach((x, i) => x.svg.isConnected && show(x.svg, Wires, ways[i]));
    }),
  );
}
