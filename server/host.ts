import { answerQ, fileQ, gaveNeed, requeue, userEdit } from '../core/actions.ts';
import { bareDoubt } from '../core/answers/text.ts';
import { oneLine, readersOf, what } from '../core/cards.ts';
import { app, board, inBoard, laneSetup, LISTENERS, nameOf } from '../core/context.ts';
import { capOf, critsOf, critState, zi } from '../core/crits.ts';
import { LIST_GET, listDiff } from '../core/describe.ts';
import { causeOf, fruitOf, graphOf, isAsk, openTask, reaches } from '../core/graph.ts';
import { inboxItems } from '../core/inbox.ts';
import { FIELD_ZH, kindInfo } from '../core/labels.ts';
import { act, asAgent, eid, emit, project } from '../core/log.ts';
import { shapesFor } from '../core/looks.ts';
import { agentOf, stanceOf } from '../core/lookup.ts';
import { makeBoard } from '../core/make.ts';
import { mdPlain } from '../core/md.ts';
import { AGENT_C, PROJ_C } from '../core/palette.ts';
import { byAgent } from '../core/recap.ts';
import { STANCE } from '../core/stance.ts';
import { cloneState, emptyState, isTask } from '../core/state.ts';
import { agentSummary, cardDump } from '../core/summary.ts';
import { polOf, speak, TELL } from '../core/tells.ts';
import { toOf } from '../core/threads.ts';
import { cardIcon } from '../core/icons.ts';
import { clone, last, same, shortT, uid } from '../core/util.ts';
import { parseWhen } from '../core/when.ts';

/* =========================================================
   看板这一头。和页面用的是同一套引擎（core/），在 Node 里跑，没有画面。
   agent 调一次工具，这里做三件事：
   1. 变成事件，记进看板；
   2. 替用户把关：标题太长、说空话、动了用户写的东西，当场告诉它怎么改；
   3. 把用户刚说的话、刚改的东西带回去，让它照着做。
   ========================================================= */
app.seeding = true; // 这一头不弹提示
const HOST: Record<string, any> = { out() {}, mute: false };
LISTENERS.push((e) => {
  if (!HOST.mute) HOST.out(board.id, e);
});

