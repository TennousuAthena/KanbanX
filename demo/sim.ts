import { fileQ, raiseImpact, recOf, redoTask, stepPatch } from '../core/actions.ts';
import { think } from '../core/answers/answer.ts';
import { DEF, readersOf, what } from '../core/cards.ts';
import { app, board, boardArchived, live, nameOf } from '../core/context.ts';
import { graphOf, isAsk } from '../core/graph.ts';
import { asAgent, emit } from '../core/log.ts';
import { agentOf, stanceOf } from '../core/lookup.ts';
import { mdPlain } from '../core/md.ts';
import { overLimit } from '../core/stance.ts';
import { isTask } from '../core/state.ts';
import { clean, clone, last, shortT, uid } from '../core/util.ts';
import { isRan } from '../web/samples.ts';

const TICK = 2200;

/* 条件持续成立 ms 毫秒后做一次 fn；条件一断就重新计时 */
export function after(key, a, ms, fn, clk = board.clock) {
  const x = board.armed[key] || (board.armed[key] = { t: clk[a], r: clk === board.replyClock });
  x.p = board.pass;
  if (clk[a] - x.t >= ms) {
    delete board.armed[key];
    fn();
  }
}

export function tickSim(dt, now) {
  if (app.live || !app.started || !live() || isRan(board) || board.emptyPanel || boardArchived(board)) return;
  for (const a of board.agentIds)
    if (!board.state.meta[a].paused) {
      board.clock[a] += dt * app.speed;
      board.replyClock[a] += dt * Math.max(1, app.speed);
    }
  if (now - board.lastTick < 110) return;
  board.lastTick = now;
  board.pass++;
  for (const a of board.agentIds)
    if (!board.state.meta[a].paused) {
      answerComments(a, now);
      readEdits(a);
      resumeWaiting(a);
      if (board.beats[a]) board.beats[a]();
      workAll(a);
      schedule(a);
      ownWay(a);
    }
  for (const k in board.armed) if (board.armed[k].p !== board.pass) delete board.armed[k];
}

export const locked = (id) => !!(board.edit && board.edit.id === id); // 你正在改的卡，agent 先不动

const mineOf = (a) => Object.values(board.state.cards).filter((c) => agentOf(c) === a);

export const isDone = (id) =>
  !!board.state.cards[id] && board.state.cards[id].kind === 'activity' && board.state.cards[id].status === 'done';

export const picked = (id) => {
  const q = board.state.cards[id];
  return q && q.kind === 'decision' ? (q.answer >= 0 && q.answer < 3 ? q.answer : -1) : null;
}; // null 没定，-1 你自己写的

/* ---------- 干活：一步一步往前走 ---------- */
function workAll(a) {
  for (const c of mineOf(a)) {
    if (c.kind !== 'activity' || c.status !== 'running' || locked(c.id) || c.quietAt) continue;
    const sc = board.script[c.id] || {},
      cur = (c.steps || []).find((s) => s.s !== 'done');
    if (cur && sc.hold && sc.hold(c, cur)) continue;
    after('work:' + c.id, a, TICK, () => work(a, c, sc));
  }
}

function work(a, c, sc) {
  const steps = clone(c.steps && c.steps.length ? c.steps : DEF());
  let k = steps.findIndex((s) => s.s !== 'done');
  if (k < 0) {
    finish(a, c, steps);
    return;
  }
  let f = (steps[k].s === 'run' ? c.frac || 0 : 0) + TICK / (sc.dur ? sc.dur(steps[k]) : c.pace || 5200);
  if (c.trap && !c.again && steps[k].k === c.trap.k && f > 0.5) {
    steps[k].s = 'fail';
    asAgent.update(a, c.id, { status: 'failed', steps, tries: c.trap.tries, error: c.trap.error });
    return;
  }
  if (f >= 0.999) {
    steps[k].s = 'done';
    k++;
    f = 0;
  }
  if (k >= steps.length) {
    finish(a, c, steps);
    return;
  }
  steps[k].s = 'run';
  asAgent.update(a, c.id, {
    steps,
    frac: +f.toFixed(3),
    progress: +((k + f) / steps.length).toFixed(3),
    stepNote: steps[k].t,
    ...(sc.tick ? sc.tick(steps, k) : {}),
  });
}

