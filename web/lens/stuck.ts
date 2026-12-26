import Stuck from './Stuck.svelte';
import {
  cameTask,
  gaveNeed,
  nudgeTask,
  parkTask,
  pauseAgent,
  resumeTask,
  retryTask,
  userAnswer,
  userUnlink,
} from '../../core/actions.ts';
import { what } from '../../core/cards.ts';
import { app, board, inBoard, nameOf } from '../../core/context.ts';
import { causeOf, extText, fruitOf, graphOf, SRC, SRC_RANK, srcName, stateOf } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { agentOf } from '../../core/lookup.ts';
import { fmtDur } from '../../core/time.ts';
import { undoOn } from '../../core/undo.ts';
import { shortT } from '../../core/util.ts';
import { para, text, type TextView } from '../cards/text.ts';
import { type Block, need } from '../cards/view.ts';
import { $, $$ } from '../dom.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar, type AvatarView, type Bit, tag } from '../ui/views.ts';
import { each, renderLens, scope } from './lens.ts';
import { wires } from './wires.ts';

/* ---------- 阻塞：一个源头一行，左边是源头和能马上按的按钮，右边是跟着停下的 ---------- */
export type StuckBtn = {
  do?: string;
  todo?: string;
  todo2?: string;
  ic: string;
  t: string;
  on?: boolean;
  wrap?: boolean;
};
export type StuckBlock =
  { k: 'p' | 'code'; t: string } | { k: 'text'; m: TextView } | { k: 'need'; m: Extract<Block, { k: 'need' }> };
export type SourceView = {
  b: string;
  id: string;
  card: string;
  ic: string;
  zh: string;
  who: AvatarView | null;
  from: { ic: string; t: string } | null;
  at: string;
  t: string;
  link: boolean;
  off: AvatarView | null;
  body: StuckBlock[];
  acts: StuckBtn[];
};

const p = (t: string): StuckBlock => ({ k: 'p', t }),
  words = (s): StuckBlock[] => (s ? [{ k: 'text', m: para(s) }] : []),
  btn = (v: string, ic: string, t: string, on = false): StuckBtn => ({ do: v, ic, t, on }),
  todo = (id: string, ic: string, t: string): StuckBtn => ({ todo: id, ic, t });

/* 这个源头要说什么、能按什么 */
function source(b, x): SourceView {
  const c = board.state.cards[x.id],
    name = (id) => what(board.state.cards[id]),
    who = x.lane || (c && agentOf(c)),
    cur = c && (c.steps || []).find((s) => s.s === 'fail' || s.s === 'run'),
    step = cur ? cur.t : '开始',
    v: SourceView = {
      b: b.id,
      id: x.id,
      card: c ? c.id : '',
      ic: SRC[x.k][0],
      zh: SRC[x.k][1],
      who: who && x.k !== 'off' ? avatar(who, true) : null,
      from: ui.lens.all || app.mode === 'wall' ? { ic: bIcon(b), t: b.name } : null,
      at: x.at ? fmtDur(Date.now() - x.at) : '',
      t: c ? c.title : '',
      link: !!c,
      off: null,
      body: [],
      acts: [],
    };
  switch (x.k) {
    case 'ask':
      if (c.context) v.body = [{ k: 'text', m: { ...text(c, 'context'), fold: undefined } }];
      v.acts = [
        ...c.options.slice(0, 3).map((o, i) => btn('answer:' + i, o.rec ? 'Star-f' : '', shortT(o.label, 16), !!o.rec)),
        todo(c.id, '', c.options.length > 3 ? `查看全部 ${c.options.length} 个选项` : '查看详情'),
      ];
      break;
    case 'need':
      v.body = [...words(c.context), ...need(c, true).map((m) => ({ k: 'need', m }) as StuckBlock)];
      v.acts = [btn('gave', 'check', '已全部提供', true), todo(c.id, 'comment', '无法提供')];
      break;
    case 'fail':
      v.body = [
        p((cur ? `失败步骤「${cur.t}」` : '执行失败') + (c.tries ? `，已尝试 ${c.tries} 次` : '')),
        ...(c.error ? [{ k: 'code', t: shortT(c.error, 160) } as StuckBlock] : []),
      ];
      v.acts = [
        btn('retry:1', 'again', '重试', true),
        btn('retry:skip', 'next', '跳过此步骤'),
        todo(c.id, 'comment', '更换方案'),
      ];
      break;
    case 'quiet':
      v.body = [p(`当前步骤「${step}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展`)];
      v.acts = [btn('nudge:1', 'play', '催办', true), btn('nudge:again', 'again', '从此步骤重新执行')];
      break;
    case 'paused':
      v.body = [p(`暂停于「${step}」`)];
      v.acts = [btn('resume', 'play', '继续执行', true)];
      break;
    case 'parked':
      v.body = [p('此项已搁置，后续任务相应暂停')];
      v.acts = [btn('unpark', 'undo', '恢复', true)];
      break;
    case 'ext':
      v.body = [p(extText(c.ext)), ...words(c.ext.note)];
      v.acts = [btn('came', 'check', '已就绪'), { todo2: c.id, ic: 'comment', t: '更换方案' }];
      break;
    case 'off':
      v.off = avatar(x.lane, false, '', 'asleep');
      v.t = nameOf(x.lane) + '已暂停';
      v.body = [p('该 agent 已暂停，其排队任务均不执行')];
      v.acts = [btn('wake', 'play', '恢复执行', true)];
      break;
    case 'loop': {
      const R = x.ids;
      v.link = false;
      v.t = [...R, R[0]].map((id) => `「${name(id)}」`).join('等待');
      v.body = [p('任务之间形成循环依赖，解除任意一处即可继续')];
      v.acts = R.map((id, i) => {
        const y = R[(i + 1) % R.length];
        return { ...btn(`cut:${id}:${y}`, 'unlink', `解除「${name(id)}」对「${name(y)}」的依赖`), wrap: true };
      });
    }
  }
  return v;
}

