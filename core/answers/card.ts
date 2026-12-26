import { recOf } from '../actions.ts';
import { oneLine, what } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { critState } from '../crits.ts';
import { etaOf, queueNo } from '../eta.ts';
import { extText, graphOf, isAsk, openTask, SAY_REL, SRC, stateOf, trace, troubleOf, whyAsk } from '../graph.ts';
import { inboxItems } from '../inbox.ts';
import { kindInfo } from '../labels.ts';
import { agentOf } from '../lookup.ts';
import { mdPlain } from '../md.ts';
import { isTask } from '../state.ts';
import { firstSay } from '../tells.ts';
import { TERM } from '../terms.ts';
import { fmtDur, fmtNear, fmtWhen, MIN } from '../time.ts';
import { fileName, last, shortT } from '../util.ts';
import { defOf, dueLeft, eta } from './board.ts';
import { DID, GLOSS, mentions } from './match.ts';
import { at1, bareDoubt, ref, refId, refs, RX, srcRef, stop } from './text.ts';

/* ---------- 说到一张具体的卡 ---------- */
export function ansCard(c) {
  const g = graphOf(board.state),
    w = (g.wait[c.id] || []).filter((x) => x[0] !== '@'),
    h = g.held[c.id] || [],
    me = g.by[c.id],
    o = { read: [c.id, ...w, ...h].slice(0, 6), p: [] },
    st = c.steps || [],
    k = st.findIndex((s) => s.s !== 'done'),
    after1 = h.length ? `完成后，${refs(h.slice(0, 2))}即可开始。` : '';
  if (c.kind === 'question') return { ...ansPick(c), next: ['通俗说明', '此事项的背景是什么？', '延后决定有何影响？'] };
  if (c.kind === 'activity' && c.status === 'failed') {
    const s = st.find((x) => x.s === 'fail');
    return {
      ...o,
      lead: `在「${s ? s.t : '开始'}」步骤失败，已尝试 ${c.tries || 1} 次。`,
      p: [
        c.plain ? c.plain.t : c.error ? `错误信息：\`${oneLine(c.error, 90)}\`。` : '',
        me && me.out.length ? `因此受阻的任务有 ${me.out.length} 项。` : '未影响其他任务。',
      ].filter(Boolean),
      acts: [
        { t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' },
        { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' },
      ],
      next: ['通俗说明', '跳过此步骤有何影响？', '已完成哪些步骤？'],
    };
  }
  if (c.ext && openTask(c))
    return {
      ...o,
      lead: `正在等待${extText(c.ext)}。`,
      p: [
        c.ext.note || '',
        `已等待 ${fmtDur(Date.now() - (c.ext.since || c.upd))}${me && me.out.length ? `，影响 ${me.out.length} 项任务` : ''}。`,
      ].filter(Boolean),
      acts: [{ t: '已就绪', k: 'came', id: c.id, ic: 'check' }],
      next: ['是否有其他方案？', '延误有何影响？'],
    };
  if (c.kind === 'activity' && c.status !== 'done') {
    const t = etaOf(c);
    return {
      ...o,
      lead:
        c.status === 'paused'
          ? `已暂停于「${c.stepNote || '开始'}」。`
          : c.quietAt
            ? `当前步骤「${c.stepNote || '开始'}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展。`
            : c.status === 'waiting'
              ? `任务已暂停，正在等待${refs(w) || '决策'}。`
              : `当前为第 ${k + 1} 步「${c.stepNote || '开始'}」，**${Math.round((c.progress || 0) * 100)}%**${t > MIN ? `，按当前速度剩余约 ${fmtDur(t)}` : ''}。`,
      p: [
        k > 0
          ? `已完成${st
              .slice(0, k)
              .slice(-3)
              .map((s) => s.t)
              .join('、')}，后续步骤为${
              st
                .slice(k + 1)
                .slice(0, 3)
                .map((s) => s.t)
                .join('、') || '收尾工作'
            }。`
          : '',
        c.metric ? `当前指标：${c.metric}。` : '',
        after1,
      ].filter(Boolean),
      acts:
        c.status === 'paused'
          ? [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }]
          : c.quietAt
            ? [{ t: '催办', k: 'nudge', id: c.id, ic: 'play' }]
            : [],
      next: ['执行此任务的原因是什么？', '完成后的下一项是什么？', '能否加快进度？'],
    };
  }
  if (c.kind === 'plan') {
    const n = queueNo(c),
      r = [...(g.roots[c.id] || [])].map((x) => g.by[x]).filter(Boolean);
    return {
      ...o,
      lead: c.parked
        ? '已搁置，暂不执行。'
        : w.length
          ? `尚未开始，正在等待${refs(w.slice(0, 2))}${w.length > 2 ? `等 ${w.length} 项` : ''}。`
          : n === 1
            ? '尚未开始，排在下一项。'
            : `尚未开始，前面还有 ${n - 1} 项。`,
      p: [
        r.length
          ? `阻塞源头为${srcRef(r[0])}，${SRC[r[0].k][1]}${r.length > 1 ? `；另有 ${r.length - 1} 个` : ''}。`
          : '',
        c.sub ? firstSay(mdPlain(c.sub))[0] : '',
        after1,
      ].filter(Boolean),
      acts: c.parked
        ? [{ t: '恢复', k: 'unpark', id: c.id, ic: 'undo' }]
        : r.length
          ? [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }]
          : n > 1
            ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }]
            : [],
      next: ['执行此任务的原因是什么？', '预计何时开始？'],
      walk: r.length ? chainWalk(c) : null,
    };
  }
  if (c.kind === 'result') return ansTrust(c);
  if (c.kind === 'decision') return ansWhy(c);
  if (c.kind === 'activity')
    return {
      ...o,
      lead: `已完成：${c.doneLine || '完成'}。`,
      p: [
        st.length
          ? `共 ${st.length} 步：${st
              .slice(0, 5)
              .map((s) => s.t)
              .join('、')}${st.length > 5 ? '…' : ''}。`
          : '',
        c.started && c.finished ? `用时 ${fmtDur(c.finished - c.started)}。` : '',
        trace(c.id, 1, 1).length
          ? `相关后续内容：${refs(
              trace(c.id, 1, 1)
                .slice(0, 3)
                .map((x) => x.id),
            )}。`
          : '',
      ].filter(Boolean),
      acts: [{ t: '重做', k: 'redo', id: c.id, ic: 'again' }],
      next: ['执行此任务的原因是什么？', '结果用于何处？'],
    };
  return {
    ...o,
    lead: `${c.title || oneLine(c.text, 60)}。`.replace(/。。/, '。'),
    p: [c.why ? mdPlain(c.why) : c.body ? mdPlain(c.body) : ''].filter(Boolean),
    next: ['更改会影响哪些内容？', '作出此决定的理由是什么？'],
  };
}

