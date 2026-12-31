import { agentState } from '../../core/agents.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { targetOf } from '../../core/crits.ts';
import { etaOf } from '../../core/eta.ts';
import { inboxItems } from '../../core/inbox.ts';
import { mdi } from '../../core/md.ts';
import { TERM } from '../../core/terms.ts';
import { DAYS, fmtDur, fmtNear, inDay, mmdd } from '../../core/time.ts';
import type { State } from '../../core/types.ts';
import { last } from '../../core/util.ts';
import { chart, files, metrics } from '../cards/view.ts';
import { ui } from '../state.ts';
import { show, together } from '../ui/show.svelte.ts';
import { avatar } from '../ui/views.ts';
import { each, keyed, packGrid } from './lens.ts';
import Result from './Result.svelte';
import Trends from './Trends.svelte';
import Done from './Done.svelte';
import Sum from './Sum.svelte';

export const dayTabs = () => (app.away ? [['away', '上次查看后'], ...DAYS] : DAYS);

export type SumView = { list: { cls?: string; a: string; n: number; z: string }[]; todo?: number; aim?: string };
export const bare = (b) => (b.k === 'metrics' ? { ...b, list: b.list.map((x) => ({ ...x, pin: null })) } : b); // 视角里不放单独评论的入口
export type ResultView = { none?: { t: string; d: string; more: boolean }; card?: ReturnType<typeof resultOf> };
function resultOf(b, c) {
  const ask = c.review === 'pending' && !c.stale;
  return {
    b: b.id as string,
    id: c.id as string,
    who: avatar(c.by, true),
    from: b.name as string,
    at: fmtNear(c.rev > 1 ? c.upd : c.at) as string,
    st: c.stale
      ? { ic: 'again', t: '待重做', c: 'con' }
      : ask
        ? { ic: 'seen', t: '待查看', c: 'q' }
        : { ic: 'done', t: '已认可', c: 'act' },
    t: c.title as string,
    rev: (c.rev > 1 ? c.rev : 0) as number,
    out: (c.out || '') as string,
    look: (c.look ? mdi(c.look) : '') as string,
    metrics: c.metrics ? bare(metrics(c, true)) : null,
    chart: c.chart ? chart(c) : null,
    files: c.files ? files(c, true) : null,
    ask,
  };
}

/* 同一个指标交过三次以上：画一条走势，一眼看出在变好还是变差 */
function trends(s: State) {
  const m = new Map();
  Object.values(s.cards)
    .filter((c) => c.kind === 'result' && c.metrics && !c.stale)
    .sort((a, b) => a.at - b.at)
    .forEach((c) =>
      c.metrics.forEach((x) => {
        const v = parseFloat(String(x.v).replace(/,/g, ''));
        if (!isFinite(v)) return;
        const id = c.lane + '/' + x.k;
        if (!m.has(id)) m.set(id, []);
        m.get(id).push({ v, t: x.v, c, k: x.k, note: x.note });
      }),
    ); // 只连同一条线上交的，不同 agent 的数不混着比
  return [...m.values()].filter((a) => a.length >= 3).slice(0, 4);
}

export const TREND = { W: 168, H: 46 };
export type TrendView = ReturnType<typeof trendOf>;
function trendOf(b, a) {
  const z = last(a),
    g = targetOf(a[0].k),
    all = [...a.map((p) => p.v), ...(g ? [g.v] : [])],
    { W, H } = TREND,
    lo = Math.min(...all),
    hi = Math.max(...all),
    x = (i) => (5 + ((W - 10) * i) / (a.length - 1)).toFixed(1),
    y = (v) => (hi === lo ? H / 2 : 7 + (H - 14) * (1 - (v - lo) / (hi - lo))).toFixed(1);
  return {
    b: b.id as string,
    k: a[0].k as string,
    why: (z.note || TERM[a[0].k] || '') as string,
    now: z.t as string,
    from: a[0].t as string,
    aim: g ? { ok: g.up ? z.v >= g.v : z.v <= g.v, t: g.t as string, y: y(g.v) } : null,
    line: a.map((p, i) => x(i) + ',' + y(p.v)).join(' '),
    dots: a.map((p, i) => ({
      x: x(i),
      y: y(p.v),
      r: i === a.length - 1 ? 3.8 : 2.5,
      id: p.c.id as string,
      t: p.t as string,
      why: `${p.c.title} · ${mmdd(p.c.at)}`,
    })),
  };
}

