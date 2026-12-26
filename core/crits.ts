import { board } from './context.ts';
import { graphOf, openTask } from './graph.ts';
import { idxOf } from './lookup.ts';
import { DAY } from './time.ts';
import type { State } from './types.ts';

/* ---------- 目标的每条标准，有没有人在做 ---------- */
/* 他定过“不超过 100 个字”的，看板自己数，不听 agent 报的。跟 Word 一样数：标点算一个，一串英文或数字算一个 */
export const zi = (s) => (String(s || '').match(/[A-Za-z0-9][\w.,%:/-]*|[^\sA-Za-z0-9]/g) || []).length;

const CAP =
  /(?:不(?:要|能|可以?|得)?超过|别超过|最多|控制在|少于|小于|压到)\s*(\d{2,5})\s*个?字|(\d{2,5})\s*个?字\s*(?:以内|之内|以下)/;

export function capOf(v: State, name) {
  // 哪条约束或标准管着这段原文；说的是标题、每一条这种局部的，不拿来卡整段
  const L = [
    ...Object.values(v.cards)
      .filter((x) => x.kind === 'constraint' && x.status !== 'superseded')
      .map((x) => x.title),
    ...critsOf(Object.values(v.cards).find((x) => x.kind === 'goal')),
  ];
  for (const t of L) {
    const m = String(t).match(CAP),
      part = m && (t.match(/标题|题目|名字|提示词|摘要|开头|结尾|每一?(?:条|段|页|句|行|个)|一行/) || [])[0];
    if (m && (!part || String(name).includes(part))) return { n: +(m[1] || m[2]), t };
  }
  return null;
}

export const critsOf = (g) =>
  String((g && g.crit) || '')
    .split(/[；;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);

const serves = (c, t) => !!c.aim && (t.includes(c.aim) || c.aim.includes(t));

/* 只有卡片写了自己是为哪条标准做的，才敢说“没人管”；没写就不下结论 */
export function critState(s: State, t) {
  if (s.crit[t]) return { k: 'skip', t: '暂不处理', ids: [] };
  const ix = idxOf(s);
  if (ix.critMap.has(t)) return ix.critMap.get(t);
  const C = Object.values(s.cards),
    a = C.filter((c) => serves(c, t)),
    open = a.filter(openTask),
    ids = a.map((c) => c.id),
    g = graphOf(s);
  const pf = C.find((c) => c.kind === 'result' && !c.stale && (c.meets || []).includes(t));
  const m = C.filter((c) => c.kind === 'result' && c.metrics && !c.stale)
      .sort((x, y) => y.at - x.at)
      .flatMap((c) => c.metrics.filter((x) => t.includes(x.k)).map((x) => ({ x, c })))[0],
    goal = m && (targetOf(m.x.k) || critNum(t));
  let res;
  if (goal && isFinite(critVal(m.x.v, t))) {
    const v = critVal(m.x.v, t),
      ok = goal.up ? v >= goal.v : v <= goal.v,
      I = [...new Set([m.c.id, ...ids])];
    res = goal.up
      ? {
          k: ok ? 'ok' : open.length ? 'run' : 'gap',
          t: ok ? `已达成，${m.x.v}` : `当前 ${m.x.v}${open.length ? '' : '，未安排'}`,
          ids: I,
        }
      : { k: ok ? 'ok' : 'gap', t: ok ? `当前 ${m.x.v}，未超出` : `已超出，当前 ${m.x.v}`, ids: I };
  } else if (pf && !open.length) res = { k: 'ok', t: '已达成', ids: [...new Set([pf.id, ...ids])] };
  else if (open.length) {
    const run = open.filter((c) => c.kind === 'activity' && c.status === 'running').length,
      st = open.filter((c) => g.stuck.has(c.id)).length;
    res =
      st === open.length
        ? { k: 'stop', t: `${st} 项受阻`, ids }
        : { k: run ? 'run' : 'wait', t: run ? `${run} 项进行中` : `${open.length} 项待开始`, ids };
  } else if (a.some((c) => c.kind === 'activity' && c.status === 'done')) res = { k: 'ok', t: '已完成', ids };
  else res = ix.hasAim ? { k: 'gap', t: '未安排', ids } : null;
  ix.critMap.set(t, res);
  return res;
}

const critNum = (t) => {
  const a = t.match(/(?:≤|<=|不超过|不高于|最多)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*(?:以内|以下|之内)/),
    b = t.match(/(?:≥|>=|至少|不少于|不低于|达到)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*以上/);
  return a ? { v: +(a[1] || a[2]), up: false } : b ? { v: +(b[1] || b[2]), up: true } : null;
};

/* “77/80”这种，标准写的是百分比，就按百分比算 */
const critVal = (v, t) => {
  const m = String(v).match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
  return m && /[%％]/.test(t) && +m[2]
    ? +((+m[1] / +m[2]) * 100).toFixed(2)
    : parseFloat(
        String(v)
          .replace(/^[^\d-]*/, '')
          .replace(/,/g, ''),
      );
};

/* 约束里写了几月几日的，还剩几天 */
export function daysTo(c) {
  const m = c.kind === 'constraint' && String(c.title).match(/(\d{1,2}) ?月 ?(\d{1,2}) ?[日号]/);
  if (!m) return null;
  const n = new Date(),
    d = new Date(n.getFullYear(), +m[1] - 1, +m[2]);
  if (+d < +n - DAY * 30) d.setFullYear(n.getFullYear() + 1);
  return Math.ceil((+d - +new Date(n.getFullYear(), n.getMonth(), n.getDate())) / DAY);
}

/* 目标的每条标准，后面写着有没有人在做 */
export const CRIT_IC = { ok: 'done', run: 'activity', wait: 'plan', stop: 'wait', gap: 'warn', skip: 'later' };

/* 目标里写了“某某 ≥ 60%”这样的数，就画条虚线 */
export function targetOf(k) {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    m =
      g &&
      String(g.crit || '').match(
        new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(≥|≤|>=|<=|>|<)\\s*([\\d.]+)\\s*(%?)'),
      );
  return m ? { up: /[≥>]/.test(m[1]), v: +m[2], t: m[1] + ' ' + m[2] + m[3] } : null;
}