function startTask(a, c) {
  const steps = clone(c.steps && c.steps.length ? c.steps : DEF()),
    k = Math.max(
      0,
      steps.findIndex((s) => s.s !== 'done'),
    ),
    sc = board.script[c.id] || {};
  steps[k].s = 'run';
  asAgent.update(a, c.id, {
    kind: 'activity',
    status: 'running',
    started: Date.now(),
    focus: Date.now(),
    steps,
    frac: 0,
    progress: k / steps.length,
    stepNote: steps[k].t,
    blockedText: null,
    ...(sc.tick ? sc.tick(steps, k) : {}),
  });
}

function finish(a, c, steps) {
  const sc = board.script[c.id] || {},
    extra = steps.filter((s) => s.u).map((s) => s.t),
    r = sc.result
      ? sc.result()
      : c.out
        ? { head: c.fin, ...c.out }
        : sc.done || c.fin
          ? null
          : { title: c.title, look: '已完成（模拟）' };
  asAgent.update(a, c.id, {
    status: 'done',
    progress: 1,
    frac: 0,
    steps: steps.map((s) => ({ ...s, s: 'done' })),
    finished: Date.now(),
    doneLine: sc.done ? sc.done() : (r && r.head) || c.fin || '完成',
  });
  if (!r) return;
  const { head, ...card } = r;
  if (extra.length)
    card.look = (card.look ? card.look + '；' : '') + '另完成' + extra.map((x) => shortT(x, 10)).join('、');
  const e = Object.values(board.state.edges).find(
    (x) => x.from === c.id && x.rel === '产出' && board.state.cards[x.to] && board.state.cards[x.to].kind === 'result',
  );
  if (e) {
    const o = board.state.cards[e.to];
    asAgent.update(a, e.to, { ...card, id: e.to, stale: false, review: 'pending', rev: (o.rev || 1) + 1 });
    return;
  }
  const id = card.id || uid('r');
  asAgent.place(a, { ...card, id, kind: 'result', lane: a, review: 'pending' }, { after: c.id });
  asAgent.link(a, c.id, id, '产出');
}

/* ---------- 排活：手头空了，就按这条线上的顺序拿下一个 ---------- */
const blockers = (c) =>
  (graphOf(board.state).wait[c.id] || []).filter((x) => x[0] !== '@').map((x) => board.state.cards[x]);

function schedule(a) {
  const all = mineOf(a);
  if (all.some((c) => c.kind === 'activity' && c.status === 'running') || overLimit(board.state)) return; // 你盯着的看板：没看过的结果攒多了，先不往下做
  const line = board.state.lanes[a]
    .map((id) => board.state.cards[id])
    .filter((c) => c && c.kind === 'plan' && agentOf(c) === a && !c.parked && !c.ext);
  for (const c of line) {
    if (locked(c.id)) continue;
    const bl = blockers(c);
    if (bl.length) {
      const txt = '等待' + bl.map(what).join('、');
      if (c.status !== 'blocked' || c.blockedText !== txt)
        after('blk:' + c.id, a, 900, () => asAgent.update(a, c.id, { status: 'blocked', blockedText: txt }));
      continue;
    }
    after('pick:' + c.id, a, all.some((x) => x.status === 'waiting') ? 4200 : 2300, () => startTask(a, c));
    return;
  }
}

/* 你说放手的看板：不卡着别人的小事，按推荐的先定，记下来等你盘 */
function ownWay(a) {
  if (stanceOf(board.state) !== 'free') return;
  for (const c of mineOf(a)) {
    if (
      !isAsk(c) ||
      c.need ||
      !c.options.some((o) => o.rec && !o.conflict) ||
      (graphOf(board.state).by[c.id] || { out: [] }).out.length ||
      (board.pop && board.pop.th && board.pop.th.card === c.id) ||
      (board.sel === c.id && !app.inBack)
    )
      continue;
    after('own:' + c.id, a, 9000, () => {
      const i = recOf(c),
        o = c.options[i];
      asAgent.update(a, c.id, {
        kind: 'decision',
        status: 'active',
        answer: i,
        owner: a,
        ask: c.title,
        title: o.decision || o.label,
        short: o.short || shortT(o.decision || o.label, 12),
        why: o.why || o.detail || '',
        rejected: c.options.filter((_, j) => j !== i).map((x) => x.label),
        origin: nameOf(a) + '代为决策',
        decidedAt: Date.now(),
      });
      fileQ(c.id);
    });
    return;
  }
}

/* 等你回答的活：你一拍板（或者把问题删了）就接着做 */
function resumeWaiting(a) {
  for (const c of mineOf(a)) {
    if (c.status !== 'waiting' || locked(c.id)) continue;
    const q = board.state.cards[c.waitFor];
    if (q && q.kind === 'question') continue;
    after('go:' + c.id, a, 1300, () =>
      asAgent.update(a, c.id, { status: 'running', waitFor: null, focus: Date.now() }),
    );
  }
}

