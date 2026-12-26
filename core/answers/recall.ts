import { markNow } from '../away.ts';
import { briefRows, lookName, moreLook } from '../brief.ts';
import { addCall, callName, callsOf, callWhen, whenPicks } from '../calls.ts';
import { mdLink, oneLine, what } from '../cards.ts';
import { checkItems } from '../check.ts';
import { allBoards, app, board, inBoard, nameOf, shelved } from '../context.ts';
import { CRIT_IC, critsOf, critState, daysTo } from '../crits.ts';
import { graphOf, isAsk, usesOf } from '../graph.ts';
import { bIcon } from '../icons.ts';
import { kindInfo } from '../labels.ts';
import { agentOf } from '../lookup.ts';
import { bare, mdPlain } from '../md.ts';
import { byAgent, diffSince, myLast, ownCall, relOf, remindZh } from '../recap.ts';
import { STANCE } from '../stance.ts';
import { firstSay, TELL } from '../tells.ts';
import { agoZh, DAY, fmtNear, fmtThen, HOUR } from '../time.ts';
import { shortT } from '../util.ts';
import { parseWhen, tidyWhen } from '../when.ts';
import { sayNow } from './board.ts';
import { bestSent, seek } from './search.ts';
import { chars, gist, ref } from './text.ts';

/* =========================================================
   帮你想起来：从头说起、上次停在哪、它们替你定了什么、你答应过什么、你说过的话在哪。
   和 10b 一样，只用白板上真有的，说得出时间和出处
   ========================================================= */
const RC = {
  start:
    /从哪(儿|里|块)?(开始|下手|看起|做起)|先(看|去|忙|管|弄)(哪|什么)|今天.{0,3}(做|干|忙|看)(什么|啥|哪)|(看|过|巡)一(圈|遍)|没空|顾不过来|太多了/,
  story:
    /从头(说|讲|来|捋|再说)|前情|怎么走到(今天|现在|这一步)|想不起来|(?<!别)忘(光|得差不多|记)?了|(这块|这个项目|这个看板|这)是(做|干|搞)什么的/,
  mark: /(上次|刚才|之前|走之前).{0,5}(看|停|做|弄|到)(到|在)?(哪|哪儿|哪里|什么地方)|我停在哪/,
  ruled: /(它们?|agent|你们|他们).{0,4}(替|帮|代)我(定|选|做主|决定)|没(有)?(经过|问过?)我|自作主张|背着我/i,
  owe: /我(答应|说好|欠|说过要|该做的|承诺)(过|了|的)?|替我记(着|了|的)|(你)?记着(什么|哪些|啥)|提醒我(什么|哪些)/,
  old: /还算数|过时|旧的?(决定|规矩|约束)|很久以前定/,
  crit: /(标准|目标).{0,6}(没人|漏|缺|差|多远)|没人(管|做)|离目标|还差哪(条|几条)/,
  mine: /我.{0,6}(在)?(忙|干|做|弄)(了|过)?(什么|啥|嘛|哪些)|我.{0,4}(定|说|改)(了|过)(什么|哪些)/,
  look: /(哪|什么).{0,5}(没看|没管|好久没|忘了看|该看)|多久没看/,
};

export const isRecall = (k, q) => RC[k].test(q);

