import { recOf } from '../actions.ts';
import { agentState } from '../agents.ts';
import { agentOff, oneLine, what } from '../cards.ts';
import { checkItems } from '../check.ts';
import { app, board, nameOf } from '../context.ts';
import { critsOf, critState } from '../crits.ts';
import { etaOf } from '../eta.ts';
import { extText, graphOf, isAsk, openTask, SRC, SRC_RANK, stateOf, troubleOf } from '../graph.ts';
import { inboxItems } from '../inbox.ts';
import { agentOf, tellsOf } from '../lookup.ts';
import { bare, mdPlain } from '../md.ts';
import { firstSay, knowOf, TELL } from '../tells.ts';
import { TERM } from '../terms.ts';
import { agoZh, DAY, fmtDur, fmtNear, MIN } from '../time.ts';
import { GLOSS } from './match.ts';
import { grams, lap, quotes, ref, refId, srcRef } from './text.ts';

/* 等的那几件要到什么时候：有等人的、等外面的就说不准 */
export function eta(id, seen = new Set()) {
  if (seen.has(id)) return { t: 0, no: [id] };
  seen.add(id);
  const c = board.state.cards[id],
    g = graphOf(board.state),
    k = troubleOf(board.state, c);
  if (!c || c.status === 'done') return { t: 0, no: [] };
  if (k) return k === 'ext' && c.ext.eta > Date.now() ? { t: c.ext.eta - Date.now(), no: [id] } : { t: 0, no: [id] };
  if (c.status === 'running') {
    const t = etaOf(c);
    return t ? { t, no: [] } : { t: 0, no: [id] };
  }
  const w = (g.wait[id] || []).filter((x) => x[0] !== '@').map((x) => eta(x, seen));
  return { t: Math.max(0, ...w.map((x) => x.t)), no: [...new Set(w.flatMap((x) => x.no))], plan: true };
}

/* ---------- 一个 agent 现在怎样，说成一行 ---------- */
export function agentRow(a) {
  const st = agentState(board.state, a),
    c = board.state.cards[st.card],
    t = etaOf(c || {}),
    w = c && (graphOf(board.state).wait[c.id] || []).filter((x) => x[0] !== '@');
  const fin = Object.values(board.state.cards)
    .filter((x) => agentOf(x) === a && x.kind === 'activity' && x.status === 'done')
    .sort((x, y) => (y.finished || 0) - (x.finished || 0))[0];
  const T = {
    run: () => `正在执行${ref(c)}，当前步骤「${c.stepNote || '开始'}」${t > MIN ? `，剩余约 ${fmtDur(t)}` : ''}`,
    wait: () => `等待决策：${ref(c)}`,
    fail: () => `${ref(c)}执行出错，需要处理`,
    stuck: () => `${ref(c)}已 ${fmtDur(Date.now() - c.quietAt)}无进展`,
    ext: () => `${ref(c)}，${extText(c.ext)}`,
    blocked: () => `等待执行${ref(c)}${w && w[0] ? `，需先完成${refId(w[0])}` : ''}`,
    off: () => '已暂停',
    idle: () => (fin ? `当前无任务，最近完成${ref(fin)}` : '当前无任务'),
  }[st.state];
  return {
    a,
    t: T(),
    id: c ? c.id : fin ? fin.id : null,
    tone: ['wait', 'fail', 'stuck'].includes(st.state) ? 'bad' : '',
  };
}

const srcRow = (x) => ({
  ic: SRC[x.k][0],
  tone: SRC_RANK[x.k] > 1 ? '' : 'bad',
  t:
    x.k === 'loop' ? `${srcRef(x)}形成循环依赖` : x.lane ? `${nameOf(x.lane)}已暂停` : `${refId(x.id)}，${SRC[x.k][1]}`,
  d: x.out.length
    ? `影响 ${x.out.length} 项任务${x.solo === x.out.length ? '，均仅受此影响' : x.solo ? `，其中 ${x.solo} 项仅受此影响` : ''}`
    : '未影响其他任务',
  id: x.ids ? x.ids[0] : board.state.cards[x.id] ? x.id : null,
});