export const chainWalk = (c) => {
  const g = graphOf(board.state),
    out = [{ id: c.id, say: `从${ref(c)}开始追溯。` }];
  let cur = c.id;
  for (let i = 0; i < 5; i++) {
    const w = (g.wait[cur] || []).filter((x) => x[0] !== '@' && !out.some((o) => o.id === x));
    if (!w.length) break;
    const n = w.find((x) => troubleOf(board.state, board.state.cards[x])) || w.find((x) => g.roots[x]) || w[0];
    out.push({ id: n, say: `该任务正在等待${refId(n)}，${stateOf(board.state, n)}。` });
    cur = n;
  }
  return out;
};

export function ansPick(c) {
  if (c.need)
    return {
      lead: `需提供 ${c.need.items.length} 项：${c.need.items.map((x) => x.t).join('、')}。`,
      p: [
        c.context ? mdPlain(c.context) : '',
        whyAsk(c) + '。',
        c.need.where ? (/\//.test(c.need.where) ? `存放位置：${c.need.where}。` : c.need.where + '。') : '',
      ].filter(Boolean),
      acts: [{ t: '已全部提供', k: 'gave', id: c.id, ic: 'check' }],
      next: ['无法提供时如何处理？', '延后提供有何影响？'],
      read: [c.id, ...(graphOf(board.state).held[c.id] || [])],
    };
  if (!isAsk(c))
    return c.options
      ? {
          lead: `已决定：**${c.title}**。`,
          p: [
            c.why ? `理由：${mdPlain(c.why)}。`.replace(/。。/, '。') : '',
            c.rejected && c.rejected.length ? `未采用：${c.rejected.map((x) => oneLine(x, 18)).join('、')}。` : '',
          ].filter(Boolean),
          acts: [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }],
          next: ['更改会影响哪些内容？'],
          read: [c.id],
        }
      : null;
  const r = c.options[recOf(c)],
    P = (c.plain && c.plain.o) || [];
  return {
    lead: c.options.some((o) => o.rec)
      ? `推荐**${r.label}**${r.why && !/由你选择|你选的|自己写的|自行填写/.test(r.why) ? `，理由：${oneLine(r.why, 30)}` : r.detail ? `：${oneLine(r.detail, 40)}` : ''}。`
      : '各选项没有明显优劣，可按侧重点选择。',
    p: [c.context ? mdPlain(c.context) : ''].filter(Boolean),
    rows: c.options.map((o, i) => ({
      n: i + 1,
      star: !!o.rec,
      t: o.label,
      d: [P[i] || o.detail, o.conflict].filter(Boolean).join('。'),
      tone: o.conflict ? 'bad' : '',
      act: { t: '选择', k: 'answer', id: c.id, v: i },
    })),
    foot: `${whyAsk(c)}。决定后仍可更改。`,
    next: ['通俗说明', '延后决定有何影响？', '此事项的背景是什么？'],
    read: [c.id, ...trace(c.id, 0, 1).map((x) => x.id), ...(graphOf(board.state).held[c.id] || [])].slice(0, 6),
  };
}

export function ansPlain(c) {
  if (!c)
    return {
      lead: '请指明需要说明的内容。',
      p: ['请先在白板上选中对应的卡片，再提问。'],
      next: ['当前进展如何？'],
      read: [],
    };
  const P = c.plain,
    o = c.options || [],
    base: Record<string, any> = c.kind === 'question' ? ansPick(c) : { read: [c.id] };
  if (P)
    return {
      ...base,
      lead: P.t,
      p: P.p || [],
      foot: P.f || base.foot || '',
      acts: base.acts && c.kind !== 'question' ? base.acts : [],
      next: c.kind === 'question' ? ['推荐哪个选项？', '延后决定有何影响？'] : ['是否紧急？', '需要我处理什么？'],
    };
  if (c.kind === 'question')
    return {
      ...base,
      lead: `问题是：${c.title}`,
      p: [c.context ? mdPlain(c.context) : '', c.need ? '' : '请从以下选项中选择一项，决定后仍可更改。'].filter(
        Boolean,
      ),
      foot: `${whyAsk(c)}。`,
      next: ['推荐哪个选项？', '延后决定有何影响？'],
    };
  if (c.kind === 'activity' && c.status === 'failed') {
    const s = (c.steps || []).find((x) => x.s === 'fail');
    return {
      lead: `「${s ? s.t : '该步骤'}」执行失败，已尝试 ${c.tries || 1} 次。`,
      p: ['可选择重试、跳过此步骤，或说明调整方式。'],
      acts: [{ t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }],
      next: ['跳过此步骤有何影响？'],
      read: [c.id],
    };
  }
  if (c.metrics)
    return {
      lead: `${c.look ? firstSay(mdPlain(c.look))[0] : c.title}`,
      p: ['各项指标的含义：'],
      rows: c.metrics
        .slice(0, 6)
        .map((m) => ({ ic: 'result', t: `${m.k} ${m.v}`, d: defOf(m) || '白板中没有说明计算方式' })),
      next: ['此数值如何得出？', '结果是否可靠？'],
      read: [c.id],
    };
  const a = ansCard(c);
  return { ...a, lead: a.lead };
}

