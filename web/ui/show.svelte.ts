/* =========================================================
   把组件放进一块元素里。
   m 是算好的纯数据：和上次一样就整个跳过，不一样时只改变了的那几处，
   所以 agent 一直在更新，图片、视频、动画、光标也不会从头来
   ========================================================= */
import { flushSync, mount, unmount, type Component } from 'svelte';

class Slot<M> {
  C: Component<{ m: M }>;
  m = $state.raw() as M;
  key: string;
  app: Record<string, unknown> = {};
  constructor(C: Component<{ m: M }>, m: M, key: string) {
    this.C = C;
    this.m = m;
    this.key = key;
  }
}
const SLOTS = new WeakMap<Element, Slot<any>>();

/* 一次要画很多块时包在里面：全部画完再一起生效，不必画一块停一次 */
let depth = 0;
export function together(fn: () => void) {
  depth++;
  try {
    fn();
  } finally {
    if (!--depth) flushSync();
  }
}
const settle = () => {
  if (!depth) flushSync();
};

/* 返回内容有没有真的变 */
export function show<M>(el: Element, C: Component<{ m: M }>, m: M): boolean {
  const key = JSON.stringify(m),
    old = SLOTS.get(el);
  if (old && old.C === C) {
    if (old.key === key) return false;
    old.key = key;
    old.m = m;
    settle();
    return true;
  }
  clear(el);
  const s = new Slot(C, m, key);
  s.app = mount(C, {
    target: el,
    props: {
      get m() {
        return s.m;
      },
    },
  });
  SLOTS.set(el, s);
  settle(); // 挂上去时要做的事（排版、对焦）马上做完，后面才量得准高度
  return true;
}

/* 收走组件，元素空出来 */
export function clear(el: Element) {
  const s = SLOTS.get(el);
  if (s) {
    unmount(s.app);
    SLOTS.delete(el);
  }
  el.textContent = '';
}