/* ---------- 整块看板 ---------- */
export function ansNow(a?) {
  const g = graphOf(board.state),
    C = Object.values(board.state.cards),
    todo = inboxItems(board.state),
    goal = C.find((c) => c.kind === 'goal'),
    run = C.filter((c) => c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt),
    top = g.src.find((x) => x.out.length);
  if (a && board.state.meta[a].paused) {
    const h = Object.values(board.state.cards).filter((c) => openTask(c) && agentOf(c) === a);
    return {
      who: 'board',
      lead: `${nameOf(a)}已暂停 ${fmtDur(Date.now() - (board.state.meta[a].at || Date.now()))}。`,
      p: [
        h.length
          ? `其队列中的 ${h.length} 项任务均未执行：${h
              .slice(0, 3)
              .map((x) => ref(x))
              .join('、')}。`
          : '',
      ].filter(Boolean),
      acts: [{ t: '恢复执行', k: 'wake', v: a, ic: 'play' }],
      read: h.slice(0, 4).map((x) => x.id),
      next: ['当前进展如何？'],
    };
  }
  if (a) {
    const r = agentRow(a),
      q = board.state.lanes[a]
        .map((id) => board.state.cards[id])
        .filter((x) => x && x.kind === 'plan' && !x.parked && x.id !== r.id),
      res = C.filter((c) => c.kind === 'result' && c.by === a).sort((x, y) => y.at - x.at)[0];
    return {
      who: a,
      lead: r.t + '。',
      p: [
        q.length
          ? `后续任务为${q
              .slice(0, 2)
              .map((x) => ref(x))
              .join('、')}${q.length > 2 ? `，共 ${q.length} 项` : ''}。`
          : '暂无后续任务。',
        res ? `最近提交的结果为${ref(res)}${res.look ? '：' + oneLine(firstSay(res.look)[0], 40) : ''}。` : '',
      ].filter(Boolean),
      read: [r.id, ...q.slice(0, 2).map((x) => x.id), res && res.id].filter(Boolean),
      next: ['预计何时完成？', '阻塞原因是什么？', '整体进展如何？'],
    };
  }
  if (!C.length)
    return { lead: '当前看板暂无内容。', p: ['输入项目目标后，agent 将先拆解为若干步骤，供你确认。'], read: [] };
  const soon = run
    .map((c) => ({ c, t: etaOf(c) }))
    .filter((x) => x.t > MIN)
    .sort((x, y) => x.t - y.t)[0];
  return {
    lead:
      [
        run.length ? `**${run.length} 项进行中**` : '没有进行中的任务',
        g.stuck.size ? `**${g.stuck.size} 项受阻**` : '没有受阻的任务',
        todo.length ? `**${todo.length} 项待处理**` : '没有待处理事项',
      ].join('，') + '。',
    p: [
      goal
        ? `目标为${ref(goal, goal.title)}${goal.crit ? `。完成标准：${oneLine(goal.crit, 70)}` : ''}。`.replace(
            /。。/g,
            '。',
          )
        : '尚未设定目标。',
    ],
    rows: board.agentIds.map(agentRow),
    foot: top
      ? `建议优先处理${srcRef(top)}，有 ${top.out.length} 项任务因此受阻。`
      : soon
        ? `预计最先完成的是${ref(soon.c)}，剩余约 ${fmtDur(soon.t)}。`
        : '',
    acts: [
      { t: '引导浏览', k: 'walk', ic: 'tour' },
      ...(todo.length ? [{ t: '前往处理', k: 'lens', v: 'todo', ic: 'inbox' }] : []),
    ],
    next: [g.stuck.size ? '阻塞原因是什么？' : '后续有哪些工作？', '近期有哪些更新？', '有哪些需要关注的问题？'],
    read: [goal && goal.id, ...board.agentIds.map((x) => agentState(board.state, x).card)].filter(Boolean),
    walk: tourStops(),
  };
}