/* ---------- 读你的改动 ---------- */
function readEdits(a) {
  for (const c of Object.values(board.state.cards)) {
    if (
      !c.edited ||
      (c.ack && c.ack.for === c.edited.at && c.ack.by.includes(a)) ||
      !readersOf(c, board.state).includes(a)
    )
      continue;
    after(
      `ack:${c.id}:${c.edited.at}:${a}`,
      a,
      1200 + board.agentIds.indexOf(a) * 420,
      () => asAgent.ack(a, c.id, c.kind === 'note' ? '已读取' : null),
      board.replyClock,
    );
  }
}

/* ---------- 回你的评论（按关键词模拟；能动手的就真的动手） ---------- */
export const QA_SLEEP = {
  g1: [['κ 是什么？', '排除随机因素后的一致率。']],
  c2: [['是否足够？', '足够，基线模型规模较小。']],
  d1: [['为什么不采用 MASS？', '需要申请，周期不确定。']],
  d2: [['单导联的性能差距有多大？', '基线完成后，增加 EOG 对照一次即可得知。']],
  q5: [['DOD 的规模有多大？', 'DOD-H 25 晚，DOD-O 55 晚。']],
  da4: [['为什么要重采样？', 'ISRUC 是 200 Hz，训练用的是 100 Hz。']],
  da5: [['数据规模有多大？', 'DOD-H 25 晚，DOD-O 55 晚。']],
  ea3: [
    ['为什么采用 5 折？', '仅有 78 人，固定测试集规模过小。'],
    [
      '预计还需多长时间？',
      (c) => {
        const n = (c.steps || []).filter((s) => s.s !== 'done' && /折/.test(s.t)).length;
        return n ? `约 ${n * 18} 分钟。` : '即将完成。';
      },
    ],
  ],
  ea4: [['不这样处理有何影响？', '同一受试者会进入测试集，导致分数虚高。']],
  q1: [
    ['哪个更接近？', 'F4-A1，两者均位于额部。'],
    ['全部测试需要多长时间？', '增加约 40 分钟。'],
  ],
  q2: [['性能是否会下降？', '有可能，因此将与基线对照。']],
  er1: [['N1 的分数为什么较低？', 'N1 持续时间短，特征介于清醒与 N2 之间，人工评分也常有分歧。']],
  er2: [['哪些受试者下降较多？', '尚未按受试者拆分。如需要，请回复“按受试者拆分”。']],
  lr2: [['票数相同时如何处理？', '以一致性最高的技师为准。']],
};

const WHYBAR = {
  W: '清醒段特征明显，易于识别。',
  N1: 'N1 持续时间短，特征介于清醒与 N2 之间。',
  N2: 'N2 有纺锤波，识别较稳定。',
  N3: 'N3 依赖慢波幅度，更换导联后易下降。',
  REM: 'REM 依赖眼动判断，单导联易与 N1 混淆。',
};

const WHYSTEP = {
  选导联: 'ISRUC 没有 Fpz-Cz，需选择替代导联。',
  切段: '模型以 30 秒为一段读取。',
  质检: '剔除损坏和缺少标注的片段。',
  对齐标注: '标注与信号的起点不一致。',
  汇总: '需将 5 折结果合并为一个数值。',
};

function answerComments(a, now) {
  const t = Object.values(board.state.threads).find(
    (x) => x.to === a && x.status === 'open' && !x.gone && !x.cardGone && last(x.msgs).by === 'user',
  );
  if (!t) return;
  if (t.card) board.visit[a] = { id: t.card, until: now + 1800 };
  after(`re:${t.id}:${t.msgs.length}`, a, 1700, () => replyTo(a, t), board.replyClock);
}