export function ansWhy(c) {
  const up = trace(c.id, 0, 1),
    ev = up.filter((x) => ['依据', '影响', '补充'].includes(x.e.rel)),
    read = [c.id, ...up.map((x) => x.id)].slice(0, 6);
  if (c.kind === 'decision')
    return {
      lead: c.why ? firstSay(mdPlain(c.why))[0].replace(/[。]?$/, '。') : '白板中没有记录理由。',
      p: [
        firstSay(mdPlain(c.why || ''))[1],
        c.rejected && c.rejected.length
          ? `当时考虑过${c.rejected.map((x) => oneLine(x, 18)).join('、')}，未采用。`
          : '',
        c.owner === 'user' || c.by === 'user' ? `由你于${at1(c.decidedAt || c.at, fmtWhen)}决定。` : '',
      ].filter(Boolean),
      rows: ev.map((x) => ({
        ic: kindInfo(board.state.cards[x.id])[0],
        t: refId(x.id),
        d: oneLine(
          board.state.cards[x.id].look || board.state.cards[x.id].doneLine || board.state.cards[x.id].why || '',
          36,
        ),
        id: x.id,
      })),
      acts: c.options ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : [],
      next: ['更改会影响哪些内容？', '当时是否有其他方案？'],
      read,
    };
  if (c.kind === 'assumption')
    return {
      lead: c.why ? firstSay(mdPlain(c.why))[0].replace(/[。]?$/, '。') : '白板中没有记录理由。',
      p: [firstSay(mdPlain(c.why || ''))[1], '此为 agent 的假设，尚未确认。'].filter(Boolean),
      acts:
        c.status === 'open'
          ? [
              { t: '确认', k: 'assume', id: c.id, v: 1, ic: 'check' },
              { t: '否决', k: 'assume', id: c.id, v: 0, ic: 'x' },
            ]
          : [],
      next: ['假设不成立时需调整哪些内容？'],
      read,
    };
  if (c.kind === 'question')
    return {
      lead: `${whyAsk(c)}。`,
      p: [c.context ? mdPlain(c.context) : '', 'agent 无法自行判断，因此提请决策。'].filter(Boolean),
      next: ['推荐哪个选项？', '延后决定有何影响？', '通俗说明'],
      read,
    };
  const goal = Object.values(board.state.cards).find((x) => x.kind === 'goal'),
    dn = trace(c.id, 1, 1);
  if (ev.length)
    return {
      lead: `原因：${ev
        .slice(0, 2)
        .map((x) => refId(x.id))
        .join('与')}。`,
      rows: ev.map((x) => ({
        ic: kindInfo(board.state.cards[x.id])[0],
        t: refId(x.id),
        d: `${SAY_REL[x.e.rel][0]}${board.state.cards[x.id].why || board.state.cards[x.id].look ? ' · ' + oneLine(firstSay(mdPlain(board.state.cards[x.id].why || board.state.cards[x.id].look))[0], 34) : ''}`,
        id: x.id,
      })),
      next: ['不执行有何影响？', '完成后的下一项是什么？'],
      read,
    };
  if (!isTask(c))
    return {
      lead: c.why
        ? stop(firstSay(mdPlain(c.why))[0])
        : /对话/.test(c.origin || '')
          ? `由你在对话中提出，白板中未记录原因。`
          : '白板中没有记录原因。',
      p: [
        c.why
          ? firstSay(mdPlain(c.why))[1]
          : c.kind === 'goal' && c.crit
            ? `仅记录了完成标准：${oneLine(c.crit, 60)}。`
            : '',
      ].filter(Boolean),
      next: ['更改会影响哪些内容？'],
      read,
      miss: !c.why && !c.origin,
    };
  if (c.aim) {
    const x = critState(board.state, c.aim),
      more = Object.values(board.state.cards).filter((y) => y.id !== c.id && isTask(y) && y.aim === c.aim);
    return {
      lead: `用于达成目标中的标准：「${c.aim}」。`,
      p: [
        x ? `该标准的当前状态：${x.t}。` : '',
        more.length
          ? `相关任务还有${more
              .slice(0, 3)
              .map((y) => ref(y))
              .join('、')}。`
          : '',
        dn.length ? `完成后，${refs(dn.slice(0, 2).map((y) => y.id))}才能继续。` : '',
      ].filter(Boolean),
      next: ['不执行有何影响？', '预计何时完成？'],
      read: [...new Set([...read, ...(goal ? [goal.id] : []), ...more.map((y) => y.id)])].slice(0, 6),
    };
  }
  return {
    lead: dn.length ? `完成后，${refs(dn.slice(0, 2).map((x) => x.id))}才能继续。` : '白板中没有记录执行原因。',
    p: [goal ? `服务于目标${ref(goal, goal.title)}。` : ''].filter(Boolean),
    next: ['不执行有何影响？', '预计何时完成？'],
    read: [...read, ...dn.map((x) => x.id)].slice(0, 6),
    miss: !dn.length,
  };
}

