#!/usr/bin/env node
/* Zero-dependency KanbanX engine & patcher benchmark.
   Usage:
     node scripts/bench.mjs
     node scripts/bench.mjs --save /tmp/kanbanx-baseline.json
     node scripts/bench.mjs --compare /tmp/kanbanx-baseline.json */
import fs from 'node:fs';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const saveIdx = args.indexOf('--save');
const cmpIdx = args.indexOf('--compare');
const savePath = saveIdx >= 0 ? args[saveIdx + 1] : null;
const cmpPath = cmpIdx >= 0 ? args[cmpIdx + 1] : null;

const files = fs.readdirSync('src')
  .filter(f => /^(0[4-9]|1[0-2])[a-z]?-.*\.js$/.test(f) && f !== '12e-real.js')
  .sort();

function mockEl() {
  const s = new Proxy({}, { get: () => '', set: () => true });
  const fn = () => mockEl();
  return new Proxy(fn, {
    get(t, k) {
      if (k === 'style') return s;
      if (k === 'classList') return { add(){}, remove(){}, toggle(){}, contains(){ return false; } };
      if (k === 'dataset') return {};
      if (k === 'children' || k === 'childNodes') return [];
      if (k === 'offsetWidth' || k === 'offsetHeight' || k === 'clientWidth' || k === 'clientHeight' || k === 'scrollWidth' || k === 'scrollHeight') return 100;
      if (k === 'getBoundingClientRect') return () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 });
      if (k === 'querySelectorAll') return () => [];
      if (k === 'querySelector' || k === 'getElementById' || k === 'createElement' || k === 'createElementNS' || k === 'createDocumentFragment' || k === 'createTextNode' || k === 'cloneNode') return () => mockEl();
      if (k === 'closest') return () => null;
      if (k === 'setAttribute' || k === 'removeAttribute' || k === 'appendChild' || k === 'removeChild' || k === 'addEventListener' || k === 'removeEventListener' || k === 'remove' || k === 'insertBefore' || k === 'replaceChild' || k === 'focus' || k === 'blur' || k === 'append' || k === 'prepend' || k === 'insertAdjacentHTML') return () => {};
      if (k === 'innerHTML' || k === 'textContent' || k === 'value') return '';
      if (k === Symbol.toPrimitive) return () => '';
      return undefined;
    },
    set() { return true; },
  });
}

const doc = mockEl();
const noop = () => {};
const ctx = vm.createContext({
  console, Math, Date, JSON, Object, Array, Set, Map, WeakMap, RegExp, Error, Number, String, Boolean, Promise, Symbol,
  Int32Array, Uint8Array, Float64Array, setTimeout, clearTimeout, setInterval, clearInterval, performance, URL, URLSearchParams,
  innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2,
  addEventListener: noop, removeEventListener: noop,
  location: { search: '', hash: '', protocol: 'file:', href: 'file:///demo.html', pathname: '/demo.html', origin: 'null' },
  history: { replaceState: noop, pushState: noop },
  matchMedia: () => ({ matches: false, addEventListener: noop }),
  navigator: { userAgent: 'Mac', clipboard: { writeText: async () => {} } },
  document: doc,
  getComputedStyle: () => new Proxy({}, { get: () => '' }),
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  requestAnimationFrame: () => 0, cancelAnimationFrame: noop,
  ResizeObserver: class { observe(){} disconnect(){} },
  MutationObserver: class { observe(){} disconnect(){} },
  EventSource: class { close(){} },
  CSS: { escape: s => s },
});
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
for (const f of files) {
  let code = fs.readFileSync('src/' + f, 'utf8');
  if (code.startsWith('<script>')) code = code.slice(8);
  vm.runInContext(code, ctx, { filename: f });
}

