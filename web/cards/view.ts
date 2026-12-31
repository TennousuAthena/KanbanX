/* =========================================================
   一张卡要显示什么。这里只算数据，不写页面；怎么画在同目录的组件里。
   卡片的身子是一串小块（Block），按卡片种类和状态排出来，视角和详情也用同样的小块
   ========================================================= */
import { callDue, callWhen } from '../../core/calls.ts';
import { agentOff, oneLine, readersOf, what } from '../../core/cards.ts';
import { app, board, live, nameOf, nowView } from '../../core/context.ts';
import { capOf, CRIT_IC, critsOf, critState, daysTo, zi } from '../../core/crits.ts';
import { diffParts } from '../../core/describe.ts';
import { etaOf, etaTip, queueNo } from '../../core/eta.ts';
import { extText, graphOf, isAsk, openTask, SRC, srcName, stateOf, troubleOf } from '../../core/graph.ts';
import { kindInfo } from '../../core/labels.ts';
import { agentOf, idxOf, tellsOf } from '../../core/lookup.ts';
import { mdi, mdPlain } from '../../core/md.ts';
import { heard, ownCall } from '../../core/recap.ts';
import { isTask } from '../../core/state.ts';
import { firstSay, TELL } from '../../core/tells.ts';
import { TERM } from '../../core/terms.ts';
import { isUnread, msgCount, openOnly, threadsOf } from '../../core/threads.ts';
import { fmtDur, fmtShort, fmtWhen, MIN } from '../../core/time.ts';
import { fileName, last, shortT } from '../../core/util.ts';
import { strip, type StripView } from '../notes/view.ts';
import { act, type ActView, ago, type AgoView, avatar, type AvatarView, spent } from '../ui/views.ts';
import { isLong, para, text, type TextView } from './text.ts';

/* ---------- 每一处都能单独评论 ---------- */
/* n 是几条评论；没有评论时 n 为 0，指着才露出“评论” */
export type PinView = { n: number; fresh: boolean } | null;
export const partThreads = (c, key: string) =>
  (idxOf(board.view).openThreadsByCard.get(c.id) || []).filter((t) => t.part === key);
export function pin(c, key: string): PinView {
  const a = partThreads(c, key);
  return a.length ? { n: msgCount(a), fresh: a.some(isUnread) } : live() ? { n: 0, fresh: false } : null;
}

/* ---------- 小块 ---------- */
export type StepView = {
  k: string;
  s: string;
  t: string;
  short: string;
  u: boolean;
  dur: string;
  label: string;
  wait: boolean;
  pin: PinView;
};
type Phase = {
  key: string;
  t: string;
  st: string;
  done: number;
  n: number;
  cur: string;
  open: boolean;
  steps: StepView[];
};
export type OptionView = {
  i: number;
  t: string;
  d: string;
  two: boolean;
  rec: boolean;
  conflict: string;
  pin: PinView;
};
export type MetricView = {
  i: number;
  k: string;
  v: string;
  d: string;
  bad: boolean;
  fall: boolean;
  why: string;
  pin: PinView;
};
export type FileView = { i: number; f: string; name: string; pin: PinView };
export type Block =
  | { k: 'title'; t: string }
  | { k: 'mind'; text: TextView; id: string; on: boolean }
  | ({ k: 'strip' } & StripView)
  | { k: 'field'; f: string; label: string; cls: string; long: boolean; text?: TextView; diff?: Diff; pin: PinView }
  | { k: 'suggest'; who: AvatarView; why: string; acts: ActView[] }
  | { k: 'sub'; f: string; text: TextView }
  | { k: 'hint'; t: string; cls?: string }
  | { k: 'acts'; list: ActView[] }
  | { k: 'names'; f: string; label: string; list: string[]; pin: PinView }
  | { k: 'crits'; list: { html: string; k: string; t: string; why: string; ic: string }[]; pin: PinView }
  | { k: 'meta'; ic?: string; t?: string; cls?: string; span?: boolean }
  | { k: 'wait'; ic: string; t?: string; pre?: string; ago?: AgoView; title?: string; who?: AvatarView[] }
  | { k: 'own'; ic: string; t: string }
  | { k: 'need'; items: { i: number; t: string; d: string; ok: boolean }[]; on: boolean; where: string }
  | { k: 'opts'; list: OptionView[]; more: null | { key: string; open: boolean; n: number } }
  | { k: 'ask' }
  | { k: 'resolved'; ic: string; t: string }
  | { k: 'done'; t: string; warn: boolean }
  | { k: 'quiet'; t: string }
  | { k: 'status'; t: string; alt: boolean; ask: boolean }
  | { k: 'progress'; pct: number; ago: AgoView; eta: string; tip: string; btn: null | 'pause' | 'resume' }
  | { k: 'phases'; list: Phase[] }
  | { k: 'steps'; list: StepView[]; all: string; n: number; done: number; rest: number }
  | { k: 'steplist'; list: StepView[]; key: string }
  | { k: 'metric'; t: string; pin: PinView }
  | { k: 'fail'; t: string; code: string }
  | { k: 'plain' }
  | { k: 'ext'; t: string; over: boolean }
  | { k: 'para'; text: TextView; long: boolean }
  | { k: 'stale' }
  | { k: 'metrics'; cls: string; list: MetricView[]; more: null | { key: string; open: boolean; n: number } }
  | ({ k: 'chart' } & ChartView)
  | { k: 'look'; text: TextView; pin: PinView }
  | { k: 'out'; t: string; n: number; over: number; tip: string }
  | { k: 'checked' | 'doubt'; text: TextView; pin: PinView }
  | { k: 'files'; list: FileView[]; more: null | { key: string; open: boolean; n: number } };

