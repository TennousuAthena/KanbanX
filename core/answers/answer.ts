import { agentState } from '../agents.ts';
import { oneLine } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { graphOf, isAsk, openTask, SRC, stateOf, trace, troubleOf } from '../graph.ts';
import { kindInfo } from '../labels.ts';
import { agentOf, tellsOf } from '../lookup.ts';
import { isTask } from '../state.ts';
import { firstSay } from '../tells.ts';
import { shortT } from '../util.ts';
import { ansDo } from './act.ts';
import {
  ansCost,
  ansDiff,
  ansLeft,
  ansNext,
  ansNow,
  ansOpt,
  ansRisk,
  ansSkip,
  ansStuck,
  ansTodo,
  ansWhenAll,
  ansWho,
  askIdeas,
  optAt,
} from './board.ts';
import {
  ansCard,
  ansDelay,
  ansElse,
  ansFrom,
  ansImpact,
  ansLate,
  ansMatter,
  ansMe,
  ansNoPick,
  ansPick,
  ansPlain,
  ansRemain,
  ansSteps,
  ansTerm,
  ansTrust,
  ansWaiting,
  ansWhen,
  ansWhy,
  chainWalk,
  trustLine,
} from './card.ts';
import { called, mentions, routeTo } from './match.ts';
import { FORMAL, oral, plainQ } from './oral.ts';
import { ansCall, recall } from './recall.ts';
import { ansNumber, ansQuote, ansTalk, ansTell, ansTopic, bestSent, hitRow, known, seek } from './search.ts';
import { alike, cardText, chars, gist, lap, ref, refId, refs, RN, RT, RX, srcRef, WHOLE_Q } from './text.ts';

/* ctx 正看着的卡，to 指名问谁，past 上一个回答说到的卡 */
export function think(q0, ctx, to, past?) {
  {
    const o = board.state.cards[(ctx || [])[0]],
      x = o && (board.qa[o.id] || []).find((y) => y[0] === q0.trim());
    if (x) return ansQA(o, x, to);
  }
  const q = plainQ(q0),
    or = to ? null : oral(q, board.state.cards[(ctx || [])[0]]),
    a = or && typeof or !== 'string' ? or : think0(plainQ(or || q), ctx, to, past),
    k = q0.trim().replace(/[？?。]$/, '');
  a.next = [...new Set<string>(a.next || [])].filter((x) => x.replace(/[？?。]$/, '') !== k);
  const t = (x) => (typeof x === 'string' ? x.replace(/。{2,}/g, '。').replace(/[，：、]。/g, '。') : x);
  a.lead = t(a.lead);
  a.foot = t(a.foot);
  a.p = (a.p || []).map(t);
  (a.rows || []).forEach((r) => {
    r.t = t(r.t);
    r.d = t(r.d);
  });
  return a;
}

const follows = (q) => {
  const k = q.replace(/[？?。]$/, '');
  return !WHOLE_Q.test(q) && (k === '通俗说明' || Object.values(FORMAL).includes(k));
};

const ansQA = (o, x, to) => {
  const t = typeof x[1] === 'function' ? x[1](o) : x[1],
    [h, r] = firstSay(t);
  return {
    who: to || agentOf(o) || 'board',
    lead: h,
    p: r ? [r] : [],
    read: [o.id],
    next: [...(board.qa[o.id] || []).map((y) => y[0]), ...askIdeas(o).map((y) => y[0])]
      .filter((y, i, a) => y !== x[0] && a.indexOf(y) === i)
      .slice(0, 3),
  };
};

