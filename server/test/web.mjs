/* 在 Node 里加载网页的模块（.ts、.svelte）。没有真的页面，用一个什么都答应的替身垫着 */
import { createServer } from 'vite';

export async function loadWeb(files, dom) {
  const base = {
    nodeType: 1,
    length: 0,
    activeElement: null,
    ...dom,
    getAttribute: () => null,
    hasAttribute: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1440, bottom: 900, width: 1440, height: 900 }),
    querySelector: () => el,
    getElementById: () => el,
    querySelectorAll: () => [],
    insertAdjacentHTML() {},
    setAttribute() {},
    removeAttribute() {},
    children: [],
    childNodes: [],
    [Symbol.toPrimitive]: () => '',
  };
  const style = new Proxy(
    { setProperty() {}, removeProperty() {} },
    { get: (o, p) => (p in o ? o[p] : ''), set: () => true },
  );
  const el = new Proxy(function () {}, {
    get: (_, k) =>
      k in base
        ? base[k]
        : k === Symbol.iterator
          ? function* () {}
          : k === 'style'
            ? style
            : k === 'classList'
              ? { add() {}, remove() {}, toggle() {}, contains: () => false }
              : el,
    set: () => true,
    apply: () => el,
    construct: () => el,
    has: () => true,
  });
  const none = class {
    observe() {}
    disconnect() {}
  };
  Object.assign(globalThis, {
    window: globalThis,
    document: el,
    parent: globalThis,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => el,
    requestAnimationFrame: () => 0,
    addEventListener() {},
    removeEventListener() {},
    MutationObserver: none,
    ResizeObserver: none,
    KeyboardEvent: none,
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
    isSecureContext: false,
  });
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  });
  const L = await Promise.all(files.map((f) => vite.ssrLoadModule('/' + f)));
  const M = new Proxy({}, { get: (_, k) => (L.find((m) => k in m) || {})[k], has: (_, k) => L.some((m) => k in m) }); // 每次现取：board 会换
  const { page } = await vite.ssrLoadModule('/core/page.ts');
  page.dressBoard = (b) => {
    b.dom = { el, frames: el, edges: el, hot: el, cards: el, sheet: el, hd: el };
  };
  return { M, close: () => vite.close() };
}