type Diff = { a: string; del: string; add: string; z: string };
export function diffOf(x, y): Diff {
  const { a, i, j, del, add } = diffParts(x, y);
  return { a: a.slice(0, i), del, add, z: a.slice(a.length - j) };
}

/* 一个“小标签 + 内容”的字段；agent 对它有建议时，直接在原文上标出改动 */
export function field(c, f: string, label: string, cls = 'detail'): Block[] {
  const g = c.suggest && c.suggest.field === f ? c.suggest : null;
  if (!c[f] && !g) return [];
  const b: Block = {
    k: 'field',
    f,
    label,
    cls: g ? '' : cls,
    long: !g && isLong(c[f]),
    ...(g ? { diff: diffOf(c[f], g.value) } : { text: text(c, f) }),
    pin: pin(c, f),
  };
  if (!g) return [b];
  const acts = live() ? [act('sg', 1, 'check', '采纳', true), act('sg', 0, 'x', '忽略')] : [];
  return [b, { k: 'suggest', who: avatar(g.by, true), why: g.why, acts }];
}
const hint = (t: string, cls = ''): Block => ({ k: 'hint', t, cls });
const acts = (...list: ActView[]): Block => ({ k: 'acts', list });
const when = (on: unknown, ...b: Block[]) => (on ? b : []);

/* 目标的每条标准：有没有人在做 */
function crits(c): Block[] {
  const L = critsOf(c),
    st = L.map((t) => critState(board.view, t));
  if (!st.some(Boolean) || (c.suggest && c.suggest.field === 'crit')) return field(c, 'crit', '标准');
  const list = L.map((t, i) => {
    const x = st[i];
    const why = !x ? '' : x.k === 'gap' ? '点击分配任务' : x.ids.length ? '点击查看相关任务' : '';
    return { html: mdi(t), k: x ? x.k : '', t: x ? x.t : '', why, ic: x ? CRIT_IC[x.k] : '' };
  });
  return [{ k: 'crits', list, pin: pin(c, 'crit') }];
}

/* 写了日期的约束：还剩几天，照现在这样来不来得及 */
function due(c): Block[] {
  const n = daysTo(c);
  if (n === null) return [];
  const k = graphOf(board.view).stuck.size,
    t = n < 0 ? `已超过 ${-n} 天` : n === 0 ? '今日到期' : `剩余 ${n} 天`;
  return [
    {
      k: 'meta',
      ic: 'today',
      span: true,
      cls: 'due' + (n <= 7 && n >= 0 ? ' near' : ''),
      t: t + (k && n >= 0 ? `，当前 ${k} 项受阻` : ''),
    },
  ];
}

const heardOf = (c, on: boolean): Block[] =>
  heard(c)
    ? [
        { k: 'own', ic: 'ask', t: `${nameOf(c.by)}将此记录为你的决定，请核实` },
        ...when(on, acts(act('okd', 1, 'check', '属实', true), act('heard', 'no', 'x', '不属实'))),
      ]
    : [];

