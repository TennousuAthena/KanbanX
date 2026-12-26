import { mdLink, what } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { kindInfo } from '../labels.ts';
import { agentOf, tellsOf } from '../lookup.ts';
import { mdPlain } from '../md.ts';
import { fmtNear } from '../time.ts';
import { shortT } from '../util.ts';

export const bareDoubt = (t) => mdPlain(t).replace(/^(?:我觉得)?最(?:可能|容易|大的?)[^：:，。]{0,14}[：:]\s*/, '');

/* =========================================================
   聊天里的回答（模拟的那一半）。全部从白板现在的内容里现推：状态、原因、先后、变化、选项。
   白板上没写的就说没写，转给管这件事的 agent，不编。
   回答的样子：{ who 谁答, lead 结论, p 补充几句, rows 一行一行列的, foot 最后一句, acts 能直接按的, next 接着可以问的, read 看了哪几张, walk 带看的几站, ran 已经照做了, wait 转给了谁 }
   ========================================================= */
export const RX = {
  ask: /[?？]|吗|呢|细说|细讲|展开说|几[年月天岁点号次遍元块步成倍层位周本家种](了|啊|呀)?$|么$|(.)不\1|(.)没\2|干嘛|干什么|忙什么|没有$|没$|要不要|该不该|是不是|能不能|可不可以|为什么|为啥|怎么|多少|几个|几张|几件|哪|什么|啥|谁|多久|有没有|区别|情况|进度|讲讲|说说|介绍|如何|是否|能否|有何|何时|何处/,
  plain:
    /说人话|人话|大白话|通俗|没看懂|看不懂|没懂|不(太)?懂|不(太)?明白|不(太)?清楚|太专业|换个说法|说简单|简单(点|说)/,
  term: /^(?:那|请问|这个|这里的?|什么叫|啥叫)?[「“"]?(.{1,18}?)[」”"]?(?:是什么(?:意思)?|是啥(?:意思)?|什么意思|啥意思|指什么|怎么理解)|^(?:什么是|什么叫|啥是|啥叫)[「“"]?(.{1,18}?)[」”"]?[?？]?$/,
  pick: /选哪|哪个好|哪个更|哪种好|怎么选|区别|差在哪|差别|不同|利弊|优缺点|好处|坏处|推荐|倾向|建议我|你觉得|比一比/,
  delay: /不选|不定|晚点|晚几天|拖|放着不管|不处理|不管会|不做会|先不管|不改会|明天再|延后|推迟|暂缓/,
  stuck: /卡(?!片)|停着|停了|停在|堵|阻塞|受阻|没动|不动|没进展|动不了|(还没|怎么没|没有?)(做|开始|好|动静|上|弄)/,
  first:
    /先(处理|做|看|弄|搞|管|定)(哪|什么)|先从哪|从哪(开始|下手)|哪(个|件|张).{0,3}(先|急|要紧|重要)|优先处理(哪|什么)|应优先/,
  left: /还差|还剩|剩下|没做完的|没做的|缺什么|未完成的/,
  num: /多少|几(个|张|成|倍|条|人|件|把)|百分之|比例|是高是低/,
  skip: /跳过/,
  todo: /等我|待处理|待办|待决策|要我|我要做|我该|我先|我得|需要我|该我|我做什么|我来/,
  diff: /变化|变了|昨天|昨晚|刚才|刚刚|这两天|这几天|最近|离开|不在|错过|有什么新|新进展|新情况|更新|近期|昨日|上次查看/,
  when: /多久|多长时间|什么时候|啥时候|几点|几天|来得及|赶得上|按时|还要等|何时|预计|能做完|能完/,
  from: /来龙去脉|来源|来由|怎么来|起因|背景|经过|前因|为什么会有|怎么走到/,
  why: /为什么|为啥|凭什么|依据|理由|原因/,
  impact: /影响|牵动|更改|改了|改成|换成|如果|要是|假如|后果|连带|反悔|改主意/,
  trust: /可信|可靠|靠谱|准吗|准不准|怎么算|怎么得|怎么测|对吗|确定吗|哪来的|怎么来的/,
  risk: /风险|隐患|担心|不放心|漏了|有什么问题|哪里不对|要留意|需要关注|盯/,
  cost: /花多少|花了多少|多少钱|费用|成本|预算|额度|贵/,
  who: /谁|归哪个|哪个 ?agent|负责/i,
  next: /接下来|后续|下一项|接着|下一步|后面做|然后呢|之后/,
  now: /怎么回事|干嘛|干什么|忙什么|完了吗|完了没|好了吗|好了没|搞定|弄好|成了吗|现在|进度|到哪|怎么样|如何|当前|情况|进展|状态|总结|概况|汇报|介绍|讲讲|说说|整体|总的|了解/,
  done: /完了吗|完了没|好了吗|好了没|做完没|搞定了/,
  steps:
    /(前面|之前|已经|都|到底|具体).{0,3}(做|干|弄)了|(做|干|弄)了(什么|啥|哪些|几步)|(做|干)过(什么|哪些)|怎么做的|(完成|执行)了?(哪些|什么)|执行过程/,
  remain: /(还有|还剩|还差|剩下?|后面).{0,4}(几|哪|什么|哪些).{0,2}步|几步(没做|要做)|剩余.{0,3}步/,
  waitq: /(在|要|还)?等(着|待)?(什么|谁|啥|哪)|等的是/,
  other: /(别的|其他|其它|第二).{0,3}(选择|选项|办法|方案|做法|路|法子)|换个(办法|做法|法子)/,
  wrong: /(不对|错了|错的|不成立|猜错)(的话|怎么办|会|呢|了)|(要是|如果|万一).{0,6}(不对|错)/,
  matter: /要紧|紧急|严重|急不急|急吗|着急|重要吗|能不管吗|不管行/,
  late: /晚了|延误|延期|来不及|赶不上|延期|误了/,
  me: /要我(做|干|弄|给|定)(什么|啥|哪)|我(要|得|该|需要)(做|干|弄)(什么|啥)|需要我/,
  tour: /带我|引导|看一遍|过一遍|走一遍|指给我|讲一遍/,
  whole: /整体|全部|所有|大家|整个|总的|项目|全局/,
  it: /它|这个|这张|这件|那个|那张|那件|这事|这里|这条/,
};

