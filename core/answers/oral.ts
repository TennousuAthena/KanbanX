import { oneLine, readersOf } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { critsOf, critState, daysTo } from '../crits.ts';
import { graphOf, isAsk, openTask, stateOf, trace, troubleOf } from '../graph.ts';
import { kindInfo } from '../labels.ts';
import { agentOf, tellsOf } from '../lookup.ts';
import { mdPlain } from '../md.ts';
import { ownCall } from '../recap.ts';
import { firstSay } from '../tells.ts';
import { fmtDur, fmtWhen } from '../time.ts';
import { fileName, glue, shortT } from '../util.ts';
import { ansCard, ansPick, ansWaiting, ansWhen } from './card.ts';
import { alike, at1, bareDoubt, ref, refId, stop } from './text.ts';

/* =========================================================
   口语里的问法。
   “这是在问我什么”“做到了吗”“所以呢”“在哪看”：话里没有主语，说的就是眼前这张卡。
   能换成聊天听得懂的问法就换，换不了的在这里答。答的还是白板上有的，没有就直说没有
   ========================================================= */
const whenBy = (c) => {
  const w = at1(c.decidedAt || c.at, fmtWhen);
  return c.owner === 'user' || c.by === 'user'
    ? `由你于${w}决定`
    : `由${nameOf(c.owner || c.by)}于${w}${c.kind === 'constraint' ? '添加' : '决定'}`;
};

const doubtLine = (c) => (c.doubt ? `agent 标注的存疑之处：${stop(bareDoubt(c.doubt))}` : '');

const openFiles = (c) =>
  (c.files || []).slice(0, 3).map((f, i) => ({ t: '打开' + fileName(f, 16), k: 'file', id: c.id, v: i, ic: 'file' }));

/* 选错了会怎样：能不能反悔，照它往下做的有哪些 */
function ansSlip(c) {
  if (c.need || !c.options) return ansPick(c);
  const dn = (graphOf(board.state).held[c.id] || []).filter((id) => board.state.cards[id]),
    hard = /收不回|删除|删掉|清空|覆盖|付款|下单|群发|发布|停机|不可逆/.test(
      [c.title, c.context, ...c.options.map((o) => o.label + ' ' + (o.detail || ''))].join(' '),
    );
  return {
    ...ansPick(c),
    lead: hard ? '该操作难以撤销，请先了解影响再选择。' : '决定后仍可更改。',
    p: [
      dn.length
        ? `据此执行的有${dn.slice(0, 2).map(refId).join('、')}${dn.length > 2 ? `等 ${dn.length} 项` : ''}，更改时会确认是否重做。`
        : '没有其他任务依赖此项，更改影响较小。',
    ],
    foot: '',
    next: ['推荐哪个选项？', '延后决定有何影响？'],
  };
}

/* 所以呢、是好是坏：先下判断，再说依据 */
function ansSoWhat(c, q) {
  const M = c.metrics || [],
    bad = M.filter((m) => m.bad),
    ok = (c.meets || []).length,
    say = c.stale
      ? '暂不适用，前提已变化。'
      : bad.length && bad.length === M.length
        ? '结果不理想。'
        : bad.length
          ? '部分指标理想，部分不理想。'
          : ok
            ? '结果良好，已达成标准。'
            : '白板中没有记录不足之处。',
    [h, r] = c.look ? firstSay(mdPlain(c.look)) : [c.title, ''],
    judge = /好|坏/.test(q);
  return {
    lead: judge ? say : stop(h),
    p: [
      judge ? stop(h) : '',
      r,
      ok
        ? `已达成的标准：${c.meets
            .slice(0, 3)
            .map((t) => `「${t}」`)
            .join('')}。`
        : '',
      bad.length
        ? `不理想的指标：${bad
            .slice(0, 3)
            .map((m) => `${m.k} ${m.v}`)
            .join('、')}。`
        : '',
      !judge && c.stale ? '**前提已变化，暂不建议使用。**' : '',
    ].filter(Boolean),
    foot: doubtLine(c),
    next: ['结果是否可靠？', '后续有哪些工作？'],
    read: [c.id],
  };
}

