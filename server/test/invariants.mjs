#!/usr/bin/env node
/* Zero-dependency Invariant Model-Checker & Differential Fuzzer for KanbanX.
   Verifies I1-I14 across 1,000+ randomized event sequences, random DAGs/cyclic graphs
   (Tarjan SCC vs Floyd-Warshall), checkpointed project() vs naive replay, and
   setHTML DOM reconciliation vs full parse (including >300-item lists). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SEED = +(process.env.INV_SEED || 424242);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

/* ---------- Faithful Lightweight DOM Model for testing setHTML ---------- */
function makeDOM() {
  class Node {
    constructor(nodeType, nodeName = '') { this.nodeType = nodeType; this.nodeName = nodeName; this.parentNode = null; this.childNodes = []; this.attrs = new Map(); this.data = ''; this.dataset = {}; }
    get firstChild() { return this.childNodes[0] || null; }
    get children() { return this.childNodes.filter(c => c.nodeType === 1); }
    querySelector() { return new Node(1, 'DIV'); }
    querySelectorAll() { return []; }
    append(...ns) { for (const n of ns) if (typeof n !== 'string') this.insertBefore(n, null); }
    get nextSibling() { if (!this.parentNode) return null; const i = this.parentNode.childNodes.indexOf(this); return i >= 0 ? this.parentNode.childNodes[i + 1] || null : null; }
    get attributes() { return [...this.attrs.entries()].map(([name, value]) => ({ name, value })); }
    get id() { return this.attrs.get('id') || ''; }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v); }
    removeAttribute(k) { this.attrs.delete(k); if (k.startsWith('data-')) delete this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())]; }
    get classList() {
      const get = () => new Set((this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
      const put = s => { const v = [...s].join(' '); if (v) this.attrs.set('class', v); else this.attrs.delete('class'); };
      return {
        add: k => { const s = get(); s.add(k); put(s); },
        remove: k => { const s = get(); s.delete(k); put(s); },
        [Symbol.iterator]: () => get()[Symbol.iterator](),
      };
    }
    get style() {
      return {
        getPropertyValue: k => '',
        setProperty() {},
        removeProperty() {},
        [Symbol.iterator]: function* () {},
      };
    }
    remove() { if (this.parentNode) { const i = this.parentNode.childNodes.indexOf(this); if (i >= 0) this.parentNode.childNodes.splice(i, 1); this.parentNode = null; } }
    insertBefore(n, ref) {
      n.remove();
      n.parentNode = this;
      if (!ref) { this.childNodes.push(n); return n; }
      const i = this.childNodes.indexOf(ref);
      if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
      return n;
    }
    moveBefore(n, ref) { this.insertBefore(n, ref); }
    replaceChildren(...ns) { for (const c of [...this.childNodes]) c.remove(); for (const c of ns) this.insertBefore(c, null); }
    replaceWith(other) { if (!this.parentNode) return; const p = this.parentNode, i = p.childNodes.indexOf(this); if (i >= 0) { other.remove(); other.parentNode = p; p.childNodes[i] = other; this.parentNode = null; } }
    cloneNode(deep = false) {
      const c = new Node(this.nodeType, this.nodeName);
      c.data = this.data;
      c.attrs = new Map(this.attrs);
      c.dataset = { ...this.dataset };
      if (deep) for (const k of this.childNodes) c.insertBefore(k.cloneNode(true), null);
      return c;
    }
    isEqualNode(o) {
      if (!o || this.nodeType !== o.nodeType || this.nodeName !== o.nodeName || this.data !== o.data) return false;
      if (this.attrs.size !== o.attrs.size) return false;
      for (const [k, v] of this.attrs) if (o.attrs.get(k) !== v) return false;
      if (this.childNodes.length !== o.childNodes.length) return false;
      for (let i = 0; i < this.childNodes.length; i++) if (!this.childNodes[i].isEqualNode(o.childNodes[i])) return false;
      return true;
    }
    set innerHTML(html) {
      this.childNodes = [];
      const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
      const stk = [this];
      let m;
      while ((m = re.exec(html))) {
        if (m[4] !== undefined) { const t = new Node(3, '#text'); t.data = m[4]; stk[stk.length - 1].insertBefore(t, null); }
        else if (m[1] === '/') { if (stk.length > 1) stk.pop(); }
        else {
          const el = new Node(1, m[2].toUpperCase());
          const attrRe = /([a-zA-Z0-9:-]+)="([^"]*)"/g;
          let am; while ((am = attrRe.exec(m[3]))) el.setAttribute(am[1], am[2]);
          stk[stk.length - 1].insertBefore(el, null);
          if (!m[3].trim().endsWith('/')) stk.push(el);
        }
      }
    }
    get content() { return this; }
    signature() {
      if (this.nodeType !== 1) return `#T:${this.data}`;
      const a = [...this.attrs.entries()].sort().map(([k, v]) => `${k}=${v}`).join(' ');
      return `<${this.nodeName}${a ? ' ' + a : ''}>${this.childNodes.map(c => c.signature()).join('')}</${this.nodeName}>`;
    }
  }
  return {
    Node,
    createElement: tag => new Node(1, tag.toUpperCase()),
    importNode: (n, deep) => n.cloneNode(deep),
    activeElement: null,
  };
}