/* 从头说起：这块看板怎么走到今天。只讲拐弯的地方，不念流水账 */
function ansStory() {
  const C = Object.values(board.state.cards),
    g = graphOf(board.state),
    goal = C.find((c) => c.kind === 'goal'),
    T = [];
  if (!C.length) return { lead: '当前看板暂无内容。', read: [], next: [] };
  const add = (w, c, t, x, d, bad?) => T.push({ w, c, t, x, d, bad }),
    one = (s) => oneLine(firstSay(mdPlain(s || ''))[0], 40);
  for (const c of C) {
    const t = c.decidedAt || c.finished || c.at,
      n = (g.down[c.id] || []).length;
    if (c.kind === 'decision')
      add(
        c.status === 'superseded' ? 8 : ownCall(c) ? 9 : 6 + Math.min(n, 2),
        c,
        t,
        c.status === 'superseded'
          ? `曾决定${ref(c)}，后已取代`
          : ownCall(c)
            ? `${nameOf(agentOf(c) || c.by)}代为决定${ref(c)}`
            : `你决定${ref(c)}`,
        one(c.why),
        ownCall(c),
      );
    else if (c.kind === 'activity' && c.status === 'failed')
      add(9, c, c.upd, `${ref(c)}出错，目前仍受阻`, c.plain ? one(c.plain.t) : one(c.error), 1);
    else if (c.kind === 'result' && !c.stale) add(5 + (c.metrics ? 1 : 0), c, c.at, `提交${ref(c)}`, one(c.look));
    else if (isAsk(c)) add(7, c, c.at, `提出${ref(c)}，待决策`, '', 1);
    else if (c.kind === 'activity' && c.status === 'done' && n > 1) add(4, c, t, `完成${ref(c)}`, c.doneLine);
  }
  for (const n of Object.values(board.state.tells))
    if (['way', 'cost', 'odd', 'out'].includes(n.k) && n.st !== 'mute' && board.state.cards[n.card])
      add(
        7,
        board.state.cards[n.card],
        n.at,
        `${TELL[n.k][0]}：${mdPlain(firstSay(n.text)[0]).replace(/。$/, '')}`,
        '',
        0,
      );
  const pick = T.sort((a, b) => b.w - a.w || b.t - a.t)
      .slice(0, 7)
      .sort((a, b) => a.t - b.t),
    t0 = Math.min(...C.map((c) => c.at)),
    turn = pick.filter((x) => x.w >= 8).length;
  const rows = pick.map((x) => ({
    ic: kindInfo(x.c)[0],
    tone: x.bad ? 'bad' : '',
    t: x.x,
    d: [fmtNear(x.t), x.d].filter(Boolean).join(' · '),
    id: x.c.id,
  }));
  return {
    who: 'board',
    lead: goal
      ? `项目目标为${ref(goal, goal.title)}，于 ${agoZh(t0)}启动。`
      : `项目于 ${agoZh(t0)}启动，尚未设定目标。`,
    p: [
      goal && goal.body ? mdPlain(goal.body) : '',
      turn ? `期间共有 **${turn} 次关键变化**，主要节点如下：` : '项目按计划推进，主要节点如下：',
    ].filter(Boolean),
    rows,
    foot: `当前状态：${bare(sayNow())}`,
    acts: [
      { t: '引导浏览', k: 'walk', ic: 'tour' },
      ...(checkItems().length ? [{ t: '复核', k: 'check', ic: 'check2' }] : []),
    ],
    next: ['上次查看到何处？', '有哪些代为决策？', '有哪些待处理事项？'],
    read: [goal && goal.id, ...rows.map((r) => r.id)].filter(Boolean),
    walk: [
      ...(goal
        ? [
            {
              id: goal.id,
              say: `项目起点：${ref(goal, goal.title)}。${goal.body ? firstSay(mdPlain(goal.body))[0] : ''}`,
            },
          ]
        : []),
      ...pick.map((x) => ({ id: x.c.id, say: `${fmtNear(x.t)}，${x.x}。${x.d ? x.d.replace(/。?$/, '。') : ''}` })),
    ].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i),
  };
}

/* 上次停在哪 */
function ansMark() {
  const m = (app.back && app.back.b === board.id && app.back.m) || board.mark,
    x = m && markNow(m),
    k = m ? m.k : board.log.length - 1,
    did = myLast(5, 0, k);
  if (!m && !did.length)
    return { who: 'board', lead: '你在此看板暂无操作记录。', next: ['项目回顾', '有哪些待处理事项？'], read: [] };
  return {
    who: 'board',
    lead: x
      ? `上次查看为 ${m ? agoZh(m.t) : ''}，停留在${ref(x.c)}，当前状态：${x.now}。`
      : m
        ? `上次查看为 ${agoZh(m.t)}，未停留在具体卡片。`
        : '你最近的操作如下：',
    p: [m && m.note ? `备注：“${m.note}”` : '', did.length && x ? '此前的操作：' : ''].filter(Boolean),
    rows: did.map((d) => ({
      ic: d.id && board.state.cards[d.id] ? kindInfo(board.state.cards[d.id])[0] : 'here',
      t: d.t,
      d: fmtNear(d.at),
      id: board.state.cards[d.id] ? d.id : null,
    })),
    acts: x ? [{ t: '返回上次位置', k: 'mark', ic: 'here' }] : [],
    next: ['上次查看后有哪些更新？', '项目回顾'],
    read: [x && x.c.id, ...did.map((d) => d.id)].filter((id) => board.state.cards[id]).slice(0, 5),
  };
}

