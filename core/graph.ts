import { what } from './cards.ts';
import { board, LANE_VER, nameOf, nowView } from './context.ts';
import { etaOf } from './eta.ts';
import { kindInfo } from './labels.ts';
import { agentOf, idxOf } from './lookup.ts';
import { isTask } from './state.ts';
import { fmtDur, fmtEta, MIN } from './time.ts';
import type { State } from './types.ts';

/* ---------- 顺着连线往后找：O(V+E) 用 graphOf 索引 ---------- */
const FLOW = { 影响: 1, 产出: 1, 依据: 1, 依赖: -1 };

export function downstream(s: State, id) {
  const ix = idxOf(s),
    cache = ix.dsCache,
    hit = cache[id];
  if (hit) return hit;
  const g = graphOf(s),
    out = [],
    seen = new Set([id]),
    q = [id];
  for (let qi = 0; qi < q.length; qi++) {
    const x = q[qi],
      adj = g.down[x];
    if (!adj) continue;
    for (let i = 0; i < adj.length; i++) {
      const { e, id: nx } = adj[i];
      if (!FLOW[e.rel] || seen.has(nx)) continue;
      const c = s.cards[nx];
      if (!c) continue;
      seen.add(nx);
      if (c.kind === 'activity' || c.kind === 'result') {
        out.push(nx);
        q.push(nx);
      }
    }
  }
  return (cache[id] = out);
}

/* =========================================================
   谁在等谁、源头是什么、哪些事要告诉你。
   全部从卡片和它们的关系推出来，不另外存一份，所以永远和白板一致
   ========================================================= */
export const openTask = (c) => !!c && isTask(c) && c.status !== 'done';

export const isAsk = (c) => !!c && c.kind === 'question' && c.status === 'open';

/* 关系有前有后：前面的变了，后面的跟着变。依赖和取代是从后往前指的，其余从前往后 */
const BACKWARD = { 依赖: 1, 取代: 1 };

export const causeOf = (e) => (BACKWARD[e.rel] ? e.to : e.from);

export const fruitOf = (e) => (BACKWARD[e.rel] ? e.from : e.to);

/* 同一种关系，站在两头各怎么说：[说前面那张, 说后面那张] */
export const SAY_REL = {
  依赖: ['前置任务', '依赖本项'],
  卡住: ['前置决策', '依赖本项'],
  影响: ['遵循此项', '遵循本项'],
  依据: ['参考此项', '参考本项'],
  产出: ['由此项产出', '由本项产出'],
  补充: ['补充说明', '由本项补充'],
  取代: ['由本项取代', '取代本项'],
};

/* 动不了的几种原因。前面几种你动手就能解开，后面两种只能等 */
export const SRC = {
  ask: ['question', '待决策'],
  need: ['need', '待提供'],
  fail: ['failed', '出错'],
  loop: ['loop', '循环依赖'],
  quiet: ['eta', '无进展'],
  off: ['paused', '已暂停'],
  paused: ['paused', '已暂停'],
  ext: ['ext', '等待外部'],
  parked: ['park', '已搁置'],
};

export const SRC_RANK = { ask: 0, need: 0, fail: 0, loop: 0, quiet: 0, off: 1, paused: 1, ext: 2, parked: 3 };

export const troubleOf = (s: State, c) =>
  !c
    ? ''
    : c.kind === 'question'
      ? isAsk(c)
        ? c.need
          ? 'need'
          : 'ask'
        : ''
      : !openTask(c)
        ? ''
        : c.parked
          ? 'parked'
          : c.status === 'failed'
            ? 'fail'
            : c.ext
              ? 'ext'
              : c.status === 'paused'
                ? 'paused'
                : c.quietAt && c.status === 'running' && !(s.meta[agentOf(c)] || {}).paused
                  ? 'quiet'
                  : '';

/* 整块看板的关系算一次，WeakMap 按 (s, s._rev) 缓存，快照间永不串味 */
const GR_CACHE = new WeakMap();

