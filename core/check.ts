import { board } from './context.ts';
import { critsOf, critState, daysTo } from './crits.ts';
import { graphOf, isAsk, openTask } from './graph.ts';
import { agentOf } from './lookup.ts';
import { page } from './page.ts';
import { byAgent, ownCall, relOf } from './recap.ts';
import { isTask } from './state.ts';
import { DAY, mmdd } from './time.ts';

/* ---------- 盘一盘：你可能忘了的，和没经过你的 ---------- */
const SPAN = { old: 14 * DAY, park: 7 * DAY };
let CK_VER = 0;
const CHECK_CACHE = new WeakMap<
  any,
  Map<number, { rev: number; bk: number; ck: string; cv: number; seen: number; mark: number; v: any }>
>();

export function checkItems(all?) {
  const st = board.state,
    rev = st._rev || 0,
    now = Date.now(),
    bk = Math.floor(now / 30000),
    ck = board.ckq ? board.ckq.d + ':' + (board.ckq.old || 0) + ':' + (board.ckq.spot || 0) : '',
    seen = board.seen || 0,
    mark = board.mark ? board.mark.t : 0,
    key = all ? 1 : 0;
  let m = CHECK_CACHE.get(st);
  if (m) {
    const c = m.get(key);
    if (c && c.rev === rev && c.bk === bk && c.ck === ck && c.cv === CK_VER && c.seen === seen && c.mark === mark)
      return c.v;
  } else {
    m = new Map();
    CHECK_CACHE.set(st, m);
  }
  const C = Object.values(st.cards),
    out = [],
    g = graphOf(st),
    add = (k, id, w, at, t) =>
      out.push({
        k,
        id,
        w,
        at,
        t,
        ic: { ruled: 'auto', gap: 'aim', old: 'history', parked: 'park', spot: 'spot', gone: 'seen', fin: 'done' }[k],
        label: CK_ZH[k],
        pr: w,
        who: id && st.cards[id] ? [agentOf(st.cards[id]) || st.cards[id].by] : [],
      });
  if (all && board !== ALLB) {
    const r = relOf(board);
    if (r.late && r.n) add('gone', null, 0.5, r.t, board.name);
  }
  for (const c of C) if (ownCall(c) && !c.okd) add('ruled', c.id, 1, c.decidedAt || c.at, c.title);
  const goal = C.find((c) => c.kind === 'goal');
  if (goal)
    critsOf(goal).forEach((t, i) => {
      const x = critState(board.state, t);
      if (x && x.k === 'gap')
        out.push({
          k: 'gap',
          id: goal.id,
          tid: 'c' + i,
          crit: t,
          w: 2,
          pr: 2,
          at: goal.at,
          t,
          ic: 'aim',
          label: CK_ZH.gap,
          who: [],
        });
    });
  const age = (c) => Math.max(c.okd || 0, c.decidedAt || c.at, c.edited ? c.edited.at : 0);
  C.filter(
    (c) =>
      ['constraint', 'decision'].includes(c.kind) &&
      c.status !== 'superseded' &&
      !byAgent(c) &&
      now - age(c) > SPAN.old &&
      daysTo(c) === null,
  )
    .sort((a, b) => age(a) - age(b))
    .slice(0, ckLeft('old', 2))
    .forEach((c) => add('old', c.id, 3, age(c), c.title));
  for (const c of C)
    if (c.parked && now - Math.max(c.upd, c.okd || 0) > SPAN.park) add('parked', c.id, 4, c.upd, c.title);
  const s = C.filter(
    (c) =>
      c.kind === 'activity' &&
      c.status === 'done' &&
      !c.okd &&
      now - (c.finished || c.upd) < 14 * DAY &&
      !c.hist.some((i) => board.log[i] && board.log[i].by === 'user') &&
      !(g.down[c.id] || []).some(
        (x) => board.state.cards[x.id].kind === 'result' && board.state.cards[x.id].review === 'ok',
      ),
  ).sort(
    (a, b) => (g.down[b.id] || []).length - (g.down[a.id] || []).length || (b.finished || 0) - (a.finished || 0),
  )[0];
  if (s && ckLeft('spot', 1) && Object.values(board.state.cards).filter(isTask).length > 5)
    add('spot', s.id, 5, s.finished || s.upd, s.title);
  {
    const T = C.filter(isTask),
      t = Math.max(0, ...T.map((c) => c.finished || c.upd));
    if (
      goal &&
      T.length > 2 &&
      !T.some(openTask) &&
      !C.some(isAsk) &&
      now - t > 2 * DAY &&
      now - (goal.okd || 0) > 7 * DAY
    )
      add('fin', goal.id, 0.8, t, board.name);
  }
  const v = out.sort((a, b) => a.w - b.w || a.at - b.at);
  m.set(key, { rev, bk, ck, cv: CK_VER, seen, mark, v });
  return v;
}

/* 旧的一天最多问两件，抽查一天一件：盘一次两分钟，不能越盘越多 */
const ckDay = () => mmdd(Date.now());

const ckLeft = (k, max) => Math.max(0, max - (board.ckq && board.ckq.d === ckDay() ? board.ckq[k] || 0 : 0));

export const ckUse = (k, n) => {
  if (!board.ckq || board.ckq.d !== ckDay()) board.ckq = { d: ckDay() };
  board.ckq[k] = Math.max(0, (board.ckq[k] || 0) + n);
  CK_VER++;
  page.saveSoon();
};

export const CK_ZH = {
  ruled: '代为决策',
  gap: '未安排',
  old: '历史决策',
  parked: '搁置事项',
  spot: '过程抽查',
  gone: '看板更新',
  fin: '全部完成',
};

let ALLB = null; // 看全部看板时，当前这块不用提醒你去看