/* 它们替你定了什么 */
function ansRuled() {
  const a = Object.values(board.state.cards)
      .filter((c) => (ownCall(c) && !c.okd) || (c.kind === 'assumption' && c.status === 'open'))
      .sort((x, y) => (y.decidedAt || y.at) - (x.decidedAt || x.at)),
    seen = Object.values(board.state.cards).filter((c) => ownCall(c) && c.okd).length;
  if (!a.length)
    return {
      who: 'board',
      lead: '没有待确认的代为决策。',
      p: [seen ? `此前的 ${seen} 项均已确认。` : ''].filter(Boolean),
      next: ['有哪些待处理事项？', '历史决策是否仍然有效？'],
      read: [],
    };
  return {
    who: 'board',
    lead: `共 **${a.length} 项**由 agent 代为决定，待确认。`,
    rows: a.slice(0, 6).map((c) => ({
      a: agentOf(c) || c.by,
      t: ref(c),
      d: `${fmtNear(c.decidedAt || c.at)} · ${c.kind === 'assumption' ? '暂按假设执行' : '代为决策'}${c.why ? ' · ' + oneLine(firstSay(mdPlain(c.why))[0], 30) : ''}`,
      id: c.id,
      tone: usesOf(c.id) ? 'bad' : '',
    })),
    acts: [{ t: '逐项复核', k: 'check', ic: 'check2' }],
    next: ['第一项的详细情况', '历史决策是否仍然有效？'],
    read: a.slice(0, 6).map((c) => c.id),
  };
}

/* 你答应过的、让我到时候叫你的 */
function ansOwe() {
  const a = callsOf(board.state).sort((x, y) => (x.at || 9e15) - (y.at || 9e15)),
    n = Object.values(board.state.cards).filter((c) => isAsk(c) && c.need);
  if (!a.length && !n.length)
    return {
      who: 'board',
      lead: '暂无提醒事项。',
      p: ['输入“周五上午提醒我联系财务”即可创建提醒。'],
      next: ['有哪些待处理事项？'],
      read: [],
    };
  return {
    who: 'board',
    lead: a.length ? `共有 **${a.length} 项**提醒。` : '暂无提醒，但有材料待提供。',
    rows: [
      ...a.map((x) => ({
        ic: x.whole ? 'park' : x.mine ? 'owe' : 'later',
        t: callName(board.state, x),
        d: `${remindZh(callWhen(x))} · 创建于 ${fmtNear(x.made)}`,
        id: x.card,
      })),
      ...n.map((c) => ({ ic: 'need', tone: 'bad', t: ref(c), d: `${agoZh(c.at)}提出`, id: c.id })),
    ].slice(0, 7),
    next: ['有哪些待处理事项？'],
    read: [...a.map((x) => x.card), ...n.map((c) => c.id)].filter(Boolean).slice(0, 5),
  };
}

/* 旧的决定还算数吗 */
function ansOld() {
  const age = (c) => Math.max(c.okd || 0, c.decidedAt || c.at),
    a = Object.values(board.state.cards)
      .filter(
        (c) =>
          ['constraint', 'decision'].includes(c.kind) && c.status !== 'superseded' && !byAgent(c) && daysTo(c) === null,
      )
      .sort((x, y) => age(x) - age(y))
      .slice(0, 5);
  if (!a.length) return { who: 'board', lead: '暂无决策记录。', next: ['项目回顾'], read: [] };
  return {
    who: 'board',
    lead: `最早的决策为${ref(a[0])}，作出于 ${agoZh(age(a[0]))}。`,
    rows: a.map((c) => {
      const n = usesOf(c.id);
      return {
        ic: kindInfo(c)[0],
        t: ref(c),
        d: `${fmtNear(age(c))} · ${n ? `${n} 项任务据此执行` : '目前没有任务使用'}`,
        id: c.id,
      };
    }),
    foot: '目前未使用的决策可删除，以减少 agent 的读取内容。',
    acts: checkItems().some((x) => x.k === 'old') ? [{ t: '复核', k: 'check', ic: 'check2' }] : [],
    next: ['第一项的详细情况', '有哪些代为决策？'],
    read: a.map((c) => c.id),
  };
}

