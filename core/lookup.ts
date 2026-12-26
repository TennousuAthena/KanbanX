import { board, LANE_VER } from './context.ts';
import type { State } from './types.ts';

/* ---------- 谁负责这张卡、agent 此刻的状态：都从卡片推出来，不另存一份 ---------- */
export const agentOf = (c) =>
  c.agent || (board.agentIds.includes(c.lane) ? c.lane : board.agentIds.includes(c.by) ? c.by : null);

/* ---------- 懒索引：每个 (s, s._rev) 只扫一遍 ---------- */
const IDX_CACHE = new WeakMap();

export function idxOf(s: State) {
  const rev = s._rev || 0,
    hit = IDX_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER) return hit;
  const threadsByCard = new Map(),
    openThreadsByCard = new Map(),
    tellsByCard = new Map(),
    tellsAll = [];
  const callsAll = [],
    callsByCard = new Map(),
    unread = [],
    cardsByAgent = new Map(),
    qNo = new Map();
  let goal = null,
    hasAim = false;
  for (const id in s.cards) {
    const c = s.cards[id];
    if (!goal && c.kind === 'goal') goal = c;
    if (!hasAim && (c.aim || c.meets)) hasAim = true;
    if (c.kind === 'result' && c.review === 'pending' && !c.stale) unread.push(c);
    const a = agentOf(c);
    if (a) {
      let l = cardsByAgent.get(a);
      if (!l) cardsByAgent.set(a, (l = []));
      l.push(c);
    }
  }
  unread.sort((a, b) => a.at - b.at);
  for (const k in s.lanes) {
    if (!board.agentIds.includes(k)) continue;
    let qi = 0;
    const arr = s.lanes[k];
    for (let i = 0; i < arr.length; i++) {
      const c = s.cards[arr[i]];
      if (c && c.kind === 'plan' && !c.parked && !c.ext) qNo.set(c.id, ++qi);
    }
  }
  for (const id in s.threads) {
    const t = s.threads[id];
    if (t.gone || t.cardGone || !t.card) continue;
    let l = threadsByCard.get(t.card);
    if (!l) threadsByCard.set(t.card, (l = []));
    l.push(t);
    if (t.status === 'open') {
      let o = openThreadsByCard.get(t.card);
      if (!o) openThreadsByCard.set(t.card, (o = []));
      o.push(t);
    }
  }
  for (const id in s.tells) {
    const n = s.tells[id];
    if (n.st !== 'new') continue;
    if (!n.card || s.cards[n.card]) tellsAll.push(n);
    if (n.card) {
      let l = tellsByCard.get(n.card);
      if (!l) tellsByCard.set(n.card, (l = []));
      l.push(n);
    }
  }
  tellsAll.sort((a, b) => b.at - a.at);
  for (const l of tellsByCard.values()) if (l.length > 1) l.sort((a, b) => b.at - a.at);
  for (const id in s.calls) {
    const x = s.calls[id];
    if (x.st !== 'wait' || (x.card && !s.cards[x.card])) continue;
    callsAll.push(x);
    if (x.card && !callsByCard.has(x.card)) callsByCard.set(x.card, x);
  }
  const over = stanceOf(s) === 'close' && unread.length >= LIMIT;
  const agentStates = new Map();
  const idx = {
    rev,
    lv: LANE_VER,
    threadsByCard,
    openThreadsByCard,
    openThreads: [],
    tellsByCard,
    tellsAll,
    callsAll,
    callsByCard,
    unread,
    over,
    cardsByAgent,
    qNo,
    goal,
    hasAim,
    agentStates,
    critMap: new Map(),
    dsCache: Object.create(null),
  };
  for (const l of openThreadsByCard.values()) for (let i = 0; i < l.length; i++) idx.openThreads.push(l[i]);
  IDX_CACHE.set(s, idx);
  return idx;
}

export const tellsOf = (s, id?) => {
  const ix = idxOf(s);
  return id ? ix.tellsByCard.get(id) || [] : ix.tellsAll;
};

const LIMIT = 3;

export const stanceOf = (s) => (s && s.stance ? s.stance.v : 'reg');