export function ansStuck() {
  const g = graphOf(board.state),
    top = g.src.filter((x) => x.out.length),
    rest = g.src.filter((x) => !x.out.length);
  if (!g.src.length)
    return {
      lead: Object.values(board.state.cards).some(openTask)
        ? '没有受阻的任务，各项任务均正常推进。'
        : '没有受阻的任务，全部任务均已完成。',
      p: g.normal.length ? [`有 ${g.normal.length} 项任务正常排队，前置任务完成后自动开始，无需处理。`] : [],
      next: ['预计何时完成？', '有哪些需要关注的问题？'],
      read: [],
    };
  const x = top[0] || rest[0],
    hands = g.src.filter((y) => SRC_RANK[y.k] < 2).length;
  return {
    lead:
      g.stuck.size > g.src.length
        ? `共 ${g.stuck.size} 项任务受阻，源头为 **${g.src.length} 个**。`
        : `共 ${g.stuck.size || g.src.length} 项任务受阻，原因各不相同。`,
    p: [hands < g.src.length && hands ? `其中 ${hands} 个可由你处理，其余需等待外部结果。` : ''].filter(Boolean),
    rows: [...top, ...rest].slice(0, 5).map(srcRow),
    foot: `建议优先处理${srcRef(x)}${x.solo ? `，可解除 ${x.solo} 项阻塞` : x.out.length ? `，影响 ${x.out.length} 项任务` : ''}。`,
    acts: [
      ...(board.state.cards[x.id] && inboxItems(board.state).some((i) => i.id === x.id)
        ? [{ t: '前往处理', k: 'todo', id: x.id, ic: 'inbox' }]
        : []),
      { t: '查看阻塞详情', k: 'lens', v: 'stuck', ic: '卡住' },
    ],
    next: ['不处理有何影响？', '有哪些待处理事项？', '预计何时完成？'],
    read: g.src
      .slice(0, 5)
      .flatMap((y) => y.ids || [y.id])
      .filter((id) => board.state.cards[id]),
    walk: [...top, ...rest]
      .slice(0, 5)
      .filter((y) => board.state.cards[y.ids ? y.ids[0] : y.id])
      .map((y) => ({ id: y.ids ? y.ids[0] : y.id, say: srcRow(y).t + '。' + srcRow(y).d + '。' })),
  };
}

export function ansTodo() {
  const a = inboxItems(board.state),
    kn = knowOf(board.state).length;
  if (!a.length)
    return {
      lead: '当前没有待处理事项。',
      p: kn ? [`另有 ${kn} 项知会，无需处理。`] : ['新的提问和结果将显示在左侧栏。'],
      acts: kn ? [{ t: '查看知会', k: 'lens', v: 'know', ic: 'tell' }] : [],
      next: ['当前进展如何？', '后续有哪些工作？'],
      read: [],
    };
  const f = a[0];
  return {
    lead: `共 **${a.length} 项**待处理，建议先处理${refId(f.id) || ''}${f.hold ? `，该事项影响 ${f.hold} 项任务` : ''}。`,
    rows: a.slice(0, 5).map((i) => ({
      ic: i.ic,
      tone: i.hold || i.pr < 1 ? 'bad' : '',
      t: board.state.cards[i.id] ? refId(i.id) : oneLine(i.t, 24),
      d: [i.label, i.hold ? `阻塞 ${i.hold} 项` : '', `${agoZh(i.at)}提出`].filter(Boolean).join(' · '),
      id: i.id,
    })),
    foot: a.length > 5 ? `另有 ${a.length - 5} 项未列出。` : '',
    acts: [{ t: '逐项处理', k: 'lens', v: 'todo', ic: 'inbox' }],
    next: ['第一项的具体情况如何？', '不处理有何影响？'],
    read: a
      .slice(0, 5)
      .map((i) => i.id)
      .filter(Boolean),
  };
}