export function ansFrom(c) {
  const up = trace(c.id, 0, 4, 6)
    .map((x) => board.state.cards[x.id])
    .filter((x) => x.kind !== 'goal')
    .sort((a, b) => (a.decidedAt || a.finished || a.at) - (b.decidedAt || b.finished || b.at));
  if (!up.length)
    return {
      lead: `白板中没有记录${ref(c)}的来源。`,
      p: [
        `由${c.by === 'user' ? '你' : nameOf(c.by)}于${at1(c.at, fmtWhen)}创建。`,
        c.context ? mdPlain(c.context) : '',
      ].filter(Boolean),
      next: ['更改会影响哪些内容？'],
      read: [c.id],
    };
  return {
    lead: `相关过程如下，共 ${up.length} 项。`,
    rows: up.map((x, i) => ({
      n: i + 1,
      t: `${DID[x.kind] || ''}${ref(x)}`,
      d: `${fmtNear(x.decidedAt || x.finished || x.at)}${x.why || x.look || x.doneLine ? ' · ' + oneLine(firstSay(mdPlain(x.look || x.doneLine || x.why))[0], 34) : ''}`,
      id: x.id,
    })),
    foot: `最终形成${ref(c)}。`,
    acts: [{ t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' }],
    next: ['更改会影响哪些内容？', '当前进度如何？'],
    read: [c.id, ...up.map((x) => x.id)],
    walk: [...up, c].map((x) => ({
      id: x.id,
      say: `${DID[x.kind] || ''}${ref(x)}。${firstSay(mdPlain(x.look || x.doneLine || x.why || x.context || ''))[0]}`,
    })),
  };
}

export function ansImpact(c) {
  const d = trace(c.id, 1, 4, 8),
    T = d.filter((x) => openTask(board.state.cards[x.id])),
    R = d.filter((x) => board.state.cards[x.id].kind === 'result'),
    D = d.filter((x) => board.state.cards[x.id].kind === 'activity' && board.state.cards[x.id].status === 'done');
  if (!d.length)
    return {
      lead: `更改${ref(c)}不会影响其他内容。`,
      p: ['没有卡片依赖此项。'],
      next: ['作出此决定的理由是什么？'],
      read: [c.id],
    };
  return {
    lead: `将影响 **${d.length} 张**卡片${[
      T.length && `${T.length} 项未完成的任务需据此调整`,
      D.length + R.length && `${D.length + R.length} 项已完成的内容可能需要重做`,
    ]
      .filter(Boolean)
      .map((x, i) => (i ? '，' : '：') + x)
      .join('')}。`,
    rows: d.slice(0, 6).map((x) => ({
      ic: kindInfo(board.state.cards[x.id])[0],
      t: refId(x.id),
      d: `${SAY_REL[x.e.rel][1].replace('本项', `「${what(board.state.cards[x.p])}」`)} · ${stateOf(board.state, x.id)}`,
      id: x.id,
    })),
    foot: '更改后会先确认是否重做，不会自动执行。',
    acts: [
      ...(c.options && c.kind === 'decision' ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : []),
      { t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' },
    ],
    next: ['作出此决定的理由是什么？', '当前进展如何？'],
    read: [c.id, ...d.map((x) => x.id)].slice(0, 7),
    walk: [
      { id: c.id, say: `如更改${ref(c)}…` },
      ...d
        .slice(0, 5)
        .map((x) => ({ id: x.id, say: `${refId(x.id)}将受影响，当前状态：${stateOf(board.state, x.id)}。` })),
    ],
  };
}

export function ansDelay(c, no?) {
  if (c && openTask(c) && !graphOf(board.state).by[c.id]) return ansLate(c, no); // 一件正常做着、排着的活
  const g = graphOf(board.state),
    x = c ? g.by[c.id] : g.src[0],
    me = c || (x && board.state.cards[x.id]),
    out = x ? x.out : [],
    run = Object.values(board.state.cards).filter(
      (y) => y.kind === 'activity' && y.status === 'running' && !g.stuck.has(y.id),
    ),
    due = Object.values(board.state.cards).find(
      (y) => y.kind === 'constraint' && /月|日|年前|年底|周[一二三四五六日]|之前|以前/.test(y.title),
    );
  if (!out.length)
    return {
      lead: '不紧急，没有其他任务依赖此项。',
      p: [run.length ? `进行中的 ${run.length} 项任务不受影响。` : ''].filter(Boolean),
      next: ['有哪些待处理事项？', '当前进展如何？'],
      read: me ? [me.id] : [],
    };
  return {
    lead: `${refs(out.slice(0, 2).map((o) => o.id))}${out.length > 2 ? `等 ${out.length} 项` : ''}将持续受阻。`,
    p: [
      run.length
        ? `其他任务不受影响，${run
            .slice(0, 2)
            .map((y) => ref(y))
            .join('、')}正常执行。`
        : '当前没有其他进行中的任务，项目将整体停滞。',
      due ? `时间约束：${ref(due)}。` : '',
    ].filter(Boolean),
    acts:
      me && isAsk(me) && !me.need && me.options.some((o) => o.rec)
        ? [
            {
              t: `采用推荐：${shortT(me.options[recOf(me)].label, 14)}`,
              k: 'answer',
              id: me.id,
              v: recOf(me),
              ic: 'auto',
            },
          ]
        : [],
    next:
      !c || c !== me
        ? ['应优先处理哪一项？', '有哪些待处理事项？']
        : me && isAsk(me)
          ? me.need
            ? ['无法提供时如何处理？']
            : ['推荐哪个选项？', '决定后能否更改？']
          : me && me.status === 'failed'
            ? ['跳过此步骤有何影响？', '是否有其他方案？']
            : ['有哪些待处理事项？', '是否有其他方案？'],
    read: [me && me.id, ...out.map((o) => o.id)].filter(Boolean).slice(0, 6),
    walk: me
      ? [
          { id: me.id, say: `如不处理${ref(me)}…` },
          ...out.slice(0, 5).map((o) => ({ id: o.id, say: `${refId(o.id)}无法开始。` })),
        ]
      : null,
  };
}

export function ansWhen(c) {
  const e = eta(c.id),
    no = e.no.filter((x) => x !== c.id),
    r = [c.id, ...e.no].slice(0, 5);
  if (c.status === 'done')
    return { lead: `已完成，${fmtWhen(c.finished || c.upd)}。`, next: ['结果用于何处？'], read: r };
  if (!openTask(c)) return ansDelay(c);
  if (c.status === 'running' && !c.quietAt) {
    const t = etaOf(c);
    return {
      lead:
        t > MIN
          ? `按当前速度，剩余约 **${fmtDur(t)}**，预计 ${fmtNear(Date.now() + t)} 完成。`
          : '刚开始，暂无法估算。',
      p: [`当前进度 ${Math.round((c.progress || 0) * 100)}%，已用 ${fmtDur(Date.now() - (c.started || c.at))}。`],
      next: ['能否加快进度？', '完成后的下一项是什么？'],
      read: r,
    };
  }
  if (troubleOf(board.state, c)) return { ...ansCard(c), lead: '暂无法预计，该任务目前受阻。' + ansCard(c).lead };
  if (no.length)
    return {
      lead: `暂无法预计，取决于${refs(no.slice(0, 2))}的完成时间。`,
      p: dueLeft() ? [`距离${ref(dueLeft().c)}剩余 ${dueLeft().n} 天。`] : [],
      rows: no.slice(0, 4).map((x) => ({
        ic: SRC[troubleOf(board.state, board.state.cards[x])]
          ? SRC[troubleOf(board.state, board.state.cards[x])][0]
          : 'wait',
        tone: 'bad',
        t: refId(x),
        d: stateOf(board.state, x),
        id: x,
      })),
      foot: e.t ? `可估算的部分最快需 ${fmtDur(e.t)}。` : '',
      acts: [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }],
      next: ['应优先处理哪一项？'],
      read: r,
    };
  return {
    lead: e.t > MIN ? `最快 **${fmtDur(e.t)}**后开始，预计 ${fmtNear(Date.now() + e.t)}。` : '当前任务完成后即开始。',
    p: ['白板中没有记录该任务所需时长。'],
    next: ['能否提前执行？', '执行此任务的原因是什么？'],
    acts: queueNo(c) > 1 ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }] : [],
    read: r,
  };
}

