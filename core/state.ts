import type { State } from './types.ts';
import { board } from './context.ts';
import { FIELD_ZH } from './labels.ts';
import { clamp, clone, fastClone, last, merge } from './util.ts';

const bumpRev = (s: State) => {
  s._rev = (s._rev || 0) + 1;
};

export function emptyState() {
  const meta = {};
  for (const k of board.allLanes) meta[k] = { title: board.laneDef[k].title, paused: false };
  const s = {
    cards: {},
    edges: {},
    threads: {},
    tells: {},
    policy: {},
    stance: null,
    calls: {},
    crit: {},
    ever: {},
    names: {},
    meta,
    lanes: Object.fromEntries(board.allLanes.map((k) => [k, []])),
  };
  Object.defineProperty(s, '_rev', { value: 0, writable: true });
  return s;
}

export function cloneState(s: State) {
  const r = fastClone(s);
  Object.defineProperty(r, '_rev', { value: s._rev || 0, writable: true });
  return r;
}

function laneRemove(s: State, id) {
  for (const k in s.lanes) {
    const i = s.lanes[k].indexOf(id);
    if (i >= 0) s.lanes[k].splice(i, 1);
  }
}

export function laneInsert(s: State, lane, id, pos?) {
  const arr = s.lanes[lane];
  if (!arr) return;
  let i = arr.length;
  if (pos && pos.after && arr.includes(pos.after)) i = arr.indexOf(pos.after) + 1;
  else if (pos && pos.before && arr.includes(pos.before)) i = arr.indexOf(pos.before);
  arr.splice(i, 0, id);
}

const laneIn = (s: State, k) => (s.lanes[k] ? k : board.agentIds[0] || 'anchor'); // 那条线已经删了，就放到第一个 agent 名下

const seat = (s, c) => {
  c.free = false;
  c.lane = laneIn(s, c.lane && c.lane !== 'board' ? c.lane : c.agent);
};

export function laneOf(s: State, id) {
  for (const k in s.lanes) {
    const i = s.lanes[k].indexOf(id);
    if (i >= 0) return { lane: k, idx: i };
  }
  return null;
}

export const isTask = (c) => c.kind === 'plan' || c.kind === 'activity';