/* 要你给东西：写明要什么、放哪。这里不收密码，都是你自己弄好了，回来点一下 */
export function need(c, wide = false): Block[] {
  const N = c.need,
    on = live(),
    left = N.items.filter((x) => !x.ok).length,
    items = N.items.map((x, i) => ({ i, t: x.t, d: x.d || '', ok: !!x.ok }));
  return [
    { k: 'need', items, on, where: N.where || '' },
    ...when(
      on && !wide,
      acts(
        act('gave', 1, 'check', left && left < N.items.length ? '其余已提供' : '已全部提供', true),
        act('gave', 0, 'comment', '无法提供'),
      ),
    ),
  ];
}

/* 选项太多先露出 5 个，推荐的一定在里面 */
function options(c): Block {
  const all = (c.options || []).map((o, i) => [o, i]),
    key = 'o:' + c.id,
    open = !!board.open[key];
  let list = all;
  if (all.length > 6 && !open) {
    const r = all.findIndex(([o]) => o.rec);
    list = all.slice(0, 5);
    if (r > 4) list[4] = all[r];
  }
  return {
    k: 'opts',
    list: list.map(([o, i]) => ({
      i,
      t: o.label,
      d: o.detail || '',
      two: o.label.length + (o.detail || '').length > 17,
      rec: !!o.rec,
      conflict: o.conflict || '',
      pin: pin(c, 'opt:' + i),
    })),
    more: all.length > 6 ? { key, open, n: all.length - 5 } : null,
  };
}

/* ---------- 步骤 ---------- */
export const stepOf = (c, s, i: number): StepView => ({
  k: s.k,
  s: s.s,
  t: s.t,
  short: shortT(s.t, 16),
  u: !!s.u,
  dur: s.d ? fmtDur(s.d) : '',
  label: `第 ${i + 1} 步 · ${s.t}`,
  wait: c.kind === 'activity' && c.status !== 'done', // 执行中的卡：还没轮到的步骤也留出图标的位置，换步时宽度不变、不重新折行
  pin: pin(c, 'step:' + s.k),
});

/* 步骤多的时候：做完的合成一个数，只露出正在做的前后几步；分了阶段的，一个阶段一行 */
export function steps(c): Block[] {
  const a = c.steps;
  if (!a || !a.length) return [];
  const key = 's:' + c.id,
    busy = (s) => s.s === 'run' || s.s === 'fail',
    of = (s, i) => stepOf(c, s, i);
  if (a.some((s) => s.g)) {
    const G = [];
    a.forEach((s, i) => {
      const g = s.g || '其他';
      if (!G.length || last(G).g !== g) G.push({ g, a: [] });
      last(G).a.push([s, i]);
    });
    const list = G.map(({ g, a }, n) => {
      const done = a.filter(([s]) => s.s === 'done').length,
        cur = a.find(([s]) => busy(s)),
        key = `s:${c.id}:${n}`,
        open = !!board.open[key];
      return {
        key,
        t: g,
        st: done === a.length ? 'done' : cur ? 'run' : 'todo',
        done,
        n: a.length,
        cur: cur && !open ? shortT(cur[0].t, 12) : '',
        open,
        steps: open ? a.map(([s, i]) => of(s, i)) : [],
      };
    });
    return [{ k: 'phases', list }];
  }
  if (a.length <= 8) return [{ k: 'steps', list: a.map(of), all: key, n: a.length, done: 0, rest: 0 }];
  if (board.open[key]) return [{ k: 'steplist', list: a.map(of), key }];
  const shown = (s) => partThreads(c, 'step:' + s.k).length,
    k = a.findIndex((s) => s.s !== 'done'),
    at = k < 0 ? a.length : k,
    lo = Math.max(0, at - 1),
    hi = Math.min(a.length, at + 3),
    list = [];
  a.forEach((s, i) => {
    if ((i >= lo && i < hi) || shown(s)) list.push(of(s, i));
  });
  const hid = (L) => L.filter((s) => !shown(s)).length;
  return [{ k: 'steps', list, all: key, n: a.length, done: hid(a.slice(0, lo)), rest: hid(a.slice(hi)) }];
}

/* ---------- 结果 ---------- */
export function metrics(c, full = false): Block {
  const key = 'o:' + c.id,
    M = c.metrics,
    cut = M.length > 6 && !full,
    open = !!board.open[key],
    len = (s) => [...String(s || '')].reduce((n, x) => n + (x.codePointAt(0) > 255 ? 1.7 : 1), 0),
    wide = Math.max(...M.map((m) => len(m.v) + (m.d ? 2 + len(m.d) * 0.7 : 0)));
  // 数字长就少摆几列，别切掉
  const cols = full
    ? 'wrap'
    : M.length > 2 && wide > 6
      ? wide > 12
        ? 'c1'
        : 'c2'
      : M.length === 2 && wide > 12
        ? 'c1'
        : '';
  return {
    k: 'metrics',
    cls: cols || (M.length > 3 ? 'many' : ''),
    list: (cut && !open ? M.slice(0, 5) : M).map((m, i) => ({
      i,
      k: m.k,
      v: m.v,
      d: m.d || '',
      bad: !!m.bad,
      fall: /^[-−]/.test(m.d),
      why: m.note || TERM[m.k] || '',
      pin: pin(c, 'metric:' + i),
    })),
    more: cut ? { key, open, n: M.length - 5 } : null,
  };
}

