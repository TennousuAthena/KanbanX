import { app, board } from '../../core/context.ts';
import { $, $$, vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { ui } from '../state.ts';

/* ---------- 换视图的动效 ----------
   只回答两件事：从哪边来，是不是同一张卡。
   方向跟着菜单的左右：点右边的，新内容从右边进，旧的往左边退；白板只在打开和关掉时露面，视图之间直接换。
   眼前看得见的卡，从它现在的位置移过去；看不见的就近淡入，不从画面外飞进来 */
const LENS_AT = ['board', 'run', 'stuck', 'todo', 'res'];

export const TAB_AT = ['act', 'know', 'check'];

export const lensAt = (k) => {
  const i = LENS_AT.indexOf(k);
  return i < 0 ? LENS_AT.length : i;
};

export const GLIDE = 'cubic-bezier(.3,0,.1,1)';

const SETTLE = 'cubic-bezier(.2,.8,.2,1)';

const UNITS = '[data-src],.ls-x,.sx-none,.td.end,.wires,.tc>h4,.tn-m';

export const unitsOf = (L) => $$(UNITS, L).filter((el) => !el.inert && !el.parentElement.closest(UNITS));

export const stillAll = (L) => L.getAnimations({ subtree: true }).forEach((a) => a.cancel());

export const wasGone = () => $$('#lens-was').forEach((g) => g.remove());

export const RIDE_MAX = 4; // 一次最多移几张，再多眼睛跟不过来

/* 这张卡眼下在白板上看得见吗：露出一半以上、大到认得出是哪张，才算 */
export function boardRect(key) {
  const [bid, id] = String(key || '').split('/'),
    p = board.pos[id],
    el = board.els[id];
  if (app.mode !== 'board' || bid !== board.id || !p || p.in || !el || !el.isConnected) return null;
  const q = el.getBoundingClientRect(),
    r = vpRect(),
    w = Math.min(q.right, r.right) - Math.max(q.left, r.left),
    h = Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top);
  return q.width >= 64 && w > 0 && h > 0 && w * h > q.width * q.height * 0.5 ? q : null;
}

/* “阻塞”里一行有好几张：左边那张才是它自己，右边跟着停下的等它到位再出来 */
export const cardIn = (el) => $(':scope>.sx-l', el) || el;

export const restIn = (el) => (el.matches('.sx') ? $$(':scope>.sx-c,:scope>.wires', el) : []);

/* 同一张卡：从 f 移到新位置；back 是原路退回。等比缩放，字不会被压扁；多出来的高度先裁着，快到位了再展开，路上不互相盖住 */
export function glide(el, f, back?, to = el.getBoundingClientRect()) {
  const s = f.width / to.width,
    cut = Math.max(-2, to.height - f.height / s),
    box = (c) => ({
      clipPath: `inset(${c < -2 ? c : -2}px ${c < -2 ? c : -2}px ${c.toFixed(1)}px ${c < -2 ? c : -2}px round 18px)`,
    });
  const far = {
      transform: `translate(${(f.left - to.left).toFixed(1)}px,${(f.top - to.top).toFixed(1)}px) scale(${s.toFixed(4)})`,
    },
    near = { transform: 'none' },
    D = back ? 300 : 420;
  el.style.transformOrigin = '0 0';
  el.animate(
    back
      ? [{ ...box(-48), easing: GLIDE }, { ...box(cut), offset: 0.5 }, box(cut)]
      : [box(cut), { ...box(cut), offset: 0.5, easing: SETTLE }, box(-48)],
    { duration: D, fill: back ? 'forwards' : 'backwards' },
  );
  return el.animate(
    back
      ? [
          { ...near, opacity: 1, easing: GLIDE },
          { ...far, opacity: 1, offset: 0.78 },
          { ...far, opacity: 0 },
        ]
      : [
          { ...far, opacity: 0, easing: 'ease-out' },
          { ...far, opacity: 1, offset: 0.2, easing: GLIDE },
          { ...near, opacity: 1 },
        ],
    { duration: D, fill: back ? 'forwards' : 'backwards' },
  );
}