export function graphOf(s = board.view) {
  const rev = s._rev || 0,
    hit = GR_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER) return hit.g;
  const C = s.cards,
    G = {
      up: {},
      down: {},
      wait: {},
      held: {},
      roots: {},
      by: {},
      src: [],
      normal: [],
      stuck: new Set(),
      ring: new Set(),
    },
    add = (m, k, v) => {
      (m[k] || (m[k] = [])).push(v);
    };
  for (const id in s.edges) {
    const e = s.edges[id],
      a = causeOf(e),
      b = fruitOf(e);
    if (!C[a] || !C[b] || a === b) continue;
    add(G.up, b, { e, id: a });
    add(G.down, a, { e, id: b });
  }
  const hold = (id, by) => {
    const w = G.wait[id] || (G.wait[id] = []);
    if (!w.includes(by)) {
      w.push(by);
      add(G.held, by, id);
    }
  };
  for (const id in C) {
    const c = C[id];
    if (!openTask(c)) continue;
    if (c.status !== 'running')
      for (const { e, id: x } of G.up[id] || [])
        if (e.rel === '依赖' ? openTask(C[x]) || isAsk(C[x]) : e.rel === '卡住' && isAsk(C[x])) hold(id, x);
    if (c.waitFor && isAsk(C[c.waitFor])) hold(id, c.waitFor);
    const a = agentOf(c);
    if (a && s.meta[a] && s.meta[a].paused) hold(id, '@' + a); // @ 开头的是整个 agent 停着
  }
  // 互相等：Tarjan SCC（O(V+E)），不漏任何相交环（8 字环等）
  const idx = new Map(),
    low = new Map(),
    onS = new Set(),
    stk = [],
    inLoop = G.ring,
    src = [];
  let next = 0;
  const tarjan = (v) => {
    idx.set(v, next);
    low.set(v, next);
    next++;
    stk.push(v);
    onS.add(v);
    for (const w of G.wait[v] || []) {
      if (!C[w]) continue;
      if (!idx.has(w)) {
        tarjan(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onS.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do {
        w = stk.pop();
        onS.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1 || (comp.length === 1 && (G.wait[v] || []).includes(v))) {
        comp.sort();
        comp.forEach((y) => inLoop.add(y));
        src.push({ id: '~' + comp[0], k: 'loop', ids: comp, at: Math.max(...comp.map((y) => C[y].at || 0)) });
      }
    }
  };
  for (const id in G.wait) if (C[id] && !idx.has(id)) tarjan(id);
  for (const id in C) {
    const k = troubleOf(s, C[id]);
    if (k)
      src.push({
        id,
        k,
        at: C[id].quietAt || (C[id].ext || {}).since || (k === 'ask' || k === 'need' ? C[id].at : C[id].upd),
      });
  }
  for (const a of board.agentIds)
    if (s.meta[a] && s.meta[a].paused && G.held['@' + a])
      src.push({ id: '@' + a, k: 'off', lane: a, at: s.meta[a].at || 0 });
  // 从每个源头往后数：它卡着谁，隔着几层
  for (const x of src) {
    const q = x.ids ? x.ids.slice() : [x.id],
      got = new Map<string, number>(q.map((id) => [id, x.ids ? 1 : 0]));
    x.out = (x.ids || []).map((id) => ({ id, from: x.id, d: 1 }));
    for (let qi = 0; qi < q.length; qi++) {
      const id = q[qi];
      for (const n of G.held[id] || [])
        if (!got.has(n)) {
          got.set(n, got.get(id) + 1);
          x.out.push({ id: n, from: id, d: got.get(id) + 1 });
          q.push(n);
        }
    }
    x.out.forEach((o) => {
      (G.roots[o.id] || (G.roots[o.id] = new Set())).add(x.id);
    });
  }
  for (const x of src) {
    x.solo = x.out.filter((o) => G.roots[o.id].size === 1).length;
    x.out.forEach((o) => G.stuck.add(o.id));
    if (C[x.id] && isTask(C[x.id])) G.stuck.add(x.id);
    G.by[x.id] = x;
  }
  G.src = src
    .filter((x) => !(x.k === 'parked' && (G.roots[x.id] || !x.out.length)) && !(x.k === 'paused' && G.roots[x.id]))
    .sort((a, b) => SRC_RANK[a.k] - SRC_RANK[b.k] || b.solo - a.solo || b.out.length - a.out.length || a.at - b.at);
  for (const id in G.wait) if (!G.roots[id] && !inLoop.has(id)) G.normal.push(id);
  GR_CACHE.set(s, { rev, lv: LANE_VER, g: G });
  return (board.gr = G);
}

/* 源头叫什么、为什么停着，说成一句话 */
export const srcName = (s: State, x) =>
  x.k === 'loop'
    ? x.ids
        .slice(0, 2)
        .map((id) => `「${what(s.cards[id])}」`)
        .join('和')
    : x.lane
      ? nameOf(x.lane)
      : `「${what(s.cards[x.id])}」`;

export const extText = (x, now = nowView()) =>
  `${x.who}${x.what ? (/[A-Za-z0-9]$/.test(x.who) ? ' ' : '') + x.what : ''}` +
  (x.eta ? (x.eta > now ? `，预计${fmtEta(x.eta)}有结果` : `，已超过预计时间`) : '');

/* 等的那件事现在怎样了，三四个字 */
export function stateOf(s: State, id) {
  if (id[0] === '@') return '已暂停';
  if (graphOf(s).ring.has(id)) return '循环依赖';
  const c = s.cards[id],
    k = troubleOf(s, c);
  if (k)
    return {
      ask: '待决策',
      need: '待提供',
      fail: '出错',
      ext: '等待外部',
      paused: '已暂停',
      quiet: '无进展',
      parked: '已搁置',
    }[k];
  if (c.kind !== 'activity' && c.kind !== 'plan') return kindInfo(c)[1];
  if (c.status === 'done') return '已完成';
  if (c.kind === 'activity') {
    const t = etaOf(c);
    return c.status === 'waiting' ? '等待决策' : t > MIN ? `剩余约 ${fmtDur(t)}` : '进行中';
  }
  return graphOf(s).wait[id] ? '等待中' : '待开始';
}

/* 从 a 往前找，会不会等到 b：再加一条“b 等 a”就成了互相等 */
export function reaches(s: State, a, b) {
  const g = graphOf(s),
    q = [a],
    got = new Set(q);
  for (let qi = 0; qi < q.length; qi++) {
    const x = q[qi];
    if (x === b) return true;
    for (const e of g.up[x] || [])
      if ((e.e.rel === '依赖' || e.e.rel === '卡住') && !got.has(e.id)) {
        got.add(e.id);
        q.push(e.id);
      }
    const wf = s.cards[x] && s.cards[x].waitFor;
    if (wf && s.cards[wf] && !got.has(wf)) {
      got.add(wf);
      q.push(wf);
    }
  }
  return false;
}

/* 为什么要问你：定了它，哪些活才能接着做 */
export function whyAsk(c) {
  const x = graphOf(board.view).by[c.id],
    a = x ? x.out.map((o) => what(board.view.cards[o.id])) : [];
  return a.length
    ? `${c.need ? '提供后' : '决策后'}，「${a[0]}」${a.length > 1 ? `等 ${a.length} 项` : ''}即可继续`
    : c.need
      ? '后续工作需要使用'
      : '选择后将据此执行';
}

/* =========================================================
   盘一盘：你可能忘了的，和没经过你的。
   放手让它们做，久了心里就没数。隔几天花两分钟过一遍：一次一件，按数字选。
   挑的都是会悄悄跑偏的：它替你定的、目标里没人管的、很久以前定的、一直放着的，再抽一件做完的看看
   ========================================================= */
/* 有几件还没做完的活照着它来 */
export const usesOf = (id) => {
  const c = board.state.cards[id],
    all = Object.values(board.state.cards).filter(openTask);
  if (c && c.kind === 'constraint' && !(graphOf(board.state).down[id] || []).length) return all.length;
  return trace(id, 1, 3, 30).filter((x) => openTask(board.state.cards[x.id])).length;
};

/* =========================================================
   关系：一张卡和谁有关，用话说清楚，不用画线。
   要加一条：选“等它做完 / 参考它 / 让它等这张”，再从列表里挑，或者直接点白板上的那张卡
   ========================================================= */
/* 一句话说清一条关系 */
export const relText = (rel, a, b) =>
  ({
    依赖: `${b}依赖${a}`,
    卡住: `${b}取决于${a}`,
    影响: `${b}遵循${a}`,
    依据: `${b}参考${a}`,
    产出: `${a}产出${b}`,
    补充: `${a}补充${b}`,
    取代: `${b}取代${a}`,
  })[rel] || `${a}与${b}相关`; // a 在前，b 在后

export const relLine = (s: State, e) =>
  relText(e.rel, `「${what(s.cards[causeOf(e)])}」`, `「${what(s.cards[fruitOf(e)])}」`);

export const relFor = (c) =>
  ['decision', 'constraint', 'goal'].includes(c.kind) ? '影响' : c.kind === 'note' ? '补充' : '依据';

/* 往前找来由，往后找牵动 */
export function trace(id, side, deep = 3, max = 7) {
  const g = graphOf(board.state),
    m = side ? g.down : g.up,
    got = new Set([id]),
    out = [];
  let cur = [id];
  for (let d = 1; d <= deep && cur.length; d++) {
    const nx = [];
    for (const p of cur)
      for (const { e, id: x } of m[p] || [])
        if (!got.has(x)) {
          got.add(x);
          nx.push(x);
          out.push({ id: x, e, d, p });
        }
    cur = nx;
  }
  return out.slice(0, max);
}