/* 成品就是一小段话的：原文摆出来，一点就复制 */
export function out(c): Block {
  const n = zi(c.out),
    k = capOf(board.view, `${c.title} ${c.short || ''}`),
    over = Math.max(0, k ? n - k.n : 0);
  return { k: 'out', t: c.out, n, over, tip: over ? '要求为「' + k.t + '」' : '含标点符号' };
}

export type ChartView = {
  title: string;
  grid: { y: number; ty: number; t: string }[];
  bars: {
    key: string;
    label: string;
    tip: string;
    x: string;
    y: string;
    w: string;
    h: string;
    c: string;
    cx: string;
    v: string;
    vy: string;
    dot: string;
  }[];
  names: { x: string; t: string }[];
  legend: { c: string; t: string }[];
};
export const CHART = { W: 290, H: 112, pl: 22, pb: 17, pt: 13 };
export function chart(c): ChartView {
  const ch = c.chart,
    { W, H, pl, pb, pt } = CHART,
    n = ch.classes.length,
    m = ch.series.length,
    gw = (W - pl) / n,
    bw = Math.min(18, (gw - 11) / m),
    y = (v) => pt + (H - pt - pb) * (1 - v),
    bars = [];
  ch.classes.forEach((cl, i) => {
    const gx = pl + gw * i + (gw - bw * m - 2 * (m - 1)) / 2;
    ch.series.forEach((s, j) => {
      const v = s.values[i],
        x = gx + j * (bw + 2),
        key = `bar:${i}:${j}`,
        label = `${cl} · ${s.name} ${v.toFixed(2)}`;
      bars.push({
        key,
        label,
        tip: label + '（点击评论）',
        x: x.toFixed(1),
        y: y(v).toFixed(1),
        w: bw.toFixed(1),
        h: (H - pb - y(v)).toFixed(1),
        c: s.color,
        cx: (x + bw / 2).toFixed(1),
        v: m === 1 ? v.toFixed(2) : '',
        vy: (y(v) - 3).toFixed(1),
        dot: partThreads(c, key).length ? (y(v) + 1).toFixed(1) : '',
      });
    });
  });
  return {
    title: ch.title || '',
    grid: [0, 0.5, 1].map((t) => ({ y: y(t), ty: y(t) + 3, t: String(t) })),
    bars,
    names: ch.classes.map((t, i) => ({ x: (pl + gw * i + gw / 2).toFixed(1), t })),
    legend: m > 1 ? ch.series.map((s) => ({ c: s.color, t: s.name })) : [],
  };
}

export function files(c, plain = false, max = 4): Block {
  const key = 'o:' + c.id + ':f',
    a = c.files || [],
    open = !!board.open[key],
    cut = a.length > max && !open;
  return {
    k: 'files',
    list: (cut ? a.slice(0, max - 1) : a).map((f, i) => ({
      i,
      f,
      name: fileName(f),
      pin: plain ? null : pin(c, 'file:' + i),
    })),
    more: a.length > max && !plain ? { key, open: !cut, n: a.length - max + 1 } : null,
  };
}

/* 等外面：审核、供货、排队的机器。写明等谁、等了多久、大概什么时候有结果 */
function ext(c): Block[] {
  const x = c.ext;
  return [
    { k: 'ext', t: extText(x), over: !!(x.eta && x.eta < nowView()) },
    ...when(x.note, { k: 'para', text: para(x.note), long: isLong(x.note) }),
    { k: 'wait', ic: 'clock', title: '已等待', pre: '已等待 ', ago: spent(x.since || c.upd) },
    ...when(live(), acts(act('came', 1, 'check', '已就绪', true), act('came', 0, 'comment', '更换方案'))),
  ];
}