export type DoneView = {
  t: string;
  ic: string;
  n: number;
  list: { b: string; id: string; t: string; d: string; at: string }[];
};
export function lensRes(host) {
  const rows = each((b) => ({
    b,
    ...inDay(ui.lens.day, board.state),
    run: board.agentIds
      .map((a) => ({ a, st: agentState(board.state, a) }))
      .filter((x) => x.st.state === 'run')
      .map((x) => {
        const c = board.state.cards[x.st.card];
        return { c, t: etaOf(c) || Infinity };
      }),
    goal: Object.values(board.state.cards).find((c) => c.kind === 'goal'),
  }));
  const n = (k) => rows.reduce((m, r) => m + r[k].length, 0),
    dz = dayTabs().find((d) => d[0] === ui.lens.day)[1],
    wait = rows.reduce((m, r) => m + inBoard(r.b, () => inboxItems(board.state).length), 0),
    bad = rows.reduce(
      (m, r) => m + inBoard(r.b, () => Object.values(board.state.cards).filter((c) => c.status === 'failed').length),
      0,
    );
  if (!host._res) {
    host.innerHTML =
      '<p class="ls-sum ls-x"></p><div class="rs-tr ls-x"></div><div class="rs-w"><div class="rs-g"></div><aside class="rs-s ls-x"></aside></div>';
    host._res = 1;
  }
  const [sum, tr, w] = host.children,
    [grid, side] = w.children,
    g = rows.length === 1 && rows[0].goal;
  const count = (a: string, k: string, z: string) => ({ a, n: n(k), z });
  together(() => {
    show(sum, Sum, {
      list: [
        count(dz + '提交 ', 'res', ' 个结果'),
        count('完成 ', 'done', ' 项任务'),
        count('作出 ', 'dec', ' 项决策'),
        count('', 'run', ' 项进行中'),
        ...(bad ? [{ cls: 'c-fail', a: '', n: bad, z: ' 项出错' }] : []),
      ],
      todo: wait,
      aim: g && g.crit ? oneLine(g.crit, 60) : '',
    });
    show(
      tr,
      Trends,
      rows.length === 1 ? inBoard(rows[0].b, () => trends(board.state).map((x) => trendOf(rows[0].b, x))) : [],
    );
    const list = rows
      .flatMap((r) =>
        inBoard(r.b, () =>
          r.res.map((c) => ({
            at: c.rev > 1 ? c.upd : c.at,
            key: r.b.id + '/' + c.id,
            src: r.b.id + '/' + c.id,
            stale: !!c.stale,
            cls: 'rs' + (c.stale ? ' stale' : ''),
            C: Result,
            m: { card: resultOf(r.b, c) },
          })),
        ),
      )
      .sort((a, b) => a.stale - b.stale || b.at - a.at);
    if (!list.length) {
      const nx = rows.flatMap((r) => r.run).sort((a, b) => a.t - b.t)[0];
      list.push({
        key: 'none',
        cls: 'rs-no ls-x',
        C: Result,
        m: {
          none: {
            t: dz + '暂无结果',
            d: nx
              ? `预计最先完成的是「${what(nx.c)}」${nx.t < Infinity ? `，预计还需 ${fmtDur(nx.t)}` : ''}`
              : '当前没有进行中的任务',
            more: ui.lens.day === 'd0',
          },
        },
      });
    }
    keyed(grid, list);
  });
  packGrid(grid);
  const sec = (t: string, k: string, ic: string, at, d): DoneView[] => {
    const a = rows.flatMap((r) => r[k].map((c) => [r.b, c])).sort((x, y) => at(y[1]) - at(x[1]));
    const list = a.slice(0, 12).map(([b, c]) => ({
      b: b.id,
      id: c.id,
      t: c.title,
      d: d(c) ? oneLine(d(c), 34) : '',
      at: fmtNear(at(c)),
    }));
    return a.length ? [{ t, ic, n: a.length, list }] : [];
  };
  show(side, Done, [
    ...sec(
      '已完成任务',
      'done',
      'done',
      (c) => c.finished || c.upd,
      (c) => c.doneLine,
    ),
    ...sec(
      '已作决策',
      'dec',
      'decision',
      (c) => c.decidedAt || c.at,
      (c) => c.why,
    ),
  ]);
}