function ansUsable(c) {
  return {
    lead: c.stale
      ? '暂不建议使用，前提已变化。'
      : c.review === 'ok'
        ? '可以，此结果已认可。'
        : '已完成，待确认后使用。',
    p: [c.look ? stop(firstSay(mdPlain(c.look))[0]) : '', doubtLine(c)].filter(Boolean),
    acts: [
      ...openFiles(c).slice(0, 1),
      ...(c.review === 'pending' && !c.stale ? [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }] : []),
    ],
    next: ['结果是否可靠？', '后续有哪些工作？'],
    read: [c.id],
  };
}

function ansWhere(c) {
  const F = c.files || [];
  return {
    lead: F.length
      ? F.length > 1
        ? `共 ${F.length} 个文件，可在下方打开。`
        : `位于「${fileName(F[0], 24)}」，可在下方打开。`
      : c.out
        ? '原文位于此卡片，可直接复制。'
        : '没有单独的文件，全部内容均在此卡片中。',
    p: [
      F.length && c.out ? '可直接使用的内容，可在卡片中复制。' : '',
      !F.length && !c.out && c.look ? stop(firstSay(mdPlain(c.look))[0]) : '',
    ].filter(Boolean),
    acts: openFiles(c),
    next: ['结果是否可靠？', '结果说明了什么？'],
    read: [c.id],
  };
}

function ansVersus(c) {
  const M = (c.metrics || []).filter((m) => m.d || /原来|原为|此前/.test(m.note || ''));
  if (!M.length)
    return {
      lead: '白板中没有记录此前的数值，无法比较。',
      p: [c.look ? stop(firstSay(mdPlain(c.look))[0]) : ''].filter(Boolean),
      next: ['结果说明了什么？', '结果是否可靠？'],
      read: [c.id],
    };
  return {
    lead: `与此前相比，${M.slice(0, 2)
      .map((m) =>
        m.d
          ? `${glue(m.k, /^[-−]/.test(m.d) ? '减少' : '增加')} **${String(m.d).replace(/^[-+−]/, '')}**`
          : `${glue(m.k, '当前为')} **${m.v}**`,
      )
      .join('，')}。`,
    rows: M.slice(0, 5).map((m) => ({
      ic: 'result',
      tone: m.bad ? 'bad' : '',
      t: `${m.k} **${m.v}**${m.d ? `（${m.d}）` : ''}`,
      d: m.note || '',
    })),
    foot: doubtLine(c),
    next: ['结果是否可靠？', '结果说明了什么？'],
    read: [c.id],
  };
}

/* 有没有问题：出错的、不好的数、它说过的、它自己不放心的 */
function ansFlaw(c) {
  const a = ansCard(c),
    T = tellsOf(board.state, c.id),
    bad = (c.metrics || []).filter((m) => m.bad);
  if (c.status === 'failed' || troubleOf(board.state, c)) return { ...a, lead: '有。' + a.lead };
  const L = [
    c.stale ? '前提已变化，暂不建议使用。' : '',
    bad.length
      ? `部分指标不理想：${bad
          .slice(0, 3)
          .map((m) => `${m.k} ${m.v}`)
          .join('、')}。`
      : '',
    ...T.slice(0, 2).map((n) => stop(firstSay(mdPlain(n.text))[0])),
    doubtLine(c),
  ].filter(Boolean);
  return L.length
    ? {
        lead: L[0],
        p: L.slice(1),
        acts: a.acts || [],
        next: c.kind === 'result' ? ['结果是否可靠？', '后续有哪些工作？'] : ['是否紧急？', '预计还需多长时间？'],
        read: [c.id],
      }
    : {
        ...a,
        lead: c.kind === 'result' ? '白板中没有记录问题。' : '未发现问题。',
        p: [a.lead, ...(a.p || []).slice(0, 1)],
      };
}