/* 这几句问的一定是整块看板，哪怕正选着一张卡 */
export const WHOLE_Q =
  /^(从头说起|我上次看到哪了|它们替我定了什么|我答应过什么|旧的决定还算数吗|目标还差哪几条|我最近在忙什么|现在什么情况|整体什么情况|哪些等我|接下来做什么|最近有什么变化|有什么要留意的|我不在的时候发生了什么|带我看一遍)[？?。]?$/;

/* 标题里相邻的两个字，在问题里出现多少，就认得出说的是哪张卡 */
export const grams = (t) => {
  const s = String(t || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, ''),
    out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};

/* 去掉问法，剩下的才是在说什么。“你推荐哪个”什么都不剩，说的就是眼前这张；“网店什么时候上线”剩下“网店”“上线”，那就另有所指。
   单字的虚词不直接删：“花店”的花、“会员”的会也长这样，得看白板上有没有这个词 */
const ASKING =
  /当前|进展|如何|何时|何处|是否|能否|有何|多长时间|预计|阻塞|受阻|近期|更新|什么时候|为什么|为啥|怎么样|怎么回事|怎么|什么|多久|多少|哪个|哪些|哪张|哪件|几天|现在|这个|那个|这张|这件|这几个|这里|能不能|可不可以|可以|要不要|会不会|是不是|有没有|没有|的话|如果|要是|万一|推荐|影响|牵动|晚点|会怎样|怎样|人话|处理|开始|干嘛|情况|进度|接下来|然后|最后|负责|来得及|按时|一下|一点|还能|还差|还剩|还没|反悔|主意|跳过|理由|依据|建议|觉得|到底|其实|今天|明天|昨天|办法|方案|选项|几种|区别|差在|不同|利弊|再试|重试|重做|重跑|重新|继续|恢复|认可|通过|拿回|放着|优先|提前|交给|要紧|严重|正常|考虑|知道|介绍|讲讲|说说|具体|详细|记一下|麻烦|帮我|帮忙|当时|别的|其他|选择|前面|后面|可信|靠谱|准不准|假设|不对|错了|做了|做过|轮到|用在|后来|几步|哪步|后果|急不急|着急|重要|细说|细讲|展开|刚才|刚刚|一共|总共|真的|大概|晚了|来不及|赶不上/g;

const SMALL = new Set(
  '它的了吗呢吧啊呀嘛么先就都也我你他她们给把被让叫和跟与在到做完好选定改快说等停着来去为要会能还再是不有没谁管花钱第一二三四五个件条处张步次遍催太些种那这得地过才又很最用'.split(
    '',
  ),
);

export function gist(q) {
  const t = q.replace(ASKING, ' '),
    g = new Set();
  for (const run of t.toLowerCase().split(/[^\p{L}\p{N}]+/u))
    for (let i = 0; i < run.length - 1; i++) {
      const x = run.slice(i, i + 2),
        s = +SMALL.has(x[0]) + +SMALL.has(x[1]);
      if (s === 2 || (s && !docs().tv.has(x))) continue;
      g.add(x);
    }
  return { g, text: t.replace(/\s+/g, '') };
}

/* 问的那几个字，这段话里有几成。“首页变慢了”和“打开首页慢了 0.4 秒”两两不挨着，但说的是一回事 */
export const chars = (sub, t) => {
  const a = [...new Set<string>(sub.text.replace(/[^\p{L}\p{N}]/gu, ''))].filter((x) => !SMALL.has(x));
  return a.length ? a.filter((x) => t.includes(x)).length / a.length : 0;
};

export const lap = (q, t) => {
  const Q = q.g || grams(q),
    T = grams(t);
  let n = 0;
  Q.forEach((g) => {
    if (T.has(g)) n++;
  });
  return n;
};