/* 出错：说清哪一步、什么错、试了几次，然后让你选 */
function failed(c): Block[] {
  const cur = (c.steps || []).find((s) => s.s === 'fail' || s.s === 'run'),
    t = (cur ? `失败步骤「${cur.t}」` : '执行失败') + (c.tries ? `，已尝试 ${c.tries} 次` : '');
  return [
    { k: 'fail', t, code: c.error || '' },
    ...steps(c),
    ...when(
      live(),
      hint('无法自行恢复，请选择处理方式', 'detail'),
      acts(
        act('retry', 1, 'again', '重试', true),
        act('retry', 'skip', 'next', '跳过'),
        act('retry', 'tell', 'comment', '补充说明'),
      ),
      { k: 'plain' },
    ),
  ];
}

/* 正在做的 */
function running(c, on: boolean, off: boolean): Block[] {
  const wf = board.view.cards[c.waitFor],
    cur = (c.steps || []).find((s) => s.s === 'run'),
    quiet = c.quietAt && c.status === 'running' && !off,
    waiting = c.status === 'waiting';
  const st = quiet
    ? '无进展'
    : waiting
      ? wf && wf.kind === 'question'
        ? what(wf)
        : '即将继续'
      : c.status === 'paused' || off
        ? cur
          ? '暂停于：' + cur.t
          : '已暂停'
        : c.stepNote || '开始';
  const same = c.status === 'running' && !off && cur && st === cur.t, // 步骤里已经写了，近景就不重复
    left = etaOf(c);
  const stall = `${c.gone ? '会话已关闭' : fmtDur(nowView() - c.quietAt) + '无进展'}，当前步骤「${cur ? cur.t : c.stepNote || '开始'}」`;
  return [
    ...when(quiet, { k: 'quiet', t: stall }),
    ...when(!(waiting && isAsk(wf)), { k: 'status', t: st, alt: !!(same || quiet), ask: waiting }),
    {
      k: 'progress',
      pct: Math.round((c.progress || 0) * 100),
      ago: spent(c.started || c.at),
      eta: left > MIN ? fmtDur(left) : '',
      tip: etaTip(c),
      btn: on && !off ? (c.status === 'paused' ? 'resume' : 'pause') : null,
    },
    ...steps(c),
    ...(!quiet || !on
      ? []
      : c.gone
        ? [hint('在项目文件夹中重新启动 agent 并输入“继续”，即可从此处继续', 'detail')]
        : [
            hint('任务可能已阻塞，可催办或从此步骤重新执行', 'detail'),
            acts(act('nudge', 1, 'play', '催办', true), act('nudge', 'again', 'again', '重新执行')),
          ]),
    ...when(c.metric, { k: 'metric', t: c.metric, pin: pin(c, 'metric') }),
  ];
}

