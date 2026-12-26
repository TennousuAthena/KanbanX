import { app, board, LANE_VER, LISTENERS } from './context.ts';
import { page } from './page.ts';
import { apply, cloneState, emptyState, laneOf } from './state.ts';
import type { State } from './types.ts';
import { clone, fastClone } from './util.ts';

export const setRead = (id, n) => {
  if (board.read[id] !== n) {
    board.read[id] = n;
    app.readVer++;
  }
};

const CP_STEP = 64;

const WIN_MAX = 64;

function _projCache() {
  let c = board._proj;
  if (!c || c.log !== board.log || c.lv !== LANE_VER || board.log.length < c.len) {
    c = { log: board.log, lv: LANE_VER, len: board.log.length, cps: new Map(), win: new Map(), lastK: -1, lastS: null };
    board._proj = c;
  }
  c.len = board.log.length;
  return c;
}

function _putWin(c, k, s) {
  if (c.win.size >= WIN_MAX) c.win.delete(c.win.keys().next().value);
  c.win.set(k, s);
}

/* 写时复制单步推进：update/edit 等单卡事件只拷贝被改的那 1 张卡，而非整块看板 200 张卡 */
function cowStep(s: State, e) {
  const r = {
    cards: s.cards,
    edges: s.edges,
    threads: s.threads,
    tells: s.tells,
    policy: s.policy,
    stance: s.stance,
    calls: s.calls,
    crit: s.crit,
    ever: s.ever,
    names: s.names,
    meta: s.meta,
    lanes: s.lanes,
  };
  Object.defineProperty(r, '_rev', { value: s._rev || 0, writable: true });
  const t = e.type;
  if (t === 'update' || t === 'edit' || t === 'ack' || t === 'suggest' || t === 'suggestion' || t === 'okd') {
    if (e.id && s.cards[e.id]) {
      r.cards = { ...s.cards, [e.id]: fastClone(s.cards[e.id]) };
      if (t === 'update' || t === 'edit' || t === 'suggestion') r.names = { ...s.names };
      if (t === 'suggest') r.ever = { ...s.ever };
      if (t === 'update' || t === 'edit') {
        const c = s.cards[e.id];
        if (c.free || (e.patch && 'free' in e.patch) || (e.patch && 'kind' in e.patch)) {
          r.lanes = {};
          for (const k in s.lanes) r.lanes[k] = s.lanes[k].slice();
        }
      }
    }
    apply(r, e);
    return r;
  }
  if (t === 'tell' || t === 'told') {
    r.tells = { ...s.tells };
    if (t === 'tell') r.ever = { ...s.ever };
    if (e.id && s.cards[e.id]) r.cards = { ...s.cards, [e.id]: fastClone(s.cards[e.id]) };
    else if (t === 'told' && s.tells[e.nid] && s.tells[e.nid].card && s.cards[s.tells[e.nid].card]) {
      const cid = s.tells[e.nid].card;
      r.cards = { ...s.cards, [cid]: fastClone(s.cards[cid]) };
    }
    apply(r, e);
    return r;
  }
  if (t === 'comment' || t === 'thread') {
    r.threads = { ...s.threads };
    const tid = e.tid,
      oldT = s.threads[tid];
    if (oldT) r.threads[tid] = fastClone(oldT);
    const cid = e.card || (oldT && oldT.card);
    if (cid && s.cards[cid]) r.cards = { ...s.cards, [cid]: fastClone(s.cards[cid]) };
    apply(r, e);
    return r;
  }
  const f = cloneState(s);
  apply(f, e);
  return f;
}