const results = vm.runInContext(`
(() => {
  const b = makeBoard({ id: 'bench', name: 'Bench', agents: [
    { id: 'a1', name: 'Agent 1', role: 'Dev', color: '#5b6ee1' },
    { id: 'a2', name: 'Agent 2', role: 'QA', color: '#2a9d8f' },
    { id: 'a3', name: 'Agent 3', role: 'Ops', color: '#e76f51' },
    { id: 'a4', name: 'Agent 4', role: 'PM', color: '#e9c46a' },
  ]});
  return inBoard(b, () => {
    SEEDING = true;
    const ids = [];
    for (let i = 0; i < 200; i++) {
      const a = AGENT_IDS[i % 4];
      const kind = i < 3 ? 'goal' : i % 11 === 0 ? 'question' : i % 7 === 0 ? 'result' : 'plan';
      const id = 'c' + i;
      ids.push(id);
      emit({ type: 'place', card: {
        id, kind, title: 'Card title number ' + i, agent: a,
        status: i % 5 === 0 ? 'done' : i % 3 === 0 ? 'running' : 'queued',
        summary: 'Summary text for card ' + i + ' with **bold** and \`code\`',
        steps: [{ text: 'step 1', done: true }, { text: 'step 2', done: false }, { text: 'step 3', done: false }],
        metrics: [{ k: 'p99', v: (i * 3) + 'ms' }],
        options: kind === 'question' ? [{ label: 'A', detail: 'a' }, { label: 'B', detail: 'b' }] : undefined,
        criteria: i < 2 ? [{ id: 'cr' + i, text: 'Criterion ' + i, owner: a }] : undefined,
        lane: kind === 'goal' ? 'anchor' : kind === 'question' ? 'decision' : a,
        unread: i % 4 === 0,
      }});
    }
    for (let i = 10; i < 200; i++) {
      if (i % 2 === 0) emit({ type: 'link', id: eid(ids[i - 3], ids[i], '依赖'), from: ids[i - 3], to: ids[i], rel: '依赖' });
      if (i % 4 === 0) emit({ type: 'link', id: eid(ids[i - 5], ids[i], '产出'), from: ids[i - 5], to: ids[i], rel: '产出' });
    }
    for (let i = 0; i < 120; i++) {
      emit({ type: 'comment', tid: 'th' + i, card: ids[i % 150], by: 'user', text: 'msg ' + i });
      if (i % 2) emit({ type: 'thread', tid: 'th' + i, patch: { status: 'resolved' } });
    }
    for (let i = 0; i < 100; i++) {
      emit({ type: 'tell', nid: 'tl' + i, id: ids[i % 120], by: AGENT_IDS[i % 4], k: 'way', text: 'Update ' + i });
    }
    for (let i = 0; i < 2000; i++) {
      emit({ type: 'update', id: ids[i % 200], patch: { summary: 'Updated summary ' + i, progress: (i % 100) / 100 }});
    }
    SEEDING = false;
    V = S;
    B.fl = foldsOf(V);
    const L0 = layout(V);
    B.L = L0;
    for (const [k, v] of Object.entries(L0.P || L0.pos || {})) VIS[k] = { x: v.x, y: v.y };
    const cards = Object.values(S.cards);
    const edges = Object.values(S.edges);

    const out = {};
    function bench(name, iters, fn) {
      for (let i = 0; i < Math.min(5, iters); i++) fn();
      const samples = [];
      for (let r = 0; r < 5; r++) {
        const t0 = performance.now();
        for (let i = 0; i < iters; i++) fn();
        samples.push((performance.now() - t0) / iters);
      }
      samples.sort((a, c) => a - c);
      out[name] = samples[2]; // median ms/op
    }

    bench('project_end', 15, () => project(LOG.length - 1));
    bench('project_scrub20', 5, () => { for (let k = LOG.length - 20; k < LOG.length; k++) project(k); });
    bench('project_random', 15, () => project(1300));
    bench('graphOf_cached', 2000, () => graphOf(S));
    bench('graphOf_uncached', 40, () => { B.gr = null; graphOf(S); });
    bench('foldsOf_cached', 50, () => foldsOf(S));
    bench('layout_cached', 50, () => layout(S));
    bench('inboxItems', 100, () => inboxItems(S));
    bench('agentSummary_x4', 80, () => { for (const a of AGENT_IDS) agentSummary(S, a); });
    bench('around_x200', 25, () => { for (const c of cards) around(c); });
    bench('cardHTML_x200', 10, () => { for (const c of cards) cardHTML(c); });
    bench('inBoard_self_x1000', 30, () => { for (let i = 0; i < 1000; i++) inBoard(b, () => 1); });
    bench('clone_state', 15, () => clone(S));
    const S2 = clone(S);
    bench('same_equal_state', 20, () => same(S, S2));
    bench('downstream_x200', 15, () => { for (const id of ids) downstream(S, id); });
    bench('route_all_edges', 20, () => {
      if (typeof routeCtx === 'function') {
        const rc = routeCtx();
        for (const e of edges) route(e, rc);
      } else {
        for (const e of edges) route(e);
      }
    });
    if (typeof cardSig === 'function') {
      bench('syncCheck_0dirty_x200', 500, () => {
        const ix = idxOf(V), g = graphOf(V), bk = '0|null|1|0|';
        for (let i = 0; i < cards.length; i++) cardSig(cards[i], ix, g, bk);
      });
    } else {
      bench('syncCheck_0dirty_x200', 25, () => { for (const c of cards) around(c); });
    }
    return {
      meta: { events: LOG.length, cards: cards.length, edges: edges.length, threads: Object.keys(S.threads).length, tells: Object.keys(S.tells).length },
      metrics: out,
    };
  });
})();
`, ctx);

// Also measure src/ LOC & demo.html size
const srcFiles = fs.readdirSync('src').filter(f => /^[0-9]/.test(f));
let totalLines = 0, jsLines = 0;
for (const f of srcFiles) {
  const txt = fs.readFileSync('src/' + f, 'utf8');
  const lines = txt.split('\n').length - (txt.endsWith('\n') ? 1 : 0);
  totalLines += lines;
  if (f.endsWith('.js')) jsLines += lines;
}
results.meta.srcLines = totalLines;
results.meta.jsLines = jsLines;
results.meta.demoBytes = fs.existsSync('demo.html') ? fs.statSync('demo.html').size : 0;

if (savePath) {
  fs.writeFileSync(savePath, JSON.stringify(results, null, 2));
  console.log('Saved baseline to', savePath);
}

const base = cmpPath && fs.existsSync(cmpPath) ? JSON.parse(fs.readFileSync(cmpPath, 'utf8')) : null;
console.log(`KanbanX Bench — events=${results.meta.events}, cards=${results.meta.cards}, edges=${results.meta.edges}, src=${totalLines}L (js=${jsLines}L), demo=${(results.meta.demoBytes / 1024).toFixed(1)}KB`);
console.log('metric'.padEnd(24), 'ms/op'.padStart(10), base ? 'base'.padStart(10) + 'speedup'.padStart(10) : '');
let prod = 1, cnt = 0;
for (const [k, v] of Object.entries(results.metrics)) {
  if (base && base.metrics[k] != null) {
    const bv = base.metrics[k];
    const sp = bv / Math.max(v, 1e-6);
    prod *= sp; cnt++;
    console.log(k.padEnd(24), v.toFixed(4).padStart(10), bv.toFixed(4).padStart(10), (sp.toFixed(1) + 'x').padStart(10));
  } else {
    console.log(k.padEnd(24), v.toFixed(4).padStart(10));
  }
}
if (cnt > 0) console.log('GEOMEAN SPEEDUP:'.padEnd(46), (Math.pow(prod, 1 / cnt).toFixed(1) + 'x').padStart(10));