export const trustLine = (c) =>
  c.stale
    ? '暂不建议使用，前提已变化。'
    : c.review === 'ok'
      ? '此结果已认可。'
      : (c.metrics || []).some((m) => m.bad)
        ? '部分指标未达标，需谨慎使用。'
        : c.checked
          ? `已核对：${mdPlain(c.checked).replace(/[。]?$/, '。')}${c.doubt ? '存疑之处：' + bareDoubt(c.doubt).replace(/[。]?$/, '。') : ''}`
          : '未发现问题，但尚未核对。';

export function ansTrust(c) {
  const e = Object.values(board.state.edges).find((x) => x.to === c.id && x.rel === '产出'),
    a = e && board.state.cards[e.from],
    up = trace(c.id, 0, 2).filter((x) => x.id !== (a && a.id));
  return {
    lead: `${c.look ? firstSay(mdPlain(c.look))[0].replace(/[。]?$/, '。') : c.title + '。'}`,
    p: [
      c.look ? firstSay(mdPlain(c.look))[1] : '',
      c.stale ? '**前提已变化，暂不建议使用。**' : '',
      a
        ? `由${ref(a)}产出${
            a.steps && a.steps.length
              ? `，共 ${a.steps.length} 步：${a.steps
                  .slice(0, 4)
                  .map((s) => s.t)
                  .join('、')}`
              : ''
          }。`
        : '白板中没有记录产出过程。',
      c.summary ? mdPlain(c.summary) + '。' : '',
    ].filter(Boolean),
    rows: (c.metrics || []).slice(0, 4).map((m) => ({
      ic: 'result',
      t: `${m.k} **${m.v}**${m.d ? `（${m.d}）` : ''}`,
      d: defOf(m) || '白板中没有说明计算方式',
    })),
    acts: [
      ...(c.files && c.files.length
        ? [{ t: '打开' + fileName(c.files[0], 16), k: 'file', id: c.id, v: 0, ic: 'file' }]
        : []),
      ...(c.review === 'pending' && !c.stale ? [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }] : []),
      ...(a ? [{ t: '重做', k: 'redo', id: a.id, ic: 'again' }] : []),
    ],
    next: ['通俗说明', '后续有哪些工作？', ...(up.length ? ['此事项的背景是什么？'] : [])],
    read: [c.id, a && a.id, ...up.map((x) => x.id)].filter(Boolean).slice(0, 6),
  };
}