/* 目标还差哪几条 */
function ansCrit() {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    X = critsOf(g).map((t) => [t, critState(board.state, t)]);
  if (!X.some((x) => x[1])) return null;
  const bad = X.filter((x) => x[1] && x[1].k === 'gap'),
    ok = X.filter((x) => x[1] && x[1].k === 'ok');
  return {
    who: 'board',
    lead: bad.length
      ? `共 ${X.length} 条标准，已达成 ${ok.length} 条，**${bad.length} 条需要关注**。`
      : ok.length === X.length
        ? '各项标准均已达成。'
        : `共 ${X.length} 条标准，已达成 ${ok.length} 条，其余均在推进。`,
    rows: X.map(([t, x]) => ({
      ic: x ? CRIT_IC[x.k] : 'info',
      tone: x && x.k === 'gap' ? 'bad' : '',
      t,
      d: x ? x.t : '白板中没有对应的任务记录',
      id: x && x.ids[0],
    })),
    acts: bad.length ? [{ t: '复核', k: 'check', ic: 'check2' }] : [],
    next: ['预计何时完成？', '阻塞原因是什么？'],
    read: [g.id, ...X.flatMap((x) => (x[1] ? x[1].ids : []))].slice(0, 6),
  };
}

/* 这一段时间你做过什么。说得出哪天就按那天，不然最近一周 */
function mineSpan(q) {
  const d0 = new Date();
  d0.setHours(0, 0, 0, 0);
  const day = (n) => {
      const d = new Date(d0);
      d.setDate(d.getDate() + n);
      return d.getTime();
    },
    cur = (d0.getDay() + 6) % 7;
  let m;
  if (/今天/.test(q)) return [day(0), 9e15, '今天'];
  if (/昨天|昨晚/.test(q)) return [day(-1), day(0), '昨天'];
  if (/前天/.test(q)) return [day(-2), day(-1), '前天'];
  if ((m = q.match(/(上)?个?(?:周|星期|礼拜)([一二三四五六日天])/))) {
    const w = '一二三四五六日'.indexOf(m[2] === '天' ? '日' : m[2]);
    let n = w - cur - (m[1] ? 7 : 0);
    if (n > 0) n -= 7;
    return [day(n), day(n + 1), (m[1] ? '上' : '') + '周' + m[2]];
  }
  if (/上(个)?(周|星期)/.test(q)) return [day(-cur - 7), day(-cur), '上周'];
  if (/这(个)?(周|星期)/.test(q)) return [day(-cur), 9e15, '这周'];
  return [Date.now() - 7 * DAY, 9e15, '近一周'];
}