/* 其余的跟着整块内容，从 dir 那边进来，或者往另一边退 */
export const drift = (el, dir, out, wait = 80) =>
  out
    ? el.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: `translateX(${-dir * 16}px)` },
        ],
        { duration: 130, easing: 'ease-in', fill: 'forwards' },
      )
    : el.animate(
        [
          { opacity: 0, transform: `translateX(${dir * 24}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, delay: wait, easing: SETTLE, fill: 'backwards' },
      );

export function lensEnter(dir, from, o: Record<string, any> = {}) {
  const L = $('#lens'),
    my = ui.lensSeq;
  if (CALM) return;
  const allU = unitsOf(L);
  if (allU.length > 16) {
    // 卡片过多时只动画容器整体，避免同时创建上百个 WAAPI 图层
    const body = $('.ls-b', L);
    if (o.cover) L.animate([{ backgroundColor: 'transparent' }, {}], { duration: 140, easing: 'ease-out' });
    if (body) drift(body, dir, false, 0);
    return;
  }
  let n = 0;
  const U = allU.map((el) => {
    const r = n < RIDE_MAX && el.dataset.src && from(el.dataset.src);
    if (r) n++;
    return [el, r, r && cardIn(el).getBoundingClientRect()];
  }); // 位置先全部量完再开始动，量一张动一张会逼着浏览器一遍遍重排
  if (o.cover) L.animate([{ backgroundColor: 'transparent' }, {}], { duration: 140, easing: 'ease-out' });
  if (!o.head)
    $('.ls-hd', L).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 60, fill: 'backwards' });
  L.classList.add('mv');
  setTimeout(() => {
    if (my === ui.lensSeq) L.classList.remove('mv');
  }, 460);
  for (const [el, r, to] of U) {
    // 移过来的先走，其余的等路让开了再补上
    if (el.matches('.wires')) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: n ? 320 : 160, fill: 'backwards' });
      continue;
    }
    if (!r) {
      drift(el, dir, false, n && !el.matches('.ls-x') ? 190 : 80);
      continue;
    }
    glide(cardIn(el), r, false, to);
    for (const x of restIn(el))
      x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 280, fill: 'backwards' });
  }
}

/* 换之前留一份旧画面用来淡出，顺手记下每张卡刚才在哪 */
export function lensShot() {
  const L = $('#lens'),
    srcEls = $$('[data-src]', L);
  if (srcEls.length > 20) {
    wasGone();
    return { at: {}, g: null };
  }
  const at = {};
  srcEls.forEach((el) => {
    const r = cardIn(el).getBoundingClientRect(),
      k = el.dataset.src;
    if (!el.inert && r.width && r.bottom > 0 && r.top < innerHeight && !at[k]) at[k] = r;
  });
  wasGone();
  const g = L.cloneNode(true);
  g.id = 'lens-was';
  g.inert = true;
  g.removeAttribute('tabindex');
  L.after(g);
  g.scrollTop = L.scrollTop;
  return { at, g };
}

export function lensLeave({ g }, dir) {
  if (!g) return;
  const b = $('.ls-b', g);
  g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
  if (b) drift(b, dir, true);
  setTimeout(() => g.remove(), 150);
}

/* 同一个视图里换一页：只动内容，标题留在原处 */
export function lensSwap(dir, fn) {
  if (CALM || !ui.lens) {
    fn();
    return;
  }
  const shot = lensShot(),
    hd = $('.ls-hd', shot.g);
  if (hd) hd.style.visibility = 'hidden';
  ui.lensSeq++;
  fn();
  stillAll($('.ls-b', $('#lens')));
  lensLeave(shot, dir);
  lensEnter(dir, (k) => shot.at[k], { head: 1 });
}