export function ansDiff() {
  const away = app.away && app.away.b === board.id,
    t0 = away ? app.away.t : Date.now() - DAY,
    C = Object.values(board.state.cards),
    pick = (f, at) => C.filter((c) => f(c) && at(c) > t0).map((c) => [at(c), c]);
  const ev = [
    ...pick(
      (c) => c.kind === 'activity' && c.status === 'done',
      (c) => c.finished || c.upd,
    ).map(([t, c]) => ({ t, k: 'done', x: `完成${ref(c)}`, d: c.doneLine, c })),
    ...pick(
      (c) => c.kind === 'result',
      (c) => (c.rev > 1 ? c.upd : c.at),
    ).map(([t, c]) => ({ t, k: 'result', x: `提交${ref(c)}`, d: c.look, c })),
    ...pick(
      (c) => c.kind === 'decision' && c.status !== 'superseded',
      (c) => c.decidedAt || c.at,
    ).map(([t, c]) => ({ t, k: 'decision', x: `决定${ref(c)}`, d: c.why, c })),
    ...pick(
      (c) => c.status === 'failed',
      (c) => c.upd,
    ).map(([t, c]) => ({ t, k: 'failed', x: `${ref(c)}出错`, d: '', c, bad: 1 })),
    ...pick(isAsk, (c) => c.at).map(([t, c]) => ({
      t,
      k: c.need ? 'need' : 'question',
      x: `新提问：${ref(c)}`,
      d: '',
      c,
      bad: 1,
    })),
  ].sort((a, b) => b.t - a.t);
  const n = (k) => ev.filter((e) => e.k === k).length,
    says = tellsOf(board.state).filter((x) => x.at > t0);
  if (!ev.length)
    return { lead: `${away ? '上次查看后' : '近 24 小时'}没有新的更新。`, next: ['当前进展如何？'], read: [] };
  return {
    lead: `${away ? `上次查看后的 ${fmtDur(Date.now() - t0)}内` : '近 24 小时'}：${[n('done') && `完成 **${n('done')} 项**`, n('result') && `提交 **${n('result')} 个结果**`, n('decision') && `作出 **${n('decision')} 项决策**`, n('failed') && `**${n('failed')} 项出错**`, n('question') + n('need') && `新增 **${n('question') + n('need')} 项待处理**`].filter(Boolean).join('，')}。`,
    rows: ev.slice(0, 6).map((e: Record<string, any>) => ({
      ic: e.k,
      tone: e.bad ? 'bad' : '',
      t: e.x,
      d: [fmtNear(e.t), e.d ? oneLine(firstSay(e.d)[0], 34) : ''].filter(Boolean).join(' · '),
      id: e.c.id,
    })),
    foot: says.length
      ? `另有 ${says.length} 项知会：${says
          .slice(0, 2)
          .map((x) => TELL[x.k][0])
          .join('、')}${says.length > 2 ? '等' : ''}。`
      : '',
    acts: [
      { t: '引导浏览', k: 'walk', ic: 'tour' },
      ...(says.length ? [{ t: '查看知会', k: 'lens', v: 'know', ic: 'tell' }] : []),
    ],
    next: ['阻塞原因是什么？', '有哪些待处理事项？', '有哪些需要关注的问题？'],
    read: ev.slice(0, 6).map((e) => e.c.id),
    walk: ev
      .slice(0, 7)
      .reverse()
      .map((e) => ({ id: e.c.id, say: `${fmtNear(e.t)}，${e.x}。${e.d ? firstSay(mdPlain(e.d))[0] : ''}` })),
  };
}