function ansMine(q, wall?) {
  const [a, b, name] = mineSpan(q) as [number, number, string],
    only = /定/.test(q),
    rows = (wall ? allBoards() : [board])
      .map((x) =>
        inBoard(x, () => {
          const L = myLast(60, a).filter((y) => y.at < b && (!only || /^(决定|确认|新增约束)/.test(y.t)));
          return { x, L };
        }),
      )
      .filter((r) => r.L.length)
      .sort((p, r) => r.L[0].at - p.L[0].at),
    n = rows.reduce((s, r) => s + r.L.length, 0);
  if (!n && !wall && name === '近一周') {
    const a = ansMark();
    return { ...a, lead: '近一周没有操作记录。' + a.lead };
  }
  if (!n)
    return {
      who: 'board',
      lead: `${name}没有${only ? '决策记录' : '操作记录'}。`,
      next: wall ? ['哪些项目有待处理事项？'] : ['项目回顾'],
      read: [],
    };
  if (wall)
    return {
      who: 'board',
      lead: `${name}你在 **${rows.length} 个看板**中共有 ${n} 项操作。`,
      rows: rows.slice(0, 6).map(({ x, L }) => ({
        b: x.id,
        ic: bIcon(x),
        t: `**${x.name}**：${L.length} 项`,
        d: L.slice(0, 3)
          .map((y) => y.t)
          .join('；'),
        id: L[0].id && inBoard(x, () => board.state.cards[L[0].id]) ? L[0].id : null,
      })),
      foot: '点击任意一行可返回该看板。',
      next: ['哪些看板有更新？', '哪些项目有待处理事项？'],
      read: [],
    };
  const L = rows[0].L;
  return {
    who: 'board',
    lead: `${name}你共有 **${n} 项**${only ? '决策' : '操作'}。`,
    rows: L.slice(0, 7).map((y) => ({
      ic: y.id && board.state.cards[y.id] ? kindInfo(board.state.cards[y.id])[0] : 'here',
      t: y.t,
      d: fmtNear(y.at),
      id: board.state.cards[y.id] ? y.id : null,
    })),
    next: ['上次查看到何处？', '有哪些待处理事项？'],
    read: L.map((y) => y.id)
      .filter((id) => board.state.cards[id])
      .slice(0, 5),
  };
}

/* 哪几句归这里答 */
export function recall(q, sure) {
  if (isRecall('mark', q)) return ansMark();
  if (isRecall('ruled', q)) return ansRuled();
  if (isRecall('owe', q)) return ansOwe();
  if (isRecall('story', q) && !sure) return ansStory();
  if (isRecall('old', q) && !sure) return ansOld();
  if (isRecall('crit', q)) {
    const a = ansCrit();
    if (a) return a;
  }
  if (isRecall('mine', q) && !sure && !/要我/.test(q)) return ansMine(q);
  return null;
}

/* ---------- “到时候叫我” ---------- */
export function ansCall(q, c) {
  const w = parseWhen(q),
    me = /(提醒|叫|喊|通知)(一下|一声)?我/.test(q),
    text = w ? w.rest : tidyWhen(q),
    on = !w && c && /做完|弄好|搞定/.test(q) ? 'done' : !w && c && /变化|消息|进展|动静/.test(q) ? 'change' : null,
    it = on || /^(它|这个|这张|这件|这事|看(看|一下)?)?$/.test(text) ? '' : text;
  if (me && (w || on)) {
    addCall({ id: c ? c.id : null, text: it, at: w ? w.at : 0, on, mine: !!it });
    return {
      lead: `已设置提醒：**${on === 'done' ? '任务完成后' : on === 'change' ? '内容更新时' : fmtThen(w.at)}**${it ? `：${it}` : c ? `查看${ref(c)}` : ''}。`,
      p: ['到期时将显示在待处理中。'],
      ran: true,
      read: c ? [c.id] : [],
      next: ['我设置了哪些提醒？'],
    };
  }
  if (me)
    return {
      lead: '请选择提醒时间。',
      acts: whenPicks()
        .slice(0, 4)
        .map(([t, at]) => ({ t, k: 'call', id: c ? c.id : null, v: JSON.stringify({ at, text: it }), ic: 'later' })),
      read: c ? [c.id] : [],
      next: [],
    };
  if (w && /^(那|好|行|嗯)?[，, ]?(我|回头|改天)/.test(q.replace(/^(先|等)/, '')))
    return {
      lead: `是否设置提醒？时间：${fmtThen(w.at)}。`,
      p: [`“${shortT(w.rest || q, 40)}”`],
      acts: [
        {
          t: '设置提醒',
          k: 'call',
          id: c ? c.id : null,
          v: JSON.stringify({ at: w.at, text: w.rest || q }),
          ic: 'owe',
        },
      ],
      read: c ? [c.id] : [],
      next: [],
    };
  return null;
}