export function apply(s: State, e) {
  const C = s.cards[e.id];
  const touch = (id) => {
    const c = s.cards[id];
    if (!c) return;
    if (last(c.hist) !== e.i) c.hist.push(e.i);
    c.v++;
  };
  const named = (c) => {
    s.names[c.id] = c.title || c.text || '';
  };
  const fixFree = (c) => {
    if (c.free && c.kind !== 'note') {
      seat(s, c);
      laneRemove(s, c.id);
      laneInsert(s, c.lane, c.id);
    } else if (c.free) laneRemove(s, c.id);
  };
  switch (e.type) {
    case 'place': {
      const c = Object.assign(clone(e.card), { by: e.by, at: e.t, upd: e.t, v: 1, hist: [e.i] });
      if (!c.agent && isTask(c) && board.agentIds.includes(c.lane)) c.agent = c.lane;
      laneRemove(s, c.id);
      s.cards[c.id] = c;
      s.ever[c.id] = 1;
      named(c);
      if (c.free && c.kind !== 'note') seat(s, c); // 只有便签能随处放
      if (!c.free) {
        c.lane = laneIn(s, c.lane);
        if (isTask(c) && c.agent && !s.lanes[c.agent]) c.agent = c.lane;
        laneInsert(s, c.lane, c.id, e.pos);
      }
      break;
    }
    case 'update':
      if (!C) break;
      merge(C, e.patch);
      C.upd = e.t;
      named(C);
      fixFree(C);
      touch(e.id);
      break;
    case 'edit':
      if (!C) break;
      for (const k in e.patch) C[k] = clone(e.patch[k]);
      C.upd = e.t;
      named(C);
      fixFree(C);
      if (e.by === 'user') {
        const f = Object.keys(e.patch).filter((k) => FIELD_ZH[k]);
        if (f.length) C.edited = { at: e.t, fields: f };
      } // 只换了颜色，不用 agent 再读一遍
      touch(e.id);
      break;
    case 'ack': {
      // agent 读到了你的改动
      if (!C) break;
      const f = C.edited ? C.edited.at : C.at;
      if (!C.ack || C.ack.for !== f) C.ack = { for: f, by: [] };
      if (!C.ack.by.includes(e.by)) C.ack.by.push(e.by);
      if (e.text) C.ack.text = e.text;
      touch(e.id);
      break;
    }
    case 'suggest': // agent 想改你写的内容，只能提建议
      s.ever[e.sid] = 1;
      if (!C) break;
      C.suggest = { by: e.by, field: e.field, value: e.value, why: e.why, at: e.t };
      touch(e.id);
      break;
    case 'suggestion': {
      if (!C || !C.suggest) break;
      if (e.ok) {
        C[C.suggest.field] = C.suggest.value;
        named(C);
      }
      C.suggest = null;
      C.upd = e.t;
      touch(e.id);
      break;
    }
    case 'relane': {
      if (!C) break;
      laneRemove(s, e.id);
      C.lane = laneIn(s, e.lane);
      C.free = false;
      laneInsert(s, C.lane, e.id, e.pos);
      if (isTask(C) && board.agentIds.includes(C.lane)) C.agent = C.lane;
      touch(e.id);
      break;
    }
    case 'move': {
      // 便签：挪位置、改宽、改叠放次序。w、z 没带就不变，带了空值是恢复自动
      if (!C || C.kind !== 'note') break;
      laneRemove(s, e.id);
      C.free = true;
      C.x = e.x;
      C.y = e.y;
      for (const k of ['w', 'z'])
        if (e[k]) C[k] = e[k];
        else if (e[k] === null) delete C[k];
      if (last(C.hist) !== e.i) C.hist.push(e.i);
      if (e.agent !== undefined && (e.agent || null) !== (C.agent || null)) {
        C.agent = e.agent;
        C.v++;
      }
      break; // 内容没变就不算新的一版，免得图片跟着重画
    }
    case 'link':
      if (!s.cards[e.from] || !s.cards[e.to] || e.from === e.to) break;
      s.edges[e.id] = { id: e.id, from: e.from, to: e.to, rel: e.rel };
      touch(e.from);
      touch(e.to);
      break;
    case 'relink': {
      const x = s.edges[e.id];
      if (!x) break;
      if (e.rel) x.rel = e.rel;
      if (e.flip) [x.from, x.to] = [x.to, x.from];
      touch(x.from);
      touch(x.to);
      break;
    }
    case 'unlink': {
      const x = s.edges[e.id];
      if (!x) break;
      delete s.edges[e.id];
      touch(x.from);
      touch(x.to);
      break;
    }
    case 'lane':
      if (s.meta[e.lane]) Object.assign(s.meta[e.lane], e.patch, 'paused' in e.patch ? { at: e.t } : {});
      break;
    case 'tell':
      s.ever[e.nid] = 1;
      s.tells[e.nid] = {
        id: e.nid,
        card: e.id || null,
        by: e.by,
        k: e.k,
        text: e.text,
        ops: e.ops || [],
        at: e.t,
        st: e.mute ? 'mute' : 'new',
      };
      if (C) touch(e.id);
      break; // agent 说一声：不用你动手，但该让你知道
    case 'told': {
      const n = s.tells[e.nid];
      if (!n) break;
      n.st = e.st;
      n.how = e.how || null;
      n.seen = e.t;
      if (n.card) touch(n.card);
      break;
    }
    case 'policy':
      s.policy[e.k] = e.v;
      break;
    case 'stance':
      s.stance = e.v ? { v: e.v, at: e.t } : null;
      break; // 这块看板你打算管多细
    case 'call':
      s.calls[e.cid] = {
        id: e.cid,
        card: e.id || null,
        text: e.text || '',
        at: e.at || 0,
        on: e.on || null,
        whole: !!e.whole,
        mine: !!e.mine,
        n0: e.i,
        made: e.t,
        st: 'wait',
      };
      if (C) touch(e.id);
      break; // 到时候叫我
    case 'called': {
      const x = s.calls[e.cid];
      if (!x) break;
      x.st = e.st;
      if (e.at) {
        x.at = e.at;
        x.on = null;
      }
      x.done = e.st === 'wait' ? null : e.t;
      if (e.st === 'wait' && !e.at) x.n0 = e.n0 ?? x.n0;
      if (x.card && s.cards[x.card]) touch(x.card);
      break;
    }
    case 'okd':
      if (!C) break;
      C.okd = e.v === undefined ? e.t : e.v;
      touch(e.id);
      break; // 盘过了，还算数
    case 'crit':
      if (e.v) s.crit[e.k] = e.v;
      else delete s.crit[e.k];
      break; // 某条标准先不管
    case 'comment': {
      let t = s.threads[e.tid];
      if (!t)
        t = s.threads[e.tid] = {
          id: e.tid,
          card: e.card || null,
          lane: e.lane || null,
          part: e.part || null,
          label: e.label || null,
          to: e.to || null,
          status: 'open',
          at: e.t,
          msgs: [],
        };
      if (e.fix && t.msgs.length && t.msgs[t.msgs.length - 1].by === e.by)
        t.msgs[t.msgs.length - 1].text = e.text; // 改掉刚说的那句，不另起一条
      else t.msgs.push({ by: e.by, text: e.text, at: e.t, ref: e.ref || null });
      if (e.by === 'user') t.status = 'open';
      if (t.card) touch(t.card);
      break;
    }
    case 'thread': {
      const t = s.threads[e.tid];
      if (!t) break;
      Object.assign(t, e.patch);
      if (t.card) touch(t.card);
      break;
    }
    case 'remove':
      if (!C) break;
      laneRemove(s, e.id);
      delete s.cards[e.id];
      if (e.forget) delete s.ever[e.id];
      for (const k in s.edges)
        if (s.edges[k].from === e.id || s.edges[k].to === e.id) {
          const x = s.edges[k];
          delete s.edges[k];
          touch(x.from);
          touch(x.to);
        }
      for (const k in s.threads) if (s.threads[k].card === e.id) s.threads[k].cardGone = true;
      break;
    case 'restore': {
      // 回到某张卡当时的样子：撤销删除、撤销移动、撤销拍板都用它
      const c = clone(e.card);
      c.hist = (C && Array.isArray(C.hist) ? C.hist : Array.isArray(c.hist) ? c.hist : []).concat(e.i);
      c.v = Math.max(C ? C.v : 0, c.v || 0) + 1;
      laneRemove(s, e.id);
      s.cards[e.id] = c;
      named(c);
      if (e.lane) {
        c.free = false;
        delete c.x;
        delete c.y;
        c.lane = laneIn(s, e.lane);
        if (isTask(c) && c.agent && !s.lanes[c.agent]) c.agent = c.lane;
        s.lanes[c.lane].splice(clamp(e.idx || 0, 0, s.lanes[c.lane].length), 0, e.id);
      } else if (c.kind !== 'note') {
        seat(s, c);
        laneInsert(s, c.lane, e.id);
      } else {
        c.free = true;
      }
      for (const k in s.edges) if (s.edges[k].from === e.id || s.edges[k].to === e.id) delete s.edges[k];
      for (const x of e.edges || [])
        if (s.cards[x.from] && s.cards[x.to] && x.from !== x.to) {
          s.edges[x.id] = clone(x);
          touch(x.from);
          touch(x.to);
        }
      for (const k in s.threads) if (s.threads[k].card === e.id) s.threads[k].cardGone = false;
      break;
    }
  }
  bumpRev(s);
}