/* 约束守住了没有：有人回过就用它的原话，没回过只能说读到了 */
function ansKept(c) {
  const R = Object.values(board.state.threads)
      .filter((t) => t.card === c.id && !t.gone)
      .flatMap((t) => t.msgs.filter((m) => board.agentIds.includes(m.by)))
      .sort((a, b) => b.at - a.at),
    seen = c.ack ? c.ack.by.filter((a) => board.agentIds.includes(a)) : [],
    who = readersOf(c, board.state).filter((a) => board.agentIds.includes(a));
  if (R.length)
    return {
      who: R[0].by,
      lead: stop(firstSay(mdPlain(R[0].text))[0]),
      p: [firstSay(mdPlain(R[0].text))[1], `由${nameOf(R[0].by)}于${at1(R[0].at, fmtWhen)}回复。`].filter(Boolean),
      next: ['更改会影响哪些内容？', '设定此约束的原因是什么？'],
      read: [c.id],
    };
  const pf = Object.values(board.state.cards)
    .filter((r) => r.kind === 'result' && !r.stale)
    .map((r) => [r, (r.meets || []).find((t) => alike(t, c.title) > 0.3)])
    .find((x) => x[1]);
  if (pf)
    return {
      lead: `${nameOf(agentOf(pf[0]))}在提交${ref(pf[0])}时说明已达成：「${pf[1]}」。`,
      p: [pf[0].checked ? `已核对：${stop(mdPlain(pf[0].checked))}` : '未说明核对方式。'],
      next: ['结果是否可靠？', '设定此约束的原因是什么？'],
      read: [c.id, pf[0].id],
    };
  return {
    who: 'board',
    lead: '没有 agent 反馈无法遵守，也没有核对记录。',
    p: [
      seen.length
        ? `已读取此项的 agent：${seen.map(nameOf).join('、')}。`
        : who.length
          ? `适用于${who.slice(0, 3).map(nameOf).join('、')}。`
          : '',
    ].filter(Boolean),
    acts: who.length
      ? [{ t: '安排核对', k: 'task', v: `核对：${shortT(c.title, 20)}`, a: who[0], id: c.id, ic: 'plus' }]
      : [],
    next: ['设定此约束的原因是什么？', '更改会影响哪些内容？'],
    read: [c.id],
  };
}

function ansLoosen(c) {
  const d = trace(c.id, 1, 2, 6);
  return {
    lead:
      c.owner === 'user' || c.by === 'user'
        ? '可以，该约束由你设定。'
        : `可以，该约束由${nameOf(c.owner || c.by)}添加，可由你调整。`,
    p: ['双击卡片可编辑或删除，相关任务将收到更新。', d.length ? `目前据此执行的卡片有 ${d.length} 张。` : ''].filter(
      Boolean,
    ),
    rows: d.slice(0, 4).map((x) => ({
      ic: kindInfo(board.state.cards[x.id])[0],
      t: refId(x.id),
      d: stateOf(board.state, x.id),
      id: x.id,
    })),
    next: ['设定此约束的原因是什么？', '是否已遵守？'],
    read: [c.id, ...d.map((x) => x.id)].slice(0, 6),
  };
}

function ansValid(c) {
  if (c.status === 'superseded')
    return {
      lead: `已失效${board.state.cards[c.supersededBy] ? `，已由${refId(c.supersededBy)}取代` : ''}。`,
      p: [c.why ? stop(firstSay(mdPlain(c.why))[0]) : ''].filter(Boolean),
      next: ['作出此决定的理由是什么？'],
      read: [c.id, c.supersededBy].filter((id) => board.state.cards[id]),
    };
  const d = trace(c.id, 1, 2, 6),
    n = daysTo(c);
  return {
    lead: `有效。${whenBy(c)}，此后未作更改。`,
    p: [
      n !== null ? (n >= 0 ? `距离所定日期剩余 **${n} 天**。` : '所定日期已过。') : '',
      d.length ? `据此执行的卡片有 ${d.length} 张。` : '目前没有卡片据此执行。',
    ].filter(Boolean),
    next: ['更改会影响哪些内容？', '作出此决定的理由是什么？'],
    read: [c.id, ...d.map((x) => x.id)].slice(0, 6),
  };
}

function ansMineOr(c) {
  const mine = c.owner === 'user' || c.by === 'user',
    heard1 = mine && board.agentIds.includes(c.by) && !c.ask;
  return {
    lead: mine
      ? `是，${whenBy(c)}。`
      : c.kind === 'constraint'
        ? `${whenBy(c)}，依据你提出的要求。`
        : `否，${whenBy(c)}，尚未确认。`,
    p: [
      heard1
        ? '由 agent 根据对话内容记录。如不属实，请点击“不属实”。'
        : mine && c.ask
          ? `当时的问题：${stop(c.ask).replace(/[？?]。$/, '？')}`
          : '',
      c.why ? `理由：${stop(firstSay(mdPlain(c.why))[0])}` : '',
    ].filter(Boolean),
    next: mine ? ['是否仍然有效？', '更改会影响哪些内容？'] : ['作出此决定的理由是什么？', '能否更改？'],
    read: [c.id],
  };
}

