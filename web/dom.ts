import { ui } from './state.ts';

const _DOM = Object.create(null);

const $id = (id) => (_DOM[id] && _DOM[id].isConnected ? _DOM[id] : (_DOM[id] = document.getElementById(id))); // 找过一次就记着；元素换掉了再找

export const $ = (s, r = document) => (r === document && /^#[\w-]+$/.test(s) ? $id(s.slice(1)) : r.querySelector(s));

export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const vp = () => $('#viewport');

export const vpRect = () => ui.viewRect || (ui.viewRect = vp().getBoundingClientRect());

/* =========================================================
   第 6 部分：鼠标、键盘、触屏，和主循环
   ========================================================= */
export const isTyping = () => {
  const a = document.activeElement;
  return !!a && ((/^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'range') || a.isContentEditable);
};