export const cardText = (c) =>
  [
    c.title,
    c.checked,
    c.doubt,
    c.kind === 'note' || String(c.title || '').includes(c.short || '') ? '' : c.short,
    c.why,
    c.context,
    c.sub,
    c.look,
    c.doneLine,
    c.error,
    c.body,
    c.crit,
    c.text,
    c.metric,
    c.mind,
    c.summary,
    c.ext && c.ext.who + c.ext.what + (c.ext.note || ''),
    (c.rejected || []).join('。'),
    c.plain && [c.plain.t, ...(c.plain.p || []), ...(c.plain.o || [])].join(' '),
    ...(c.options || []).map((o) => o.label + o.detail),
    ...(c.steps || []).map((s) => s.t),
    ...(c.metrics || []).map((m) => m.k),
    ...(c.need ? c.need.items.map((x) => x.t) : []),
  ]
    .filter(Boolean)
    .join('\n');

/* 时间写进句子里：数字开头结尾的，两边空一格 */
export const at1 = (t, f = fmtNear) => {
  const s = f(t);
  return (/^\d/.test(s) ? ' ' : '') + s + (/\d$/.test(s) ? ' ' : '');
};

export const ref = (c, t?) => mdLink(c, t || what(c));

export const refId = (id) => ref(board.state.cards[id]);

export const srcRef = (x) =>
  x.ids ? x.ids.slice(0, 2).map(refId).join('与') : x.lane ? `「${nameOf(x.lane)}」` : refId(x.id);

export const refs = (ids) => {
  const N = ids.map((id) => what(board.state.cards[id]));
  return ids
    .map(
      (id, i) =>
        refId(id) +
        (N.filter((n) => n === N[i]).length > 1 && agentOf(board.state.cards[id])
          ? `（${nameOf(agentOf(board.state.cards[id]))}）`
          : ''),
    )
    .join('、');
}; // 短名一样时写上是谁的

/* 在白板的文字里找原话 */
export function quotes(rx, n = 4) {
  const out = [];
  for (const c of Object.values(board.state.cards))
    for (const t of [
      c.title,
      c.why,
      c.context,
      c.sub,
      c.look,
      c.doneLine,
      c.body,
      c.crit,
      c.text,
      c.mind,
      c.metric,
      c.ext && c.ext.note,
      ...(c.options || []).map((o) => o.label + (o.detail ? '，' + o.detail : '')),
    ]) {
      if (!t || out.length > 40) continue;
      const p = mdPlain(t)
        .split(/(?<=[。！？；\n])/)
        .find((x) => rx.test(x));
      if (p) {
        out.push({ ic: kindInfo(c)[0], t: ref(c), d: `“${shortT(p.trim(), 52)}”`, id: c.id, u: c.upd });
        break;
      }
    }
  for (const x of tellsOf(board.state)) {
    const p = mdPlain(x.text)
      .split(/(?<=[。！？；\n])/)
      .find((y) => rx.test(y));
    if (p) out.push({ ic: x.k, t: `${nameOf(x.by)}的说明`, d: `“${shortT(p.trim(), 52)}”`, id: x.card, u: x.at });
  }
  return out.sort((a, b) => b.u - a.u).slice(0, n);
}

/* 白板上的每段话都算一份：卡片、说过的事、问过的话。越少见的词越说明问题；白板上从没出现过的词不算数 */
export function docs() {
  const key = board.log.length + '/' + board.histAt;
  if (board.dc && board.dc.key === key) return board.dc;
  const a = [],
    df = new Map();
  for (const c of Object.values(board.state.cards))
    a.push({ k: 'card', id: c.id, title: `${c.title || ''} ${c.short || ''}`, text: cardText(c) });
  for (const n of tellsOf(board.state)) a.push({ k: 'tell', id: n.id, title: '', text: mdPlain(n.text) });
  for (const t of Object.values(board.state.threads))
    if (!t.gone)
      t.msgs.forEach((m, i) => {
        const r = t.msgs[i + 1];
        if (m.by === 'user' && r && r.by !== 'user')
          a.push({ k: 'talk', id: t.id, i, title: m.text, text: m.text + ' ' + mdPlain(r.text) });
      });
  for (const d of a) {
    d.g = grams(mdPlain(d.text));
    d.tg = grams(d.title);
    d.g.forEach((g) => df.set(g, (df.get(g) || 0) + 1));
  }
  return (board.dc = { key, a, df, tv: new Set(a.flatMap((d) => [...d.tg])) });
}

export const n0 = (s, rx) => rx && rx.test(s);

export const RT = /\d+ ?[月日号点天周]|明天|后天|昨天|下周|月底|年前|前后|上午|下午|晚上/;

export const RN = /\d/;

export const stop = (t) => t.replace(/[。；，,;\s]*$/, '。');

/* ---------- 听懂在问什么 ---------- */
export const alike = (a, b) => {
  const A = grams(a),
    Q = grams(b);
  if (!A.size || !Q.size) return a === b ? 1 : 0;
  let h = 0;
  A.forEach((g) => {
    if (Q.has(g)) h++;
  });
  return h / Math.max(A.size, Q.size);
};