/* 为什么这么慢：做了多久、停在哪一步、有没有拖住它的 */
function ansSlow(c) {
  const st = c.steps || [],
    T = tellsOf(board.state, c.id).find((n) => ['late', 'cost', 'way', 'odd'].includes(n.k));
  if (c.status === 'done')
    return {
      lead: c.started && c.finished ? `共用时 **${fmtDur(c.finished - c.started)}**。` : '已完成，未记录用时。',
      p: [
        st.length
          ? `分 ${st.length} 步：${st
              .slice(0, 5)
              .map((s) => s.t)
              .join('、')}${st.length > 5 ? '…' : ''}。`
          : '',
        T ? stop(firstSay(mdPlain(T.text))[0]) : '白板中没有记录用时原因。',
      ].filter(Boolean),
      next: ['执行了哪些步骤？', '结果用于何处？'],
      read: [c.id],
    };
  if (!openTask(c) || c.kind === 'plan' || troubleOf(board.state, c) || c.status !== 'running') return ansWaiting(c);
  const a = ansWhen(c);
  return {
    lead: `已用时 **${fmtDur(Date.now() - (c.started || c.at))}**，当前步骤「${c.stepNote || '开始'}」。`,
    p: [T ? stop(firstSay(mdPlain(T.text))[0]) : '任务未受阻，正常执行中。', a.lead].filter(Boolean),
    next: ['能否加快进度？', '剩余哪些步骤？'],
    read: [c.id],
  };
}

/* 有没有跑偏：标准有没有人管、它们自己定了什么 */
function ansDrift() {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal');
  if (!g)
    return {
      lead: '尚未设定目标，无法判断是否偏离。',
      p: ['设定目标后方可对照检查。'],
      next: ['当前进展如何？'],
      read: [],
    };
  const X = critsOf(g).map((t) => [t, critState(board.state, t)]),
    gap = X.filter((x) => x[1] && x[1].k === 'gap'),
    own = Object.values(board.state.cards)
      .filter((c) => ownCall(c) && !c.okd)
      .sort((a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at));
  return {
    lead: gap.length
      ? `目标中有 ${gap.length} 条标准尚未安排。`
      : own.length
        ? `整体方向未偏离，有 **${own.length} 项**代为决策待确认。`
        : '未发现偏离目标的情况。',
    p: gap.length || own.length ? [] : [`目标为${ref(g, g.title)}，各项标准均已达成或正在推进。`],
    rows: [
      ...gap.slice(0, 4).map((x) => ({ ic: 'aim', tone: 'bad', t: x[0], d: x[1].t || '未安排', id: g.id })),
      ...own
        .slice(0, 5 - Math.min(4, gap.length))
        .map((c) => ({ ic: 'decision', t: ref(c), d: oneLine(c.why || '', 34), id: c.id })),
    ],
    next: ['有哪些代为决策？', '目标还有哪些标准未达成？'],
    read: [g.id, ...own.map((c) => c.id)].slice(0, 6),
  };
}

