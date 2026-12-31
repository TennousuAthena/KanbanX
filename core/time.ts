import { app } from './context.ts';
import type { State } from './types.ts';

/* ---------- 时间 ---------- */
export const MIN = 60e3;

export const DAY = 864e5;

export const LOAD = Date.now();

export const pad2 = (n) => String(n).padStart(2, '0');

export function dayAt(off, h, m) {
  const d = new Date(LOAD);
  d.setDate(d.getDate() + off);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export const ago = (mins) => LOAD - mins * MIN;

let TODAY0 = 0;

function today0() {
  const n = Date.now();
  if (n < TODAY0 || n >= TODAY0 + DAY) {
    const d = new Date(n);
    TODAY0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  return TODAY0;
}

export const dayDiff = (t) => Math.ceil((today0() - t) / DAY) || 0;

export const mmdd = (t) => {
  const d = new Date(t);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
};

export const fmtClock = (t) => {
  const d = new Date(t);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
};

export const fmtSec = (t) => fmtClock(t) + ':' + pad2(new Date(t).getSeconds());

export const fmtShort = (t) => {
  const k = dayDiff(t);
  return k === 0 ? fmtClock(t) : k === 1 ? '昨天' : mmdd(t);
};

export const fmtNear = (t) => {
  const k = dayDiff(t);
  return k === 0 ? fmtClock(t) : k === 1 ? '昨天 ' + fmtClock(t) : mmdd(t);
};

export const fmtWhen = (t) => {
  const k = dayDiff(t);
  return (k === 0 ? '今天' : k === 1 ? '昨天' : mmdd(t)) + ' ' + fmtClock(t);
};

export function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟';
  const h = m / 60;
  return h < 24 ? Math.floor(h * 2) / 2 + ' 小时' : Math.floor(h / 24) + ' 天';
}

export const DAY_OVER = 8; // 各留几张在外面；凑不够 3 张不收；超过 8 张按天分

/* 一叠太多时按时间再分：先按天，太散就按周，再散就按月 */
export const UNIT = [
  (t) => dayKey(t),
  (t) => {
    const d = new Date(t);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return 'w' + dayKey(d);
  },
  (t) => 'm' + dayKey(t).slice(0, 7),
];

export const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

export const fmtEta = (t) => {
  const k = -dayDiff(t);
  return (
    (k === 0 ? '今天 ' + fmtClock(t) : k === 1 ? '明天 ' + fmtClock(t) : k === 2 ? '后天' : ' ' + mmdd(t)) +
    (k === 2 ? '' : ' ')
  );
};

/* ---------- 说时间 ---------- */
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const HOUR = 60 * MIN;

const weekNo = (t) => {
  const d = new Date(t);
  d.setHours(12, 0, 0, 0);
  return Math.floor((d.getTime() / DAY + 3) / 7 - d.getTimezoneOffset() / 1440 / 7);
};

export const clock1 = (t) => {
  const d = new Date(t);
  return d.getHours() + ':' + pad2(d.getMinutes());
};

/* 往后说：今天 20:00、明天 9:00、周五 9:00、下周一 9:00、1 月 8 日 */
export function fmtThen(t, short?) {
  const k = -dayDiff(t),
    d = new Date(t),
    w = weekNo(t) - weekNo(Date.now()),
    c = short ? '' : ' ' + clock1(t);
  return k < 0
    ? fmtWhen(t)
    : k === 0
      ? '今天' + c
      : k === 1
        ? '明天' + c
        : k === 2 && short
          ? '后天'
          : w === 0
            ? WEEK[d.getDay()] + c
            : w === 1
              ? '下' + WEEK[d.getDay()] + c
              : `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export const agoZh = (t) => {
  const x = fmtDur(Date.now() - t);
  return x === '刚刚' ? x : x + '前';
};

export const fmtSpan = (ms) => (ms < MIN ? '不到 1 分钟' : fmtDur(ms));

/* ---------- 今日结果：交回来的摆在一起看，旁边是做完的和定下的 ---------- */
export const DAYS = [
  ['d0', '今天'],
  ['d1', '昨天'],
  ['d7', '近 7 天'],
  ['all', '全部'],
];

const IN_DAY_CACHE = new WeakMap<State, Map<string, { rev: number; d0: number; aw: number; v: any }>>();

export function inDay(k: string, s: State) {
  const t0 = today0(),
    rev = s._rev || 0,
    aw = app.away ? app.away.t : 0;
  let m = IN_DAY_CACHE.get(s);
  if (m) {
    const c = m.get(k);
    if (c && c.rev === rev && c.d0 === t0 && c.aw === aw) return c.v;
  } else {
    m = new Map();
    IN_DAY_CACHE.set(s, m);
  }
  const [a, b] = {
      d0: [t0, Infinity],
      d1: [t0 - DAY, t0],
      d7: [t0 - 6 * DAY, Infinity],
      all: [0, Infinity],
      away: [aw || t0, Infinity],
    }[k],
    ok = (t) => t >= a && t < b,
    C = Object.values(s.cards),
    by = (f) => (x, y) => f(y) - f(x);
  const got = (c) => (c.rev > 1 ? c.upd : c.at);
  const v = {
    res: C.filter((c) => c.kind === 'result' && ok(got(c))).sort(by(got)),
    done: C.filter((c) => c.kind === 'activity' && c.status === 'done' && ok(c.finished || c.upd)).sort(
      by((c) => c.finished || c.upd),
    ),
    dec: C.filter((c) => c.kind === 'decision' && ok(c.decidedAt || c.at)).sort(by((c) => c.decidedAt || c.at)),
  };
  m.set(k, { rev, d0: t0, aw, v });
  return v;
}