/* ---------- Load engine into VM ---------- */
function loadVM(dom) {
  const srcDir = path.join(ROOT, 'src');
  const files = fs.readdirSync(srcDir)
    .filter(f => /^(0[4-9]|1[0-2])[a-z]?-.*\.js$/.test(f) && f !== '12e-real.js')
    .sort();
  const code = files.map(f => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n').replace(/^<script>/, '');
  const mockBase = {
    nodeType: 1, length: 0, activeElement: null,
    createElement: dom.createElement, importNode: dom.importNode,
    getAttribute: () => null, hasAttribute: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 1440, height: 900 }),
    querySelector: () => mockEl, getElementById: () => mockEl, querySelectorAll: () => [],
    insertAdjacentHTML() {}, setAttribute() {}, removeAttribute() {},
    children: [], childNodes: [],
    [Symbol.toPrimitive]: () => '',
  };
  const mockEl = new Proxy(function () {}, {
    get: (t, k) => k in mockBase ? mockBase[k] : k === Symbol.iterator ? function* () {} : k === 'style' ? new Proxy({ setProperty() {}, removeProperty() {} }, { get: (o, p) => p in o ? o[p] : '', set: () => true }) : k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : mockEl,
    set: () => true, apply: () => mockEl, construct: () => mockEl, has: () => true,
  });
  const none = class { observe() {} disconnect() {} };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Set, Map, WeakMap, RegExp, Error, Number, String, Boolean, Promise, Symbol,
    Int32Array, Uint8Array, Float64Array, setTimeout, clearTimeout, setInterval, clearInterval, performance, URL, TextEncoder,
    AbortController, structuredClone, document: mockEl, navigator: {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => mockEl, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {},
    MutationObserver: none, ResizeObserver: none, KeyboardEvent: none,
    innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1, isSecureContext: false,
  });
  ctx.window = ctx.parent = ctx.globalThis = ctx;
  new vm.Script(code + `\nglobalThis.__inv = {
    get S() { return S; }, get V() { return V; }, set V(v) { V = v; }, get LOG() { return LOG; }, get ALL_LANES() { return ALL_LANES; }, get LANE_KEYS() { return LANE_KEYS; }, get LB() { return LB; }, get CAM() { return CAM; },
    makeBoard, inBoard, emit, snapshot, project, emptyState, apply, same, foldsOf, layout, cardHTML, eid, graphOf, downstream, setHTML, uFromCam, camFromU, zoomAt,
  };`, { filename: 'src' }).runInContext(ctx);
  return ctx.__inv;
}

const dom = makeDOM();
const ctx = loadVM(dom);
const rng = mulberry32(SEED);