export function ansRisk() {
  const C = Object.values(board.state.cards),
    R = [
      ...tellsOf(board.state)
        .filter((n) => ['odd', 'late', 'cost', 'clash', 'found', 'out'].includes(n.k))
        .map((n) => ({ ic: n.k, t: `${TELL[n.k][0]}：${oneLine(firstSay(n.text)[0], 34)}`, id: n.card })),
      ...C.filter((c) => c.kind === 'assumption' && c.status === 'open').map((c) => ({
        ic: 'assumption',
        t: `${ref(c)}尚未确认`,
        d: '如不成立，后续相关任务均需调整',
        id: c.id,
      })),
      ...C.filter((c) => c.status === 'failed').map((c) => ({
        ic: 'failed',
        tone: 'bad',
        t: `${ref(c)}出错${c.tries ? `，已尝试 ${c.tries} 次` : ''}`,
        id: c.id,
      })),
      ...C.filter((c) => c.quietAt && c.status === 'running').map((c) => ({
        ic: 'eta',
        tone: 'bad',
        t: `${ref(c)}已 ${fmtDur(Date.now() - c.quietAt)}无进展`,
        id: c.id,
      })),
      ...C.filter((c) => c.stale).map((c) => ({ ic: 'again', t: `${ref(c)}的前提已变化，需重做`, id: c.id })),
      ...C.filter((c) => c.doneWarn).map((c) => ({ ic: 'warn', t: `${ref(c)}：${c.doneLine}`, id: c.id })),
    ];
  if (!R.length)
    return {
      lead: '没有需要特别关注的问题。',
      p: ['没有出错的任务、未确认的假设或待重做的结果。'],
      next: ['当前进展如何？'],
      read: [],
    };
  return {
    lead: `需要关注的问题共 **${R.length} 项**。`,
    rows: R.slice(0, 6),
    next: ['第一项是否紧急？', '有哪些待处理事项？', '当前进展如何？'],
    read: R.map((r) => r.id)
      .filter(Boolean)
      .slice(0, 6),
    foot: R.length > 6 ? `另有 ${R.length - 6} 项次要问题。` : '',
  };
}

export const defOf = (m) => {
  const k = String(m.k || m).toLowerCase(),
    T = { ...TERM, ...(GLOSS[board.story] || {}) },
    x = Object.keys(T).find((y) => y.toLowerCase() === k);
  return m.note || (x ? T[x] : '');
};

/* 日期写成“几月几日”的那条线，还剩几天 */
export function dueLeft() {
  const c = Object.values(board.state.cards).find(
    (x) => x.kind === 'constraint' && /(\d+) ?月 ?(\d+) ?[日号]/.test(x.title),
  );
  if (!c) return null;
  const [, a, b] = c.title.match(/(\d+) ?月 ?(\d+) ?[日号]/),
    n = new Date(),
    d = new Date(n.getFullYear(), +a - 1, +b);
  if (+d < +n - DAY) d.setFullYear(n.getFullYear() + 1);
  return { c, n: Math.ceil((+d - +n) / DAY) };
}

export function ansCost() {
  const hits = quotes(/\d ?(元|块)|\d ?万元|费用|额度|预算|花费/, 5);
  if (!hits.length) return null;
  return {
    lead: '白板中涉及费用的内容如下。',
    rows: hits,
    foot: '白板中没有汇总数据，无法给出总额。',
    acts: [{ t: '汇总费用', k: 'task', v: '将各项费用汇总成表', ic: 'plus' }],
    next: ['有哪些需要关注的问题？'],
    read: hits.map((h) => h.id),
  };
}

export function ansWho(c) {
  if (c && agentOf(c))
    return {
      lead: `${ref(c)}由**${nameOf(agentOf(c))}**负责。`,
      p: [board.actors[agentOf(c)].job ? `其职责为${board.actors[agentOf(c)].job}。` : ''].filter(Boolean),
      acts: [{ t: '转交任务', k: 'menu', id: c.id, ic: 'send' }],
      read: [c.id],
      next: ['当前进度如何？', '预计何时完成？'],
    };
  return {
    lead: `共 ${board.agentIds.length} 个 agent。`,
    rows: board.agentIds.map((a) => ({
      a,
      t: `${nameOf(a)}${board.actors[a].job ? '：' + board.actors[a].job : ''}`,
      d: bare(agentRow(a).t),
      id: agentRow(a).id,
    })),
    next: ['当前进展如何？'],
    read: [],
  };
}