/* 按钮上的问法是书面语，听的时候换回最常说的那句，后面只认一套。没在这里的原样往下走 */
export const FORMAL = {
  当前进展如何: '现在什么情况',
  整体进展如何: '整体什么情况',
  后续有哪些工作: '接下来做什么',
  近期有哪些更新: '最近有什么变化',
  有哪些待处理事项: '哪些等我',
  阻塞原因是什么: '为什么停着',
  有哪些需要关注的问题: '有什么要留意的',
  预计何时完成: '什么时候能做完',
  应优先处理哪一项: '先处理哪个',
  不处理有何影响: '不处理会怎样',
  第一项的具体情况如何: '第一件是怎么回事',
  第一项是否紧急: '第一条要紧吗',
  第一项的详细情况: '第一件细说',
  引导浏览: '带我看一遍',
  上次查看后有哪些更新: '我不在的时候发生了什么',
  项目回顾: '从头说起',
  上次查看到何处: '我上次看到哪了',
  有哪些代为决策: '它们替我定了什么',
  目标还有哪些标准未达成: '目标还差哪几条',
  距离目标还有哪些差距: '现在离目标多远',
  我近期处理了哪些内容: '我最近在忙什么',
  历史决策是否仍然有效: '旧的决定还算数吗',
  我设置了哪些提醒: '我答应过什么',
  今日应优先查看哪个看板: '今天先看哪块',
  哪些看板有更新: '哪块好久没看了',
  哪些项目有待处理事项: '哪些项目在等我',
  哪些任务受阻: '哪里停着',
  当前进度如何: '做到哪了',
  预计还需多长时间: '还要多久',
  执行此任务的原因是什么: '为什么要做这个',
  完成后的下一项是什么: '做完轮到什么',
  能否加快进度: '能快一点吗',
  预计何时开始: '什么时候能开始',
  能否提前执行: '能提前吗',
  正在等待什么: '在等什么',
  跳过此步骤有何影响: '跳过会怎样',
  已完成哪些步骤: '前面做了什么',
  执行了哪些步骤: '做了什么',
  结果用于何处: '后来用在哪了',
  剩余哪些步骤: '后面还有几步',
  是否有其他方案: '有没有别的办法',
  延误有何影响: '晚了会怎样',
  延后决定有何影响: '晚点定会怎样',
  延后提供有何影响: '晚点给会怎样',
  无法提供时如何处理: '给不了怎么办',
  需要这些材料的原因是什么: '为什么要这些',
  推荐哪个选项: '你推荐哪个',
  各选项有何区别: '几个差在哪',
  决定后能否更改: '选了还能改吗',
  能否更改: '还能改吗',
  更改会影响哪些内容: '改了会牵动什么',
  更改决定有何影响: '改主意要紧吗',
  作出此决定的理由是什么: '为什么这么定',
  采用此做法的理由是什么: '为什么这么做',
  当时是否有其他方案: '当时还有别的选择吗',
  此事项的背景是什么: '这件事怎么来的',
  设定此约束的原因是什么: '为什么有这条',
  作出此假设的依据是什么: '为什么这么假设',
  假设不成立时需调整哪些内容: '不对的话要改哪些',
  不执行有何影响: '不做会怎样',
  此数值如何得出: '这个数怎么来的',
  结果是否可靠: '可信吗',
  结果说明了什么: '说明什么',
  是否紧急: '要紧吗',
  需要我处理什么: '要我做什么',
  与当前任务有何关联: '和我有什么关系',
  '哪些 agent 已读取': '谁读过了',
  是否已遵守: '做到了吗',
  是否仍然有效: '还算数吗',
  优先处理: '先做这个',
  全部继续: '都继续吧',
  继续执行: '接着做吧',
  理由是什么: '为什么这么定',
  依据是什么: '为什么这么假设',
};

export const plainQ = (q) => {
  const k = String(q)
    .trim()
    .replace(/[？?。]$/, '');
  return Object.prototype.hasOwnProperty.call(FORMAL, k) ? FORMAL[k] + '？' : q;
};

const LOOSE = '(?:这|它|这个|这张|这件|这条|这里|那|那这个)?';

const ENDS = '(?:呢|啊|呀|吧|了|吗|嘛|么|没有|没)*$';

const oralRe = (s) => new RegExp(`^${LOOSE}(?:${s})${ENDS}`);