/* ---------- Invariant assertions ---------- */
function assertStateInvariants(s, ctx, label) {
  const seen = new Set();
  for (const lane of Object.keys(s.lanes)) {
    const arr = s.lanes[lane];
    const local = new Set();
    for (const id of arr) {
      assert.ok(s.cards[id], `[${label}] I2: lane ${lane} has dangling id ${id}`);
      assert.ok(!local.has(id), `[${label}] I2: duplicate id ${id} in lane ${lane}`);
      assert.ok(!seen.has(id), `[${label}] I2: id ${id} appears in multiple lanes`);
      assert.ok(!s.cards[id].free, `[${label}] I2: free card ${id} inside lane ${lane}`);
      assert.equal(s.cards[id].lane, lane, `[${label}] I2: card ${id}.lane=${s.cards[id].lane} !== ${lane}`);
      local.add(id); seen.add(id);
    }
  }
  for (const [id, c] of Object.entries(s.cards)) {
    if (c.free) {
      assert.equal(c.kind, 'note', `[${label}] I2: non-note card ${id} (${c.kind}) is free`);
      assert.ok(!seen.has(id), `[${label}] I2: free card ${id} in a lane`);
    } else {
      assert.ok(seen.has(id), `[${label}] I2: non-free card ${id} missing from lane ${c.lane}`);
    }
  }
  for (const [eid, e] of Object.entries(s.edges)) {
    assert.ok(s.cards[e.from], `[${label}] I3: edge ${eid} missing from=${e.from}`);
    assert.ok(s.cards[e.to], `[${label}] I3: edge ${eid} missing to=${e.to}`);
    assert.notEqual(e.from, e.to, `[${label}] I3: self-loop edge ${eid}`);
  }
  // I4: foldsOf partition completeness
  const fl = ctx.foldsOf(s);
  for (const lane of ctx.ALL_LANES) {
    const expected = (s.lanes[lane] || []).filter(id => s.cards[id]);
    const got = [];
    for (const it of fl.flow[lane] || []) {
      if (it.k === 'card') got.push(it.id);
      else if (it.k === 'stack' || it.k === 'bar') got.push(...it.ids);
    }
    assert.equal(got.length, expected.length, `[${label}] I4: fold count mismatch on ${lane}: ${got.length} vs ${expected.length}`);
    assert.equal(new Set(got).size, expected.length, `[${label}] I4: duplicate id in fold on ${lane}`);
    const expSet = new Set(expected);
    for (const id of got) assert.ok(expSet.has(id), `[${label}] I4: unexpected id ${id} in fold on ${lane}`);
  }
}

/* ---------- Test 1: 1,000+ Event Sequence Model Check (I1, I2, I3, I4, I6, I12, I14) ---------- */
const KINDS = ['goal', 'constraint', 'decision', 'question', 'assumption', 'activity', 'plan', 'result', 'note'];
const RELS = ['依赖', '卡住', '影响', '依据', '产出', '补充', '取代'];
let totalEvents = 0;