export function project(k) {
  const hi = Math.min(k, board.log.length - 1);
  if (hi < 0) return emptyState();
  const c = _projCache();
  if (hi === board.log.length - 1 && board.state && board._proj === c && c.sLen === board.log.length)
    return board.state;
  if (c.lastK === hi && c.lastS) return c.lastS;
  const exact = c.win.get(hi) || c.cps.get(hi);
  if (exact) {
    c.lastK = hi;
    c.lastS = exact;
    return exact;
  }
  // Fast path: 1-step forward scrub using copy-on-write
  if (c.lastS && c.lastK >= 0 && c.lastK < hi && hi - c.lastK <= CP_STEP) {
    let s = c.lastS;
    for (let j = c.lastK + 1; j <= hi; j++) {
      s = cowStep(s, board.log[j]);
      if (j > 0 && j % CP_STEP === 0 && !c.cps.has(j)) c.cps.set(j, s);
      _putWin(c, j, s);
    }
    c.lastK = hi;
    c.lastS = s;
    return s;
  }
  let start = -1,
    s = null;
  const cpK = Math.floor(hi / CP_STEP) * CP_STEP;
  for (let j = cpK; j >= 0; j -= CP_STEP) {
    const snap = c.cps.get(j);
    if (snap) {
      start = j;
      s = cloneState(snap);
      break;
    }
  }
  if (!s) s = emptyState();
  for (let j = start + 1; j <= hi; j++) {
    s = start >= 0 ? cowStep(s, board.log[j]) : (apply(s, board.log[j]), s);
    if (j > 0 && j % CP_STEP === 0 && !c.cps.has(j)) c.cps.set(j, start >= 0 ? s : cloneState(s));
    if (hi - j < WIN_MAX) _putWin(c, j, start >= 0 ? s : cloneState(s));
  }
  c.lastK = hi;
  c.lastS = s;
  return s;
}

export function emit(e) {
  e.i = board.log.length;
  if (e.t == null) e.t = Date.now();
  board.log.push(e);
  if (board._proj) {
    const c = board._proj;
    if (c.lastS === board.state) {
      c.lastK = -1;
      c.lastS = null;
    }
    c.win.delete(e.i);
  }
  apply(board.state, e);
  if (board) {
    const c = _projCache();
    c.sLen = board.log.length;
    if (e.i > 0 && e.i % CP_STEP === 0) c.cps.set(e.i, cloneState(board.state));
  }
  if (board.histAt === null) board.view = board.state;
  for (const f of LISTENERS) f(e);
  page.wake();
  return e;
}

/* 记下一张卡现在的样子（位置、连线一起），撤销时用 */
export function snapshot(id) {
  const p = laneOf(board.state, id);
  return {
    id,
    card: clone(board.state.cards[id]),
    lane: p && p.lane,
    idx: p ? p.idx : 0,
    edges: Object.values(board.state.edges)
      .filter((x) => x.from === id || x.to === id)
      .map(clone),
  };
}

/* ---------- agent 能调用的白板工具 ---------- */
export const eid = (a, b) => `e_${a}_${b}`;

export const asAgent = {
  place: (by: string, card, pos?, t?) => emit({ type: 'place', by, card, pos, t }),
  update: (by: string, id: string, patch, t?) => board.state.cards[id] && emit({ type: 'update', by, id, patch, t }),
  file: (by: string, id: string, lane: string, pos?, t?) => emit({ type: 'relane', by, id, lane, pos, t }),
  link: (by: string, from: string, to: string, rel: string, t?) =>
    board.state.cards[from] && board.state.cards[to] && emit({ type: 'link', by, id: eid(from, to), from, to, rel, t }),
  unlink: (by: string, from: string, to: string, t?) =>
    board.state.edges[eid(from, to)] && emit({ type: 'unlink', by, id: eid(from, to), from, to, t }),
  reply: (by: string, tid: string, text: string, ref?, t?) => emit({ type: 'comment', by, tid, text, ref, t }),
  suggest: (by: string, sid: string, id: string, field: string, value, why: string, t?) =>
    emit({ type: 'suggest', by, sid, id, field, value, why, t }),
  ack: (by: string, id: string, text: string | null, t?) => emit({ type: 'ack', by, id, text, t }),
};

/* 你在卡片上做的操作 */
export const act = (op, id, patch, t?) => emit({ type: 'update', by: 'user', op, id, patch, t });