export function ansNext() {
  const g = graphOf(board.state),
    q = board.agentIds
      .map((a) => {
        const c = board.state.lanes[a]
          .map((id) => board.state.cards[id])
          .find((x) => x && x.kind === 'plan' && !x.parked && !x.ext);
        return (
          c && {
            a,
            t: ref(c),
            d: g.wait[c.id]
              ? `需等待「${g.wait[c.id][0][0] === '@' ? nameOf(g.wait[c.id][0].slice(1)) + '恢复执行' : what(board.state.cards[g.wait[c.id][0]])}」`
              : '当前任务完成后开始',
            id: c.id,
            tone: g.roots[c.id] ? 'bad' : '',
          }
        );
      })
      .filter(Boolean);
  if (!q.length)
    return {
      lead: '暂无后续任务。',
      p: ['进行中的任务完成后，各 agent 将处于空闲状态。'],
      next: ['当前进展如何？'],
      read: [],
    };
  return {
    lead: `后续任务共 ${q.length} 项。`,
    rows: q,
    foot: q.some((x) => x.tone) ? '橙色标记的任务需先解除阻塞。' : '可在白板上左右拖动以调整顺序。',
    next: ['阻塞原因是什么？', '预计何时完成？'],
    read: q.map((x) => x.id),
  };
}

export function ansLeft() {
  const T = Object.values(board.state.cards).filter(openTask),
    g = graphOf(board.state),
    run = T.filter((c) => c.kind === 'activity' && c.status === 'running' && !c.quietAt),
    st = T.filter((c) => g.stuck.has(c.id)),
    q = T.length - run.length - st.length,
    goal = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    x = g.src[0];
  if (!T.length)
    return {
      lead: '已安排的任务均已完成。',
      p: [goal && goal.crit ? `目标的完成标准：${oneLine(goal.crit, 60)}。` : ''].filter(Boolean),
      next: ['近期有哪些更新？'],
      read: goal ? [goal.id] : [],
    };
  return {
    lead: `共 **${T.length} 项**未完成：${[run.length && `${run.length} 项进行中`, st.length && `${st.length} 项受阻`, q > 0 && `${q} 项排队中`].filter(Boolean).join('，')}。`,
    p: [goal && goal.crit ? `完成标准：${oneLine(goal.crit, 60)}。` : ''].filter(Boolean),
    rows: g.src.filter((y) => y.out.length).length
      ? g.src
          .filter((y) => y.out.length)
          .slice(0, 4)
          .map(srcRow)
      : T.slice(0, 5).map((c) => ({ a: agentOf(c), t: ref(c), d: stateOf(board.state, c.id), id: c.id })),
    foot: x ? `建议优先处理${srcRef(x)}。` : '',
    next: ['预计何时完成？', '应优先处理哪一项？'],
    read: [...run, ...st].slice(0, 6).map((c) => c.id),
  };
}

