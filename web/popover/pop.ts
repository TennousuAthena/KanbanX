import { app, board } from '../../core/context.ts';
import { clamp } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { box } from '../canvas/motion.ts';
import { $, vpRect } from '../dom.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';

/* 弹层跟着卡片走。o 是打开的这一个：
   key 再点一次就关；cls 样式；side 摆在旁边还是下面；anchor 跟着谁；
   C、m 是里面的组件和数据，内容会一直变的改用 draw 自己画 */
export function openPop(o) {
  if (app.inBack) return null;
  if (ui.popClosed.key === o.key && performance.now() - ui.popClosed.t < 350) {
    ui.popClosed.key = '';
    return null;
  } // 再点一次就是关
  closePop();
  const el = $('#pop');
  el.className = o.cls;
  el.hidden = false;
  board.pop = o;
  if (o.draw) o.draw();
  else show(el, o.C, o.m);
  placePop();
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130 });
  return el;
}

/* 做了决定：收起输入框和弹层 */
export function leaveForm() {
  if (document.activeElement) (document.activeElement as any).blur();
  closePop();
}

export function closePop() {
  if (!board.pop) return;
  board.pop = null;
  const el = $('#pop');
  if (el.contains(document.activeElement)) (document.activeElement as any).blur();
  el.hidden = true;
  clear(el);
}

export function anchorRect(a) {
  if (a.card) {
    const b = box(a.card);
    return b && { x: b.x * CAM.z + CAM.x, y: b.y * CAM.z + CAM.y, w: b.w * CAM.z, h: b.h * CAM.z };
  }
  if (a.lane) {
    const h = board.frameEls[a.lane].hd.getBoundingClientRect(),
      r = vpRect();
    return { x: h.left - r.left, y: h.top - r.top, w: h.width, h: h.height };
  }
  return { x: a.x * CAM.z + CAM.x, y: a.y * CAM.z + CAM.y, w: 0, h: 0 };
}

export function placePop() {
  const b = anchorRect(board.pop.anchor);
  if (!b) {
    closePop();
    return;
  }
  const el = $('#pop'),
    r = vpRect(),
    w = el.offsetWidth,
    h = el.offsetHeight,
    m = 8;
  let x, y;
  if (board.pop.side === 'side') {
    x = b.x + b.w + 14;
    if (x + w > r.width - m) x = b.x - w - 14;
    if (x < m) x = clamp(b.x + b.w - w * 0.5, m, r.width - w - m);
    y = b.y + (board.pop.dy || 0) * CAM.z;
  } else {
    x = b.x;
    y = b.y + b.h + 7;
    if (y + h > r.height - m) y = b.y - h - 7;
  }
  x = clamp(x, m, Math.max(m, r.width - w - m));
  y = clamp(y, m, Math.max(m, r.height - h - m));
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  if (el._t !== t) {
    el.style.transform = t;
    el._t = t;
  }
}

export const worldOf = (cx, cy) => {
  const r = vpRect();
  return { x: (cx - r.left - CAM.x) / CAM.z, y: (cy - r.top - CAM.y) / CAM.z };
};

export const under = (el) => {
  const b = el.getBoundingClientRect();
  return worldOf(b.left, b.bottom);
};
