import { app, board, LANE_VER } from './context.ts';
import { idxOf } from './lookup.ts';
import { cardW } from './sizes.ts';
import { isUnread } from './threads.ts';
import { DAY_OVER, mmdd, UNIT } from './time.ts';
import type { State } from './types.ts';
import { clamp } from './util.ts';

/* =========================================================
   收起和展开。
   做完、看过、没有新动静的旧卡片自动归成一叠，点开散回原位；一叠太多就先按天分。
   连到旧卡片的线先并到这一叠上，展开后各归各位。
   收没收只是怎么看，不写进事件日志；每个看板记自己的（B.open、B.shut）
   ========================================================= */
const KEEP = { task: 2, decision: 5, plan: 3, constraint: 4, note: 3 };

const FOLD_MIN = 3;

const doneAt = (c) => c.finished || c.decidedAt || c.at;

function splitTime(ids, at) {
  let best = null;
  for (const u of UNIT) {
    const g = new Map();
    ids.forEach((id) => {
      const k = u(at(id));
      g.has(k) ? g.get(k).push(id) : g.set(k, [id]);
    });
    const big = [...g.values()].filter((a) => a.length >= FOLD_MIN).reduce((n, a) => n + a.length, 0);
    best = g;
    if (big >= ids.length * 0.6 && g.size <= 9) break;
  }
  return best;
}

/* 每条线从左到右摆什么：card 一张卡，stack 收着的一叠，grip 打开后左边的把手，bar 整行收起 */
const FOLD_CACHE = new WeakMap();