export function ansSkip(c) {
  const i = (c.steps || []).findIndex((s) => s.s !== 'done'),
    s = c.steps[i],
    n = c.steps[i + 1];
  return {
    lead: n ? `跳过「${s.t}」后，将直接执行「${n.t}」。` : `跳过「${s.t}」后，该任务即视为完成。`,
    p: ['后续是否依赖此步骤，白板中没有记录。如有依赖，可能再次出错。'],
    acts: [
      { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' },
      { t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' },
    ],
    next: ['通俗说明', '已完成哪些步骤？'],
    read: [c.id],
  };
}

export const optAt = (c, q) =>
  (c.options || []).findIndex(
    (o) => q.includes(o.label) || (grams(o.label).size > 1 && lap(o.label, q) / grams(o.label).size > 0.6),
  );

export function ansOpt(c, i) {
  const o = c.options[i],
    P = (c.plain && c.plain.o) || [];
  return {
    lead: `**${o.label}**：${P[i] || o.detail || '白板中没有补充说明'}。`.replace(/。。/, '。'),
    p: [
      P[i] && o.detail ? `具体为${o.detail}。`.replace(/。。/, '。') : '',
      o.conflict ? `注意：${o.conflict}。` : '',
      o.rec ? '此为推荐选项。' : c.options.some((x) => x.rec) ? `推荐选项为${c.options[recOf(c)].label}。` : '',
    ].filter(Boolean),
    acts: isAsk(c) ? [{ t: '选择此项', k: 'answer', id: c.id, v: i, ic: 'check' }] : [],
    next: ['各选项有何区别？', '延后决定有何影响？', '决定后能否更改？'],
    read: [c.id],
  };
}

export function ansWhenAll() {
  const run = Object.values(board.state.cards)
      .filter((c) => c.kind === 'activity' && c.status === 'running')
      .map((c) => ({ c, t: etaOf(c) }))
      .sort((a, b) => (a.t || 1e15) - (b.t || 1e15)),
    g = graphOf(board.state),
    due = Object.values(board.state.cards).find(
      (c) => c.kind === 'constraint' && /\d+ ?月|\d+ ?日|年前|年底|周[一二三四五六日]|之前|以前/.test(c.title),
    );
  return {
    lead: g.src.length
      ? '部分任务受阻，暂无法预计全部完成的时间。'
      : run.length
        ? `进行中的任务最迟还需约 ${fmtDur(Math.max(...run.map((x) => x.t || 0)))}。`
        : '当前没有进行中的任务，无法估算。',
    p: [
      due
        ? `时间约束：${ref(due)}${dueLeft() ? `，剩余 **${dueLeft().n} 天**` : ''}。${due.why ? oneLine(firstSay(due.why)[0], 40) : ''}`
        : '',
    ].filter(Boolean),
    rows: run.slice(0, 5).map((x) => ({
      a: agentOf(x.c),
      t: ref(x.c),
      d: x.t > MIN ? `剩余约 ${fmtDur(x.t)}` : '刚开始，暂无法估算',
      id: x.c.id,
    })),
    foot: g.src[0] ? `如需加快，建议先处理${srcRef(g.src[0])}。` : '排队中的任务未注明时长，未计入。',
    next: ['阻塞原因是什么？', '后续有哪些工作？'],
    read: run
      .slice(0, 5)
      .map((x) => x.c.id)
      .concat(due ? due.id : []),
  };
}

/* 开聊之前，先用一两句说清现在 */
export function sayNow() {
  const C = Object.values(board.state.cards),
    g = graphOf(board.state),
    n = inboxItems(board.state).length,
    run = C.filter((c) => c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt).length,
    top = g.src.find((x) => x.out.length);
  if (!C.length) return '当前看板暂无内容。输入项目目标即可开始。';
  return `${run ? `${run} 项进行中` : '当前没有进行中的任务'}${g.stuck.size ? `，${g.stuck.size} 项受阻` : ''}${n ? `，${n} 项待处理` : ''}。${top ? `建议优先处理${srcRef(top)}。` : ''}`;
}

/* 按眼前的情形，先备好几个最可能问的 */
export function askIdeas(c) {
  if (!c) {
    const g = graphOf(board.state),
      away = app.away && app.away.b === board.id,
      far = away && Date.now() - app.away.t > 3 * DAY;
    if (far)
      return [
        ['项目回顾', 'history'],
        ['上次查看到何处？', 'here'],
        ['上次查看后有哪些更新？', 'activity'],
        checkItems().some((x) => x.k === 'ruled') ? ['有哪些代为决策？', 'auto'] : ['有哪些待处理事项？', 'inbox'],
      ];
    return [
      [away ? '上次查看后有哪些更新？' : '当前进展如何？', 'activity'],
      ...(g.stuck.size ? [['阻塞原因是什么？', '卡住']] : [['后续有哪些工作？', 'go']]),
      ...(inboxItems(board.state).length ? [['有哪些待处理事项？', 'inbox']] : []),
      [away ? '当前进展如何？' : '近期有哪些更新？', 'history'],
    ];
  }
  const own = (board.qa[c.id] || []).map((x) => [x[0], 'ask']);
  const K =
    {
      question: c.need
        ? [
            ['需要这些材料的原因是什么？', 'why'],
            ['无法提供时如何处理？', 'ask'],
            ['延后提供有何影响？', 'later'],
          ]
        : [
            ['通俗说明', 'plain'],
            ['推荐哪个选项？', 'star'],
            ['延后决定有何影响？', 'later'],
            ['此事项的背景是什么？', 'rel'],
          ],
      result: [
        ['通俗说明', 'plain'],
        ['此数值如何得出？', 'result'],
        ['后续有哪些工作？', 'go'],
      ],
      decision: [
        ['作出此决定的理由是什么？', 'why'],
        ['更改会影响哪些内容？', '影响'],
      ],
      assumption: [
        ['作出此假设的依据是什么？', 'why'],
        ['假设不成立时需调整哪些内容？', '影响'],
      ],
      plan: [
        ['预计何时开始？', 'clock'],
        ['执行此任务的原因是什么？', 'why'],
        ['正在等待什么？', 'wait'],
      ],
      goal: [
        critsOf(c).some((t) => critState(board.state, t))
          ? ['目标还有哪些标准未达成？', 'aim']
          : ['距离目标还有哪些差距？', 'aim'],
        ['项目回顾', 'history'],
      ],
      constraint: [
        ['设定此约束的原因是什么？', 'why'],
        ['更改会影响哪些内容？', '影响'],
      ],
      note: [['哪些 agent 已读取？', 'seen']],
      activity:
        c.status === 'failed'
          ? [
              ['通俗说明', 'plain'],
              ['跳过此步骤有何影响？', 'next'],
              ['已完成哪些步骤？', 'steps'],
            ]
          : c.status === 'done'
            ? [
                ['执行了哪些步骤？', 'steps'],
                ['结果用于何处？', 'go'],
              ]
            : [
                ['当前进度如何？', 'activity'],
                ['预计还需多长时间？', 'clock'],
                ['执行此任务的原因是什么？', 'why'],
              ],
    }[c.kind] || [];
  return [...own.slice(0, 2), ...K].slice(0, 4);
}

/* 带看：目标、定过的事、在做的、停着的、等你的，一站一句 */
function tourStops() {
  const C = Object.values(board.state.cards),
    g = graphOf(board.state),
    out = [],
    put = (id, say) => {
      if (board.state.cards[id] && !out.some((o) => o.id === id) && out.length < 8) out.push({ id, say });
    },
    goal = C.find((c) => c.kind === 'goal'),
    dec = C.filter((c) => c.kind === 'decision' && c.status !== 'superseded').sort(
      (a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at),
    ),
    rule = board.state.lanes.anchor.map((id) => board.state.cards[id]).find((c) => c && c.kind === 'constraint'),
    res = C.filter((c) => c.kind === 'result' && !c.stale).sort((a, b) => b.at - a.at)[0],
    todo = inboxItems(board.state)[0],
    top = g.src.find((x) => x.out.length && board.state.cards[x.id]);
  if (goal)
    put(goal.id, `项目目标：**${goal.title}**。${goal.crit ? `完成标准为「${oneLine(goal.crit, 44)}」。` : ''}`);
  if (rule) put(rule.id, `执行中须遵守的主要约束。${rule.why ? firstSay(mdPlain(rule.why))[0] : ''}`);
  if (dec[0])
    put(dec[0].id, `已作出 ${dec.length} 项决策，此为最近一项。${dec[0].why ? firstSay(mdPlain(dec[0].why))[0] : ''}`);
  board.agentIds
    .map((a) => ({ a, st: agentState(board.state, a) }))
    .filter((x) => x.st.state === 'run')
    .slice(0, 3)
    .forEach(({ a, st }) => {
      const c = board.state.cards[st.card],
        t = etaOf(c);
      put(
        c.id,
        `**${nameOf(a)}**正在执行此任务，当前步骤「${c.stepNote || '开始'}」${t > MIN ? `，剩余约 ${fmtDur(t)}` : ''}。`,
      );
    });
  if (res) put(res.id, `最近提交的结果。${res.look ? firstSay(mdPlain(res.look))[0] : ''}`);
  if (top) put(top.id, `阻塞源头：${SRC[top.k][1]}，影响 ${top.out.length} 项任务。`);
  if (todo && todo.id)
    put(todo.id, `待处理事项，建议优先处理此项${todo.hold ? `，该事项影响 ${todo.hold} 项任务` : ''}。`);
  return out;
}
