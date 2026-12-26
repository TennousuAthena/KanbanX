import { oneLine } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { targetOf } from '../crits.ts';
import { stateOf, troubleOf } from '../graph.ts';
import { kindInfo } from '../labels.ts';
import { agentOf } from '../lookup.ts';
import { mdPlain } from '../md.ts';
import { firstSay, TELL } from '../tells.ts';
import { fmtNear } from '../time.ts';
import { last, shortT } from '../util.ts';
import { askIdeas, defOf } from './board.ts';
import { ansCard } from './card.ts';
import { at1, docs, grams, lap, n0, ref, refId, stop } from './text.ts';

export function seek(sub, rx, why) {
  const D = docs(),
    G = [...sub.g],
    in1 = G.filter((g) => D.df.has(g));
  if (!in1.length) return [];
  const w = (g) => 1 / Math.sqrt(D.df.get(g)),
    all = in1.reduce((n, g) => n + w(g), 0),
    cover = in1.length / G.length;
  return D.a
    .map((d) => {
      let n = 0,
        tn = 0;
      for (const g of in1) {
        if (d.g.has(g)) n += w(g);
        if (d.tg.has(g)) tn += w(g);
      }
      return n
        ? {
            ...d,
            cover,
            score:
              n / all +
              (tn / all) * 0.35 +
              (d.k === 'tell' ? 0.12 : 0) +
              (rx && rx.test(d.text) ? 0.1 : 0) +
              (why && d.k === 'card'
                ? board.state.cards[d.id].why ||
                  board.state.cards[d.id].look ||
                  board.state.cards[d.id].context ||
                  board.state.cards[d.id].doneLine
                  ? 0.2
                  : -0.25
                : 0),
          }
        : null;
    })
    .filter(Boolean)
    .sort((x, y) => y.score - x.score);
}

/* 一段话里最贴着问题的那一句 */
export function bestSent(text, sub, rx?) {
  const G = [...sub.g];
  let best: [number, string] = [0, ''];
  for (const p of String(text)
    .split(/\n|(?<=[。！？；])/)
    .map((x) => mdPlain(x))) {
    const s = p.trim().toLowerCase(),
      n = G.filter((g) => s.includes(g)).length + (n0(s, rx) ? 0.7 : 0);
    if (n > best[0]) best = [n, p.trim()];
  }
  return best[1];
}

export function ansTell(n) {
  const [h, r] = firstSay(mdPlain(n.text));
  return {
    who: n.by,
    lead: stop(h),
    p: [r].filter(Boolean),
    foot: `记录时间：${fmtNear(n.at)}${n.card && board.state.cards[n.card] ? `，见${refId(n.card)}` : ''}。`,
    acts: (n.ops || [])
      .filter((o) => o.do === 'task')
      .map((o) => ({ t: o.t, k: 'task', v: o.title, a: o.to || n.by, ic: 'plus' })),
    read: n.card && board.state.cards[n.card] ? [n.card] : [],
    next: ['有哪些需要关注的问题？', '有哪些待处理事项？'],
  };
}

export function ansTalk(d) {
  const t = board.state.threads[d.id],
    r = t.msgs[d.i + 1],
    [h, x] = firstSay(r.text);
  return {
    who: r.by,
    lead: stop(h),
    p: [x].filter(Boolean),
    foot: `你曾于${at1(t.msgs[d.i].at)}提出此问题，以上为当时的回复。`,
    read: t.card && board.state.cards[t.card] ? [t.card] : [],
    next: [],
  };
}

export function ansQuote(c, s) {
  return {
    lead: stop(s),
    p: [s === c.title ? ansCard(c).lead : `出自${ref(c)}。`],
    read: [c.id],
    next: askIdeas(c)
      .slice(0, 2)
      .map((x) => x[0]),
  };
}