export function foldsOf(s: State) {
  const rev = s._rev || 0,
    fv = board._foldVer || 0,
    ed = (board.edit && board.edit.id) || '',
    dr = (board.drag && board.drag.moved && board.drag.id) || '',
    pp = (board.pop && board.pop.anchor && board.pop.anchor.card) || '';
  const hit = FOLD_CACHE.get(s);
  if (
    hit &&
    hit.b === board &&
    hit.rev === rev &&
    hit.lv === LANE_VER &&
    hit.fv === fv &&
    hit.rv === app.readVer &&
    hit.sel === board.sel &&
    hit.ed === ed &&
    hit.dr === dr &&
    hit.pp === pp
  )
    return hit.fl;
  const open = board.open,
    by = {},
    items = {},
    flow = {},
    bands = [],
    ot = idxOf(s).openThreads;
  const hot = new Set();
  for (let i = 0; i < ot.length; i++) if (isUnread(ot[i])) hot.add(ot[i].card);
  // 正在动的、有新消息的卡不收；但已经在打开的那一叠里的，就留在原处，免得选中一张就把一叠拆成两半
  const held = new Set((board.fl ? board.fl.bands : []).filter((b) => open[b.key]).flatMap((b) => b.ids));
  const busy = (id) =>
    id === 'new' ||
    board.sel === id ||
    hot.has(id) ||
    (board.edit && board.edit.id === id) ||
    (board.drag && board.drag.moved && board.drag.id === id) ||
    (board.pop && board.pop.anchor && board.pop.anchor.card === id);
  const quiet = (c) => held.has(c.id) || (!c.impact && !c.suggest && !busy(c.id)),
    one = (id) => ({ id, k: 'card' });
  const settled = (c) =>
    c.kind === 'decision' ||
    (c.kind === 'activity' && c.status === 'done') ||
    (c.kind === 'result' && c.review !== 'pending' && !c.stale) ||
    (c.kind === 'assumption' && c.status === 'confirmed');
  const pack = (out, lane, ids, type) => {
    const put = (key, ids, day?) => {
      const it = { id: (open[key] ? '¤' : '§') + key, k: open[key] ? 'grip' : 'stack', key, ids, type, lane, day };
      items[it.id] = it;
      out.push(it);
      if (it.k === 'stack') {
        ids.forEach((id) => {
          by[id] = it.id;
        });
        return;
      }
      const at = out.length;
      if (!day && type === 'h' && ids.length > DAY_OVER) {
        const g = splitTime(ids, (id) => doneAt(s.cards[id]));
        if (g.size > 1)
          for (const [d, a] of g) {
            if (a.length >= FOLD_MIN) put(key + '/' + d, a, d);
            else out.push(...a.map(one));
          }
        else out.push(...ids.map(one));
      } else out.push(...ids.map(one));
      bands.push({ key, lane, day, from: it.id, ids: out.slice(at - 1).map((x) => x.id) });
    };
    put(`${lane}:${type}:${ids[0]}`, ids);
  };
  for (const k of board.allLanes) {
    const all = (s.lanes[k] || []).filter((id) => s.cards[id]),
      aside = all.filter((id) => s.cards[id].parked),
      ids = aside.length ? all.filter((id) => !s.cards[id].parked) : all,
      out = (flow[k] = []),
      C = (id) => s.cards[id];
    if (board.shut[k] && all.length && !all.some(busy)) {
      const it = { id: '§row:' + k, k: 'bar', key: 'row:' + k, ids: all, lane: k };
      items[it.id] = it;
      all.forEach((id) => {
        by[id] = it.id;
      });
      out.push(it);
      continue;
    }
    // 把该收的连成一段一段，够 3 张的收成一叠，其余照常摆着
    const lay = (list, hide, type) => {
      let run = [];
      const flush = () => {
        if (run.length >= FOLD_MIN) pack(out, k, run, type);
        else out.push(...run.map(one));
        run = [];
      };
      for (const id of list) {
        if (hide.has(id) && quiet(C(id))) run.push(id);
        else {
          flush();
          out.push(one(id));
        }
      }
      flush();
    };
    if (k === 'anchor') {
      // 目标列：目标都留着，约束和便签各留几条，其余放到最下面
      const cs = ids.filter((id) => C(id).kind === 'constraint'),
        ns = ids.filter((id) => C(id).kind === 'note'),
        rest = new Set(
          [...cs.slice(KEEP.constraint), ...ns.slice(0, Math.max(0, ns.length - KEEP.note))].filter((id) =>
            quiet(C(id)),
          ),
        );
      if (rest.size < FOLD_MIN) out.push(...ids.map(one));
      else lay([...ids.filter((id) => !rest.has(id)), ...ids.filter((id) => rest.has(id))], rest, 'a');
      if (aside.length) pack(out, k, aside, 'z');
      continue;
    }
    // 排在最后还没开始的任务：留几个，其余收成“后面排着”
    let q = ids.length;
    while (q > 0 && C(ids[q - 1]).kind === 'plan') q--;
    const head = ids.slice(0, q),
      plans = ids.slice(q),
      olds = head.filter((id) => settled(C(id)));
    const keep = new Set(
      k === 'decision'
        ? olds.filter((id) => C(id).status !== 'superseded').slice(-KEEP.decision)
        : olds.slice(-KEEP.task),
    );
    for (const e of Object.values(s.edges))
      if (e.rel === '产出' && keep.has(e.to) && olds.includes(e.from)) keep.add(e.from); // 结果留在外面，做出它的任务也一起留
    lay(head, new Set(olds.filter((id) => !keep.has(id))), k === 'decision' ? 'd' : 'h');
    lay(plans, new Set(plans.slice(KEEP.plan)), 'q');
    if (aside.length) pack(out, k, aside, 'z'); // 你说先放着的，哪怕一张也单独放一叠
  }
  const fl = { by, items, flow, bands };
  FOLD_CACHE.set(s, { b: board, rev, lv: LANE_VER, fv, rv: app.readVer, sel: board.sel, ed, dr, pp, fl });
  return fl;
}

export const itemW = (s: State, it) =>
  it.k === 'card'
    ? cardW(s.cards[it.id])
    : it.lane === 'anchor' && it.k !== 'bar'
      ? 296
      : it.k === 'grip'
        ? 34
        : it.k === 'bar'
          ? clamp(it.ids.length * 17 + 24, 90, 900)
          : it.day
            ? 140
            : 172;

export const rep = (id) => (board.pos[id] && board.pos[id].in) || id; // 这张卡现在由谁代表：没收起就是它自己

export const seqOf = (k) => ((board.fl && board.fl.flow[k]) || []).map((x) => x.id); // 这条线上现在看得见的东西，按顺序

/* ---------- 一叠长什么样 ---------- */
export const FOLD_ZH = { h: '较早', d: '较早的决策', q: '后续排队', a: '其余', z: '已搁置' };

export const spanOf = (C) => {
  const t = C.map(doneAt),
    a = mmdd(Math.min(...t)),
    b = mmdd(Math.max(...t));
  return a === b ? a : a + ' – ' + b;
};