/* 交给真模型的那一段：他和这块看板的关系。它最该帮上的就是“想起来” */
export function meDump() {
  const R = app.back && app.back.b === board.id ? app.back : null,
    m = R ? R.m : board.mark,
    x = m && markNow(m),
    k = R ? R.k : m ? Math.min(m.k, board.log.length - 1) : -1,
    L = [],
    own = Object.values(board.state.cards).filter((c) => ownCall(c) && !c.okd),
    cs = callsOf(board.state),
    did = myLast(6);
  if (m) L.push(`上次查看：${agoZh(m.t)}${x ? `，停留在 ${mdLink(x.c)}，该卡片当前状态：${x.now}` : ''}`);
  if (m && m.note) L.push(`备注：${m.note}`);
  if (m && m.half) L.push(`未发送的内容：${m.half}`);
  if (k >= 0) {
    const D = diffSince(k)
      .rows.filter((r) => r.w >= 20)
      .slice(0, 10);
    if (D.length)
      L.push(
        '此后的更新（箭头前为上次查看时的状态，箭头后为当前状态）：',
        ...D.map((r) => `- ${mdLink(board.state.cards[r.id])}：${r.a ? r.a + ' → ' : ''}${r.z}`),
      );
  }
  if (did.length) L.push('近期操作：' + did.map((d) => `${fmtNear(d.at)} ${d.t}`).join('；'));
  if (own.length) L.push('agent 代为决定、尚未确认的事项：' + own.map((c) => mdLink(c)).join('、'));
  if (cs.length) L.push('提醒事项：' + cs.map((c) => `${callWhen(c)} ${callName(board.state, c)}`).join('；'));
  return L.join('\n');
}

/* ---------- 全部看板一起想 ---------- */
/* 记得有这么回事，忘了在哪块：每块都翻一遍 */
function wallSeek(q) {
  const out = [];
  for (const b of [...allBoards(), ...shelved()])
    inBoard(b, () => {
      const sub = gist(q);
      if (!sub.g.size) return;
      for (const h of seek(sub, null, false).slice(0, 3)) {
        const c = h.k === 'card' ? board.state.cards[h.id] : null,
          n = h.k === 'tell' ? board.state.tells[h.id] : null,
          t = h.k === 'talk' ? board.state.threads[h.id] : null;
        if (h.cover < 0.34) continue;
        const s = bestSent(h.text, sub),
          at = c ? c.decidedAt || c.finished || c.at : n ? n.at : t.msgs[h.i].at;
        out.push({
          b,
          id: c ? c.id : n ? n.card : t.card,
          name: c ? what(c) : n ? TELL[n.k][0] : '历史提问',
          kind: c ? kindInfo(c)[1] : '',
          s,
          at,
          sc: h.cover * 2 + h.score + chars(sub, h.text),
          ic: c ? kindInfo(c)[0] : n ? n.k : 'comment',
        });
      }
    });
  return out.sort((x, y) => y.sc - x.sc);
}

function ansStart() {
  const { top, some, none } = briefRows(),
    nm = (a) => a.map(lookName).join('、'),
    foot = [some.length ? `可稍后查看：${nm(some)}` : '', none.length ? `暂无更新：${nm(none)}` : '']
      .filter(Boolean)
      .join('。');
  if (!top.length)
    return {
      who: 'board',
      lead: '暂无需要处理的事项。',
      p: foot ? [foot + '。'] : [],
      next: ['我近期处理了哪些内容？'],
      read: [],
    };
  return {
    who: 'board',
    lead: `建议先查看**「${top[0].b.name}」**：${top[0].t}。`,
    rows: top.map((x) => ({
      b: x.b.id,
      ic: bIcon(x.b),
      tone: x.bad ? 'bad' : '',
      t: `**${x.b.name}**：${x.t}`,
      d: moreLook(x),
      id: x.id,
    })),
    foot: foot && foot + '。',
    acts: top.length > 1 ? [{ t: '依次查看', k: 'round', ic: 'tour' }] : [],
    next: ['我近期处理了哪些内容？', '哪些看板有更新？'],
    read: [],
  };
}