/* 跟着停下的，按隔了几步分列 */
export type HeldView = { id: string; from: string; also: boolean; who: AvatarView | null; t: string; d: string };
const SHOW = 6;
function held(x) {
  const g = graphOf(board.state),
    one = (o): HeldView => {
      const c = board.state.cards[o.id],
        a = agentOf(c),
        also = [...(g.roots[o.id] || [])]
          .filter((r) => r !== x.id)
          .map((r) => g.by[r])
          .find(Boolean);
      return {
        id: o.id,
        from: o.from,
        also: !!also,
        who: a ? avatar(a, true) : null,
        t: c.title,
        d: also ? `另需${srcName(board.state, also)}：${SRC[also.k][1]}` : '仅受此影响',
      };
    };
  return {
    cols: [1, 2, 3]
      .map((d) => x.out.filter((o) => o.d === d))
      .filter((a) => a.length)
      .map((a) => ({ list: a.slice(0, SHOW).map(one) as HeldView[], more: Math.max(0, a.length - SHOW) })),
    far: x.out.filter((o) => o.d > 3).length as number,
  };
}

export type StuckView = {
  sum: Bit[];
  main: { key: string; src: string; cls: string; m: SourceView; held: ReturnType<typeof held> }[];
  h: string;
  rest: { key: string; src: string; cls: string; m: SourceView }[];
  none: AvatarView[] | null;
  norm: { n: number; open: boolean; list: { b: string; id: string; who: AvatarView; t: string; d: string }[] } | null;
};