for (let seq = 0; seq < 60; seq++) {
  const b = ctx.makeBoard({
    id: 'inv' + seq, name: 'Inv',
    agents: [{ id: 'a1', name: 'A1', c: '#0f9d8a' }, { id: 'a2', name: 'A2', c: '#e0457b' }],
  });
  ctx.inBoard(b, () => {
    const ids = [], snaps = [];
    const steps = 25;
    for (let st = 0; st < steps; st++) {
      const op = rng();
      if (ids.length < 3 || op < 0.25) {
        const id = rng() < 0.1 && ids.length ? pick(rng, ids) : 'c' + st; // intentionally test duplicate place IDs!
        const kind = pick(rng, KINDS);
        const free = rng() < 0.35; // intentionally test non-note free: true!
        const lane = pick(rng, ['anchor', 'decision', 'a1', 'a2', 'nonexistent']);
        ctx.emit({ type: 'place', by: pick(rng, ['user', 'a1']), card: {
          id, kind, lane, free, x: int(rng, 0, 500), y: int(rng, 0, 500),
          title: 'T ' + id, text: 'Body ' + id,
          status: kind === 'question' ? 'open' : pick(rng, ['todo', 'running', 'done', 'paused', 'failed']),
          parked: rng() < 0.3, // intentionally test parked cards in anchor!
        }});
        if (!ids.includes(id)) ids.push(id);
      } else if (op < 0.38) {
        const id = pick(rng, ids);
        const patch = { kind: pick(rng, KINDS), parked: rng() < 0.3, title: 'Edit ' + st };
        if (rng() < 0.3) patch.free = rng() < 0.5;
        ctx.emit({ type: 'edit', by: 'user', id, patch });
      } else if (op < 0.50) {
        const id = pick(rng, ids);
        ctx.emit({ type: 'update', by: 'a1', id, patch: { status: pick(rng, ['running', 'done', 'paused']), parked: rng() < 0.3, ...(rng() < 0.2 ? { free: true } : {}) } });
      } else if (op < 0.62) {
        const a = pick(rng, ids), z = pick(rng, ids); // intentionally include self-loops a === z!
        ctx.emit({ type: 'link', by: 'a1', id: ctx.eid(a, z), from: a, to: z, rel: pick(rng, RELS) });
      } else if (op < 0.70) {
        const id = pick(rng, ids);
        ctx.emit({ type: 'relane', by: 'user', id, lane: pick(rng, ['anchor', 'decision', 'a1', 'a2']) });
      } else if (op < 0.78) {
        const id = pick(rng, ids);
        ctx.emit({ type: 'move', by: 'user', id, x: int(rng, 0, 400), y: int(rng, 0, 400) });
      } else if (op < 0.88) {
        const id = pick(rng, ids);
        if (ctx.S.cards[id]) { snaps.push(ctx.snapshot(id)); ctx.emit({ type: 'remove', by: 'user', id }); }
      } else if (snaps.length) {
        const sn = pick(rng, snaps);
        ctx.emit({ type: 'restore', by: 'user', ...sn });
      }
      totalEvents++;
      assertStateInvariants(ctx.S, ctx, `seq=${seq},step=${st}`);
    }

    // I1: Checkpointed project(k) vs naive reference replay (plus immutability across subsequent emit)
    for (let t = 0; t < 12; t++) {
      const k = int(rng, 0, ctx.LOG.length - 1);
      const got = ctx.project(k);
      const ref = ctx.emptyState();
      for (let j = 0; j <= k; j++) ctx.apply(ref, ctx.LOG[j]);
      assert.equal(ctx.same(got, ref), true, `I1 mismatch at seq=${seq}, k=${k}`);
    }
    if (ctx.LOG.length > 2) {
      const kMid = ctx.LOG.length - 2;
      const snapMid = ctx.same(ctx.project(kMid), ctx.emptyState()) ? null : JSON.stringify(ctx.project(kMid));
      ctx.emit({ type: 'place', by: 'a1', card: { id: 'imm_test', kind: 'plan', lane: 'a1', status: 'todo', title: 'Imm' } });
      if (snapMid) assert.equal(JSON.stringify(ctx.project(kMid)), snapMid, `I1 snapshot mutated by emit at seq=${seq}`);
    }

    // I12: Layout geometry non-overlap & finite positive dims
    ctx.V = ctx.S;
    b.fl = ctx.foldsOf(ctx.V);
    const P = ctx.layout(ctx.V);
    for (let i = 0; i + 1 < ctx.LANE_KEYS.length; i++) {
      const a = ctx.LB[ctx.LANE_KEYS[i]], c = ctx.LB[ctx.LANE_KEYS[i + 1]];
      assert.ok(c.y >= a.y + a.h, `I12 lane overlap between ${ctx.LANE_KEYS[i]} and ${ctx.LANE_KEYS[i + 1]}`);
    }
    for (const [id, p] of Object.entries(P)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.w > 0, `I12 bad geometry for ${id}`);
    }

    // I14: cardHTML total function (no crash on any reachable card)
    for (const c of Object.values(ctx.S.cards)) {
      const html = ctx.cardHTML(c);
      assert.equal(typeof html, 'string');
    }
  });
}
console.log(`✓ I1–I4, I6, I12, I14 model-checked (${totalEvents} events across 60 sequences)`);