export function wallRecall(q) {
  if (isRecall('start', q)) return ansStart();
  if (isRecall('look', q)) {
    const a = allBoards()
        .map((b) => ({ b, r: relOf(b) }))
        .filter((x) => x.r.gone > HOUR || x.r.down)
        .sort((x, y) => +!!y.r.n - +!!x.r.n || y.r.gone - x.r.gone),
      n = a.filter((x) => x.r.n && !x.r.down).length;
    return a.length
      ? {
          who: 'board',
          lead: n ? `**${n} 个看板**自上次查看以来有更新。` : '各看板均没有新的更新。',
          rows: a.slice(0, 6).map(({ b, r }) => ({
            b: b.id,
            ic: bIcon(b),
            t: `**${b.name}**：${r.down ? `已搁置，${remindZh(fmtThen(r.down.at, true))}` : r.n ? `${r.n} 处更新` : '暂无更新'}`,
            d: `上次查看 ${agoZh(r.t)} · ${STANCE[r.st][0]}`,
          })),
          next: ['我近期处理了哪些内容？', '哪些项目有待处理事项？'],
          read: [],
        }
      : { who: 'board', lead: '各看板均为最新状态。', next: ['我近期处理了哪些内容？'], read: [] };
  }
  const each1 = (f, lead, none, d) => {
    const rows = allBoards()
      .map((b) =>
        inBoard(b, () => {
          const a = f();
          return a.length
            ? {
                b: b.id,
                ic: bIcon(b),
                t: `**${b.name}**：${a.length} 项`,
                d: a.slice(0, 3).map(d).join('、'),
                id: a[0].id || a[0].card || null,
                n0: a.length,
              }
            : null;
        }),
      )
      .filter(Boolean)
      .sort((x, y) => y.n0 - x.n0);
    return rows.length
      ? {
          who: 'board',
          lead: lead(
            rows.reduce((n, r) => n + r.n0, 0),
            rows.length,
          ),
          rows,
          next: ['我近期处理了哪些内容？', '哪些项目有待处理事项？'],
          read: [],
        }
      : { who: 'board', lead: none, next: ['哪些项目有待处理事项？'], read: [] };
  };
  if (isRecall('ruled', q))
    return {
      ...each1(
        () =>
          Object.values(board.state.cards).filter(
            (c) => (ownCall(c) && !c.okd) || (c.kind === 'assumption' && c.status === 'open'),
          ),
        (n, k) => `${k} 个看板中共有 **${n} 项**代为决策待确认。`,
        '没有待确认的代为决策。',
        what,
      ),
      acts: [{ t: '统一复核', k: 'check', ic: 'check2' }],
    };
  if (isRecall('owe', q))
    return each1(
      () => callsOf(board.state),
      (n) => `共有 **${n} 项**提醒。`,
      '暂无提醒。输入“周五提醒我联系财务”即可创建。',
      (x) => `${callName(board.state, x)}（${callWhen(x)}）`,
    );
  if (isRecall('mine', q) || isRecall('mark', q)) return ansMine(q, true);
  if (/^(好|行|嗯)?[，, ]?.*(提醒|叫)我/.test(q) || (parseWhen(q) && /^我/.test(q))) {
    const b = allBoards().find((x) => q.includes(x.name)) || board;
    return inBoard(b, () => ansCall(q, null));
  }
  const H = wallSeek(q),
    h = H[0];
  if (!h || h.sc < 1.6) return null;
  const near = H.filter((x) => x.sc > h.sc * 0.72).slice(0, 5);
  return {
    who: 'board',
    lead:
      near.length > 1 && near.some((x) => x.b !== h.b)
        ? `共 ${new Set(near.map((x) => x.b)).size} 个看板提及相关内容，最相关的是**「${h.b.name}」**中的「${h.name}」。`
        : `位于**「${h.b.name}」**：${h.name}。`,
    p: [h.s && h.s !== h.name ? `“${shortT(h.s, 70)}”` : ''].filter(Boolean),
    rows: near.map((x) => ({
      b: x.b.id,
      ic: x.ic,
      t: `**${x.b.name}** · ${x.name}`,
      d: [fmtNear(x.at), x.s && x.s !== x.name ? `“${shortT(x.s, 40)}”` : ''].filter(Boolean).join(' · '),
      id: x.id,
    })),
    foot: '点击任意一行可前往查看。',
    next: ['我近期处理了哪些内容？'],
    read: [],
  };
}