/* ---------- 身子：按种类排 ---------- */
function body(c, on: boolean, off: boolean): Block[] {
  const T: Block[] = [
    { k: 'title', t: c.title },
    ...when(c.mind, { k: 'mind', text: text(c, 'mind'), id: c.id, on }),
    ...when((c.media || []).length, { k: 'strip', ...strip(c) }),
  ];
  const asked: Block = { k: 'wait', ic: 'clock', title: '提出至今', ago: ago(c.at) };
  switch (c.kind) {
    case 'goal':
      return [...T, ...when(c.body, { k: 'sub', f: 'body', text: text(c, 'body') }), ...crits(c)];
    case 'constraint':
      return [...T, ...field(c, 'why', '理由'), ...due(c), ...heardOf(c, on)];
    case 'decision': {
      const sup = c.status === 'superseded' && board.view.cards[c.supersededBy];
      return [
        ...T,
        ...field(c, 'why', '理由'),
        ...when(c.rejected && c.rejected.length, {
          k: 'names',
          f: 'rejected',
          label: '未选',
          list: c.rejected || [],
          pin: pin(c, 'rejected'),
        }),
        ...when(sup, { k: 'meta', ic: '取代', t: sup ? what(sup) : '' }),
        ...(ownCall(c) && !c.okd
          ? [
              { k: 'own', ic: 'auto', t: `由${nameOf(agentOf(c) || c.by)}代为决策，待确认` } as Block,
              ...when(
                on,
                acts(
                  act('okd', 1, 'check', '同意', true),
                  c.options ? act('okd', 'swap', 'swap', '更换') : act('okd', 'no', 'x', '不同意'),
                ),
              ),
            ]
          : []),
        ...heardOf(c, on),
      ];
    }
    case 'question':
      if (c.need) return [...T, ...field(c, 'context', '背景'), ...need(c), asked];
      return [
        ...T,
        ...when(c.context, {
          k: 'field',
          f: 'context',
          label: '背景',
          cls: 'ctx detail',
          long: isLong(c.context),
          text: c.context ? text(c, 'context') : undefined,
          pin: pin(c, 'context'),
        }),
        ...when(!graphOf(board.view).held[c.id], hint('选择后将据此执行', 'detail')),
        options(c),
        ...when(on, { k: 'ask' }),
        { ...asked, who: (c.stuck || []).map((a) => avatar(a, true)) } as Block,
      ];
    case 'assumption':
      return [
        ...T,
        ...field(c, 'why', '理由'),
        ...(c.status === 'open'
          ? [
              hint('尚未确认，暂按此执行', 'detail'),
              ...when(on, acts(act('assume', 1, 'check', '确认', true), act('assume', 0, 'x', '否决'))),
            ]
          : when(c.status === 'rejected', { k: 'resolved', ic: 'ask', t: '如何调整？' })),
      ];
    case 'activity':
      if (c.status === 'failed') return [...T, ...failed(c)];
      if (c.ext && c.status !== 'done') return [...T, ...ext(c)];
      if (c.status === 'done') return [...T, { k: 'done', t: c.doneLine || '完成', warn: !!c.doneWarn }];
      return [...T, ...running(c, on, off)];
    case 'plan': {
      const qn = queueNo(c);
      return [
        ...T,
        ...field(c, 'sub', '备注'),
        ...steps(c),
        ...(c.parked
          ? [
              { k: 'wait', ic: 'park', t: '已搁置，暂不执行' } as Block,
              ...when(on, acts(act('unpark', 1, 'undo', '恢复'))),
            ]
          : c.ext
            ? ext(c)
            : when(!graphOf(board.view).wait[c.id], {
                k: 'wait',
                ic: 'clock',
                t: qn === 1 ? '下一项' : qn ? `第 ${qn} 项` : '排队中',
              })),
      ];
    }
    case 'result':
      return [
        ...T,
        ...when(c.stale, { k: 'stale' }),
        ...(c.metrics ? [metrics(c)] : []),
        ...(c.chart ? [{ k: 'chart', ...chart(c) } as Block] : []),
        ...when(c.look, { k: 'look', text: text(c, 'look'), pin: pin(c, 'look') }),
        ...(c.out ? [out(c)] : []),
        ...when(c.checked, { k: 'checked', text: text(c, 'checked'), pin: pin(c, 'checked') }),
        ...when(c.doubt, { k: 'doubt', text: text(c, 'doubt'), pin: pin(c, 'doubt') }),
        ...(c.files ? [files(c)] : []),
        ...when(
          c.review === 'pending' && on && !c.stale,
          hint('确认无误可认可，如有疑问可追问', 'detail'),
          acts(act('review', 'ok', 'check', '认可', true), act('review', 'ask', 'ask', '追问')),
        ),
      ];
  }
  return [];
}

/* 每块一个不变的名字：中间插进一块时，别的块不用重来 */
export type KeyedBlock = Block & { key: string };
export function keyed(L: Block[]): KeyedBlock[] {
  const n: Record<string, number> = {};
  return L.map((b) => {
    const k = b.k + ('f' in b ? ':' + b.f : '');
    n[k] = (n[k] || 0) + 1;
    return { ...b, key: k + n[k] };
  });
}

/* ---------- 卡片的头尾 ---------- */
/* 缩小以后卡片还是原来那么高，标题下面空着的地方就把卡里的字按原来的次序排进去，放得下多少由 canvas/cards.ts 量。
   按钮、提示和等了多久不写 */