/* [哪几种卡, 怎么问的, 换成哪句，或者直接答]。没选中卡的写 * */
const ORAL: [kinds: string, ask: RegExp, to: string | ((c, t: string) => any)][] = [
  [
    'question',
    oralRe(
      '(?:到底|究竟)?(?:是|在|是在)?问(?:我|的)?(?:是)?(?:什么|啥)(?:意思)?|(?:到底|究竟)?(?:是)?(?:什么|啥)意思|(?:什么|啥)|(?:能不能|可以|能)?(?:说|讲)?(?:得)?简单(?:一)?点(?:说|讲)?|没明白|听不懂',
    ),
    '通俗说明',
  ],
  ['question', /选错|选得不对|选坏|选歪/, ansSlip],
  [
    'result',
    oralRe(
      '所以|说明(?:了)?(?:什么|啥)(?:问题)?|(?:意味着|代表)(?:什么|啥)|结论(?:是)?(?:什么|啥)?|(?:是)?好(?:事)?(?:还)?是坏(?:事)?|(?:算|是)?(?:不)?好(?:不好|事)?',
    ),
    ansSoWhat,
  ],
  ['result', oralRe('(?:是不是)?(?:现在)?(?:能不能|可不可以|能|可以)(?:直接|拿去)?(?:用|上线|发|发出去)'), ansUsable],
  [
    'result',
    /(?:在|去|从)?哪(?:儿|里)?(?:能|可以)?(?:看|打开|找|下载)|怎么(?:看|打开)$|(?:文件|报告|稿子|原文|东西)(?:在|放)(?:在)?哪|放(?:在)?哪/,
    ansWhere,
  ],
  [
    'result',
    /(?:跟|和|比|同)(?:起)?(?:之前|以前|原来|上次|上回|昨天|前面).{0,5}(?:比|差|变|好|高|低|多|少|$)|(?:涨|降|变|提升|多|少)了?多少/,
    ansVersus,
  ],
  [
    'result activity',
    oralRe(
      '(?:有没有|有)(?:什么|啥)?(?:问题|毛病|不对(?:的地方|劲)?|坑)|(?:哪里|哪儿)(?:不对|有问题)|(?:出)?(?:什么|啥)问题|正常',
    ),
    ansFlaw,
  ],
  [
    'constraint',
    oralRe('(?:都)?(?:做到|守住|照做|遵守|符合)|(?:有没有|有)(?:人)?违反|(?:有没有|有)(?:人)?照(?:着)?做'),
    ansKept,
  ],
  [
    'constraint',
    oralRe('(?:能不能|可不可以|可以|能)?(?:放宽|放松|松一点|松点|去掉|取消|不要|改)(?:一下|这条)?'),
    ansLoosen,
  ],
  ['decision constraint', /(?:还|现在)?(?:算数|作数|有效|管用)(?:不|吗|么|没)?|过时|过期/, ansValid],
  ['decision constraint assumption', oralRe('(?:是不是|是|算)?我(?:自己)?(?:定|说|要求|提|选)(?:的|过)'), ansMineOr],
  ['plan', oralRe('(?:能不能|可不可以|可以|能)?(?:先|提前)做(?:这个|它|这件)?|插队'), '能快点吗？'],
  [
    'plan activity',
    /为(?:什么|啥)(?:还|一直)?(?:没有|没|不)(?:做|开始|动|弄|开工)|怎么还(?:没|不)(?:做|开始|动|弄)/,
    '正在等待什么？',
  ],
  ['activity', /为(?:什么|啥)(?:这么|那么)(?:慢|久)|怎么(?:这么|那么)(?:慢|久)|拖(?:了)?(?:这么|那么)久|太慢/, ansSlow],
  [
    '*',
    /^(?:今天|昨天|这两天|最近|刚才)(?:都|他们|它们|大家)?(?:做|干|弄|忙|搞)了?(?:些)?(?:什么|啥|哪些)/,
    '近期有哪些更新？',
  ],
  [
    '*',
    /^(?:重点|关键|主要)(?:是|该|要)?(?:看|盯|管|关注)?(?:什么|啥|哪)|^(?:我)?(?:最)?该(?:看|盯)(?:什么|啥|哪)/,
    '应优先处理哪一项？',
  ],
  ['*', /跑偏|走偏|偏了|偏没偏|方向(?:对|错)/, ansDrift],
  [
    '*',
    /^(?:出|有)(?:了)?(?:什么|啥|没有)?(?:问题|毛病|岔子)(?:了)?(?:吗|没有|没)?$|^出(?:了)?(?:什么|啥)事/,
    '有哪些需要关注的问题？',
  ],
];

export function oral(q, c) {
  const t = String(q)
      .replace(/[？?。！!~～…\s]+$/g, '')
      .replace(/^(?:那|请问|话说|嗯|哎|诶)[，,\s]+/, ''),
    k = c ? (c.kind === 'activity' && isAsk(c) ? 'question' : c.kind) : '*';
  for (const [on, re, to] of ORAL)
    if (on.split(' ').includes(k) && re.test(t))
      return typeof to === 'string' ? to : { who: (c && agentOf(c)) || 'board', ...to(c, t) };
  return null;
}