export function hitRow(h, sub) {
  if (h.k !== 'card') {
    const n = board.state.tells[h.id];
    return {
      ic: h.k === 'tell' ? n.k : 'comment',
      t: h.k === 'tell' ? `${nameOf(n.by)}的说明：${TELL[n.k][0]}` : '历史提问',
      d: `“${shortT(bestSent(h.text, sub), 54)}”`,
      id: h.k === 'tell' ? n.card : board.state.threads[h.id].card,
    };
  }
  const c = board.state.cards[h.id],
    s = bestSent(h.text, sub);
  return {
    ic: kindInfo(c)[0],
    tone: troubleOf(board.state, c) ? 'bad' : '',
    t: ref(c),
    d:
      s && s !== c.title
        ? `“${shortT(s, 54)}”`
        : `${stateOf(board.state, c.id)}${c.look || c.doneLine || c.why || c.sub ? ' · ' + oneLine(firstSay(mdPlain(c.look || c.doneLine || c.why || c.sub))[0], 36) : ''}`,
    id: c.id,
  };
}

export function ansTopic(name, H, sub) {
  const ids = H.filter((h) => h.k === 'card').map((h) => h.id);
  return {
    who: 'board',
    lead: `${name ? `与“${name}”` : '与此'}相关的内容共 **${H.length} 处**。`,
    rows: H.slice(0, 6).map((h) => hitRow(h, sub)),
    next: ids.length ? ['第一项的详细情况'] : [],
    read: ids.slice(0, 6),
  };
}

/* 问题里哪几个字，白板上真有 */
export const known = (K, t) => {
  const sub = K.text;
  t = t.toLowerCase();
  let b = '';
  for (let i = 0; i < sub.length; i++)
    for (let j = i + 2; j <= sub.length; j++)
      if (j - i > b.length && t.includes(sub.slice(i, j).toLowerCase())) b = sub.slice(i, j);
  return b;
};

/* 问的是一个数：最近一次是多少，怎么变过来的 */
export function ansNumber(q) {
  const A = [];
  for (const c of Object.values(board.state.cards))
    for (const m of c.metrics || [])
      if (q.includes(m.k) || (m.k.length > 2 && lap(m.k, q) / Math.max(1, grams(m.k).size) > 0.7))
        A.push({ c, m, t: c.at });
  const live1 = Object.values(board.state.cards).filter(
    (c) => c.kind === 'activity' && c.status === 'running' && c.metric && A.some((x) => c.metric.includes(x.m.k)),
  );
  if (!A.length) return null;
  const k = A[0].m.k,
    L = A.filter((x) => x.m.k === k && !x.c.stale).sort((x, y) => x.t - y.t),
    z = last(L) || A[0],
    a = L[0],
    now = live1.find((c) => c.metric.includes(k)),
    cur = now && now.metric.split(/[·；;]/).find((x) => x.includes(k)),
    g = targetOf(k);
  return {
    who: agentOf(z.c) || 'board',
    lead: now ? `当前轮次为 **${cur.replace(k, '').trim()}**。` : `最近一次为 **${z.m.v}**。`,
    p: [
      now ? `上一次提交的结果为 ${z.m.v}（${ref(z.c)}）。` : `来自${ref(z.c)}，${fmtNear(z.t)}。`,
      L.length > 1 ? `从 ${a.m.v} 变化至 ${z.m.v}，共提交 ${L.length} 次。` : '',
      g
        ? `目标为${g.t}，${(g.up ? parseFloat(z.m.v) >= g.v : parseFloat(z.m.v) <= g.v) ? '已达成' : '尚未达成'}。`
        : '',
      defOf(z.m) ? `${k}：${defOf(z.m)}。` : '',
    ].filter(Boolean),
    rows:
      L.length > 1
        ? L.slice(-5)
            .reverse()
            .map((x) => ({
              ic: 'result',
              t: `**${x.m.v}** ${ref(x.c)}`,
              d: `${fmtNear(x.t)}${x.c.look ? ' · ' + oneLine(firstSay(mdPlain(x.c.look))[0], 30) : ''}`,
              id: x.c.id,
            }))
        : [],
    read: [now && now.id, ...L.slice(-4).map((x) => x.c.id)].filter(Boolean),
    next: ['此数值如何得出？', '后续有哪些工作？'],
  };
}