export type FarLine = { t: string; ic?: string };
const STEP_IC = { done: 'check', run: 'play', fail: 'x' };
const stepLine = (s: StepView): FarLine => ({ t: s.t, ic: STEP_IC[s.s] || 'plan' });
function farOf(c, m: Block): FarLine[] {
  switch (m.k) {
    case 'sub':
    case 'field':
      return [{ t: c[m.f] }];
    case 'mind':
      return [{ t: c.mind, ic: 'mind' }];
    case 'look':
      return [{ t: c.look }];
    case 'checked':
      return [{ t: c.checked, ic: 'check2' }];
    case 'doubt':
      return [{ t: c.doubt, ic: 'doubt' }];
    case 'names':
      return [{ t: `${m.label}：${m.list.join('、')}` }];
    case 'crits':
      return critsOf(c).map((t, i) => ({ t, ic: (m.list[i] && m.list[i].ic) || 'plan' }));
    case 'opts':
      return m.list.map((o) => ({ t: o.t, ic: o.rec ? 'star' : 'plan' }));
    case 'need':
      return m.items.map((x) => ({ t: x.t, ic: x.ok ? 'check' : 'plan' }));
    case 'metrics':
      return m.list.map((x) => ({ t: `${x.k} ${x.v}${x.d ? `（${x.d}）` : ''}` }));
    case 'steps':
    case 'steplist':
      return m.list.map(stepLine);
    case 'phases':
      return m.list.map((p) => ({ t: `${p.t} ${p.done}/${p.n}`, ic: STEP_IC[p.st] || 'plan' }));
    case 'progress':
      return [{ t: `已完成 ${m.pct}%` }];
    case 'fail':
      return [{ t: m.t }, { t: m.code }];
    case 'status':
      return m.alt ? [] : [{ t: m.t }];
    case 'done':
    case 'quiet':
    case 'metric':
    case 'out':
    case 'ext':
    case 'own':
    case 'resolved':
      return [{ t: m.t }];
    case 'meta':
      return m.t ? [{ t: m.t, ic: m.ic }] : [];
    case 'files':
      return m.list.map((f) => ({ t: f.name, ic: 'file' }));
  }
  return [];
}
const FAR_MAX = 420; // 最高的卡在远景里也就放得下这么多字
function far(c, blocks: Block[], out: number) {
  const t = mdPlain(c.title || c.text || ''),
    s = c.short && c.short !== t && !/…$/.test(c.short) ? c.short : '',
    lines: FarLine[] = [];
  let left = FAR_MAX;
  for (const m of blocks)
    for (const x of farOf(c, m)) {
      const p = mdPlain(x.t || '');
      if (!p || left <= 0) continue;
      lines.push({ t: shortT(p, left), ic: x.ic });
      left -= p.length;
    }
  return { t, s, lines, out };
}

/* 你离开以后变过的：写明上次看到的是什么样。还有：到时候要叫你的 */
export const changed = (id: string) =>
  !!app.back && !app.back.off && app.back.b === board.id && live() && !!app.back.by[id];
export type KeptView = { ic: string; t: string }[];
export function kept(c): KeptView {
  const x = changed(c.id) && app.back.by[c.id],
    k = live() ? idxOf(board.view).callsByCard.get(c.id) : null,
    out: KeptView = [];
  if (x) out.push({ ic: 'history', t: x.fresh ? '上次查看后新增' : `上次查看时：${x.a}` });
  if (k && !callDue(board.view, k))
    out.push({ ic: k.mine ? 'owe' : 'later', t: `${callWhen(k)}提醒${k.text ? `：${oneLine(k.text, 24)}` : ''}` });
  return out;
}

/* 右上角的数字：和几张卡有关系。指着它亮出来，点开能看、能加、能断 */
export function links(c) {
  const g = graphOf(board.view);
  return new Set([...(g.up[c.id] || []), ...(g.down[c.id] || [])].map((x) => x.id)).size;
}

/* 改动会牵动后面的卡：先问你要不要重做 */
export type ImpactView = { list: { id: string; ic: string; t: string }[]; on: boolean } | null;
export const impact = (c): ImpactView =>
  c.impact
    ? {
        list: c.impact.ids
          .map((id) => board.view.cards[id])
          .filter(Boolean)
          .map((x) => ({ id: x.id, ic: kindInfo(x)[0], t: what(x) })),
        on: live(),
      }
    : null;

/* agent 的知会：贴在相关的卡上，最多两条 */
const TELL_IC = {
  back: 'undo',
  policy: 'policy',
  pause: 'pause',
  task: 'plus',
  first: 'first',
  redo: 'again',
  say: 'comment',
  pick: 'check',
};
export type TellActs = { id: string; card: string; ops: { ic: string; t: string }[]; ask: string };
export const tellActs = (n): TellActs => ({
  id: n.id,
  card: n.card || '',
  ops: (n.ops || []).map((o) => ({ ic: TELL_IC[o.do] || 'go', t: o.t })),
  ask: n.card ? '' : '「' + firstSay(mdPlain(n.text))[0].replace(/。$/, '') + '」，具体情况是什么？',
});
export type TellsView = {
  list: { ic: string; t: string; at: string; h: string; r: string; acts: TellActs | null }[];
  more: number;
};
export function tells(c): TellsView {
  const a = tellsOf(board.view, c.id);
  return {
    list: a.slice(0, 2).map((n) => {
      const [h, r] = firstSay(n.text);
      return {
        ic: n.k,
        t: TELL[n.k][0],
        at: fmtShort(n.at),
        h: mdi(h),
        r: r ? mdi(r) : '',
        acts: live() ? tellActs(n) : null,
      };
    }),
    more: Math.max(0, a.length - 2),
  };
}