export function ansTerm(q, c) {
  const m = q.match(RX.term),
    w = m && (m[1] || m[2] || '').replace(/^(那|这个|这里的?)/, '').trim();
  if (!w || w.length < 1 || RX.it.test(w)) return null;
  const T = { ...TERM, ...(GLOSS[board.story] || {}) },
    k =
      Object.keys(T).find((x) => x.toLowerCase() === w.toLowerCase()) ||
      Object.keys(T).find(
        (x) =>
          w.length > 1 &&
          (x.toLowerCase().includes(w.toLowerCase()) || w.toLowerCase().includes(x.toLowerCase())) &&
          x.length > 1,
      );
  if (k)
    return {
      lead: `**${k}**：${T[k]}。`.replace(/。。/, '。'),
      next: ['与当前任务有何关联？', '通俗说明'],
      read: c ? [c.id] : [],
    };
  const h = mentions(board.state, w)[0];
  if (h && h.sure) return ansCard(board.state.cards[h.id]);
  return null;
}

/* 做了哪几步。步骤多的按段说 */
const stepRows = (a, from = 0) => {
  if (!a.some((s) => s.g)) return a.slice(0, 7).map((s, i) => ({ n: from + i + 1, t: s.t }));
  const G = [];
  a.forEach((s) => {
    if (!G.length || last(G).g !== s.g) G.push({ g: s.g, a: [] });
    last(G).a.push(s);
  });
  return G.slice(0, 6).map((x, i) => ({
    n: i + 1,
    t: x.g || '其他',
    d: `${x.a.length} 步：${x.a
      .slice(0, 4)
      .map((s) => s.t)
      .join('、')}${x.a.length > 4 ? '…' : ''}`,
  }));
};

export function ansSteps(c) {
  if (!isTask(c)) return ansCard(c);
  const st = c.steps || [],
    dn = st.filter((s) => s.s === 'done'),
    k = st.findIndex((s) => s.s !== 'done'),
    now = st[k],
    read = [c.id];
  if (c.status === 'done')
    return {
      lead: `已完成：${c.doneLine || '完成'}。`,
      p: [
        c.started && c.finished
          ? `用时 ${fmtDur(c.finished - c.started)}${st.length ? `，共 ${st.length} 步` : ''}。`
          : '',
      ].filter(Boolean),
      rows: stepRows(st),
      foot: c.doneWarn ? '有一项未通过，请注意。' : '',
      next: ['结果用于何处？', '执行此任务的原因是什么？'],
      read,
    };
  if (!dn.length)
    return {
      lead: c.kind === 'plan' || !st.length ? '尚未开始。' : `刚开始，第一步为「${now.t}」。`,
      p: [
        st.length
          ? `计划分 ${st.length} 步：${st
              .slice(0, 5)
              .map((s) => s.t)
              .join('、')}${st.length > 5 ? '…' : ''}。`
          : '白板中尚未记录执行步骤。',
      ],
      next: [c.kind === 'plan' ? '预计何时开始？' : '预计还需多长时间？', '执行此任务的原因是什么？'],
      read,
    };
  return {
    lead: `已完成 **${dn.length} 步**${now ? `，${c.status === 'failed' ? '失败于' : c.status === 'paused' ? '暂停于' : '当前为'}「${now.t}」` : ''}。`,
    rows: stepRows(dn),
    foot:
      k >= 0 && st.length - k > 1
        ? `剩余 ${st.length - k - 1} 步：${st
            .slice(k + 1, k + 5)
            .map((s) => s.t)
            .join('、')}${st.length - k > 5 ? '…' : ''}。`
        : '',
    next:
      c.status === 'failed' ? ['跳过此步骤有何影响？', '是否紧急？'] : ['预计还需多长时间？', '完成后的下一项是什么？'],
    read,
  };
}

export function ansRemain(c) {
  const st = c.steps || [],
    k = st.findIndex((s) => s.s !== 'done'),
    left = k < 0 ? [] : st.slice(k),
    t = etaOf(c);
  if (!openTask(c))
    return {
      lead: isTask(c) ? '全部步骤均已完成。' : '该卡片不包含执行步骤。',
      next: isTask(c) ? ['结果用于何处？'] : [],
      read: [c.id],
    };
  if (!st.length)
    return {
      lead: '白板中没有记录执行步骤。',
      p: [t > MIN ? `按当前速度，剩余约 ${fmtDur(t)}。` : ''].filter(Boolean),
      next: ['预计何时完成？'],
      read: [c.id],
    };
  return {
    lead: `剩余 **${left.length} 步**${c.kind === 'activity' && c.status === 'running' ? `，正在执行「${left[0].t}」` : ''}。`,
    rows: stepRows(left, k),
    foot: t > MIN ? `按当前速度，剩余约 ${fmtDur(t)}。` : '',
    next: ['完成后的下一项是什么？', '能否加快进度？'],
    read: [c.id],
  };
}

