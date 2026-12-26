import Tip from './Tip.svelte';
import { TERM } from '../../core/terms.ts';
import { clamp } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { whyOf } from './notes.ts';
import { show } from './show.svelte.ts';

/* ---------- 图标的名字：鼠标停一下就出现，比浏览器自带的快；连着看几个时马上出 ---------- */
export const HT = { el: null, t: 0 as Timer, off: 0 };

export function tipHide() {
  clearTimeout(HT.t);
  if (!$('#ht').hidden) {
    $('#ht').hidden = true;
    HT.off = performance.now();
  }
  HT.el = null;
}

function tipShow() {
  const el = HT.el,
    box = $('#ht');
  if (!el || !el.isConnected) return;
  const [, t, k] = el.dataset.tip.match(/^(.*?)(?:\s+([⌘⇧⌥⌫↵←→]+[\w+−]?|[A-Z]|Esc|\?))?$/);
  const why = el.dataset.why || whyOf(t) || TERM[t] || '';
  show(box, Tip, { t, k: k || '', why: why !== t ? why : '' });
  box.hidden = false;
  const r = el.getBoundingClientRect(),
    w = box.offsetWidth,
    h = box.offsetHeight,
    y = r.bottom + 8 + h > innerHeight - 8 ? r.top - h - 8 : r.bottom + 8;
  box.style.transform = `translate(${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8).toFixed(1)}px,${Math.max(8, y).toFixed(1)}px)`;
}

export function bindTips() {
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      const el = (e.target as any).closest && (e.target as any).closest('[title],[data-tip]');
      if (el === HT.el) return;
      tipHide();
      if (!el || ui.press) return;
      const t = el.getAttribute('title');
      if (t !== null) {
        el.dataset.tip = t;
        el.removeAttribute('title');
        if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', t);
      } // 换成自己的，浏览器那个就不再出来
      if (!el.dataset.tip) return;
      HT.el = el;
      HT.t = setTimeout(tipShow, performance.now() - HT.off < 400 ? 30 : 280);
    },
    true,
  );
  for (const k of ['pointerdown', 'wheel', 'keydown', 'blur'])
    addEventListener(k, tipHide, { capture: true, passive: true });
}