/* ---------- 小工具 ---------- */
const arr = (x) => {
  if (Array.isArray(x)) return x;
  if (x == null || x === '') return [];
  if (typeof x !== 'string') return [x];
  if (/^\s*[[{]/.test(x)) {
    try {
      const v = JSON.parse(x);
      return Array.isArray(v) ? v : [v];
    } catch (e) {
      /* 当普通文字 */
    }
  }
  return x
    .split(/\n|；|;/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim())
    .filter(Boolean);
};
const said1 = (o): string => {
  for (const k of ['title', 'label', 'text', 't', 'description', 'content', 'name', 'item', 'value'])
    if (typeof o[k] === 'string' && o[k].trim()) return o[k];
  return Object.values<any>(o).find((v) => typeof v === 'string' && v.trim()) || JSON.stringify(o);
}; // 该给一句话却给了个对象：取里头那句
const str = (x, n = 1200) => {
  const s = typeof x === 'object' && x ? said1(x) : String(x ?? '');
  return s.replace(/\r/g, '').trim().slice(0, n);
};
const yes = (x) => x === true || x === 1 || /^(true|yes|1|是|对)$/i.test(String(x ?? ''));
const wide = (s) => [...String(s || '')].reduce((n, c) => n + (c.codePointAt(0) > 255 ? 1 : 0.5), 0); // 一个汉字算 1，字母数字算半个
const key1 = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[\s「」『』“”‘’"'《》【】[\]()（）#`，。：:；;、,.!！?？·…_—-]+/g, '');
const nextId = (p) => {
  let n = 0;
  for (const k in board.state.ever) {
    const m = k.match(/^([a-z]+)(\d+)$/);
    if (m && m[1] === p) n = Math.max(n, +m[2]);
  }
  return p + (n + 1);
};
const nextThread = () => {
  let n = 0;
  for (const k in board.state.threads) {
    const m = k.match(/^m(\d+)$/);
    if (m) n = Math.max(n, +m[1]);
  }
  return 'm' + (n + 1);
};
const nm = (c) => `「${what(c) || oneLine(c.text || '', 14) || tally(mediaOf(c)) || kindInfo(c)[1]}」(${c.id})`,
  two = (n) => String(n).padStart(2, '0');
/* 便签里的图片和文件。看板的记录里只写着名字，真东西在哪由服务那边答（HOST.media） */
const MT = { image: '张图片', video: '段视频', audio: '段音频', file: '个文件' },
  kindM = (m) => (MT[m.t] ? m.t : 'file'),
  mediaOf = (c) => (Array.isArray((c || {}).media) ? c.media : []).filter((m) => m && m.src),
  tally = (L) =>
    Object.keys(MT)
      .map((t) => [t, L.filter((m) => kindM(m) === t).length])
      .filter((x) => x[1])
      .map(([t, n]) => `${n} ${MT[t]}`)
      .join('、');
const nameM = (m) => `“${str(m.name, 60) || MT[kindM(m)].slice(1)}”`,
  atM = (m) => {
    const p = HOST.media(board.id, m.src);
    return p ? p : '文件已不存在';
  },
  sizeM = (m) =>
    [
      m.w && m.h ? `${m.w}×${m.h}` : '',
      !(m.size > 0)
        ? ''
        : m.size < 1e6
          ? `${Math.max(1, Math.round(m.size / 1e3))} KB`
          : `${(m.size / 1e6).toFixed(1)} MB`,
    ]
      .filter(Boolean)
      .join('，');
const seeM = (c) => `查看图片内容请用 board_read（cards: ["${c.id}"]）`,
  withM = (c, L = mediaOf(c), lead = '附有') =>
    !L.length
      ? ''
      : `${lead} ${tally(L)}：${L.slice(0, 6)
          .map((m) => `${nameM(m)}（${atM(m)}）`)
          .join('、')}${L.length > 6 ? ' 等' : ''}${L.some((m) => kindM(m) === 'image') ? `。${seeM(c)}` : ''}`;
/* 前后两个样子比，添了哪些、去掉哪些 */
const diffM = (o, c) => {
  const k = (m) => (m.id || '') + '/' + m.src,
    A = mediaOf(o),
    Z = mediaOf(c);
  return { add: Z.filter((m) => !A.some((y) => k(y) === k(m))), del: A.filter((m) => !Z.some((y) => k(y) === k(m))) };
};
/* 像不像同一句话：按两个字两个字地比 */
const bits = (s) => {
  const t = key1(s),
    g = new Set();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  return g;
};
function alike(a, b) {
  const x = bits(a),
    y = bits(b);
  if (!x.size || !y.size) return key1(a) === key1(b) ? 1 : 0;
  let n = 0;
  x.forEach((g) => {
    if (y.has(g)) n++;
  });
  return n / Math.min(x.size, y.size);
}
/* 是不是同一件：话差不多还不够，里头的数字也得一样。“第 3 折”和“第 4 折”是两件 */
const nums = (s) => (String(s || '').match(/\d+(?:\.\d+)?/g) || []).join(),
  twin = (a, b) => (nums(a) === nums(b) ? alike(a, b) : 0);
/* agent 说的“哪张卡”：编号、标题、短名都认；只有一张像的也认 */
function findCard(ref, ok: (c) => boolean = () => true, mine?) {
  if (ref == null || ref === '') return null;
  const r = str(ref, 200),
    id = (r.match(/\(#?([\w~-]+)\)/) || r.match(/^#?([\w~-]+)$/) || [])[1];
  if (id && board.state.cards[id]) return ok(board.state.cards[id]) ? board.state.cards[id] : null;
  const k = key1(r),
    C = Object.values(board.state.cards).filter(ok),
    hit = C.filter((c) => key1(c.title) === k || key1(c.short) === k);
  if (hit.length) return hit.find((c) => mine && agentOf(c) === mine) || last(hit);
  if (k.length < 2) return null;
  const m = C.filter((c) => {
    const t = key1(c.title),
      s = key1(c.short);
    return (t.length > 1 && (t.includes(k) || k.includes(t))) || (s.length > 1 && k.includes(s));
  }).filter((c) => !nums(r) || !nums(c.title) || nums(r) === nums(c.title));
  return m.length === 1
    ? m[0]
    : (mine && m.filter((c) => agentOf(c) === mine).length === 1 && m.find((c) => agentOf(c) === mine)) || null;
}
/* 没给短名就自己取一个：标题够短直接用，不然在标点那里断开 */
function shortOf(short, title) {
  const s0 = str(short, 40).replace(/[。.!！]+$/, ''),
    s = /^(?:结果|任务|成果|报告|总结|交付|问题|决定|决策|约束|目标|第[一二三四五]步)$/.test(s0) ? '' : s0;
  if (s && wide(s) <= 12) return s;
  const t = str(title, 80).replace(/[。.!！?？]+$/, '');
  if (wide(t) <= 10) return t;
  const h = t.split(/[，,：:；;（(、。]/)[0];
  return wide(h) <= 12 && h.length > 1 ? h : shortT(s || t, 10);
}
/* agent 选的图标；用户自己换过的不动 */
const iconOf = (x, c?) => {
  const n = c && c.iconMine ? '' : cardIcon(x && x.icon);
  return n ? { icon: n } : {};
};
const FAIL = (t) => ({ error: true, text: t });

/* ---------- 把关：给人看的字 ---------- */
const CODEY =
  /`[^`]+`|(?:^|[^\w])(?=[\w./-]*[a-z])(?:[\w-]+\/)+[\w.-]+|\b[\w-]+\.(?:m?[jt]sx?|py|jsonl?|ya?ml|sh|css|html|sql|toml|lock|ipynb)\b|\b[a-z]+[a-z0-9]*(?:[A-Z][a-z0-9]+)+\b|\b[a-z]+(?:_[a-z0-9]+)+\b|\b\w+\(\)|\b(?:npm|npx|node|git|pip|pytest|curl|bash|cargo|pnpm|yarn|grep|sed)\b(?: [\w-]+)?|\b[a-z][a-z0-9_-]{2,}\s?(?:命令|函数|脚本|模块|接口|字段|参数|变量|方法)/;
const HOLLOW =
  /^(?:已|已经)?(?:全部|都|基本|顺利|成功)*(?:完成|搞定|做完|做好|结束|修复|处理|优化|实现|通过|done|ok|okay|finished|fixed|completed|success)(?:了|好了|完毕|成功)?[。.!！]?$/i;
const VAGUE =
  /进行了?(?:相关|一些|全面|必要|适当)?的?(?:优化|调整|完善|处理|改进|修改)|(?:相关|一系列|若干)(?:优化|调整|改动|功能|内容|工作)|(?:显著|大幅|有效)(?:提升|改善|提高)了?(?!.{0,12}\d)/;
/* 行话换成平常话。目标、约束里出现过的，或者用户自己说过的，说明他懂，不提 */
const JARGON = [
  ['口径', '统计方式'],
  ['去重', '去除重复项'],
  ['全量', '全部应用'],
  ['字段', '数据列'],
  ['依赖', '需另行安装的组件'],
  ['CSV', '表格文件'],
  ['bug', '缺陷'],
  ['A/B', '两版对比'],
  ['显著', '是否为偶然差异'],
  ['置信区间', '误差范围'],
  ['p 值', '偶然出现的概率'],
  ['pp', '个百分点'],
  ['转化率', '下单人数占比'],
  ['token', '用量'],
  ['基线', '改进前'],
  ['baseline', '改进前'],
  ['解析', '读取'],
  ['正则', '匹配规则'],
  ['阈值', '界限'],
  ['埋点', '数据记录'],
  ['回归', '原有功能是否受影响'],
  ['接口', '数据传输方式'],
  ['落库', '保存'],
  ['兜底', '异常时的处理'],
  ['链路', '完整流程'],
  ['归一化', '换算为统一单位'],
];
function jargonIn(t) {
  const own =
    Object.values(board.state.cards)
      .filter((c) => ['goal', 'constraint'].includes(c.kind) || c.by === 'user')
      .map((c) => [c.title, c.body, c.crit, c.why].join(' '))
      .join(' ') +
    Object.values(board.state.threads)
      .flatMap((x) => x.msgs.filter((m) => m.by === 'user').map((m) => m.text))
      .join(' ');
  return JARGON.filter(
    ([w]) =>
      (/^[a-z]/i.test(w) ? new RegExp(`(?<![a-z])${w.replace(/[/ ]/g, '.?')}(?![a-z])`, 'i').test(t) : t.includes(w)) &&
      !own.toLowerCase().includes(w.toLowerCase()),
  );
}
const MAXW = {
  title: 20,
  short: 10,
  takeaway: 48,
  outcome: 36,
  question: 32,
  label: 14,
  detail: 40,
  background: 180,
  why: 90,
  text: 160,
  summary: 220,
  name: 8,
  goal: 26,
  criterion: 26,
};
const ZHF = {
  title: '标题',
  short: '简称',
  takeaway: '结论',
  outcome: '达成的结果',
  question: '问题',
  label: '选项',
  detail: '选项说明',
  background: '背景',
  why: '理由',
  text: '正文',
  summary: '说明',
  goal: '目标',
  criterion: '标准',
};
/* 看板是写给他本人看的：提到他就说“你”。只改明摆着在说他的，“用户下单率”这种不碰 */
const YOU1 =
    /用户(?=(?:自己|本人|明确|特意|明天|后天|这次|在[^，。；]{1,8}[里上中])?(?:说|表示|提出|询问|要求|留言|在看板(?:上|中|里)?(?:留言|评论|提出|要求|提问)|反馈|指定|拍板|不会弄|不会装|原话))/g,
  YOU2 =
    /用户(?=(?:自己|本人|明确|特意|明天|后天|这次|还|在[^，。；]{1,8}[里上中])?(?:说|明说|表示|提出|认为|询问|需要|计划|打算|准备|同意|关心|留言|评论|提问|在看板(?:上|中|里)?(?:留言|评论|提出|要求|提问)|需(?!求)|要(?!不要)|想|让|希望|觉得|反馈|指定|明确|提供|拍板|不会|不想|不了解|不熟悉|没有?说|未说明|定|得|发现|反映|担心|给的|给了|的(?!下单|点击|转化|留存|行为|体验|数量|访问|活跃|画像|手机|隐私|信息|账号|评价|评论)))/g;
/* 这块看板说的“用户”是不是另有其人（顾客、访客、注册的人） */
const ENDU =
    /(?:真实|新版|旧版|新|老|注册|活跃|测试|下单|名|位|个|每个)用户|用户(?:数|量|级|ID|画像|下单|访问|点击|留存|体验)|访客|顾客|客户/,
  endUsers = () =>
    Object.values(board.state.cards).some((c) => ENDU.test([c.title, c.body, c.why, c.look, c.doneLine].join(' ')));
/* 只写事情，不说他没做什么：“你没说要不要留”写成“需求中未说明要不要留”，“你还没回复”写成“尚未回复” */
const FAIR = (s) =>
  s
    .replace(
      /你+(?:还|仍|也|都|一直|至今|迟迟)?(?:并|也|都)?(?:没有?|未|并未|尚未)(?:明确|具体)?(说明|说清楚?|说过?|提到|提及|指定|明确|要求)/g,
      (m, v) => '需求中未' + (/^说/.test(v) ? '说明' : v),
    )
    .replace(
      /你+(?:还|仍|也|都|一直|至今|迟迟)?(?:并|也|都)?(?:没有?|未|并未|尚未)(提供|给出|回复|答复|确认|选择|决定|查看)/g,
      (m, v) => '尚未' + v,
    );
/* 说的是他不会什么、忘了什么：约束的理由里直接不要，别处请 agent 改 */
const ABOUT =
    /你(?:已|也|都)?(?:明确|多次)?(?:表示|说过?|提到|反映)?(?:自己)?(?:并?不(?:会|懂|熟悉|了解|擅长)|没(?:有)?(?:时间|空|精力|注意|留意)|忘(?:了|记)|(?:一直|迟迟|至今|仍|还)(?:没|未))/,
  cause = (s) => {
    const t = plainRule(youAll(s, 600));
    return ABOUT.test(t) && wide(t) <= 40 ? '' : t;
  };
const you = (s, n = 1200) =>
    endUsers() || ENDU.test(str(s, n))
      ? FAIR(str(s, n).replace(YOU1, '你'))
      : FAIR(
          youAll(s, n).replace(
            /用户(?=(?:还|仍|也|一直|至今|迟迟)?(?:没有?|未|尚未)(?:提供|给出|回复|答复|确认|选择|决定|查看|说明|提到|指定))/g,
            '你',
          ),
        ),
  HE = /(^|[，。；、\n])(?:他|她|TA)(?=(?:自己|也|还|明确|只|又)*(?:不会|不想|说|要|想|能|没|得|明天|后天|周.))/g,
  youAll = (s, n = 1200) => {
    const a = str(s, n),
      b = a.replace(YOU2, '你');
    return FAIR(b === a ? a : b.replace(HE, '$1你').replace(/(由|给|让|请|问|等|跟|替|帮)(?:他|她|TA)(?!们)/g, '$1你'));
  }; // 换成“你”之后，同一段里开头的“他”说的也是你
/* 一处一处看，挑最要紧的一两条说；一次说太多，它一条也不会改 */
function lint(list) {
  const out = [];
  const zh = Object.values(board.state.cards).some((c) => c.kind === 'goal' && /[\u4e00-\u9fff]/.test(c.title));
  for (const [k, v, how] of list) {
    const t = str(v, 4000);
    if (!t) continue;
    const w = wide(t),
      code = !['detail', 'summary', 'background', 'why'].includes(k) && t.match(CODEY);
    if (HOLLOW.test(t)) out.push([0, `${ZHF[k]}“${t}”没有提供有效信息。请写明具体变化，并附上数字${how}`]);
    else if (zh && !/[\u4e00-\u9fff]/.test(t) && /[a-z]{4,}.*\s.*[a-z]{3,}/i.test(t))
      out.push([1, `${ZHF[k]}请改用中文${how}`]);
    else if (ABOUT.test(t))
      out.push([1, `${ZHF[k]}中的“${t.match(ABOUT)[0]}…”说的是用户本人，请改为陈述事项本身，不评价用户${how}`]);
    else if (code)
      out.push([
        1,
        `${ZHF[k]}中的“${code[0].replace(/^[^\w`]/, '').slice(0, 30)}”，未阅读代码的读者无法理解。请说明其作用，原名写入 detail${how}`,
      ]);
    else if (['title', 'takeaway', 'outcome', 'question', 'text'].includes(k) && jargonIn(t).length) {
      const J = jargonIn(t).slice(0, 3);
      out.push([
        2,
        `${ZHF[k]}中的${J.map(([w, p]) => `“${w}”（可改为“${p}”）`).join('、')}属于专业术语，请改用易懂的表述${how}`,
      ]);
    } else if (VAGUE.test(t))
      out.push([2, `${ZHF[k]}中的“${t.match(VAGUE)[0]}”过于笼统。请写明修改了哪一处、数值变为多少${how}`]);
    else if (w > MAXW[k] * 1.25)
      out.push([
        k === 'title' || k === 'question' || k === 'goal' ? 1 : 3,
        `${ZHF[k]}有 ${Math.round(w)} 个字，超出卡片可显示的长度，请精简至 ${MAXW[k]} 个字以内${how}`,
      ]);
  }
  return out
    .sort((a, b) => a[0] - b[0])
    .slice(0, 2)
    .map((x) => x[1]);
}

/* ---------- 用户做了什么，说成 agent 听得懂、能照做的话 ---------- */
const stepsTxt = (a) => (a || []).map((s) => s.t).join('、'),
  q1 = (s) => `“${str(s, 300).replace(/\s*\n\s*/g, ' ')}”`;
/* agent 和 agent 之间说的话，用户没插嘴 */
const between = (t) =>
  !!t &&
  !t.gone &&
  !t.cardGone &&
  board.agentIds.includes(t.to) &&
  board.agentIds.includes(t.msgs[0].by) &&
  t.to !== t.msgs[0].by &&
  !t.msgs.some((m) => m.by === 'user');
/* a 这个 agent 从第 k0 条之后，还不知道哪些。todo 要照做的，fyi 知道就行的，ack 哪些卡算它读过了 */
function newsFor(a, k0) {
  const todo = [],
    fyi = [],
    mates = [],
    ack = new Set<string>(),
    ids = new Set<string>(),
    said = new Set(),
    notes = new Set<string>();
  let was = null,
    stop = false;
  const old = (id) => (was || (was = project(k0))).cards[id]; // notes：有新话的便签
  for (let i = k0 + 1; i < board.log.length; i++) {
    const e = board.log[i];
    if (e.type === 'comment' && e.by !== a && board.agentIds.includes(e.by)) {
      const t = board.state.threads[e.tid];
      if (between(t) && !said.has(e.tid) && last(t.msgs).by === e.by && (t.msgs[0].by === a || t.to === a)) {
        said.add(e.tid);
        mates.push(
          `${nameOf(e.by)}${t.msgs[0].by === a ? '回复你' : '联系你'}：${q1(last(t.msgs).text)}${t.msgs[0].by === a ? '' : `\n   → 请用 board_reply 回复（to: "${t.id}"）`}`,
        );
      }
      continue;
    }
    if (e.by !== 'user') continue;
    if (e.type === 'comment') {
      const t = board.state.threads[e.tid];
      if (!t || t.gone || t.cardGone || said.has(e.tid) || last(t.msgs).by !== 'user') continue;
      const c = t.card && board.state.cards[t.card];
      if (t.to ? t.to !== a && board.agentIds.includes(t.to) : c && !readersOf(c, board.state).includes(a)) continue;
      said.add(e.tid);
      const ms = [];
      for (let j = t.msgs.length - 1; j >= 0 && t.msgs[j].by === 'user'; j--) ms.unshift(t.msgs[j].text);
      if (c) ack.add(c.id);
      todo.push(
        `${c ? `在${nm(c)}${t.label ? `的“${t.label}”` : ''}上留言` : '向你留言'}：${q1(ms.join(' '))}${mediaOf(c).length ? `\n   该卡片${withM(c)}` : ''}\n   → 请据此执行，并用 board_reply 回复（to: "${t.id}"）`,
      );
      continue;
    }
    if (e.type === 'lane' && e.lane === a && 'paused' in e.patch) {
      const p = board.state.meta[a].paused;
      if (!said.has('@p')) {
        said.add('@p');
        todo.push(p ? '要求你暂停。请停止当前任务，调用 board_wait 等待' : '要求你继续执行');
        if (p) stop = true;
      }
      continue;
    }
    if (e.type === 'policy') {
      fyi.push(
        `调整了通知规则：“${TELL[e.k][0]}”类事项，${{ ask: '需事先确认', tell: '事后告知', mute: '仅作记录，无需告知' }[e.v]}`,
      );
      continue;
    }
    if (e.type === 'stance') {
      const v = stanceOf(board.state);
      if (!said.has('@s')) {
        said.add('@s');
        fyi.push(`此看板的关注级别调整为“${STANCE[v][0]}”：${STANCE[v][3].slice(0, 2).join('；')}`);
      }
      continue;
    }
    if (e.type === 'crit') {
      fyi.push(e.v ? `标准「${e.k}」暂不处理` : `标准「${e.k}」恢复处理`);
      continue;
    }
    if (e.type === 'link' && board.state.edges[e.id]) {
      const x = board.state.edges[e.id],
        f = board.state.cards[fruitOf(x)],
        c = board.state.cards[causeOf(x)];
      if (f && c && agentOf(f) === a)
        (x.rel === '依赖' || x.rel === '卡住' ? todo : fyi).push(
          x.rel === '依赖' || x.rel === '卡住'
            ? `${nm(f)}需等待${nm(c)}${isAsk(c) ? '决定' : '完成'}后执行`
            : `${nm(f)}参考${nm(c)}`,
        );
      continue;
    }
    const id = e.id || (e.card && e.card.id);
    if (id && !['okd', 'call', 'called', 'told', 'thread'].includes(e.type)) ids.add(id);
  }
  for (const id of ids) {
    const o = old(id),
      c = board.state.cards[id],
      mine = (x) => !x || agentOf(x) === a || readersOf(x, board.state).includes(a);
    if (!c) {
      if (o && mine(o)) {
        todo.push(`删除了「${what(o)}」${isTask(o) ? '，请停止执行' : ''}`);
        if (isTask(o)) stop = true;
      }
      continue;
    }
    if (c.kind === 'note' && o && o.kind === 'note') {
      // 便签挪个位置、换个大小和颜色，不算有话要说；挪到它旁边、改了字、添了图才算
      if (!mine(c)) continue;
      const M = diffM(o, c),
        came = !mine(o),
        txt = !same(o.text, c.text);
      if (!came && !txt && !M.add.length && !M.del.length) continue;
      ack.add(id);
      notes.add(id);
      if (came) {
        fyi.push(newNote(c));
        continue;
      }
      const L = [
        txt && `内容由${q1(str(o.text, 80) || '空')}改为${q1(str(c.text, 200) || '空')}`,
        M.add.length && withM(c, M.add, '新增'),
        M.del.length && `移除 ${tally(M.del)}`,
      ].filter(Boolean);
      fyi.push(`修改了便签${nm(c)}：${L.join('；')}`);
      continue;
    }
    ack.add(id);
    const own = agentOf(c) === a,
      to = own ? todo : fyi,
      free = Object.values(board.state.edges)
        .filter(
          (x) =>
            causeOf(x) === id &&
            board.state.cards[fruitOf(x)] &&
            openTask(board.state.cards[fruitOf(x)]) &&
            agentOf(board.state.cards[fruitOf(x)]) === a,
        )
        .map((x) => board.state.cards[fruitOf(x)]),
      go = free.length ? `。${free.slice(0, 4).map(nm).join('、')}请据此继续执行` : '';
    if (!o || (o.kind === 'note' && c.kind !== 'note')) {
      // 便签转成了任务、约束、决策，对它来说是新的一件
      if (c.kind === 'plan' && own)
        todo.push(
          `向你分配了一项任务：${nm(c)}：${c.title}${c.sub ? `。${str(c.sub, 200)}` : ''}${c.steps ? `。步骤：${stepsTxt(c.steps)}` : ''}${c.aim ? `。对应标准「${c.aim}」` : ''}${mediaOf(c).length ? '。' + withM(c) : ''}`,
        );
      else if (c.kind === 'constraint')
        todo.push(
          `新增约束${nm(c)}：${c.title}${c.why ? `（${str(c.why, 120)}）` : ''}${mediaOf(c).length ? '。' + withM(c) : ''}。请核对已完成和进行中的任务：不符合的需修改；修改后或本已符合，均用 board_reply 说明（to: "${c.id}"）`,
        );
      else if (c.kind === 'decision')
        todo.push(
          `作出决策${nm(c)}：${c.title}${c.why ? `（${str(c.why, 120)}）` : ''}${mediaOf(c).length ? '。' + withM(c) : ''}${go}`,
        );
      else if (c.kind === 'goal')
        todo.push(`设定目标：${c.title}${c.body ? `。${str(c.body, 200)}` : ''}${c.crit ? `。标准：${c.crit}` : ''}`);
      else if (c.kind === 'note' && mine(c)) {
        fyi.push(newNote(c));
        notes.add(id);
      }
      continue;
    }
    if (o.kind === 'question' && c.kind === 'decision') {
      const v = c.answer >= 0 && o.options ? o.options[c.answer] : null;
      if (own || free.length || c.by === a || board.agentIds.length < 2)
        todo.push(
          `答复了你的提问“${o.title}”：${v ? `选择“${v.label}”${v.detail ? `（${str(v.detail, 80)}）` : ''}` : `自行填写，${q1(c.title)}`} (${id})${go}`,
        );
      else fyi.push(`作出决策${nm(c)}：${c.title}`);
      continue;
    }
    if (o.kind === 'question' && c.kind === 'activity' && c.need) {
      todo.push(`已提供你所需的材料：${c.need.items.map((x) => x.t).join('、')}${go}`);
      continue;
    }
    if (o.need && c.need && c.need.items.some((x, i) => x.ok && !(o.need.items[i] || {}).ok)) {
      fyi.push(
        `已提供${nm(c)}中的“${c.need.items
          .filter((x, i) => x.ok && !(o.need.items[i] || {}).ok)
          .map((x) => x.t)
          .join('、')}”`,
      );
      continue;
    }
    if (agentOf(o) !== agentOf(c) && isTask(c)) {
      if (own)
        todo.push(
          `将${nm(c)}转交给你：${c.title}${(c.steps || []).some((s) => s.s === 'done') ? `。此前已完成${stepsTxt(c.steps.filter((s) => s.s === 'done'))}，请继续执行` : ''}`,
        );
      else if (agentOf(o) === a) todo.push(`${nm(c)}已转交给${nameOf(agentOf(c))}，请停止执行`);
      continue;
    }
    if (o.owner === 'user' && c.owner === a) {
      todo.push(`说明${nm(c)}并非其决定。该项已改为由你决定、待用户确认；如不确定请提问`);
      continue;
    }
    if (!own && !mine(c)) continue;
    let hit = false;
    const put1 = (L, t) => {
      L.push(t);
      hit = true;
    };
    if (c.status === 'paused' && o.status !== 'paused') {
      put1(to, `暂停了${nm(c)}。请停止执行，等待用户恢复`);
      if (own) stop = true;
    } else if (o.status === 'paused' && c.status !== 'paused' && openTask(c)) put1(to, `${nm(c)}可以继续执行`);
    if (c.parked && !o.parked) {
      put1(to, `搁置了${nm(c)}，请勿处理`);
      if (own && o.kind === 'activity') stop = true;
    } else if (!c.parked && o.parked) put1(to, `恢复了${nm(c)}，请安排执行`);
    if ((c.redo || 0) > (o.redo || 0)) put1(to, `要求重做${nm(c)}${c.kind === 'plan' ? '，按当前前提重新执行' : ''}`);
    else if (c.stale && !o.stale) put1(fyi, `${nm(c)}的前提已变化，暂不适用，重做后请用 board_result 提交新版本`);
    if ((c.again || 0) > (o.again || 0)) put1(to, `要求重试${nm(c)}`);
    if (o.ext && !c.ext) put1(to, `${nm(c)}所等待的内容已就绪，请继续执行`);
    if (board.log.slice(k0 + 1).some((e) => e.by === 'user' && e.op === 'nudge' && e.id === id))
      put1(to, `催办${nm(c)}：请用 board_update 更新当前进度`);
    if (c.kind === 'result' && c.review === 'ok' && o.review !== 'ok') put1(fyi, `认可了${nm(c)}`);
    if (c.kind === 'assumption' && c.status !== o.status)
      put1(
        c.status === 'rejected' ? todo : fyi,
        c.status === 'confirmed' ? `确认了你的假设${nm(c)}` : `否决了你的假设${nm(c)}。如未说明调整方式，请向其提问`,
      );
    if (o.suggest && !c.suggest)
      put1(
        fyi,
        `你对${nm(c)}的建议，用户${same(c[o.suggest.field], o.suggest.value) ? '已采纳' : '未采纳，维持原内容'}`,
      );
    const F = Object.keys(FIELD_ZH).filter((f) => !same(o[f], c[f]) && !['short', 'media', 'tone'].includes(f)),
      byUser = new Set(
        board.log
          .slice(k0 + 1)
          .filter(
            (e) => e.by === 'user' && (e.type === 'edit' || e.type === 'restore' || e.op === 'answer') && e.id === id,
          )
          .flatMap((e) => Object.keys(e.patch || e.card || {})),
      ),
      G = F.filter((f) => byUser.has(f));
    if (G.length && (own || mine(c)))
      put1(
        ['goal', 'constraint', 'decision'].includes(c.kind) || own ? todo : fyi,
        `修改了${nm(c)}：${G.slice(0, 4)
          .map((f) =>
            LIST_GET[f]
              ? `${FIELD_ZH[f]} ${listDiff(o[f], c[f], LIST_GET[f])}`
              : `${FIELD_ZH[f]}由${q1(str(o[f], 80) || '空')}改为${q1(str(c[f], 200) || '空')}`,
          )
          .join('；')}${['goal', 'constraint', 'decision'].includes(c.kind) ? '。请按新内容执行' : ''}`,
      );
    {
      const M = diffM(o, c);
      if (M.add.length && mine(c)) put1(to, `${nm(c)}${withM(c, M.add, '新增')}`);
    }
    if (
      c.kind === 'plan' &&
      o.kind === 'plan' &&
      !hit &&
      own &&
      board.log.slice(k0 + 1).some((e) => e.by === 'user' && e.type === 'relane' && e.id === id)
    ) {
      const n = board.state.lanes[a]
        .map((x) => board.state.cards[x])
        .filter((x) => x && x.kind === 'plan' && !x.parked)
        .findIndex((x) => x.id === id);
      fyi.push(`${nm(c)}调整至你的工作线第 ${n + 1} 位`);
    }
  }
  return {
    todo,
    fyi,
    mates,
    ack,
    stop,
    notes: notes.size,
    near: [...notes].filter((id) => agentOf(board.state.cards[id]) === a).length,
  }; // near：贴在它自己那行旁边的
}
const newNote = (c) => {
  const m = withM(c);
  return `新增便签${nm(c)}${c.text ? `：${q1(c.text)}${m ? '。' + m : ''}` : m ? '，' + m : ''}`;
};
/* 别的 agent 这段时间的动静，只挑和它有关的 */
function othersNews(a, k0) {
  const out = [],
    done = new Set();
  if (board.agentIds.length < 2) return out;
  for (let i = k0 + 1; i < board.log.length; i++) {
    const e = board.log[i],
      id = e.id || (e.card && e.card.id),
      c = id && board.state.cards[id];
    if (!board.agentIds.includes(e.by) || e.by === a || (id && done.has(id))) continue;
    const w = nameOf(e.by);
    if (e.type === 'place' && c && c.kind === 'decision') {
      done.add(id);
      out.push(`${w}作出决策${nm(c)}：${c.title}`);
    } else if (e.type === 'place' && c && c.kind === 'result') {
      done.add(id);
      out.push(`${w}提交了${nm(c)}：${str(c.look, 80)}`);
    } else if (
      e.type === 'update' &&
      c &&
      isTask(c) &&
      c.status === 'done' &&
      e.patch.status === 'done' &&
      (graphOf(board.state).down[id] || []).some((x) => agentOf(board.state.cards[x.id]) === a)
    ) {
      done.add(id);
      out.push(`${w}完成了${nm(c)}：${str(c.doneLine, 60)}。你的后续任务可以开始`);
    } else if (e.type === 'tell' && (['clash', 'out', 'gone'].includes(e.k) || (c && agentOf(c) === a)))
      out.push(`${w}告知：${str(mdPlain(e.text), 90)}`);
  }
  return out.slice(-5);
}
/* 拼成一段，接在每次回话的后面 */
function tail(a, k0, hints = [], again) {
  const N = newsFor(a, k0),
    O = othersNews(a, k0),
    L = [];
  if (hints.length) L.push('', '请修改以下内容，便于用户理解：', ...hints.map((x) => '- ' + x));
  if (N.todo.length)
    L.push(
      '',
      `用户有 ${N.todo.length} 项新操作，请据此执行${again ? '（执行过程中已附带过一次，已处理的无需重复）' : ''}：`,
      ...N.todo.map((x, i) => `${i + 1}. ${x}`),
    );
  if (N.mates.length) L.push('', '其他 agent 的消息：', ...N.mates.map((x, i) => `${i + 1}. ${x}`));
  if (N.fyi.length) L.push('', '用户的其他修改，供了解：', ...N.fyi.map((x) => '- ' + x));
  if (O.length) L.push('', '其他 agent 的动态：', ...O.map((x) => '- ' + x));
  return { text: L.join('\n'), ack: [...N.ack], todo: N.todo.length + N.mates.length, notes: N.notes, stop: N.stop };
}

/* ---------- 几句到处要用的话 ---------- */
const nextUp = (a) =>
  board.state.lanes[a]
    .map((id) => board.state.cards[id])
    .filter(
      (c) =>
        c &&
        c.kind === 'plan' &&
        !c.parked &&
        !c.ext &&
        agentOf(c) === a &&
        !(graphOf(board.state).wait[c.id] || []).length,
    )[0];
const doingOf = (a) =>
  Object.values(board.state.cards).filter((c) => c.kind === 'activity' && c.status === 'running' && agentOf(c) === a);
function wrapUp(a) {
  // 手上都做完了：还差什么
  if (Object.values(board.state.cards).some((c) => openTask(c) && agentOf(c) === a && !c.parked)) return '';
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    X = critsOf(g).map((t) => [t, critState(board.state, t)]),
    gap = X.filter((x) => x[1] && x[1].k === 'gap'),
    ask = Object.values(board.state.cards).filter((c) => isAsk(c) && agentOf(c) === a);
  return `\n你安排的任务均已完成。${gap.length ? `以下目标标准尚未说明是否达成：${gap.map((x) => `「${x[0]}」`).join('、')}。已达成的，用 board_result 再次提交并填写 meets；未达成的，用 board_plan 安排任务；不执行的，请告知用户。` : ''}${Object.values(board.state.cards).some((c) => c.kind === 'result' && agentOf(c) === a) ? '' : '尚未提交结果，请用 board_result 提交最重要的内容。'}${ask.length ? `仍有 ${ask.length} 个问题待用户决策，请用 board_wait 等待。` : gap.length ? '' : '如无其他任务，即可结束。'}`;
}
/* 说是在做却没做完的、他问了没人回的、等着他定的 */
function loose(a) {
  return {
    doing: doingOf(a),
    say: Object.values(board.state.threads).filter(
      (t) =>
        t.status === 'open' &&
        !t.gone &&
        !t.cardGone &&
        (last(t.msgs).by === 'user' || (between(t) && last(t.msgs).by !== a && t.to === a)) &&
        (t.to
          ? t.to === a
          : board.agentIds.length < 2 ||
            (t.card && board.state.cards[t.card] && agentOf(board.state.cards[t.card]) === a)),
    ),
    asks: Object.values(board.state.cards).filter((c) => isAsk(c) && agentOf(c) === a),
    left: Object.values(board.state.cards).filter(
      (c) => c.kind === 'plan' && openTask(c) && agentOf(c) === a && !c.parked && !c.ext,
    ),
  };
}
const ownN = (a) =>
    Object.values(board.state.cards).filter(
      (c) => ['decision', 'assumption'].includes(c.kind) && (c.owner || c.by) === a,
    ).length,
  doneBy = (a) =>
    Object.values(board.state.cards).filter(
      (c) => c.kind === 'activity' && c.status === 'done' && !c.dropped && agentOf(c) === a,
    ).length;
const helper = (o) => ({ id: nextId('t'), kind: 'plan', status: 'todo', ...o });
const mkSteps = (list, old?) =>
  arr(list)
    .map((x) => str(x, 60))
    .filter(Boolean)
    .slice(0, 30)
    .map((t, i) => {
      const o = (old || []).find((s) => key1(s.t) === key1(t));
      return { k: o ? o.k : 's' + (i + (old ? old.length : 0)), t, s: o ? o.s : 'todo' };
    });
/* 为目标里哪一条做的：写得不一样也认 */
function aimOf(t) {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    L = critsOf(g),
    k = str(t, 80);
  if (!k || !L.length) return null;
  const n = k.match(/^第?\s*([一二三四1-4])\s*条?$/);
  if (n) return L['一二三四'.indexOf(n[1]) >= 0 ? '一二三四'.indexOf(n[1]) : +n[1] - 1] || null;
  const s = L.map((x): [number, any] => [alike(x, k), x]).sort((a, b) => b[0] - a[0])[0];
  return s && s[0] >= 0.34 ? s[1] : null;
}

/* 嘴上说写完了、跑通了，看板上后面几件还挂着“没开始”：把它们点出来 */
const SAID =
  /[写做改弄搭画查跑测排理译](?:完|好|通)了|完成了|搞定|全过|都[^，。]{0,4}(?:好|完|过|行)了|已(?:全部|均)(?:完成|通过)|全部通过/;
const lag = (L) =>
  L.length
    ? `看板中仍标记为未开始的任务：${L.slice(0, 5).join('、')}${L.length > 5 ? ` 等 ${L.length} 项` : ''}。已完成的请标为 done 并写明达成的结果；正在执行的请标为 doing。`
    : '';

/* 它报的数已经够标准了，却还想再磨：让它先交一版。写成“95%–97.5%”的按低的那头算；有几个数的，信最后一个 */
const PCT = /(\d+(?:\.\d+)?)\s*%?\s*(?:[-–—~～到至]\s*(\d+(?:\.\d+)?)\s*)?%/g,
  FRAC = /(\d+)(?:\s*[-–—~～]\s*\d+)?\s*\/\s*(\d+)/g;
function enough(note) {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
    P = [...String(note).matchAll(PCT)].map((m) => [m.index, +m[1]]),
    F = [...String(note).matchAll(FRAC)]
      .filter((m) => +m[2] > 0 && +m[1] <= +m[2])
      .map((m) => [m.index, (+m[1] / +m[2]) * 100]),
    l = [...P, ...F].sort((a, b) => a[0] - b[0]).pop();
  if (!l) return '';
  for (const t of critsOf(g)) {
    const m = t.match(/(\d+(?:\.\d+)?)\s*%/),
      up = /至少|不低于|不少于|以上|达到|超过|到\s*\d/.test(t) && !/不(?:要|能|得)?超过|以内|以下|最多/.test(t);
    if (m && up && l[1] >= +m[1]) return t;
  }
  return '';
}

/* ---------- 工具：排活 ---------- */
const TOOL: Record<string, any> = {};
TOOL.board_plan = (a, x) => {
  const list = arr(x.tasks)
    .map((t) => (typeof t === 'string' ? { title: t } : t || {}))
    .filter((t) => str(t.title) || t.id);
  if (!list.length) return FAIL('tasks 为空。请填写 3 至 7 项，每项一个 title，为用户能够理解的一件事');
  const made = [],
    upd = [],
    hints = [],
    ref = {},
    lose = [];
  list.forEach((t, i) => {
    const title = str(t.title, 120),
      mine = (c) => openTask(c) && agentOf(c) === a;
    let c = t.id
      ? findCard(t.id, mine, a)
      : Object.values(board.state.cards).find(
          (c) => mine(c) && (key1(c.title) === key1(title) || twin(c.title, title) > 0.86),
        );
    const aim = aimOf(t.for);
    if (
      t.for &&
      !aim &&
      !Object.values(board.state.cards).some((c) => c.kind === 'constraint' && alike(c.title, str(t.for, 80)) > 0.5) &&
      critsOf(Object.values(board.state.cards).find((c) => c.kind === 'goal')).length
    )
      lose.push(str(t.for, 30));
    if (c) {
      const p: Record<string, any> = {},
        steps = arr(t.steps);
      if (title && title !== c.title) {
        p.title = title;
        p.short = shortOf(t.short, title);
      }
      Object.assign(p, iconOf(t, c));
      if (steps.length && stepsTxt(c.steps) !== steps.map((s) => str(s, 60)).join('、'))
        p.steps = mkSteps(steps, c.steps);
      if (t.note) p.sub = str(t.note, 400);
      if (t.detail) p.detail = str(t.detail, 6000);
      if (aim) p.aim = aim;
      if (Object.keys(p).length) asAgent.update(a, c.id, p);
      upd.push(c);
    } else {
      c = helper({
        lane: a,
        agent: a,
        title,
        short: shortOf(t.short, title),
        ...iconOf(t),
        ...(arr(t.steps).length ? { steps: mkSteps(t.steps) } : {}),
        ...(t.note ? { sub: str(t.note, 400) } : {}),
        ...(t.detail ? { detail: str(t.detail, 6000) } : {}),
        ...(aim ? { aim } : {}),
      });
      asAgent.place(a, c);
      c = board.state.cards[c.id];
      made.push(c);
    }
    ref[key1(title)] = c.id;
    ref[String(i + 1)] = c.id;
    if (t.id) ref[key1(t.id)] = c.id;
    hints.push(['title', c.title, `（在 board_plan 中以 id "${c.id}" 重新提交）`]);
  });
  list.forEach((t, i) => {
    const me = ref[String(i + 1)];
    for (const w of arr(t.after)) {
      const r = str(w, 120),
        o = board.state.cards[ref[key1(r)]] || findCard(r, (c) => isTask(c) || c.kind === 'question');
      if (o && o.id !== me && !board.state.edges[eid(me, o.id)] && !reaches(board.state, o.id, me))
        asAgent.link(a, me, o.id, isAsk(o) ? '依据' : '依赖');
    }
  });
  const n = Object.values(board.state.cards).filter((c) => c.kind === 'plan' && agentOf(c) === a).length,
    f = nextUp(a),
    H = lint(hints);
  if (lose.length)
    H.push(
      `“${lose[0]}”与目标中的任何标准均不对应。现有标准：${critsOf(
        Object.values(board.state.cards).find((c) => c.kind === 'goal'),
      )
        .map((t) => `「${t}」`)
        .join('')}`,
    );
  if (made.length > 8)
    H.unshift(`一次安排了 ${made.length} 项，数量过多，不便查看。请将细小任务合并为同一项的 steps，保留 3 至 7 项`);
  return {
    text: `${made.length ? `已安排 ${made.length} 项：${made.map((c) => `${c.id}「${c.short}」`).join('、')}` : ''}${upd.length ? `${made.length ? '；' : ''}已修改 ${upd.length} 项：${upd.map((c) => c.id).join('、')}` : ''}。${f && !doingOf(a).length ? `\n开始执行第一项时，请调用 board_update（task: "${f.id}", status: "doing"）。` : ''}`,
    hints: H.slice(0, 2),
    n,
  };
};

/* ---------- 工具：更新手上的活 ---------- */
const DOES = {
  doing: /^(doing|in[_ -]?progress|running|start(ed)?|working|active|进行中|开始|在做)$/i,
  done: /^(done|complete[d]?|finish(ed)?|success|已?完成|做完了?)$/i,
  failed: /^(fail(ed)?|error|broken|出错|失败)$/i,
  waiting: /^(wait(ing)?|blocked|pending[_ ]external|on[_ ]hold|paused?|等待|等外面)$/i,
  dropped: /^(drop(ped)?|cancel(l?ed)?|skip(ped)?|abandon(ed)?|不做了?|取消)$/i,
  todo: /^(todo|to[_ ]do|pending|queued|待做|没开始)$/i,
};
TOOL.board_update = (a, x) => {
  let c = findCard(x.task ?? x.id, isTask, a),
    fresh = false;
  const st0 = str(x.status, 30),
    st1 = Object.keys(DOES).find((k) => DOES[k].test(st0)) || '';
  if (st0 && !st1) return FAIL(`status 仅支持 doing、done、failed、waiting、dropped，不支持“${st0}”`);
  if (!c) {
    const t = str(x.title || x.task || x.id, 120),
      mine = Object.values(board.state.cards).filter((k) => openTask(k) && agentOf(k) === a),
      near = Object.values(board.state.cards).find((k) => isTask(k) && agentOf(k) === a && twin(k.title, t) > 0.6);
    if (near) c = near;
    else if (!t || /^#?[a-z]{1,2}\d+$/i.test(t))
      return FAIL(
        `不存在任务“${t || '空'}”。你的任务有：${mine.map((k) => `${k.id}「${what(k)}」`).join('、') || '暂无任务，请先调用 board_plan'}`,
      );
    else {
      const n = helper({
        lane: a,
        agent: a,
        title: t,
        short: shortOf(x.short, t),
        ...iconOf(x),
        ...(arr(x.steps).length ? { steps: mkSteps(x.steps) } : {}),
        ...(aimOf(x.for) ? { aim: aimOf(x.for) } : {}),
      });
      asAgent.place(a, n);
      c = board.state.cards[n.id];
      fresh = true;
    }
  }
  const id = c.id,
    who = agentOf(c);
  if (who !== a) {
    if (HOST.online(who))
      return FAIL(
        `${nm(c)}由${nameOf(who)}负责，且该 agent 在线。如需修改其任务，请用 board_tell 告知用户（kind: "clash"）`,
      );
    asAgent.file(a, id, a);
  }
  const uPaused = c.status === 'paused' || (board.state.meta[a] || {}).paused;
  if (uPaused && st1 !== 'done')
    return FAIL(`用户已暂停${c.status === 'paused' ? nm(c) : '你'}，请停止执行，调用 board_wait 等待`);
  if (c.parked && st1 !== 'done') return FAIL(`用户已搁置${nm(c)}，请勿处理，执行其他任务`);
  let met = '';
  const again = c.status === 'done' && st1 === 'doing',
    p: Record<string, any> = {},
    hints = [],
    now = Date.now(),
    mineEdit = (f) => !(c.edited && c.edited.fields.includes(f)),
    sug = [];
  let line = '',
    more = '';
  if (x.title && !fresh) {
    const t = str(x.title, 120);
    if (mineEdit('title')) {
      p.title = t;
      p.short = shortOf(x.short, t);
    } else sug.push(['title', t]);
  } else if (x.short && mineEdit('title')) p.short = shortOf(x.short, c.title);
  Object.assign(p, iconOf(x, c));
  if (arr(x.steps).length && !fresh) p.steps = mkSteps(x.steps, c.steps);
  if (x.detail) p.detail = str(x.detail, 6000);
  if (x.for && aimOf(x.for)) p.aim = aimOf(x.for);
  if (x.note) {
    if (st1 === 'done' || (c.kind === 'plan' && st1 !== 'doing')) p.sub = you(x.note, 400);
    else p.metric = you(x.note, 120);
  }
  const step = str(x.step, 60),
    start = st1 === 'doing' || (!st1 && step && c.kind === 'plan'),
    first = c.kind === 'plan';
  let steps = clone(p.steps || c.steps || []);
  if ((start || (step && !['done', 'failed', 'dropped', 'todo'].includes(st1))) && (c.status !== 'done' || again)) {
    let k = -1;
    if (step) {
      k = steps.findIndex((s) => key1(s.t) === key1(step));
      if (k < 0) {
        const m = steps.map((s, i) => [alike(s.t, step), i]).sort((p, q) => q[0] - p[0])[0];
        if (m && m[0] >= 0.5) k = m[1];
      }
      if (k < 0) {
        const at = steps.findIndex((s) => s.s !== 'done'),
          i = at < 0 ? steps.length : steps[at].s === 'run' ? at + 1 : at;
        steps.splice(i, 0, { k: uid('s'), t: step, s: 'todo' });
        k = i;
      }
    } else k = steps.findIndex((s) => s.s !== 'done');
    if (again && k < 0) {
      steps.push({ k: uid('s'), t: shortT(str(x.note, 60) || '继续修改', 14), s: 'todo' });
      k = steps.length - 1;
    }
    steps.forEach((s, i) => {
      s.s = i < k ? 'done' : i === k ? 'run' : s.s === 'done' ? 'done' : 'todo';
    });
    const dn = steps.filter((s) => s.s === 'done').length;
    Object.assign(p, {
      kind: 'activity',
      status: 'running',
      quietAt: null,
      gone: null,
      ext: null,
      waitFor: null,
      error: null,
      blockedText: null,
      focus: now,
      ...(first || again ? { started: now } : {}),
      ...(again ? { finished: null, doneLine: null, doneWarn: false, dropped: null, redo: (c.redo || 0) + 1 } : {}),
      ...(steps.length
        ? { steps, progress: +(dn / steps.length).toFixed(3), frac: 0, stepNote: steps[k] ? steps[k].t : '收尾工作' }
        : { stepNote: step || c.stepNote || '开始', progress: c.progress || 0 }),
    });
    line = again
      ? `${nm(c)}已重新打开，修改后请再次标为 done`
      : first
        ? `${nm(c)}已开始`
        : !step && x.note
          ? `${nm(c)}已更新`
          : `${nm(c)}进行至“${p.stepNote}”`;
    const o = doingOf(a).filter((y) => y.id !== id);
    if (first && o.length)
      more = `\n你同时有 ${o.length + 1} 项任务进行中。建议完成一项后再开始下一项，便于用户跟进：${o.map(nm).join('、')}`;
    if (first && !steps.length) more += '\n请补充 steps（2 至 6 步，每步数个字），便于用户了解进度。';
  }
  if (st1 === 'done') {
    const out = str(x.outcome || x.result || x.note, 200);
    if (!out || HOLLOW.test(out))
      return FAIL(
        `标为完成时需填写达成的结果（outcome），面向未了解过程的读者。例：“8,214 张中 8,190 张归类正确，24 张无日期的单独存放”。${out ? `“${out}”没有提供有效信息` : ''}`,
      );
    Object.assign(p, {
      kind: 'activity',
      status: 'done',
      progress: 1,
      frac: 0,
      finished: now,
      doneLine: you(out, 200),
      metric: null,
      quietAt: null,
      gone: null,
      ext: null,
      waitFor: null,
      error: null,
      ...(c.started ? {} : { started: now }),
      ...(steps.length ? { steps: steps.map((s) => ({ ...s, s: 'done' })) } : {}),
    });
    if (!x.outcome) delete p.sub;
    hints.push(['outcome', out, `（board_update task: "${id}", outcome: "…"）`]);
    line = `${nm(c)}已完成`;
  }
  if (!st1 && c.kind === 'activity' && c.status === 'done' && x.outcome) {
    const out = str(x.outcome, 200);
    if (HOLLOW.test(out)) return FAIL(`“${out}”没有提供有效信息。请写明具体变化，并附上数字`);
    p.doneLine = you(out, 200);
    hints.push(['outcome', out, `（board_update task: "${id}", outcome: "…"）`]);
    line = `${nm(c)}的结果说明已更新`;
  }
  if (st1 === 'failed') {
    const why = str(x.reason || x.note || x.outcome, 400);
    if (!why) return FAIL('标为失败时需填写原因（reason）：尝试了哪些方法、失败在何处，用一句话向用户说明');
    if (steps.length) {
      const k = steps.findIndex((s) => s.s !== 'done');
      if (k >= 0) steps[k].s = 'fail';
    }
    Object.assign(p, {
      kind: 'activity',
      status: 'failed',
      error: you(why, 400),
      tries: (c.tries || 0) + 1,
      quietAt: null,
      ...(steps.length ? { steps } : {}),
      ...(c.started ? {} : { started: now }),
    });
    line = `${nm(c)}已标为失败，用户可见`;
    more = '\n如需用户选择处理方式，请用 board_ask 提供选项。';
  }
  if (st1 === 'waiting') {
    const w = str(x.waiting_for || x.reason || x.note, 120);
    if (!w)
      return FAIL('请在 waiting_for 中填写等待的对象，例：“苹果审核”“训练完成”。等待用户决策的事项请用 board_ask');
    const eta = x.back_at ? (parseWhen(str(x.back_at, 40)) || {}).at || Date.parse(x.back_at) || 0 : 0;
    Object.assign(p, {
      ext: { who: w, what: '', since: now, ...(eta ? { eta } : {}) },
      ...(c.kind === 'activity' ? { status: 'waiting' } : {}),
    });
    line = `${nm(c)}已标为等待：${w}`;
    more = '\n等待期间请执行其他任务。';
  }
  if (st1 === 'dropped') {
    const why = str(x.reason || x.note || x.outcome, 200);
    if (!why) return FAIL('取消任务需填写原因（reason）');
    Object.assign(p, {
      kind: 'activity',
      status: 'done',
      progress: 1,
      finished: now,
      doneLine: '已取消：' + why.replace(/^不用做了[:：]?/, ''),
      dropped: true,
      quietAt: null,
      ext: null,
    });
    line = `${nm(c)}已取消`;
  }
  if (st1 === 'todo') {
    Object.assign(p, requeue(c));
    line = `${nm(c)}已恢复排队`;
  }
  if (c.status === 'done' && step && !st1 && !x.outcome)
    return FAIL(`${nm(c)}已完成。如需继续修改，请用 status: "doing" 重新打开，或用 board_plan 新增任务`);
  {
    const now1 = board.state.cards[id],
      q = Object.fromEntries(Object.entries(p).filter(([k, v]) => !same(now1[k], v))),
      K = Object.keys(q),
      front = !doingOf(a).some((y) => y.id !== id && (y.focus || 0) > (now1.focus || 0));
    if (K.length && !(K.length === 1 && K[0] === 'focus' && front)) asAgent.update(a, id, q);
  } // 和看板上一样的不再记一遍：页面每收到一条都要重画
  for (const [f, v] of sug) {
    asAgent.suggest(a, uid('sg'), id, f, v, str(x.reason || x.note, 80) || '表述更清晰');
    more += '\n该标题由用户修改过，已转为建议，待用户采纳后生效。';
  }
  if (p.title) hints.push(['title', p.title, `（board_update task: "${id}", title: "…"）`]);
  else if (fresh) hints.push(['title', c.title, `（board_update task: "${id}", title: "…"）`]);
  if (st1 === 'done' || st1 === 'dropped') {
    const f = nextUp(a),
      held = (graphOf(board.state).down[id] || [])
        .map((y) => board.state.cards[y.id])
        .filter((y) => openTask(y) && agentOf(y) !== a);
    if (f) more += `\n下一项为${nm(f)}，开始执行时请调用 board_update（task: "${f.id}", status: "doing"）。`;
    else more += wrapUp(a);
    if (st1 === 'done' && doneBy(a) === 1 && !ownN(a) && !c.redo)
      more +=
        '\n执行此项时是否代用户作出过选择（重复项如何计算、缺失项如何处理、采用哪种方案）？如有，请分别用 board_decide 记录，用户不同意时可更改；如无则无需记录。';
    if (held.length)
      more += `\n${held
        .map((y) => nameOf(agentOf(y)))
        .filter((n, i, L) => L.indexOf(n) === i)
        .join('、')}正在等待此项，现已可以开始。`;
  }
  if (
    x.note &&
    !['done', 'dropped', 'failed'].includes(st1) &&
    SAID.test(str(x.note, 400)) &&
    board.state.cards[id].status === 'running'
  ) {
    const t = lag(loose(a).left.map(nm));
    if (t) more += '\n' + t;
  }
  if (
    x.note &&
    !['dropped', 'failed'].includes(st1) &&
    !Object.values(board.state.cards).some((c) => c.kind === 'result' && agentOf(c) === a && !c.stale)
  ) {
    const t = enough(str(x.note, 400));
    if (t) {
      more += `\n「${t}」已达到标准。请先用 board_result 提交一版供用户查看，尚未完成时填写 finished: false；如需继续改进，提交后再进行。`;
      met = t;
    }
  }
  return {
    text: (line || (Object.keys(p).length ? `${nm(c)}已更新` : `${nm(c)}没有变化：未发现需要修改的内容`)) + '。' + more,
    hints: lint(hints),
    id,
    ...(met ? { met } : {}),
  };
};

/* ---------- 工具：交结果 ---------- */
const READABLE =
  /\.(?:md|markdown|txt|html?|pdf|csv|tsv|xlsx?|docx?|pptx?|png|jpe?g|gif|webp|svg|key|numbers|pages|mp4|mov|mp3|wav)$/i; // 用户自己会打开的那几种
/* “23 笔（占三成）”：格子里只留数，括号里的挪到说明 */
const splitPar = (s) => {
  const m = s.match(/^(.+?)\s*[（(]([^（）()]+)[）)]\s*$/);
  return m ? [m[1].trim(), m[2].trim()] : [s, ''];
};
/* 单位一样、差得不离谱，才写涨跌；不然写“原来多少” */
const unitOf = (s) => String(s).replace(/[\d.,\s+\-−]/g, ''),
  b0 = (s) => s != null && s !== '';
const num1 = (v) => {
  const m = String(v)
    .replace(/,/g, '')
    .match(/-?\d+(?:\.\d+)?/);
  return m ? +m[0] : null;
};
TOOL.board_result = (a, x) => {
  const none = (v) => /^(?:没有?|无|暂无|没有问题|不适用|none|n\/?a|-)[。.!！]?$/i.test(str(v, 40));
  for (const f of ['doubt', 'checked']) if (x[f] && none(x[f])) x = { ...x, [f]: '' }; // 写“没有”等于没写
  const title = str(x.title, 120),
    look = you(x.takeaway || x.look || x.summary, 400);
  if (!title || !look) return FAIL('需填写 title（结果名称，数个字）和 takeaway（最重要的一句，结论在前）');
  let src = findCard(x.task, isTask, a) || (x.task ? null : doingOf(a)[0] || null);
  if (x.task && !src && !/^#?[a-z]{1,2}\d+$/i.test(str(x.task))) {
    const tt = str(x.task, 120),
      n = helper({ lane: a, agent: a, title: tt, short: shortOf(x.short, tt) });
    asAgent.place(a, n);
    src = board.state.cards[n.id];
  } // 没排过就当场建一件
  if (x.task && !src) return FAIL(`不存在任务“${str(x.task, 40)}”。如不属于任何任务，请勿填写 task`);
  const M = arr(x.numbers)
    .map((m) =>
      typeof m === 'string'
        ? { name: (m.split(/[:：=]/)[0] || m).trim(), value: (m.split(/[:：=]/)[1] || '').trim() }
        : m || {},
    )
    .filter((m) => str(m.name) && str(m.value) !== '')
    .slice(0, 12)
    .map((m) => {
      const [v, n1] = splitPar(str(m.value, 80)),
        [k1, n2] = wide(str(m.name, 60)) > 8 ? splitPar(str(m.name, 60)) : [str(m.name, 60), ''];
      return { ...m, name: k1, value: v.slice(0, 24), note: [n2, n1, str(m.note, 120)].filter(Boolean).join('；') };
    })
    .map((m) => {
      const v = str(m.value, 24),
        b = m.before != null && m.before !== '' ? num1(m.before) : null,
        n = num1(v),
        dp = Math.min(3, Math.max(...[String(n), String(b)].map((s) => (s.split('.')[1] || '').length))),
        cmp = b !== null && n !== null && b !== 0 && n / b > 0.2 && n / b < 5 && unitOf(v) === unitOf(m.before),
        d = cmp ? +(n - b).toFixed(dp) : 0,
        nt = [b0(m.before) && !cmp ? `原为 ${str(m.before, 40)}` : '', str(m.note, 120)].filter(Boolean).join('；');
      return {
        k: str(m.name, 24),
        v,
        ...(d ? { d: (d > 0 ? '+' : '') + d } : {}),
        ...(nt ? { note: nt } : {}),
        ...(yes(m.bad) ? { bad: 1 } : {}),
      };
    });
  const gl = critsOf(Object.values(board.state.cards).find((c) => c.kind === 'goal')),
    met = [...new Set(arr(x.meets).map(aimOf).filter(Boolean))];
  const F0 = arr(x.files)
      .map((f) => str(f, 400))
      .filter(Boolean)
      .slice(0, 24),
    F = F0.filter((f) => READABLE.test(f)).slice(0, 12),
    code = F0.filter((f) => !READABLE.test(f)),
    got = F.map((f) => HOST.file(f)),
    lost = F.filter((f, i) => !got[i]);
  const more1 = [str(x.detail, 12000), code.length ? `修改的文件：${code.join('、')}` : '']
      .filter(Boolean)
      .join('\n\n'),
    body = {
      title,
      short: shortOf(x.short, title),
      ...iconOf(x),
      look,
      summary: str(x.summary, 1200) === str(x.takeaway, 400) ? '' : you(x.summary),
      ...(more1 ? { detail: more1 } : {}),
      ...(x.text ? { out: str(x.text, 1500) } : {}),
      ...(x.checked ? { checked: you(x.checked, 400) } : {}),
      ...(x.doubt ? { doubt: you(bareDoubt(String(x.doubt)), 400) } : {}),
      ...(met.length ? { meets: met } : {}),
      ...(M.length ? { metrics: M } : {}),
      ...(got.some(Boolean)
        ? { files: got.filter(Boolean).map((g) => g.name), paths: got.filter(Boolean).map((g) => g.path) }
        : {}),
    };
  const old =
    Object.values(board.state.cards).find(
      (c) => c.kind === 'result' && agentOf(c) !== a && !HOST.online(agentOf(c)) && key1(c.title) === key1(title),
    ) ||
    Object.values(board.state.cards).find(
      (c) =>
        c.kind === 'result' &&
        agentOf(c) === a &&
        (c.stale ||
          key1(c.title) === key1(title) ||
          (src && board.state.edges[eid(src.id, c.id)] && twin(c.title, title) > 0.5)),
    );
  let id;
  if (old) {
    id = old.id;
    for (const f of ['checked', 'doubt'])
      if (old[f] && !body[f] && old.look !== look) body[f] = old[f].startsWith('上一版') ? old[f] : '上一版：' + old[f]; // 核对说的是哪一版，别混
    if (old.iconMine) delete body.icon;
    asAgent.update(a, id, { ...body, stale: false, review: 'pending', rev: (old.rev || 1) + 1 });
  } else {
    id = nextId('r');
    asAgent.place(a, { id, kind: 'result', lane: a, review: 'pending', ...body }, src ? { after: src.id } : null);
    if (src) asAgent.link(a, src.id, id, '产出');
  }
  let more = '';
  if (src && openTask(src) && !('finished' in x && !yes(x.finished))) {
    const r = TOOL.board_update(a, {
      task: src.id,
      status: 'done',
      outcome: str(x.outcome, 200) || `结果见「${what(board.state.cards[id])}」`,
    });
    more = r.error ? '' : `\n${r.text}`;
  } else if (!src) more = wrapUp(a);
  /* 他要的是一份能看的东西，结果里却没说在哪看 */
  const thing = (`${title} ${src ? src.title : ''} ${met.join(' ')}`.match(
      /[月周日年]报|报告|报表|讲稿|稿子|文案|图表|网页|页面|幻灯片|名单|清单|群消息|一页|手册|说明书/,
    ) || [])[0],
    where = thing && !got.some(Boolean) && !x.text && !(old && (old.files || old.out)) && !(old && old.rev > 1);
  const H = lint([
    ['title', title, ''],
    ['takeaway', look, `（以相同 title 再次提交即可修改）`],
    ...M.map((m) => ['label', m.k, '']),
  ]); /* 前面写过的数，后来变了：提醒它回去改 */
  const clash = M.map((m) => {
    const u = (m.v.match(/[A-Za-z]{2,}$/) || m.k.match(/[A-Za-z]{2,}$/) || [])[0];
    if (!u) return null;
    const ok = [num1(m.v), ...(m.d ? [+(num1(m.v) - parseFloat(m.d)).toFixed(3)] : [])];
    for (const c of Object.values(board.state.cards)) {
      if (c.kind !== 'activity' || c.status !== 'done' || agentOf(c) !== a || !c.doneLine) continue;
      const seen1 = [...c.doneLine.matchAll(new RegExp(`(\\d[\\d.,]*)\\s*${u}`, 'gi'))].map((z) => num1(z[1]));
      const bad = seen1.find((z) => !ok.includes(z));
      if (bad !== undefined && !ok.some((z) => seen1.includes(z)))
        return `${nm(c)}中的“${bad} ${u}”与本次的 ${m.v} 不一致，请用 board_update 修改其 outcome`;
    }
    return null;
  }).find(Boolean);
  if (clash) H.push(clash);
  const fat = M.find((m) => wide(m.v) > 9);
  if (fat) H.push(`数值“${fat.v}”过长，请仅填写一个数值，说明写入 note；用于对比的两个数值请拆为两项`);
  const far = x.doubt
    ? null
    : arr(x.numbers)
        .map((m) => {
          const n = num1(m && m.value),
            b = m && b0(m.before) ? num1(m.before) : null;
          return n && b && (n / b >= 1.3 || n / b <= 0.7)
            ? [str(m.name, 20), Math.round(Math.abs(n / b - 1) * 100)]
            : null;
        })
        .find(Boolean);
  if (far)
    H.unshift(
      `“${far[0]}”相差 ${far[1]}%，差异较大，请先核实。在原始数据中检查三项：是否重复计入同一记录、是否混入测试数据、两方计算方式是否一致。核实结果写入 doubt，并以相同 title 再次提交`,
    );
  else if (M.length && !(x.checked && x.doubt))
    H.push(
      `请补充 ${x.checked ? 'doubt：最可能使结论不成立的因素，以及是否已查证' : 'checked（核对方式）和 doubt（最可能出错之处，以及是否已查证）'}。用户据此判断结果是否可信（以相同 title 再次提交即可修改）`,
    );
  if (where && !lost.length)
    H.unshift(
      `未说明用户所需的“${thing}”在何处查看。请保存为文件并写入 files，内容较短时将原文写入 text，避免要求用户自行运行命令（以相同 title 再次提交）`,
    );
  if (lost.length) H.push(`未找到文件“${lost[0]}”，请填写相对项目文件夹的路径`);
  /* 这个月还没过完，就拿来跟整月比：掉得再多也不能信 */
  const said1 = [look, body.summary, body.out, ...M.map((m) => `${m.k} ${m.note || ''}`)].join(' '),
    mo = new Date().getMonth() + 1,
    left = new Date(new Date().getFullYear(), mo, 0).getDate() - new Date().getDate();
  if (
    left > 1 &&
    new RegExp(`(?:^|\\D)${mo}\\s*月`).test(said1) &&
    /[降跌掉涨减少增多].{0,12}\d[\d.]*\s*%|[-−+]\d[\d.]*\s*%|环比|比上个?月|比\s*\d+\s*月/.test(said1) &&
    !/日均|每天|天均|一天|平均|截至|没过完|没满月|到\s*\d+\s*[号日]|前\s*\d+\s*天/.test(
      said1 + (body.doubt || '') + (body.checked || ''),
    )
  )
    H.unshift(
      `${mo} 月尚未结束，与整月比较会高估降幅。请确认数据截止日期，并将两方均换算为日均值后重新计算（以相同 title 再次提交）`,
    );
  /* 换一版时把“改了什么”写成了结论：几天后回来看，等于没说 */
  if (
    old &&
    /^(?:已经?|又|再|重新)?(?:按|照|根据).{0,14}(?:改|删|压|换|补)|^(?:已经?|又|再|重新)?(?:删|改|压|换|补|更新|调整|重写|修正|精简|缩)/.test(
      look,
    )
  )
    H.unshift(
      'takeaway 写的是“修改内容”。未跟进的读者需要看到结论，请在此处写明结论，修改内容写入 summary（以相同 title 再次提交）',
    );
  /* 他限了字数：看板替他数 */
  const cap = body.out ? capOf(board.state, `${title} ${src ? src.title : ''}`) : null,
    nz = cap ? zi(body.out) : 0;
  if (cap && nz > cap.n)
    H.unshift(`原文含标点共 ${nz} 个字，用户要求为「${cap.t}」。请精简至 ${cap.n} 个字以内，并以相同 title 再次提交`);
  return {
    text: `${old ? `${nm(board.state.cards[id])}已更新为第 ${board.state.cards[id].rev} 版` : `已提交：${nm(board.state.cards[id])}`}，用户可见。${more}`,
    hints: H.slice(0, 2),
    id,
  };
};

/* ---------- 工具：问用户 ---------- */
TOOL.board_ask = (a, x) => {
  const title = str(x.question || x.title, 200),
    need = arr(x.need)
      .map((n) =>
        typeof n === 'string'
          ? { t: str(n, 80) }
          : { t: str(n.item || n.t || n.title, 80), ...(n.hint || n.d ? { d: str(n.hint || n.d, 160) } : {}) },
      )
      .filter((n) => n.t),
    opts = arr(x.options)
      .map((o) => (typeof o === 'string' ? { label: o } : o || {}))
      .filter((o) => str(o.label || o.title));
  if (!title) return FAIL('question 为空。请用一句话写明需要用户决策的事项');
  if (!need.length && opts.length < 2)
    return FAIL(
      '需提供 2 至 4 个选项（options），每个填写 label 和 detail（选择后的影响），并标注推荐项。需要用户提供材料时请使用 need',
    );
  const same1 = Object.values(board.state.cards).find(
      (c) => isAsk(c) && agentOf(c) === a && twin(c.title, title) > 0.7,
    ),
    blocks = arr(x.blocks)
      .map((b) => findCard(b, openTask, a))
      .filter(Boolean),
    rec = opts.findIndex((o) => yes(o.recommended ?? o.rec));
  if (stanceOf(board.state) === 'free' && !need.length && !yes(x.must) && !blocks.some((b) => agentOf(b) !== a))
    return FAIL(
      '用户已将此看板设为自主推进，不影响其他任务的事项无需提问。请按你推荐的方案决定，并用 board_decide 记录理由。确需用户决定的（产生费用、不可撤销、对外），加 must: true 后重新提问',
    );
  const short = shortOf(x.short, title.replace(/[?？]$/, '')),
    body = {
      short,
      title: /[?？]$/.test(title) || need.length ? title : title + '？',
      context: youAll(x.background || x.context),
      stuck: [a],
      blocks: blocks.map((b) => b.id),
      options: need.length
        ? []
        : opts.slice(0, 6).map((o, i) => {
            const label =
              str(o.label || o.title, 60)
                .replace(/[（(]?推荐[）)]?/g, '')
                .trim() || str(o.label, 60);
            return {
              label,
              detail: str(o.detail || o.description, 160),
              ...(i === rec || (rec < 0 && /推荐/.test(str(o.label))) ? { rec: true } : {}),
              decision: `${short}：${label}`,
              short: wide(label) <= 10 ? label : shortT(label, 9),
              why: str(o.detail || o.description, 160),
            };
          }),
      ...(need.length
        ? { need: { items: need, ...(x.where ? { where: str(x.where, 160) } : {}), done: '已提供：' + short } }
        : {}),
    };
  let id;
  if (same1) {
    id = same1.id;
    asAgent.update(a, id, body);
  } else {
    id = nextId('q');
    const at = blocks[0] || doingOf(a)[0];
    asAgent.place(a, { id, kind: 'question', lane: a, status: 'open', ...body }, at ? { after: at.id } : null);
  }
  for (const b of blocks) {
    if (!board.state.edges[eid(id, b.id)]) asAgent.link(a, id, b.id, '卡住');
    if (b.status === 'running') asAgent.update(a, b.id, { status: 'waiting', waitFor: id });
  }
  const other = nextUp(a) || doingOf(a).find((c) => !blocks.includes(c)),
    n = Object.values(board.state.cards).filter((c) => isAsk(c) && agentOf(c) === a).length,
    H = lint([['question', body.title, ''], ...body.options.map((o) => ['label', o.label, ''])]).map(
      (h) => h + `（再次提出相同问题即可修改）`,
    );
  if (!body.context) H.push('请补充 background：未跟进者作答前需要了解的信息');
  if (!need.length && !body.options.some((o) => o.rec)) H.push('请标注推荐项（recommended: true），供用户参考');
  if (n > 3) H.unshift(`当前有 ${n} 个问题待答复，数量较多。可自行决定的请用 board_decide，仅保留最重要的问题`);
  return {
    text: `${same1 ? '问题已更新' : '问题已提交'}：${nm(board.state.cards[id])}。用户将在页面上看到。\n${other ? `等待期间，请先执行不受影响的${nm(other)}。` : '如无其他任务，请调用 board_wait 等待。'}`,
    hints: H.slice(0, 2),
    id,
  };
};

/* ---------- 工具：自己定的，记下来 ---------- */
TOOL.board_decide = (a, x) => {
  const title = you(x.title || x.decision, 160),
    why = you(x.why, 600);
  if (!title || (!why && !yes(x.from_user))) return FAIL('需填写 title（决定内容）和 why（理由）');
  if (yes(x.from_user)) {
    const rule = yes(x.rule),
      had = Object.values(board.state.cards).find(
        (c) =>
          ['decision', 'constraint'].includes(c.kind) &&
          c.status !== 'superseded' &&
          twin(c.title, title) > (byAgent(c) ? 0.8 : 0.55),
      );
    if (had && !byAgent(had)) return { text: `已有该记录：${nm(had)}`, hints: [], id: had.id };
    const rep = x.replaces
        ? findCard(x.replaces, (c) => ['decision', 'constraint', 'assumption'].includes(c.kind))
        : had || null,
      id = nextId(rule ? 'c' : 'd');
    asAgent.place(a, {
      id,
      kind: rule ? 'constraint' : 'decision',
      lane: rule ? 'anchor' : 'decision',
      owner: 'user',
      title,
      short: shortOf(x.short, title),
      ...iconOf(x),
      why: cause(why) || '由你在对话中提出',
      origin: '由你在对话中提出',
      ...(rule ? {} : { status: 'active', decidedAt: Date.now() }),
    });
    if (rep && rep.kind !== 'constraint') {
      asAgent.update(a, rep.id, { status: 'superseded', supersededBy: id });
      asAgent.link(a, id, rep.id, '取代');
    }
    for (const t of arr(x.affects)) {
      const c = findCard(t, isTask);
      if (c && !board.state.edges[eid(id, c.id)]) asAgent.link(a, id, c.id, '影响');
    }
    return {
      text: `已记录为用户的决定，用户可见，并可标为不属实：${nm(board.state.cards[id])}。如任务需相应调整，请用 board_plan 或 board_update 修改。`,
      hints: lint([['title', title, '']]),
      id,
    };
  }
  const guess = yes(x.assume),
    old = Object.values(board.state.cards).find(
      (c) =>
        (c.kind === 'decision' || c.kind === 'assumption') && c.status !== 'superseded' && twin(c.title, title) > 0.8,
    ),
    rep = x.replaces ? findCard(x.replaces, (c) => c.kind === 'decision') : null;
  if (rep && !byAgent(rep))
    return FAIL(`${nm(rep)}由用户决定，不可自行取代。如需更改，请用 board_ask 提问，并在 background 中说明理由`);
  if (old && !byAgent(old) && old.kind === 'decision')
    return { text: `用户已作出决定：${nm(old)}。请据此执行，无需重复记录`, hints: [], id: old.id };
  const body = {
    title,
    short: shortOf(x.short, title),
    ...iconOf(x, old),
    why,
    ...(x.detail ? { detail: str(x.detail, 6000) } : {}),
  };
  let id;
  if (old && agentOf(old) === a) {
    id = old.id;
    asAgent.update(a, id, { ...body, okd: null });
  } else if (guess) {
    id = nextId('a');
    asAgent.place(a, { id, kind: 'assumption', lane: a, status: 'open', ...body });
  } else {
    id = nextId('d');
    asAgent.place(a, {
      id,
      kind: 'decision',
      lane: 'decision',
      status: 'active',
      owner: a,
      decidedAt: Date.now(),
      rejected: arr(x.rejected)
        .map((r) => str(r, 60))
        .filter(Boolean)
        .slice(0, 5),
      origin: nameOf(a) + '代为决策',
      ...body,
    });
    if (rep) {
      asAgent.update(a, rep.id, { status: 'superseded', supersededBy: id });
      asAgent.link(a, id, rep.id, '取代');
    }
  }
  for (const t of arr(x.affects)) {
    const c = findCard(t, isTask);
    if (c && c.id !== id && !board.state.edges[eid(id, c.id)]) asAgent.link(a, id, c.id, guess ? '依据' : '影响');
  }
  const big1 = !guess && stanceOf(board.state) === 'close';
  return {
    text: `已记录：${nm(board.state.cards[id])}。${guess ? '用户确认前视为假设，须保证否决后可以恢复。' : '用户将看到此项由你决定、尚未确认。'}${big1 ? '\n用户重点关注此看板。涉及方案调整、费用增加或用户可见内容的变化，今后请先用 board_ask 确认。' : ''}`,
    hints: lint([
      ['title', title, '（再次记录同一项即可修改）'],
      ['why', why, ''],
    ]),
    id,
  };
};

/* ---------- 工具：说一声、回话 ---------- */
const KINDS = {
  way: /way|approach|换了?做法/i,
  late: /late|delay|会晚|延期/i,
  cost: /cost|花得?多|贵/i,
  odd: /odd|weird|anomal|不对劲|异常/i,
  gone: /gone|irrevers|收不回/i,
  out: /out|external|外面变/i,
  clash: /clash|conflict|撞车|冲突/i,
  found: /found|discover|顺带|发现/i,
};
TOOL.board_tell = (a, x) => {
  const text = you(x.text || x.message),
    k = Object.keys(KINDS).find((y) => KINDS[y].test(str(x.kind, 30))) || 'found';
  if (!text) return FAIL('text 为空。首句写结论，随后说明影响与后续安排');
  const c = findCard(x.card || x.task),
    dup = Object.values(board.state.tells).find((n) => n.by === a && n.st === 'new' && twin(n.text, text) > 0.8);
  if (dup) return { text: '该事项已告知，无需重复', hints: [] };
  const v = polOf(k),
    n0 = nextId('n');
  speak(a, {
    id: n0,
    card: c ? c.id : null,
    k,
    text,
    ops: x.offer ? [{ t: '分配任务', do: 'task', title: str(x.offer, 40) }] : [],
  });
  return {
    text:
      v === 'ask'
        ? `用户要求此类事项事先确认，已转为提问（${n0}q）。得到答复前请勿执行`
        : v === 'mute'
          ? '已记录。用户已将此类事项设为仅作记录'
          : '已告知，用户可见。无需等待，请继续执行。',
    hints: lint([['text', text, '']]),
    id: n0,
  };
};
TOOL.board_reply = (a, x) => {
  const raw = str(x.text || x.message),
    T = Object.values(board.state.threads).filter((t) => !t.gone && !t.cardGone),
    r = str(x.to, 60).replace(/^[#@]/, ''),
    bare = r.replace(/[「」\s]/g, '');
  if (!raw) return FAIL('text 为空');
  /* 写的是称呼：找那个 agent，不去卡片标题里找 */
  const mate = T.some((t) => t.id === r) ? null : board.agentIds.find((y) => y !== a && nameOf(y) === bare),
    exact =
      board.state.cards[(r.match(/\(#?([\w~-]+)\)/) || [])[1] || r] ||
      Object.values(board.state.cards).find((c) => key1(c.title) === key1(r) || key1(c.short) === key1(r)) ||
      null,
    c = mate ? null : exact;
  const t = mate
    ? T.filter(
        (t) =>
          between(t) && t.status === 'open' && [t.to, t.msgs[0].by].includes(mate) && [t.to, t.msgs[0].by].includes(a),
      ).sort((p, q) => last(q.msgs).at - last(p.msgs).at)[0]
    : T.find((t) => t.id === r) ||
      ((L) =>
        L.find(
          (x) =>
            last(x.msgs).by === a &&
            x.msgs.length > 1 &&
            Date.now() - last(x.msgs).at < 3 * 60e3 &&
            alike(last(x.msgs).text, raw) > 0.4,
        ) ||
        L.find((x) => last(x.msgs).by === 'user') ||
        L[0])(T.filter((t) => c && t.card === c.id).sort((p, q) => last(q.msgs).at - last(p.msgs).at)) ||
      (!r ? T.filter((t) => last(t.msgs).by === 'user').pop() : null);
  const text = mate || between(t) ? raw : you(raw); // 跟别的 agent 说话时，“用户”就是用户，别改成“你”
  if (mate && !t) {
    const id = nextThread();
    emit({ type: 'comment', by: a, tid: id, text, card: null, lane: mate, part: null, label: null, to: mate });
    return {
      text: `已向${nameOf(mate)}发送${HOST.online(mate) ? '，对方可即时看到' : '。对方当前离线，上线后将看到'}。请先执行其他任务，对方回复后将附带给你。`,
      hints: [],
      id,
    };
  }
  if (!t && c) {
    const y = T.filter(
      (x) =>
        x.card === c.id &&
        x.msgs.length === 1 &&
        x.msgs[0].by === a &&
        Date.now() - x.at < 3 * 60e3 &&
        alike(x.msgs[0].text, text) > 0.4,
    ).pop();
    if (y) {
      emit({ type: 'comment', by: a, tid: y.id, text, fix: 1 });
      return { text: '已更新，用户可见。', hints: [], id: y.id };
    }
  }
  if (!t) {
    if (c) {
      const id = nextThread();
      emit({ type: 'comment', by: a, tid: id, text, card: c.id, to: a });
      return { text: `已在${nm(c)}上留言`, hints: [] };
    }
    const M = board.agentIds.filter((y) => y !== a).map(nameOf);
    return FAIL(
      `不存在编号或称呼为“${r}”的对象。${M.length ? `其他 agent 有：${M.join('、')}。` : '暂无其他 agent。需要协调的事项请先用 board_decide 记录，对方启动后即可看到。'}未回复的留言：${
        T.filter((t) => last(t.msgs).by === 'user')
          .map((t) => t.id)
          .join('、') || '无'
      }`,
    );
  }
  const L = last(t.msgs),
    fix = L.by === a && Date.now() - L.at < 3 * 60e3 && alike(L.text, text) > 0.4;
  if (fix) emit({ type: 'comment', by: a, tid: t.id, text, fix: 1 });
  else asAgent.reply(a, t.id, text);
  const oth = between(t) ? (t.to === a ? t.msgs[0].by : t.to) : null;
  return {
    text: (fix ? '已更新' : '已回复') + `，${oth ? nameOf(oth) : '用户'}可见。`,
    hints: fix || oth ? [] : lint([['text', text, '（再次回复即可修改）']]),
    id: t.id,
  };
};

/* ---------- 工具：看 ---------- */
function cardText(id) {
  const c = board.state.cards[id];
  if (!c) return `不存在编号为 ${id} 的卡片`;
  return (
    cardDump(id) +
    (c.aim ? `\n对应标准：${c.aim}` : '') +
    (c.detail ? `\n技术细节：\n${c.detail}` : '') +
    ((c.paths || []).length ? `\n文件：${c.paths.join('、')}` : '') +
    (mediaOf(c).length
      ? `\n附件：\n${mediaOf(c)
          .map((m, i) => `${i + 1}. ${MT[kindM(m)].slice(1)}${nameM(m)}${sizeM(m) ? `，${sizeM(m)}` : ''}：${atM(m)}`)
          .join('\n')}`
      : '')
  );
}
TOOL.board_read = (a, x) => {
  const ids = arr(x.cards)
      .map((r) => findCard(r))
      .filter(Boolean)
      .map((c) => c.id)
      .slice(0, 8),
    miss = arr(x.cards).filter((r) => !findCard(r));
  ids.forEach((id) => seenNote(a, board.state.cards[id]));
  if (arr(x.cards).length)
    return {
      text:
        (ids.map(cardText).join('\n\n---\n\n') || '未找到任何卡片') +
        (miss.length ? `\n\n未找到：${miss.map((m) => str(m, 30)).join('、')}` : ''),
      hints: [],
      look: ids.flatMap((id) =>
        mediaOf(board.state.cards[id])
          .filter((m) => kindM(m) === 'image')
          .map((m) => ({ id, name: str(m.name, 60) || '图片', src: m.src, pre: m.pre || null })),
      ),
    };
  return { text: brief(a), hints: [] };
};
/* 开工先读的一页 */
function brief(a) {
  const doing = Object.values(board.state.cards).filter(
      (c) => isTask(c) && openTask(c) && agentOf(c) === a && c.kind === 'activity',
    ),
    asks = Object.values(board.state.cards).filter((c) => isAsk(c) && agentOf(c) === a),
    say = Object.values(board.state.threads).filter(
      (t) =>
        t.status === 'open' &&
        !t.gone &&
        !t.cardGone &&
        last(t.msgs).by === 'user' &&
        (!t.to || t.to === a || !board.agentIds.includes(t.to)),
    );
  return (
    agentSummary(board.state).trim() +
    (doing.length ? `\n\n## 你未完成的任务\n\n${doing.map((c) => cardText(c.id)).join('\n\n')}` : '') +
    ((L) =>
      L.length
        ? `\n\n## 已分配给你、尚未开始的任务\n\n${L.map((c) => `- ${c.id}「${what(c)}」：${c.title}${c.sub ? `。${oneLine(c.sub, 80)}` : ''}`).join('\n')}`
        : '')(loose(a).left) +
    (asks.length ? `\n\n你提出的 ${asks.length} 个问题待用户决策：${asks.map(nm).join('、')}` : '') +
    (say.length
      ? `\n\n用户尚未得到回复的留言：\n${say.map((t) => `- ${t.card ? nm(board.state.cards[t.card]) + '上：' : ''}${q1(last(t.msgs).text)}（board_reply to: "${t.id}"）`).join('\n')}`
      : '') +
    ((L) =>
      L.length
        ? `\n\n## 附有图片或文件的卡片\n\n${L.map((c) => `- ${nm(c)}：${tally(mediaOf(c))}`).join('\n')}\n\n内容与文件路径请用 board_read 查看，图片会一并返回。`
        : '')(
      Object.values(board.state.cards)
        .filter((c) => mediaOf(c).length && (agentOf(c) === a || readersOf(c, board.state).includes(a)))
        .sort((x, y) => y.upd - x.upd)
        .slice(0, 8),
    )
  );
}

/* ---------- 看板、agent 进来 ---------- */
HOST.online = () => false;
HOST.file = () => null;
HOST.media = () => null;
HOST.readable = READABLE;
HOST.board = (def, log) => {
  const b = makeBoard({ story: 'free', ...def, log: log || null });
  return b.id;
};
HOST.drop = (id) => {
  delete app.boards[id];
  for (const p of app.projects) p.boards = p.boards.filter((x) => x !== id);
};
HOST.projects = (list) => {
  app.projects = list.map((p) => ({ ...p, boards: p.boards.filter((id) => app.boards[id]) }));
};
HOST.agents = (id, agents) => {
  const b = app.boards[id];
  inBoard(b, () => {
    b.agents = agents;
    Object.assign(board, laneSetup(agents));
    board.state = board.view = board.log.length ? cloneState(project(board.log.length - 1)) : emptyState();
    board.agentCache = { n: -1, m: {} };
  });
};
HOST.emit = (id, e) =>
  inBoard(app.boards[id], () => {
    const c = clone(e);
    delete c.i;
    emit(c);
    return board.log.length - 1;
  });
HOST.size = (id) => (app.boards[id] === board ? board.log : app.boards[id].log).length;
HOST.log = (id, from = 0) => inBoard(app.boards[id], () => board.log.slice(from));
HOST.rename = (id, name) => {
  app.boards[id].name = name;
};
HOST.looks = (agents) => {
  const s = shapesFor(agents);
  return agents.map((x) => ({ ...x, shape: s[x.id] }));
};
HOST.colors = AGENT_C;
HOST.pcolors = PROJ_C;
HOST.about = (id) =>
  inBoard(app.boards[id], () => {
    const g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
      T = Object.values(board.state.cards).filter(isTask);
    return {
      goal: g ? g.title : '',
      open: T.filter(openTask).length,
      done: T.length - T.filter(openTask).length,
      upd: board.log.length ? last(board.log).t : 0,
      left: board.agentIds
        .map((a) => ({
          id: a,
          name: nameOf(a),
          n: T.filter((c) => openTask(c) && agentOf(c) === a).length,
        }))
        .filter((x) => x.n),
    };
  });
HOST.alike = alike;
/* 新开一块：把用户要的写成目标，守的线写成约束 */
const NEVER =
  /^(?:别|不要|不得|不能|不许|禁止|避免|无需)|(?<![要能会是该])不(?!再|变|会|用|少|丢|差|断|漏|卡|崩|错)(?:显著|明显|大幅)?(?:新增|增加|加|删|换|碰|联网|新装|装|引入|依赖|改动?|动|超过|能|得|要|涨|上涨|变贵|变慢|下降|降低)|^没有?(?:新增|引入|改动)|别(?:变|再|让|把|加|装|动|改)/;
/* “不新增依赖”是写程序的人的说法，换成看得懂的“不安装新组件” */
const plainRule = (s) =>
  s.replace(
    /(不要|不|别|无需)(新增|增加|引入|添加|安装|装|加|用)?(?:任何|新的|新|额外的|额外|第三方|外部)*依赖(?:包|库)?/g,
    (m, no, v) => no + (!v || /新增|增加|引入|添加|装|加/.test(v) ? '安装' : v) + '新组件',
  );
const ruleKey = (s) => plainRule(s).replace(/(?:安装|装|引入|添加)新的?(?:东西|组件|软件)/g, '安装新组件'); // 只在比是不是同一条时用
HOST.found = (id, a, x0) =>
  inBoard(app.boards[id], () => {
    const x = zhArgs(x0 || {}, '', {});
    const title = youAll(x.goal, 160),
      C0 = arr(x.criteria)
        .map((t) => youAll(t, 80).replace(/[；;]/g, '，'))
        .filter(Boolean),
      crit = C0.filter((t) => !NEVER.test(t)).slice(0, 6),
      H = [['goal', title, '']],
      K = [
        ...arr(x.constraints)
          .map((c) => (typeof c === 'string' ? { title: c } : c || {}))
          .filter((c) => str(c.title)),
        ...C0.filter((t) => NEVER.test(t)).map((t) => ({ title: t })),
      ];
    emit({
      type: 'place',
      by: a,
      card: {
        id: 'g1',
        kind: 'goal',
        lane: 'anchor',
        title,
        short: shortOf(x.board, title),
        body: youAll(x.why, 400),
        ...(crit.length ? { crit: crit.join('；') } : {}),
        origin: '由你在对话中提出',
      },
    });
    K.filter((c, i) => !K.slice(0, i).some((o) => twin(ruleKey(str(o.title)), ruleKey(str(c.title))) >= 0.5))
      .slice(0, 8)
      .forEach((c) => {
        emit({
          type: 'place',
          by: a,
          card: {
            id: nextId('c'),
            kind: 'constraint',
            lane: 'anchor',
            title: plainRule(youAll(c.title, 120)),
            short: shortOf(c.short, plainRule(str(c.title, 120))),
            ...iconOf(c),
            why: cause(c.why),
            origin: '由你在对话中提出',
          },
        });
      });
    crit.forEach((t) => H.push(['criterion', t, '']));
    const L = lint(H),
      w1 = youAll(x.why, 400);
    if (/用户/.test(w1) && !/用户/.test(title))
      L.unshift(
        `why 的读者是用户本人，“${(w1.match(/[^，。；\n]*用户[^，。；\n]*/) || [''])[0].slice(0, 24)}”请改为第二人称，称用户为“你”。再次调用 board_open 并填写 why 即可修改`,
      );
    const gone = C0.filter((t) => NEVER.test(t));
    if (gone.length)
      L.push(`${gone.map((t) => `“${t}”`).join('、')}属于需始终遵守的要求，已归入约束，安排任务时无需填写 for`);
    if (!crit.length)
      L.unshift(
        '未填写 criteria（判断完成的依据）。如用户未说明，请根据其要求推导 2 至 4 条可检验的标准，在 board_open 中补充（无需填写 new_board）',
      );
    return L.slice(0, 2);
  });
HOST.addGoal = (id, a, x0) =>
  inBoard(app.boards[id], () => {
    const x = zhArgs(x0 || {}, '', {}),
      g = Object.values(board.state.cards).find((c) => c.kind === 'goal'),
      crit = arr(x.criteria)
        .map((t) => youAll(t, 80).replace(/[；;]/g, '，'))
        .filter((t) => t && !NEVER.test(t));
    if (!g) return;
    const own = (f) => !(g.edited && g.edited.fields.includes(f)) && g.by !== 'user',
      p: Record<string, any> = {};
    if (
      crit.length &&
      own('crit') &&
      crit.slice(0, 6).join('；') !== g.crit &&
      (!g.crit || alike(crit.join(''), g.crit) > 0.6)
    )
      p.crit = crit.slice(0, 6).join('；');
    if (x.why && own('body') && youAll(x.why, 400) !== g.body && alike(x.why, g.body || '') > 0.3)
      p.body = youAll(x.why, 400);
    if (Object.keys(p).length) asAgent.update(a, g.id, p);
  });
const seenNote = (a, c) => {
  if (
    c &&
    c.kind === 'note' &&
    !(c.ack && c.ack.by.includes(a)) &&
    (agentOf(c) === a || readersOf(c, board.state).includes(a))
  )
    asAgent.ack(a, c.id, '已读取');
};
HOST.brief = (id, a) => inBoard(app.boards[id], () => brief(a));
HOST.readNotes = (id, a) =>
  inBoard(app.boards[id], () =>
    Object.values(board.state.cards)
      .filter((c) => c.kind === 'note' && (c.text || mediaOf(c).length))
      .slice(-8)
      .forEach((c) => seenNote(a, c)),
  ); // 开工那一页里已经写着的便签
/* 中文句子里混进来的半角标点换成全角。文件名、技术细节、代码，还有要原样复制的文字不动 */
const FULL = { ',': '，', ';': '；', ':': '：', '?': '？', '!': '！' },
  HZ = /[\u4e00-\u9fff]/;
const zhMark = (s) =>
  !HZ.test(s) || /^\s*[[{]/.test(s)
    ? s
    : s
        .split(/(`[^`]*`|https?:\/\/[\w./:?=&%#-]+)/)
        .map((p, i) =>
          i % 2
            ? p
            : p
                .replace(/(?<=[\u4e00-\u9fff）」』”》]) ?([,;:]) ?/g, (m, c) => FULL[c])
                .replace(/(?<=[\w%）)]) ?([,;]) ?(?=[\u4e00-\u9fff（「『“《])/g, (m, c) => FULL[c])
                .replace(/(?<=[\u4e00-\u9fff）」』”》\w%]) ?([?!])(?=$|\s|[\u4e00-\u9fff])/g, (m, c) => FULL[c])
                .replace(/(?<=[\u4e00-\u9fff）」』”》])\.(?=$|\s|[\u4e00-\u9fff])/g, '。')
                .replace(/(^|[^\]\w]) ?\(([^()\n]*[\u4e00-\u9fff][^()\n]*)\)/g, '$1（$2）'),
        )
        .join('');
/* 有的模型会把调用工具的记号漏进正文，摘掉 */
const LEAK =
  /<\/?(?:arg_value|arg_key|tool_call|tool_calls|function|parameter|invoke)(?:[ =][^<>]*)?>|<\|[^|<>]{1,40}\|>/g;
const zhArgs = (x, k, raw) =>
  typeof x === 'string'
    ? ((x) => (raw[k] ? x : zhMark(x)))(x.replace(LEAK, ''))
    : Array.isArray(x)
      ? x.map((v) => zhArgs(v, k, raw))
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([j, v]) => [j, zhArgs(v, j, raw)]))
        : x;
HOST.call = (id, a, tool, x, k0) =>
  inBoard(app.boards[id], () => {
    const f = TOOL[tool];
    if (!f) return FAIL('不存在此工具：' + tool);
    return f(a, zhArgs(x || {}, '', { files: 1, ...(tool === 'board_result' ? { detail: 1, text: 1 } : {}) }));
  });
HOST.tail = (id, a, k0, hints, o: Record<string, any> = {}) =>
  inBoard(app.boards[id], () => {
    const t = tail(a, k0, hints, o.again);
    if (o.dry) return { ...t, k: board.log.length - 1 };
    for (const c of t.ack) {
      const C = board.state.cards[c];
      if (C && C.edited && !(C.ack && C.ack.for === C.edited.at && C.ack.by.includes(a)))
        asAgent.ack(a, c, C.kind === 'note' ? '已读取' : null);
    }
    return { ...t, k: board.log.length - 1 };
  });
HOST.hasNews = (id, a, k0) =>
  inBoard(app.boards[id], () => {
    const N = newsFor(a, k0);
    return N.todo.length + N.mates.length + N.notes > 0;
  });
HOST.now = (id, a, k0) =>
  inBoard(app.boards[id], () => {
    const L = loose(a),
      f = nextUp(a),
      one = (c) => ({
        id: c.id,
        name: what(c),
        at: c.upd,
        step: ((c.steps || []).find((s) => s.s === 'run') || {}).t || c.stepNote || '',
      });
    return {
      lag: lag(L.left.map(nm)),
      doing: L.doing.map(one),
      asks: L.asks.map(nm),
      left: L.left.map(nm),
      say: L.say.map((t) => ({
        id: t.id,
        by: last(t.msgs).by === 'user' ? '用户' : nameOf(last(t.msgs).by),
        on: t.card && board.state.cards[t.card] ? what(board.state.cards[t.card]) : '',
        text: str(last(t.msgs).text, 80),
      })),
      next: f ? { id: f.id, name: what(f) } : null,
      ...((N) => ({ news: N.todo.length + N.mates.length, notes: N.notes, near: N.near }))(newsFor(a, k0)),
      made: Object.values(board.state.cards).some((c) => c.kind === 'result' && agentOf(c) === a),
      done: doneBy(a),
    };
  });
/* 他点了暂停：真的停住，不是提醒一句就算 */
HOST.stopped = (id, a) =>
  inBoard(app.boards[id], () => {
    if ((board.state.meta[a] || {}).paused) return '用户已要求你暂停，恢复前请勿执行任何操作。请调用 board_wait 等待。';
    const P = Object.values(board.state.cards).filter((c) => isTask(c) && agentOf(c) === a && c.status === 'paused');
    return P.length && !doingOf(a).length
      ? `用户已暂停${nm(P[0])}。如需先执行其他任务，请用 board_update 将其标为 doing 后再开始；如无其他任务，请用 board_wait 等待。`
      : '';
  });
HOST.waitWhat = (id, a) =>
  inBoard(app.boards[id], () => {
    const q = Object.values(board.state.cards).filter((c) => isAsk(c) && agentOf(c) === a),
      f = nextUp(a);
    const m = Object.values(board.state.threads).filter(
      (t) => between(t) && t.status === 'open' && t.msgs[0].by === a && last(t.msgs).by === a,
    );
    return {
      asks: [...q.map(nm), ...m.map((t) => `${nameOf(t.to)}的回复`)],
      next: f ? nm(f) : '',
      safe: q.length > 0 || m.length > 0,
    };
  });
/* 说是在做，却很久没动静，或者人已经走了 */
HOST.quiet = (id, isOn, lastAt, ms) =>
  inBoard(app.boards[id], () => {
    const now = Date.now();
    let n = 0;
    for (const c of Object.values(board.state.cards)) {
      if (c.kind !== 'activity' || c.status !== 'running' || c.quietAt) continue;
      const a = agentOf(c),
        on = isOn(a),
        t = Math.max(lastAt(a), c.upd);
      if (on ? now - t > ms : now - t > 60e3) {
        asAgent.update('board', c.id, { quietAt: t, gone: !on });
        n++;
      }
    }
    return n;
  });
HOST.wake = (id, a) =>
  inBoard(app.boards[id], () => {
    for (const c of Object.values(board.state.cards))
      if (c.kind === 'activity' && c.status === 'running' && c.quietAt && agentOf(c) === a)
        asAgent.update('board', c.id, { quietAt: null, gone: null });
  });
/* 测试时扮用户：走的是页面上那几个按钮背后的同一份代码（只有 BOARD_TEST=1 时能用） */
HOST.user = (id, k, x) =>
  inBoard(app.boards[id], () => {
    const c = x.card && (board.state.cards[x.card] || findCard(x.card));
    if (k === 'answer') {
      const q = c,
        i = x.text ? -1 : x.i;
      answerQ(q.id, i, null, x.text);
      fileQ(q.id);
      return q.id;
    }
    if (k === 'say') {
      const tid = uid('t');
      emit({
        type: 'comment',
        by: 'user',
        tid,
        text: x.text,
        card: c ? c.id : null,
        lane: c ? null : x.lane || board.agentIds[0],
        part: null,
        label: null,
        to: c ? toOf({ card: c.id }) : x.lane || board.agentIds[0],
      });
      return tid;
    }
    if (k === 'rule') {
      const i = uid('u');
      emit({
        type: 'place',
        by: 'user',
        card: {
          id: i,
          kind: 'constraint',
          lane: 'anchor',
          title: x.title,
          short: shortT(x.title, 12),
          why: x.why || '',
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
      return i;
    }
    if (k === 'task') {
      const i = uid('u'),
        a = x.lane || board.agentIds[0];
      emit({
        type: 'place',
        by: 'user',
        card: {
          id: i,
          kind: 'plan',
          lane: a,
          agent: a,
          status: 'todo',
          title: x.title,
          short: shortT(x.title, 12),
          sub: x.note || '',
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
      return i;
    }
    if (k === 'note') {
      const i = uid('u');
      emit({
        type: 'place',
        by: 'user',
        card: {
          id: i,
          kind: 'note',
          lane: 'board',
          free: true,
          x: x.x || 0,
          y: x.y || 0,
          agent: x.lane === undefined ? board.agentIds[0] : x.lane,
          text: x.text || '',
          short: shortT(x.text || '', 12),
          ...(x.media ? { media: x.media } : {}),
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
      return i;
    }
    if (k === 'move') {
      emit({
        type: 'move',
        by: 'user',
        id: c.id,
        x: x.x || 0,
        y: x.y || 0,
        ...(x.w ? { w: x.w } : {}),
        ...(x.lane !== undefined ? { agent: x.lane } : {}),
      });
      return c.id;
    }
    if (k === 'guess') {
      act(x.ok ? 'confirm' : 'reject', c.id, { status: x.ok ? 'confirmed' : 'rejected' });
      return c.id;
    }
    if (k === 'ok') {
      act('ok', c.id, { review: 'ok' });
      return c.id;
    }
    if (k === 'okd') {
      emit({ type: 'okd', by: 'user', id: c.id });
      return c.id;
    }
    if (k === 'gave') {
      gaveNeed(c.id);
      return c.id;
    }
    if (k === 'pause') {
      const w = c.status;
      act('pause', c.id, { status: 'paused', was: w });
      return c.id;
    }
    if (k === 'resume') {
      act('resume', c.id, { status: c.was || 'running', focus: Date.now() });
      return c.id;
    }
    if (k === 'told') {
      emit({ type: 'told', by: 'user', nid: x.nid, st: 'ok' });
      return x.nid;
    }
    if (k === 'stance') {
      emit({ type: 'stance', by: 'user', v: x.v });
      return x.v;
    }
    if (k === 'edit') {
      userEdit(c.id, x.patch);
      return c.id;
    }
    return null;
  });
HOST.view = (id) =>
  inBoard(app.boards[id], () => ({
    lanes: board.agentIds.map((a) => ({ id: a, name: nameOf(a) })),
    cards: Object.values(board.state.cards),
    threads: Object.values(board.state.threads),
    tells: Object.values(board.state.tells),
    inbox: inboxItems(board.state).map((i) => ({ k: i.k, id: i.id, t: i.t })),
    summary: agentSummary(board.state),
  }));
HOST.cur = () => board.id;
HOST.card = (id, c) => inBoard(app.boards[id], () => board.state.cards[c] || null);
HOST.state = (id) => inBoard(app.boards[id], () => board.state);
export {
  HOST,
  ABOUT,
  FAIR,
  LEAK,
  alike,
  arr,
  cause,
  enough,
  lint,
  plainRule,
  ruleKey,
  said1,
  str,
  twin,
  you,
  youAll,
  zhMark,
};