export function ansWaiting(c) {
  if (isAsk(c)) {
    const a = ansPick(c);
    return { ...a, lead: `正在等待你${c.need ? '提供材料' : '作出决策'}。`, p: [whyAsk(c) + '。'] };
  }
  if (!openTask(c))
    return {
      lead: '该项无需等待。',
      p: [isTask(c) ? '任务已完成。' : ''].filter(Boolean),
      next: isTask(c) ? ['结果用于何处？'] : [],
      read: [c.id],
    };
  if (c.ext) return ansCard(c);
  const g = graphOf(board.state),
    w = g.wait[c.id] || [],
    ids = w.filter((x) => x[0] !== '@'),
    off = w.filter((x) => x[0] === '@'),
    n = queueNo(c),
    r = [...(g.roots[c.id] || [])].map((x) => g.by[x]).filter(Boolean);
  if (!w.length)
    return {
      lead: c.parked
        ? '该任务已搁置，未在等待。'
        : c.kind === 'plan'
          ? n > 1
            ? `无需等待其他任务，前面还有 ${n - 1} 项排队。`
            : '无需等待其他任务，当前任务完成后开始。'
          : c.status === 'paused'
            ? '任务已暂停，等待继续。'
            : c.status === 'failed'
              ? '任务出错并已停止，需要处理。'
              : c.quietAt
                ? `未说明等待原因，已 ${fmtDur(Date.now() - c.quietAt)}无进展。`
                : '未在等待，正在执行。',
      acts: c.parked
        ? [{ t: '恢复', k: 'unpark', id: c.id, ic: 'undo' }]
        : c.status === 'paused'
          ? [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }]
          : c.quietAt
            ? [{ t: '催办', k: 'nudge', id: c.id, ic: 'play' }]
            : c.kind === 'plan' && n > 1
              ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }]
              : [],
      next:
        c.status === 'failed'
          ? ['是否紧急？', '跳过此步骤有何影响？']
          : [
              c.kind === 'plan' ? '预计何时开始？' : c.quietAt ? '是否紧急？' : '预计还需多长时间？',
              '执行此任务的原因是什么？',
            ],
      read: [c.id],
    };
  return {
    lead: ids.length
      ? `正在等待${refs(ids.slice(0, 2))}${ids.length > 2 ? `等 ${ids.length} 项` : ''}。`
      : `正在等待${nameOf(off[0].slice(1))}恢复执行，该 agent 已暂停。`,
    rows: ids.slice(0, 5).map((id) => ({
      ic: kindInfo(board.state.cards[id])[0],
      tone: troubleOf(board.state, board.state.cards[id]) ? 'bad' : '',
      t: refId(id),
      d: stateOf(board.state, id),
      id,
    })),
    foot: r.length ? `阻塞源头为${srcRef(r[0])}，${SRC[r[0].k][1]}。` : '前置任务完成后自动开始，无需处理。',
    acts: r.length ? [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }] : [],
    next: ['预计何时开始？', ...(r.length ? ['不处理有何影响？'] : ['执行此任务的原因是什么？'])],
    read: [c.id, ...ids].slice(0, 6),
    walk: r.length ? chainWalk(c) : null,
  };
}