export function lensStuck(host) {
  const rows = each((b) => ({ b, g: graphOf(board.state) })),
    all = rows
      .flatMap(({ b, g }) => g.src.map((x) => ({ b, x, key: b.id + '/' + x.id })))
      .sort(
        (p, q) =>
          SRC_RANK[p.x.k] - SRC_RANK[q.x.k] ||
          q.x.solo - p.x.solo ||
          q.x.out.length - p.x.out.length ||
          p.x.at - q.x.at,
      ),
    n = rows.reduce((m, r) => m + r.g.stuck.size, 0),
    main = all.filter((o) => o.x.out.length),
    rest = all.filter((o) => !o.x.out.length),
    norm = rows.flatMap(({ b, g }) => g.normal.map((id) => ({ b, g, id }))),
    top = main[0],
    num = (v) => tag('b', v),
    cur = (x) => (ui.lens.cur === x.id ? ' cur' : '');
  const sum: Bit[] = [];
  if (n || all.length) {
    sum.push(...(n ? [num(n), ' 项任务受阻'] : ['没有受阻的任务']));
    sum.push(...(all.length ? ['，共 ', num(all.length), ' 个源头。'] : ['。']));
    if (top) {
      const { solo, out } = top.x;
      sum.push(`建议优先处理${inBoard(top.b, () => srcName(board.state, top.x))}，`);
      if (solo === out.length) sum.push('可解除 ', num(solo), ' 项阻塞');
      else if (solo) sum.push(`影响 ${out.length} 项任务，其中 `, num(solo), ' 项仅受此影响');
      else sum.push(`影响 ${out.length} 项任务，这些任务同时受其他事项影响`);
      sum.push('。');
    }
  }
  show(host, Stuck, {
    sum,
    main: main.map(({ b, x, key }) =>
      inBoard(b, () => ({
        key,
        src:
          b.id + '/' + (board.state.cards[x.id] ? x.id : x.ids ? x.ids[0] : (board.state.lanes[x.lane] || [])[0] || ''),
        cls: `sx k-${x.k}${cur(x)}`,
        m: source(b, x),
        held: held(x),
      })),
    ),
    h: main.length ? '受阻，但未影响其他任务' : '受阻任务',
    rest: rest.map(({ b, x, key }) =>
      inBoard(b, () => ({
        key,
        src: b.id + '/' + (board.state.cards[x.id] ? x.id : ''),
        cls: `sx one k-${x.k}${cur(x)}`,
        m: source(b, x),
      })),
    ),
    none: all.length
      ? null
      : scope()
          .flatMap((b) => inBoard(b, () => board.agentIds.map((a) => avatar(a, false, '', 'joy'))))
          .slice(0, 7),
    norm: norm.length
      ? {
          n: norm.length,
          open: !!ui.lens.more,
          list: ui.lens.more
            ? norm.slice(0, 30).map(({ b, g, id }) =>
                inBoard(b, () => {
                  const c = board.state.cards[id],
                    w = g.wait[id];
                  return {
                    b: b.id,
                    id,
                    who: avatar(agentOf(c), true),
                    t: c.title,
                    d: `等待${w
                      .slice(0, 2)
                      .map((y) => `「${what(board.state.cards[y])}」`)
                      .join('、')}${w.length > 2 ? `等 ${w.length} 项` : ''}，${stateOf(board.state, w[0])}`,
                  };
                }),
              )
            : [],
        }
      : null,
  } as StuckView);
  wires(
    $$('.sx-m>.sx', host).map((el) => {
      const to = $$('.sn', el),
        by = Object.fromEntries(to.map((e) => [e.dataset.n, e])),
        cls = el.classList.contains('k-fail') ? 'bad' : 'hold';
      return {
        svg: $('.wires', el),
        list: innerWidth < 760 ? [] : to.map((b) => ({ a: by[b.dataset.p] || $('.sx-l', el), b, cls })),
      };
    }),
  );
  if (ui.lens.cur && !ui.lens.seen) {
    ui.lens.seen = 1;
    const el = $('.sx.cur', host);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
  }
}

/* 在这里直接把源头解开 */
export function stuckDo(b, sid, act) {
  const [k, v, w] = act.split(':');
  let msg = '';
  inBoard(b, () => {
    const g = graphOf(board.state),
      x = g.by[sid],
      n = x ? x.solo : 0;
    if (!x) return;
    if (k === 'answer') {
      userAnswer(sid, +v);
      msg = '已决定';
    }
    if (k === 'gave') {
      gaveNeed(sid);
      msg = '已提供';
    }
    if (k === 'retry') {
      retryTask(sid, v);
      msg = v === 'skip' ? '已跳过' : '已安排重试';
    }
    if (k === 'nudge') {
      nudgeTask(sid, v);
      msg = v === 'again' ? '已从此步骤重新执行' : '已催办';
    }
    if (k === 'resume') {
      resumeTask(sid);
      msg = '已继续';
    }
    if (k === 'unpark') {
      parkTask(sid, false);
      msg = '已恢复';
    }
    if (k === 'came') {
      cameTask(sid);
      msg = '已继续';
    }
    if (k === 'wake') {
      pauseAgent(x.lane);
      msg = nameOf(x.lane) + '已继续';
    }
    if (k === 'cut') {
      const e = Object.values(board.state.edges).find(
        (e) => fruitOf(e) === v && causeOf(e) === w && (e.rel === '依赖' || e.rel === '卡住'),
      );
      if (e) userUnlink(e.id);
      msg = '已解除依赖';
    }
    if (n && ['answer', 'gave', 'came', 'cut', 'wake', 'resume', 'unpark'].includes(k)) msg += `，${n} 项任务可继续`;
  });
  app.wallDirty = true;
  renderLens();
  if (msg)
    say(msg, () => {
      undoOn(b);
      if (ui.lens) renderLens();
    });
}