/* 卡片最下面一行：在等谁、卡着几件。只写现在用得上的，其余收在右上角的数字里 */
export type WaitsView = {
  cls: string;
  rel?: string;
  stuck?: string;
  title: string;
  why: string;
  ic: string;
  t: string;
  st?: string;
}[];
export function waits(c): WaitsView {
  const g = graphOf(board.view),
    C = board.view.cards,
    w = ((openTask(c) && g.wait[c.id]) || []).filter((x) => x[0] !== '@'),
    bad = g.roots[c.id],
    out: WaitsView = [];
  if (w.length) {
    const far = bad && [...bad].filter((x) => !w.includes(x) && x[0] !== '@').map((x) => g.by[x])[0],
      x = w.find((y) => troubleOf(board.view, C[y])) || w[0]; // 先说有问题的那件
    out.push({
      cls: bad ? 'bad' : '',
      rel: c.id,
      title: bad ? '受阻' : '等待前置任务',
      why: '等待：' + w.map((y) => what(C[y]) + '（' + stateOf(board.view, y) + '）').join('、'),
      ic: 'wait',
      t: `等待「${what(C[x])}」${w.length > 1 ? `等 ${w.length} 项` : ''}`,
      st: stateOf(board.view, x),
    });
    if (far && !troubleOf(board.view, C[x]) && !g.ring.has(c.id))
      out.push({
        cls: 'src',
        stuck: far.id,
        title: '源头',
        why: '点击查看完整链路',
        ic: '卡住',
        t: `源头：${srcName(board.view, far)}`,
        st: SRC[far.k][1],
      });
  }
  const me = g.by[c.id],
    n = me ? me.out.length : openTask(c) && !bad ? (g.held[c.id] || []).length : 0; // 自己都动不了的，就不再说后面还有谁
  if (n) {
    const t = me ? `阻塞 ${n} 项` : `${n} 项依赖此项`,
      ids = me ? me.out.map((o) => o.id) : g.held[c.id];
    out.push({
      cls: me ? 'hold' : '',
      ...(me ? { stuck: c.id } : { rel: c.id }),
      title: t,
      why: ids
        .slice(0, 5)
        .map((x) => what(C[x]))
        .join('、'),
      ic: me ? '卡住' : 'rel',
      t,
    });
  }
  return out;
}

/* 你改过的卡：哪个 agent 读到了，它的头像就亮起来 */
export type FootView = { fresh: boolean; who: AvatarView[] } | null;
function foot(c): FootView {
  if (!c.edited) return null;
  const ok = c.ack && c.ack.for === c.edited.at ? c.ack.by : [];
  return {
    fresh: c.edited.fields[0] === 'new',
    who: readersOf(c).map((a) => avatar(a, true, ok.includes(a) ? '' : 'off')),
  };
}

export type BarView = { on: boolean; n: number; fresh: boolean };
export function bar(c): BarView {
  const ts = openOnly(threadsOf(board.view, c.id));
  return { on: live(), n: msgCount(ts), fresh: ts.some(isUnread) };
}

export type CardView = ReturnType<typeof cardView>;
export function cardView(c) {
  const off = agentOff(c),
    [ic, label] = off ? ['paused', '已暂停'] : kindInfo(c),
    on = live(),
    owner = c.owner || c.by,
    task = isTask(c),
    src = graphOf(board.view).by[c.id],
    blocks = body(c, on, off);
  const ok =
    c.kind === 'assumption' && c.status === 'confirmed'
      ? '已确认'
      : c.kind === 'result' && c.review === 'ok'
        ? '已认可'
        : '';
  return {
    id: c.id as string,
    ic: ic as string,
    label: label as string,
    ok,
    far: far(c, blocks, src ? src.out.length : 0),
    bar: bar(c),
    who: avatar(task ? agentOf(c) || owner : owner, true),
    rev:
      c.rev > 1
        ? { n: c.rev as number, t: `第 ${c.rev} 版` }
        : c.redo && c.kind !== 'result'
          ? { n: 0, t: '重做' }
          : null,
    links: links(c),
    at: fmtShort(c.at) as string,
    atFull: fmtWhen(c.at) as string,
    kept: kept(c),
    body: keyed(blocks),
    impact: impact(c),
    tells: tells(c),
    waits: waits(c),
    foot: foot(c),
  };
}