/* 别的路：定过的说当时还想过什么；做着的说现在能怎么动 */
export function ansElse(c) {
  if (isAsk(c) && c.need)
    return {
      lead: '如无法提供，请告知 agent，由其更换方案。',
      p: [whyAsk(c) + '。'],
      acts: [
        {
          t: '要求更换方案',
          k: 'task',
          v: `无法提供${c.need.items.map((x) => x.t).join('、')}，请更换方案`.slice(0, 80),
          a: agentOf(c),
          id: c.id,
          ic: 'plus',
        },
      ],
      next: ['延后提供有何影响？', '是否紧急？'],
      read: [c.id],
    };
  if (isAsk(c)) {
    const a = ansPick(c);
    return { ...a, lead: `白板中共列出 ${c.options.length} 个方案。`, p: ['如均不合适，可在卡片上自行填写。'] };
  }
  const no =
    c.rejected && c.rejected.length ? c.rejected : (c.options || []).map((o) => o.label).filter((x) => x !== c.title);
  if (!isTask(c))
    return no.length
      ? {
          lead: `当时考虑过${no
            .slice(0, 3)
            .map((x) => `“${oneLine(x, 20)}”`)
            .join('、')}。`,
          p: [
            c.why
              ? `未采用的原因：${firstSay(mdPlain(c.why))[0].replace(/^因为/, '')}`.replace(/[。]?$/, '。')
              : '白板中没有记录未采用的原因。',
          ],
          acts: c.options && c.kind === 'decision' ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : [],
          next: ['更改会影响哪些内容？'],
          read: [c.id],
        }
      : {
          lead: '白板中没有记录其他方案。',
          p: [c.by === 'user' || c.owner === 'user' ? '该项由你直接决定。' : ''].filter(Boolean),
          next: ['更改会影响哪些内容？'],
          read: [c.id],
        };
  return {
    lead: '白板中没有记录其他方案。当前可执行的操作：',
    acts: [
      ...(c.status === 'failed'
        ? [
            { t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' },
            { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' },
          ]
        : c.ext
          ? [{ t: '已就绪', k: 'came', id: c.id, ic: 'check' }]
          : []),
      ...(openTask(c)
        ? [
            { t: '转交任务', k: 'menu', id: c.id, ic: 'send' },
            ...(c.parked ? [] : [{ t: '搁置', k: 'park', id: c.id, ic: 'park' }]),
          ]
        : [{ t: '重做', k: 'redo', id: c.id, ic: 'again' }]),
    ],
    next: ['是否紧急？', '执行此任务的原因是什么？'],
    read: [c.id],
  };
}

/* 急不急：看有几件在等它，离那条时间线还有多远 */
export function ansMatter(c) {
  const g = graphOf(board.state),
    me = g.by[c.id],
    out = me ? me.out.map((o) => o.id) : g.held[c.id] || [],
    due = dueLeft(),
    bad = c.status === 'failed' || isAsk(c) || !!me,
    n = out.length,
    use = trace(c.id, 1, 2, 9),
    rt = [...(g.roots[c.id] || [])].map((x) => g.by[x]).filter(Boolean)[0];
  const lead = c.stale
    ? '较紧急，前提已变化，暂不建议据此执行。'
    : c.kind === 'result'
      ? c.review === 'pending'
        ? '不紧急，查看后确认是否认可即可。'
        : '不紧急，供了解。'
      : c.kind === 'assumption' && c.status === 'open'
        ? use.length
          ? `较为重要，已有 ${use.length} 张卡片据此执行，如不成立均需调整。`
          : '不紧急，尚无其他内容据此执行。'
        : ['decision', 'constraint', 'goal'].includes(c.kind)
          ? use.length
            ? `已确定的事项，无需处理。据此执行的卡片有 ${use.length} 张。`
            : '已确定的事项，无需处理。'
          : bad
            ? n
              ? `较紧急，影响 ${n} 项任务。`
              : '不紧急，未影响其他任务。'
            : rt
              ? `该项本身无需处理，应处理阻塞源头${srcRef(rt)}。`
              : n
                ? `暂无需处理，任务正常推进，完成后有 ${n} 项后续任务。`
                : '不紧急，没有其他任务依赖此项。';
  return {
    lead,
    p: [bad && n && due ? `距离${ref(due.c)}剩余 **${due.n} 天**。` : ''].filter(Boolean),
    rows: (bad ? out : []).slice(0, 4).map((id) => ({ ic: 'wait', t: refId(id), d: stateOf(board.state, id), id })),
    acts: inboxItems(board.state).some((i) => i.id === c.id)
      ? [{ t: '前往处理', k: 'todo', id: c.id, ic: 'inbox' }]
      : [],
    next: bad
      ? isAsk(c)
        ? ['延后决定有何影响？']
        : ['跳过此步骤有何影响？', '已完成哪些步骤？']
            .slice(0, c.status === 'failed' ? 2 : 0)
            .concat(c.status === 'failed' ? [] : ['正在等待什么？'])
      : c.kind === 'result'
        ? ['后续有哪些工作？']
        : ['有哪些待处理事项？'],
    read: [c.id, ...(bad ? out : [])].slice(0, 6),
  };
}

export function ansLate(c, no?) {
  const d = trace(c.id, 1, 3, 8).filter((x) => openTask(board.state.cards[x.id])),
    due = dueLeft();
  return {
    lead: d.length
      ? no
        ? `后续 ${d.length} 项任务将无法开始。`
        : `后续 ${d.length} 项任务将相应延后。`
      : no
        ? '没有其他任务依赖此项，不执行也不影响其他任务。'
        : '没有其他任务依赖此项，延误仅影响其自身。',
    p: [due ? `距离${ref(due.c)}剩余 **${due.n} 天**。` : ''].filter(Boolean),
    rows: d.slice(0, 5).map((x) => ({
      ic: kindInfo(board.state.cards[x.id])[0],
      t: refId(x.id),
      d: stateOf(board.state, x.id),
      id: x.id,
    })),
    acts: d.length ? [{ t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' }] : [],
    next: openTask(c) ? ['是否有其他方案？', '预计还需多长时间？'] : [],
    read: [c.id, ...d.map((x) => x.id)].slice(0, 6),
  };
}

/* 要我做什么：说这一张；这张不用你，就说别的哪张要 */
export function ansMe(c) {
  if (isAsk(c)) return ansPick(c);
  const it = inboxItems(board.state),
    me = it.find((i) => i.id === c.id),
    rest = it.filter((i) => i.id !== c.id);
  if (c.status === 'failed')
    return {
      lead: '需选择处理方式：重试、跳过，或说明调整方式。',
      p: [c.plain && c.plain.p && c.plain.p.length ? c.plain.p[0] : ''].filter(Boolean),
      acts: [
        { t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' },
        { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' },
      ],
      next: ['跳过此步骤有何影响？', '是否紧急？'],
      read: [c.id],
    };
  if (c.kind === 'result' && c.review === 'pending')
    return {
      lead: '请查看结果，确认无误后认可。',
      p: [c.look ? firstSay(mdPlain(c.look))[0] : ''].filter(Boolean),
      acts: [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }],
      next: ['结果是否可靠？', '后续有哪些工作？'],
      read: [c.id],
    };
  if (c.kind === 'assumption' && c.status === 'open') return { ...ansWhy(c), lead: '请确认该假设是否成立。' };
  if (c.ext && openTask(c)) return { ...ansCard(c), lead: '外部环节有结果后，请点击“已就绪”。' };
  if (c.status === 'paused')
    return {
      lead: '任务已暂停，可点击继续执行。',
      acts: [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }],
      next: ['是否紧急？', '已完成哪些步骤？'],
      read: [c.id],
    };
  return {
    lead: '该卡片无需处理。',
    p: [
      rest.length
        ? `其他卡片有 ${rest.length} 项待处理，建议先查看${board.state.cards[rest[0].id] ? refId(rest[0].id) : oneLine(rest[0].t, 20)}。`
        : '其他卡片也没有待处理事项。',
    ],
    acts: rest.length ? [{ t: '逐项处理', k: 'lens', v: 'todo', ic: 'inbox' }] : [],
    next: rest.length ? ['有哪些待处理事项？'] : ['当前进展如何？'],
    read: [c.id, ...rest.slice(0, 2).map((i) => i.id)].filter((x) => board.state.cards[x]),
  };
}

/* 这张没有选项，却问选哪个 */
export function ansNoPick(c) {
  const Q = Object.values(board.state.cards).filter(isAsk);
  return {
    lead: '该卡片没有可选项。',
    rows: Q.slice(0, 4).map((x) => ({
      ic: x.need ? 'need' : 'question',
      tone: 'bad',
      t: ref(x),
      d: x.options && x.options.some((o) => o.rec) ? `推荐：${x.options[recOf(x)].label}` : '',
      id: x.id,
    })),
    foot: Q.length ? `以上 ${Math.min(4, Q.length)} 项需要决策。` : '',
    next: Q.length ? ['第一项的详细情况'] : ['当前进展如何？'],
    read: (Q.length ? Q : [c]).slice(0, 4).map((x) => x.id),
  };
}