function think0(q, ctx = [], to = null, past = []) {
  q = q.trim();
  {
    const o = board.state.cards[ctx[0]],
      x = o && (board.qa[o.id] || []).find((y) => y[0] === q);
    if (x) return ansQA(o, x, to);
  }
  if (WHOLE_Q.test(q)) ctx = [];
  const m = mentions(board.state, q),
    ag = called(q),
    whole = RX.whole.test(q),
    nth = q.match(/第([一二三四五1-5])(件|个|条|处|项)/),
    pn = nth ? ('一二三四五'.indexOf(nth[1]) >= 0 ? '一二三四五'.indexOf(nth[1]) : +nth[1] - 1) : -1;
  // 问的话里另有主语、和眼前这张不沾边：别硬往这张上套，去别处找
  const sub = gist(q),
    cur = board.state.cards[ctx[0]],
    R = (k) => RX[k].test(q),
    about = !!cur && (!sub.g.size || lap(sub, cardText(cur)) > 0 || RX.it.test(q) || (isAsk(cur) && R('pick'))),
    pick = m[0] && (m[0].sure || !about) ? m[0].id : null,
    nthId = pn >= 0 && (nth[2] !== '个' || !(cur && isAsk(cur))) ? past[pn] : null,
    rx = R('when') ? RT : R('num') ? RN : null;
  const H =
      sub.g.size && !WHOLE_Q.test(q) ? seek(sub, rx, R('why')).filter((h) => h.cover > 0.24 && h.score > 0.45) : [],
    hits = about ? [] : H,
    h0 = hits[0],
    sure = m[0] && m[0].sure,
    near = (h) => H.filter((x) => x.score > h.score * 0.8);
  const id =
      (sure && pick) ||
      nthId ||
      (h0 && h0.k === 'card' && !whole ? h0.id : null) ||
      (!h0 && pick) ||
      (whole ? null : about && ctx[0]) ||
      (!cur && past[0] && (RX.it.test(q) || follows(q)) && past[0]) ||
      null,
    c = board.state.cards[id] || null,
    done = (a) => a && { who: to || (c && agentOf(c)) || 'board', ...a };
  // 事先备好的问答
  const pool = Object.entries(board.qa)
      .filter(([i]) => board.state.cards[i] && (!c || c.id === i))
      .flatMap(([i, a]: [string, any]) => a.map((x) => [alike(x[0], q), x, i]))
      .sort((x, y) => y[0] - x[0]),
    hit = pool[0];
  if (hit && hit[0] > 0.55) return ansQA(board.state.cards[hit[2]], hit[1], to);
  if (/^(你好|嗨|hi|hello|在吗)/i.test(q) && q.length < 8)
    return done({ lead: '你好，请输入问题。', next: ['当前进展如何？', '有哪些待处理事项？', '引导浏览'], read: [] });
  if (/^(谢谢|多谢|好的?|知道了|明白了?|懂了|ok|嗯+|行)[！!。~～]*$/i.test(q))
    return done({
      lead: '好的，如有疑问可随时提问。',
      next: c && isAsk(c) ? ['推荐哪个选项？'] : ['有哪些待处理事项？'],
      read: [],
    });
  {
    const x = recall(q, sure || (cur && about && RX.it.test(q)));
    if (x) return done(x);
  }
  if (R('tour'))
    return done({
      ...ansNow(),
      who: 'board',
      lead: '以下按顺序浏览，点击右侧箭头查看下一张。',
      p: [],
      rows: [],
      foot: '',
      auto: 'walk',
    });
  const polite = /^(能不能|可不可以|可以|麻烦|请|帮我|帮忙)/.test(q),
    told = (ag && /^(先|那就|再|请|麻烦你?)?(让|叫|请|派)/.test(q)) || /^(帮我|帮忙|麻烦你?帮)/.test(q),
    isQ = !told && R('ask') && !(polite && !/为什么|怎么|多久|什么时候/.test(q));
  if (!R('plain')) {
    const x = ansCall(q, c || cur || null);
    if (x) return { who: 'board', ...x };
  }
  if (!isQ && !R('plain')) {
    const t = !sure && H.find((h) => h.k === 'card' && openTask(board.state.cards[h.id]) && h.score > 1.1),
      d = ansDo(
        q,
        t && !(cur && cur.id !== t.id && lap(sub, cur.title) >= lap(sub, board.state.cards[t.id].title))
          ? board.state.cards[t.id]
          : c,
        ag,
      );
    if (d) return { who: 'board', ...d };
  }
  if (R('plain')) return done(ansPlain(c));
  const tm = ansTerm(q, c);
  if (tm) return done(tm);
  if (ag && !told && !sure && (R('now') || R('stuck') || R('why'))) return done(ansNow(ag));
  if (R('first')) return done({ who: 'board', ...(graphOf(board.state).src.length ? ansStuck() : ansTodo()) });
  if (R('left') && !(sure && c && c.kind === 'plan')) return done({ who: 'board', ...ansLeft() });
  if (R('num') && !sure) {
    const x = ansNumber(q);
    if (x) return x;
  }
  if (R('when') && /上线|上架|发布|交付|完工|结束/.test(q) && !sure && !about)
    return done({ who: 'board', ...ansWhenAll() });
  if (R('who') && !sure) {
    const x = board.agentIds.find((y) => q.includes(nameOf(y)));
    if (x)
      return {
        who: 'board',
        lead: `由**${nameOf(x)}**负责${board.actors[x].job ? `，其职责为${board.actors[x].job}` : ''}。`,
        p: [`当前状态：${ansNow(x).lead}`],
        read: ansNow(x).read,
        next: ['整体进展如何？'],
      };
  }
  // 以前问过、或者 agent 说过的，直接拿那时的话来答
  if (h0 && !sure && h0.k === 'talk' && (alike(h0.title, q) > 0.4 || h0.score > 0.9)) return ansTalk(h0);
  if (h0 && !sure && h0.k === 'tell' && (h0.cover > 0.5 || chars(sub, h0.text) >= 0.7))
    return ansTell(board.state.tells[h0.id]);
  if (c && !sure && h0 && !R('plain') && !R('why')) {
    if (R('when') && ['goal', 'constraint'].includes(c.kind) && !RT.test(bestSent(h0.text, sub, RT)))
      return done({ who: 'board', ...ansWhenAll() });
    if (near(h0).length > 1 && !(rx && R('when')) && (h0.score > 0.75 || !/吗|能|会|有没有|是不是|(.)不\1/.test(q)))
      return done(ansTopic(known(sub, h0.text), near(h0), sub));
    if (h0.k === 'card' && !isAsk(c) && !(openTask(c) && !R('num'))) {
      const n = tellsOf(board.state, c.id).find((x) => lap(sub, x.text) > 1);
      if (n) return ansTell(n);
      const s = bestSent(h0.text, sub, rx);
      if (s && (c.kind !== 'result' || rx) && !R('impact') && !R('from') && !R('done')) return done(ansQuote(c, s));
    }
  }
  if (c && R('skip') && isTask(c))
    return done(
      c.status === 'failed'
        ? ansSkip(c)
        : {
            lead: c.status === 'done' ? '任务已完成，没有可跳过的步骤。' : '任务未出错，无需跳过步骤。',
            p: c.status === 'done' ? [] : ['如需取消某一步骤，可双击卡片将其删除。'],
            next: c.status === 'done' ? ['结果用于何处？'] : ['剩余哪些步骤？'],
            read: [c.id],
          },
    );
  if (c && isAsk(c) && !c.need) {
    const i = optAt(c, q);
    if (i >= 0 && !R('why')) return done(ansOpt(c, i));
  }
  if (/(还能|能不能|可以).{0,4}(改|反悔)/.test(q))
    return done({
      lead: '可以更改。',
      p: ['在该决策上点击“更改决定”即可。已据此执行的内容会列出，由你确认是否重做，不会自动执行。'],
      next: ['更改会影响哪些内容？'],
      read: c ? [c.id] : [],
    });
  if (/(能|可以).{0,3}(快|提前)|快一点|加快/.test(q)) {
    const g = graphOf(board.state),
      x = c && [...(g.roots[c.id] || [])].map((y) => g.by[y])[0];
    return done(
      x
        ? {
            lead: `可以，需先处理${srcRef(x)}。`,
            p: [`其状态为「${SRC[x.k][1]}」，${c ? ref(c) : '后续任务'}因此受阻。`],
            acts: board.state.cards[x.id] ? [{ t: '前往处理', k: 'todo', id: x.id, ic: 'inbox' }] : [],
            read: [c.id, x.id].filter((y) => board.state.cards[y]),
            next: ['不处理有何影响？'],
          }
        : c && c.kind === 'plan'
          ? {
              lead: '可排到最前。',
              acts: [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }],
              read: [c.id],
              next: [],
            }
          : {
              lead: '该任务当前未受阻，进度取决于执行本身。',
              p: ['可调整步骤：双击卡片并移除不需要的步骤，agent 将按新的步骤执行。'],
              read: c ? [c.id] : [],
              next: ['剩余哪些步骤？'],
            },
    );
  }
  if (c && !whole) {
    if (R('steps')) return done(ansSteps(c));
    if (R('remain')) return done(ansRemain(c));
    if (R('waitq') && !R('todo')) return done(ansWaiting(c));
    if (R('me')) return done(ansMe(c));
    if (R('matter') && !R('impact')) return done(ansMatter(c));
    if (R('other') || (c.need && isAsk(c) && /给不了|没有(这个|这些)?$|拿不到|弄不到/.test(q))) return done(ansElse(c));
    if (R('wrong') && !isAsk(c)) return done(ansImpact(c));
    if (R('late')) return done(isAsk(c) ? ansDelay(c) : ansLate(c));
    if (R('pick') && !c.options && !c.need) return done(ansNoPick(c));
    if (c.status === 'failed' && (R('why') || R('stuck') || R('now'))) return done(ansCard(c));
    {
      const n = tellsOf(board.state, c.id)[0];
      if (
        n &&
        c.kind !== 'decision' &&
        !isAsk(c) &&
        (R('why') || /晚|慢|贵|换|怎么回事/.test(q)) &&
        (lap(q, n.text) || /晚|慢|贵|花|换|怎么回事/.test(q))
      )
        return ansTell(n);
    }
    if (R('risk') && about) return done(isAsk(c) ? ansPick(c) : ansCard(c));
    if (/做完(以后|之后|了)?(轮到|是)|后来用|用在哪|轮到什么/.test(q)) {
      const d = trace(c.id, 1, 1);
      return done(
        d.length
          ? {
              lead: `后续使用该结果的有${refs(d.slice(0, 3).map((x) => x.id))}。`,
              rows: d.map((x) => ({
                ic: kindInfo(board.state.cards[x.id])[0],
                t: refId(x.id),
                d: stateOf(board.state, x.id),
                id: x.id,
              })),
              read: [c.id, ...d.map((x) => x.id)],
              next: ['预计何时完成？'],
            }
          : { lead: '白板中没有记录后续用途。', read: [c.id], next: ['执行此任务的原因是什么？'], miss: false },
      );
    }
    if (R('delay') && !R('pick'))
      return done(
        !isTask(c) && !isAsk(c) ? ansImpact(c) : ansDelay(c.status === 'done' ? null : c, /不做|不管|不处理/.test(q)),
      );
    if (R('impact')) return done(ansImpact(c));
    if (R('pick') && (c.options || c.need)) return done(ansPick(c));
    if (c.kind === 'result' && /可信|靠谱|准吗|准不准|对吗|确定吗/.test(q)) {
      const a = ansTrust(c);
      return done({ ...a, lead: trustLine(c), p: [a.lead, ...a.p] });
    }
    if (c.kind === 'result' && (R('trust') || R('from') || R('why'))) return done(ansTrust(c));
    if (R('from')) return done(ansFrom(c));
    if (R('who') && !board.agentIds.some((a) => q.includes(nameOf(a)))) return done(ansWho(c));
    if (R('when'))
      return done(['constraint', 'goal'].includes(c.kind) ? { who: 'board', ...ansWhenAll() } : ansWhen(c));
    if (R('stuck') && (graphOf(board.state).wait[c.id] || troubleOf(board.state, c)))
      return done({ ...ansCard(c), walk: chainWalk(c) });
    if (R('why')) return done(ansWhy(c));
    if (/选择|选项|还有别的/.test(q) && (c.options || (c.rejected || []).length))
      return done(
        c.options && isAsk(c)
          ? ansPick(c)
          : {
              lead: `当时考虑过${(c.rejected || c.options.map((o) => o.label)).map((x) => `“${oneLine(x, 20)}”`).join('、')}。`,
              p: ['白板中没有记录未采用的原因。'],
              read: [c.id],
              next: ['更改会影响哪些内容？'],
            },
      );
    if (R('done')) {
      const a = ansCard(c);
      return done(c.status === 'done' ? a : { ...a, lead: '尚未完成。' + a.lead });
    }
    if (R('now') || pick || pn >= 0 || /是什么|干什么|做什么|怎么|细一点|细说/.test(q)) return done(ansCard(c));
  }
  if (R('todo')) return done({ who: 'board', ...ansTodo() });
  if (R('delay')) return done({ who: 'board', ...ansDelay(null) });
  if (R('stuck')) return done({ who: 'board', ...ansStuck() });
  if (R('diff')) return done({ who: 'board', ...ansDiff() });
  if (R('risk')) return done({ who: 'board', ...ansRisk() });
  if (R('cost')) {
    const x = ansCost();
    if (x) return done({ who: 'board', ...x });
  }
  if (R('who')) return done({ who: 'board', ...ansWho(null) });
  if (R('next')) return done({ who: 'board', ...ansNext() });
  if (R('when')) return done({ who: 'board', ...ansWhenAll() });
  if (R('now')) return done(ansNow(ag || (to && !whole ? to : null)));
  if (ag) return done(ansNow(ag));
  // 问法没听懂，但白板上有原话：把原话找出来
  if (H[0] && !R('plain')) {
    const h = H[0];
    if (h.k === 'tell' && (h.cover > 0.5 || chars(sub, h.text) >= 0.7)) return ansTell(board.state.tells[h.id]);
    if (h.k === 'talk' && h.score > 0.9) return ansTalk(h);
    if (near(h).length > 1 && h.score > 0.75) return done(ansTopic(known(sub, h.text), near(h), sub));
  }
  const f = H.length
      ? {
          lead: '白板中没有直接的答案，以下为相关内容。',
          rows: H.slice(0, 3).map((h) => hitRow(h, sub)),
          near: (H.find((h) => h.k === 'card') || {}).id,
          read: H.filter((h) => h.k === 'card')
            .slice(0, 3)
            .map((h) => h.id),
        }
      : null,
    w =
      to ||
      (f && board.state.cards[f.near] && agentOf(board.state.cards[f.near])) ||
      routeTo(q) ||
      (c && agentOf(c)) ||
      board.agentIds[0];
  return {
    ...(f || { lead: '白板中没有相关记录。', p: [], read: [] }),
    who: 'board',
    wait: w ? { to: w, q, id: c ? c.id : f ? f.near : null } : null,
    foot: w
      ? `已转交给**${nameOf(w)}**，${agentState(board.state, w).state === 'run' ? '将在完成当前步骤后回复' : board.state.meta[w].paused ? '该 agent 已暂停，恢复后回复' : '即将查看'}。`
      : '',
    next: [],
  };
}

/* 转过去的问题，那个 agent 过一会儿回：知道的就说，不知道的老实讲，给你一个能往下走的办法 */
export function lateAnswer(w) {
  const c = board.state.cards[w.id],
    t = shortT(w.q.replace(/[?？。\s]+$/, ''), 24);
  return {
    who: w.to,
    lead: '执行记录中没有相关内容，无法确认。',
    p: [`如需确切答案，可单独安排核查，不影响当前任务。`],
    acts: [{ t: '安排核查', k: 'task', v: '核查：' + t, a: w.to, id: c ? c.id : null, ic: 'plus' }],
    next: [],
    read: c ? [c.id] : [],
  };
}