function replyTo(a, t) {
  const m = last(t.msgs).text.trim(),
    c = t.card ? board.state.cards[t.card] : null,
    rep = (x, ref?) => asAgent.reply(a, t.id, x, ref);
  const step = t.part && t.part.startsWith('step:') ? t.part.slice(5) : null,
    open = c && isTask(c) && c.status !== 'done';
  const qa = c && (board.qa[c.id] || []).find((x) => x[0] === m);
  if (qa) return rep(typeof qa[1] === 'function' ? qa[1](c) : qa[1]);
  if (c && c.status === 'failed') {
    rep('已收到，将更换方案后重试。');
    emit({
      type: 'update',
      by: a,
      id: c.id,
      patch: {
        status: 'running',
        error: null,
        again: (c.again || 0) + 1,
        focus: Date.now(),
        steps: c.steps.map((s) => (s.s === 'fail' ? { ...s, s: 'run' } : s)),
      },
    });
    return;
  }
  // 假设被否决：照你说的改，并标出受影响的卡
  if (c && c.kind === 'assumption' && c.status === 'rejected') {
    rep('已修改。');
    asAgent.update(a, c.id, {
      title: clean(m) || m,
      short: shortT(clean(m) || m, 12),
      why: '由你决定',
      status: 'confirmed',
    });
    raiseImpact(c.id);
    return;
  }
  const why = /为什么|为啥|怎么来|什么意思|是什么|多久|多少|依据/.test(m);
  if (!why && /暂停|先停|停一下|停下|别跑|打住/.test(m)) {
    if (open) {
      rep('已暂停。');
      asAgent.update(a, c.id, { status: 'paused', was: c.status });
    } else {
      rep('已暂停。');
      emit({ type: 'lane', by: a, lane: a, patch: { paused: true } });
    }
    return;
  }
  if (!why && /^(继续|接着|恢复)/.test(m) && open && c.status === 'paused') {
    rep('已继续。');
    asAgent.update(a, c.id, { status: c.was || 'running', focus: Date.now() });
    return;
  }
  if (open && step && /跳过|不用做|不要|去掉|删/.test(m)) {
    const s = c.steps.find((x) => x.k === step);
    if (!s || s.s === 'done') return rep('该步骤已完成。');
    asAgent.update(
      a,
      c.id,
      stepPatch(
        c,
        c.steps.filter((x) => x.k !== step),
      ),
    );
    return rep('已跳过。');
  }
  if (!why && c && c.kind === 'plan' && /先做|提前|优先|插队/.test(m)) {
    const f = board.state.lanes[a].map((x) => board.state.cards[x]).find((x) => x.kind === 'plan');
    if (f && f.id !== c.id) asAgent.file(a, c.id, a, { before: f.id });
    return rep('已提前。');
  }
  if (!why && c && !open && /重做|重跑|再跑|重新/.test(m)) {
    const src =
      c.kind === 'result'
        ? Object.values(board.state.edges).find((e) => e.to === c.id && e.rel === '产出')
        : isTask(c)
          ? { from: c.id }
          : null;
    if (src && board.state.cards[src.from]) {
      rep('已安排重做。', src.from);
      redoTask(src.from);
      return;
    }
  }
  if (why || (/[?？]$/.test(m) && !/加|补|换|改|试|画|拆/.test(m))) return rep(explain(c, t, step, m));
  if (/加|补|换|改|试|对比|画|查|测|跑|整理|写|拆|做|分层|统计/.test(m)) {
    const text = clean(m) || m;
    if (open) {
      asAgent.update(
        a,
        c.id,
        stepPatch(c, [...(c.steps && c.steps.length ? c.steps : DEF()), { k: uid('s'), t: shortT(text, 18) }]),
      );
      return rep('已新增步骤。');
    }
    const id = uid('u');
    asAgent.place(a, {
      id,
      kind: 'plan',
      lane: a,
      status: 'todo',
      title: shortT(text, 18),
      short: shortT(text, 12),
      sub: text.length > 18 ? text : '',
      origin: '来自评论',
    });
    if (c) asAgent.link(a, id, c.id, '依据');
    return rep('已安排。', id);
  }
  rep('已收到。');
}

function explain(c, t, step, m) {
  if (t.part && t.part.startsWith('bar:')) return WHYBAR[(t.label || '').split(' ')[0]] || '尚未分析。';
  if (t.part && t.part.startsWith('metric'))
    return c && c.summary ? mdPlain(c.summary) + '。' : '白板中没有说明计算方式，确认后回复。';
  if (step) {
    const s = (c.steps || []).find((x) => x.k === step);
    return (s && WHYSTEP[s.t]) || '后续步骤需要使用。';
  }
  // 和聊天用同一套回答，只是说短一点
  const a = think(m, c ? [c.id] : [], t.to);
  return [a.lead, ...(a.p || []).slice(0, 2)].map(mdPlain).join('') || '暂无依据，确认后回复。';
}

/* ---------- 示例剧情：这几张卡做到哪一步会发生什么 ---------- */
export const CLS = ['W', 'N1', 'N2', 'N3', 'REM'];