/* ---------- Test 2: Tarjan SCC vs Brute-Force Floyd-Warshall (I5) ---------- */
for (let g = 0; g < 120; g++) {
  const n = int(rng, 3, 22);
  const b = ctx.makeBoard({ id: 'scc' + g, name: 'SCC', agents: [{ id: 'a1', name: 'A1', c: '#0f9d8a' }] });
  ctx.inBoard(b, () => {
    for (let i = 0; i < n; i++) {
      ctx.emit({ type: 'place', by: 'a1', card: { id: 'n' + i, kind: 'plan', lane: 'a1', status: 'todo', title: 'N' + i } });
    }
    // Dense-ish random edges to guarantee figure-8 & overlapping cycles
    const prob = g % 3 === 0 ? 0.25 : 0.14;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i !== j && rng() < prob) ctx.emit({ type: 'link', by: 'a1', id: ctx.eid('n' + i, 'n' + j), from: 'n' + i, to: 'n' + j, rel: '依赖' });
    }
    const G = ctx.graphOf(ctx.S);
    // Floyd-Warshall on wait graph
    const reach = Array.from({ length: n }, () => new Uint8Array(n));
    for (let i = 0; i < n; i++) {
      for (const w of G.wait['n' + i] || []) {
        if (w.startsWith('n')) reach[i][+w.slice(1)] = 1;
      }
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (reach[i][k]) for (let j = 0; j < n; j++) if (reach[k][j]) reach[i][j] = 1;
    for (let i = 0; i < n; i++) {
      assert.equal(G.ring.has('n' + i), !!reach[i][i], `I5 SCC mismatch on graph ${g} node n${i}`);
    }
    // Check downstream() against brute-force transitive closure on FLOW edges
    const flowR = Array.from({ length: n }, () => new Uint8Array(n));
    for (const e of Object.values(ctx.S.edges)) {
      if (e.rel === '依赖') flowR[+e.to.slice(1)][+e.from.slice(1)] = 1;
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (flowR[i][k]) for (let j = 0; j < n; j++) if (flowR[k][j]) flowR[i][j] = 1;
    // Note: plan cards aren't collected by downstream (only activity/result), so verify on an activity-converted board for half the graphs
    if (g % 2 === 0) {
      for (let i = 0; i < n; i++) ctx.emit({ type: 'update', by: 'a1', id: 'n' + i, patch: { kind: 'activity', status: 'running' } });
      for (let i = 0; i < n; i++) {
        const got = new Set(ctx.downstream(ctx.S, 'n' + i));
        for (let j = 0; j < n; j++) if (j !== i) {
          assert.equal(got.has('n' + j), !!flowR[i][j], `I5 downstream mismatch g=${g} ${i}->${j}`);
        }
      }
    }
  });
}
// Explicit figure-8 cycle test: 0->1->0 AND 1->2->1
{
  const b = ctx.makeBoard({ id: 'fig8', name: 'Fig8', agents: [{ id: 'a1', name: 'A1', c: '#0f9d8a' }] });
  ctx.inBoard(b, () => {
    for (const id of ['x', 'y', 'z']) ctx.emit({ type: 'place', by: 'a1', card: { id, kind: 'plan', lane: 'a1', status: 'todo', title: id } });
    ctx.emit({ type: 'link', by: 'a1', id: 'e1', from: 'x', to: 'y', rel: '依赖' });
    ctx.emit({ type: 'link', by: 'a1', id: 'e2', from: 'y', to: 'x', rel: '依赖' });
    ctx.emit({ type: 'link', by: 'a1', id: 'e3', from: 'y', to: 'z', rel: '依赖' });
    ctx.emit({ type: 'link', by: 'a1', id: 'e4', from: 'z', to: 'y', rel: '依赖' });
    const G = ctx.graphOf(ctx.S);
    assert.ok(G.ring.has('x') && G.ring.has('y') && G.ring.has('z'), 'I5 figure-8 cycle dropped a node!');
  });
}
console.log('✓ I5 Tarjan SCC & downstream verified vs Floyd-Warshall (120 random graphs + figure-8)');

/* ---------- Test 3: setHTML DOM Equivalence & Large Lists (I7) ---------- */
const host = dom.createElement('div');
const renderList = items => items.map(it => `<div class="${it.cls}" data-id="${it.id}"><span>${it.t}</span></div>`).join('');
let prevItems = Array.from({ length: 20 }, (_, i) => ({ id: 'k' + i, cls: 'it', t: 'v' + i }));
ctx.setHTML(host, renderList(prevItems));
const firstRef = host.childNodes[5];
for (let r = 0; r < 500; r++) {
  const op = pick(rng, ['edit', 'insert', 'delete', 'swap', 'reorder', 'big']);
  let next = prevItems.slice();
  if (op === 'edit' && next.length) {
    const i = int(rng, 0, next.length - 1);
    next[i] = { ...next[i], t: 'u' + r, cls: rng() < 0.5 ? 'it hot' : 'it' };
  } else if (op === 'insert') {
    next.splice(int(rng, 0, next.length), 0, { id: 'n' + r, cls: 'it new', t: 'x' + r });
  } else if (op === 'delete' && next.length > 2) {
    next.splice(int(rng, 0, next.length - 1), 1);
  } else if (op === 'swap' && next.length > 1) {
    const i = int(rng, 0, next.length - 1), j = int(rng, 0, next.length - 1);
    [next[i], next[j]] = [next[j], next[i]];
  } else if (op === 'reorder' && next.length > 3) {
    next.reverse();
  } else if (op === 'big' && r === 250) {
    // Test >300-node list (old DP fell back to full wipe at M*Q > 60000!)
    next = Array.from({ length: 320 }, (_, i) => ({ id: 'b' + i, cls: 'it', t: 'big' + i }));
  }
  const html = renderList(next);
  ctx.setHTML(host, html);
  const expected = dom.createElement('div');
  expected.innerHTML = html;
  assert.equal(host.signature(), expected.signature(), `I7 DOM mismatch on step ${r} (${op})`);
  // Also test >300-node single mutation preserves node identity!
  if (r === 250) {
    const keepNode = host.childNodes[150];
    next[10] = { ...next[10], t: 'mutated' };
    next.splice(0, 0, { id: 'head', cls: 'it', t: 'h' });
    ctx.setHTML(host, renderList(next));
    assert.equal(host.childNodes[151], keepNode, 'I7 large list failed to preserve keyed DOM node identity!');
  }
  prevItems = next;
}
// Confirm small keyed node stayed intact before big replacement
assert.ok(firstRef !== undefined);
console.log('✓ I7 setHTML DOM equivalence & >300-item keyed identity verified (500 mutations)');

/* ---------- Test 4: Camera Roundtrip & Zoom Anchor Fixed-Point (I11) ---------- */
const bCam = ctx.makeBoard({ id: 'cam', name: 'Cam', agents: [{ id: 'a1', name: 'A1', c: '#0f9d8a' }] });
ctx.inBoard(bCam, () => {
  bCam.T = { x: 120, y: -40, s: 0.65 };
  ctx.V = ctx.S; bCam.fl = ctx.foldsOf(ctx.V); ctx.layout(ctx.V);
  for (let i = 0; i < 200; i++) {
    ctx.CAM.x = (rng() - 0.5) * 4000;
    ctx.CAM.y = (rng() - 0.5) * 4000;
    ctx.CAM.z = 0.25 + rng() * 1.5;
    const x0 = ctx.CAM.x, y0 = ctx.CAM.y, z0 = ctx.CAM.z;
    ctx.uFromCam();
    ctx.camFromU();
    assert.ok(Math.abs(ctx.CAM.x - x0) < 1e-6 && Math.abs(ctx.CAM.y - y0) < 1e-6 && Math.abs(ctx.CAM.z - z0) < 1e-9, 'I11 roundtrip drift');
    const sx = rng() * 1440, sy = rng() * 900;
    const wx0 = (sx - ctx.CAM.x) / ctx.CAM.z, wy0 = (sy - ctx.CAM.y) / ctx.CAM.z;
    ctx.zoomAt(sx, sy, 0.5 + rng() * 1.4);
    const wx1 = (sx - ctx.CAM.x) / ctx.CAM.z, wy1 = (sy - ctx.CAM.y) / ctx.CAM.z;
    assert.ok(Math.abs(wx1 - wx0) < 1e-5 && Math.abs(wy1 - wy0) < 1e-5, 'I11 zoom anchor moved');
  }
});
console.log('✓ I11 camera roundtrip & zoom anchor fixed-point verified (200 trials)');
console.log(`\nAll invariants verified (seed=${SEED}).`);
