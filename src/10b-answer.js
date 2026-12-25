/* =========================================================
   聊天里的回答（模拟的那一半）。全部从白板现在的内容里现推：状态、原因、先后、变化、选项。
   白板上没写的就说没写，转给管这件事的 agent，不编。
   回答的样子：{ who 谁答, lead 结论, p 补充几句, rows 一行一行列的, foot 最后一句, acts 能直接按的, next 接着可以问的, read 看了哪几张, walk 带看的几站, ran 已经照做了, wait 转给了谁 }
   ========================================================= */
const RX = {
  ask: /[?？]|吗|呢|细说|细讲|展开说|几[年月天岁点号次遍元块步成倍层位周本家种](了|啊|呀)?$|么$|(.)不\1|(.)没\2|干嘛|干什么|忙什么|没有$|没$|要不要|该不该|是不是|能不能|可不可以|为什么|为啥|怎么|多少|几个|几张|几件|哪|什么|啥|谁|多久|有没有|区别|情况|进度|讲讲|说说|介绍|如何|是否|能否|有何|何时|何处/,
  plain: /说人话|人话|大白话|通俗|没看懂|看不懂|没懂|不(太)?懂|不(太)?明白|不(太)?清楚|太专业|换个说法|说简单|简单(点|说)/,
  term: /^(?:那|请问|这个|这里的?|什么叫|啥叫)?[「“"]?(.{1,18}?)[」”"]?(?:是什么(?:意思)?|是啥(?:意思)?|什么意思|啥意思|指什么|怎么理解)|^(?:什么是|什么叫|啥是|啥叫)[「“"]?(.{1,18}?)[」”"]?[?？]?$/,
  pick: /选哪|哪个好|哪个更|哪种好|怎么选|区别|差在哪|差别|不同|利弊|优缺点|好处|坏处|推荐|倾向|建议我|你觉得|比一比/,
  delay: /不选|不定|晚点|晚几天|拖|放着不管|不处理|不管会|不做会|先不管|不改会|明天再|延后|推迟|暂缓/,
  stuck: /卡(?!片)|停着|停了|停在|堵|阻塞|受阻|没动|不动|没进展|动不了|(还没|怎么没|没有?)(做|开始|好|动静|上|弄)/,
  first: /先(处理|做|看|弄|搞|管|定)(哪|什么)|先从哪|从哪(开始|下手)|哪(个|件|张).{0,3}(先|急|要紧|重要)|优先处理(哪|什么)|应优先/,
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
  steps: /(前面|之前|已经|都|到底|具体).{0,3}(做|干|弄)了|(做|干|弄)了(什么|啥|哪些|几步)|(做|干)过(什么|哪些)|怎么做的|(完成|执行)了?(哪些|什么)|执行过程/,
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
const GLOSS = {};   // 某块看板自己的行话：词 → 大白话（示例里写在 12b）
/* 这几句问的一定是整块看板，哪怕正选着一张卡 */
const WHOLE_Q = /^(从头说起|我上次看到哪了|它们替我定了什么|我答应过什么|旧的决定还算数吗|目标还差哪几条|我最近在忙什么|现在什么情况|整体什么情况|哪些等我|接下来做什么|最近有什么变化|有什么要留意的|我不在的时候发生了什么|带我看一遍)[？?。]?$/;
/* 标题里相邻的两个字，在问题里出现多少，就认得出说的是哪张卡 */
const grams = t => { const s = String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
/* 去掉问法，剩下的才是在说什么。“你推荐哪个”什么都不剩，说的就是眼前这张；“网店什么时候上线”剩下“网店”“上线”，那就另有所指。
   单字的虚词不直接删：“花店”的花、“会员”的会也长这样，得看白板上有没有这个词 */
const ASKING = /当前|进展|如何|何时|何处|是否|能否|有何|多长时间|预计|阻塞|受阻|近期|更新|什么时候|为什么|为啥|怎么样|怎么回事|怎么|什么|多久|多少|哪个|哪些|哪张|哪件|几天|现在|这个|那个|这张|这件|这几个|这里|能不能|可不可以|可以|要不要|会不会|是不是|有没有|没有|的话|如果|要是|万一|推荐|影响|牵动|晚点|会怎样|怎样|人话|处理|开始|干嘛|情况|进度|接下来|然后|最后|负责|来得及|按时|一下|一点|还能|还差|还剩|还没|反悔|主意|跳过|理由|依据|建议|觉得|到底|其实|今天|明天|昨天|办法|方案|选项|几种|区别|差在|不同|利弊|再试|重试|重做|重跑|重新|继续|恢复|认可|通过|拿回|放着|优先|提前|交给|要紧|严重|正常|考虑|知道|介绍|讲讲|说说|具体|详细|记一下|麻烦|帮我|帮忙|当时|别的|其他|选择|前面|后面|可信|靠谱|准不准|假设|不对|错了|做了|做过|轮到|用在|后来|几步|哪步|后果|急不急|着急|重要|细说|细讲|展开|刚才|刚刚|一共|总共|真的|大概|晚了|来不及|赶不上/g;
const SMALL = new Set('它的了吗呢吧啊呀嘛么先就都也我你他她们给把被让叫和跟与在到做完好选定改快说等停着来去为要会能还再是不有没谁管花钱第一二三四五个件条处张步次遍催太些种那这得地过才又很最用'.split(''));
function gist(q) {
  const t = q.replace(ASKING, ' '), g = new Set();
  for (const run of t.toLowerCase().split(/[^\p{L}\p{N}]+/u)) for (let i = 0; i < run.length - 1; i++) { const x = run.slice(i, i + 2), s = SMALL.has(x[0]) + SMALL.has(x[1]); if (s === 2 || (s && !docs().tv.has(x))) continue; g.add(x); }
  return { g, text: t.replace(/\s+/g, '') };
}
/* 问的那几个字，这段话里有几成。“首页变慢了”和“打开首页慢了 0.4 秒”两两不挨着，但说的是一回事 */
const chars = (sub, t) => { const a = [...new Set(sub.text.replace(/[^\p{L}\p{N}]/gu, ''))].filter(x => !SMALL.has(x)); return a.length ? a.filter(x => t.includes(x)).length / a.length : 0; };
const lap = (q, t) => { const Q = q.g || grams(q), T = grams(t); let n = 0; Q.forEach(g => { if (T.has(g)) n++; }); return n; };
const cardText = c => [c.title, c.checked, c.doubt, c.kind === 'note' || String(c.title || '').includes(c.short || '') ? '' : c.short, c.why, c.context, c.sub, c.look, c.doneLine, c.error, c.body, c.crit, c.text, c.metric, c.mind, c.summary, c.ext && c.ext.who + c.ext.what + (c.ext.note || ''), (c.rejected || []).join('。'), c.plain && [c.plain.t, ...(c.plain.p || []), ...(c.plain.o || [])].join(' '), ...(c.options || []).map(o => o.label + o.detail), ...(c.steps || []).map(s => s.t), ...(c.metrics || []).map(m => m.k), ...(c.need ? c.need.items.map(x => x.t) : [])].filter(Boolean).join('\n');
/* 时间写进句子里：数字开头结尾的，两边空一格 */
const at1 = (t, f = fmtNear) => { const s = f(t); return (/^\d/.test(s) ? ' ' : '') + s + (/\d$/.test(s) ? ' ' : ''); };
/* 叫到了哪个 agent。名字常是平常词（上架、测试），得像在叫它才算 */
const called = q => AGENT_IDS.find(a => { const n = nameOf(a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp(`(^|让|叫|交给|给|换|换成|问|请|派|归|由|向|恢复|暂停)${n}|${n}(在|现在|手上|那边|那里|正在|呢|干|忙|停|继续|接着|怎么样)`).test(q); });
/* 白板答不上来，转给谁：看它管的事和手上的卡，哪个最沾边 */
function routeTo(q) { const s = gist(q), a = AGENT_IDS.map(x => [lap(s, `${nameOf(x)} ${ACTORS[x].job || ''} ${Object.values(S.cards).filter(c => agentOf(c) === x).map(c => c.title).join(' ')}`), x]).sort((x, y) => y[0] - x[0]); return a[0] && a[0][0] ? a[0][1] : null; }
function mentions(s, q) {
  const Q = grams(q), out = [];
  for (const c of Object.values(s.cards)) {
    let best = 0;
    for (const n of [c.short, c.title]) { const G = grams(n); if (!G.size) continue; let h = 0; G.forEach(g => { if (Q.has(g)) h++; }); if (q.includes(n)) best = Math.max(best, 2 + n.length / 100); else if (h >= 2 && h / Math.min(G.size, 7) > 0.42) best = Math.max(best, h / Math.min(G.size, 9)); else if (h && G.size <= 3 && h / G.size > 0.6) best = Math.max(best, 0.5); }
    if (best) out.push([best + (openTask(c) || isAsk(c) ? 0.05 : 0), c.id]);
  }
  return out.sort((a, b) => b[0] - a[0]).map(x => ({ id: x[1], sure: x[0] > 1.9, n: x[0] }));
}
const ref = (c, t) => mdLink(c, t || what(c)), refId = id => ref(S.cards[id]), srcRef = x => x.ids ? x.ids.slice(0, 2).map(refId).join('与') : x.lane ? `「${nameOf(x.lane)}」` : refId(x.id);
const refs = ids => { const N = ids.map(id => what(S.cards[id])); return ids.map((id, i) => refId(id) + (N.filter(n => n === N[i]).length > 1 && agentOf(S.cards[id]) ? `（${nameOf(agentOf(S.cards[id]))}）` : '')).join('、'); };   // 短名一样时写上是谁的
const cardAsk = c => ({ q: '', id: c.id });
const DID = { goal: '目标：', constraint: '约束：', decision: '决策：', result: '提交结果：', note: '便签：', assumption: '假设：', question: '提问：', plan: '安排任务：', activity: '执行任务：' };
/* 往前找来由，往后找牵动 */
function trace(id, side, deep = 3, max = 7) { const g = graphOf(S), m = side ? g.down : g.up, got = new Set([id]), out = []; let cur = [id]; for (let d = 1; d <= deep && cur.length; d++) { const nx = []; for (const p of cur) for (const { e, id: x } of m[p] || []) if (!got.has(x)) { got.add(x); nx.push(x); out.push({ id: x, e, d, p }); } cur = nx; } return out.slice(0, max); }
/* 等的那几件要到什么时候：有等人的、等外面的就说不准 */
function eta(id, seen = new Set()) {
  if (seen.has(id)) return { t: 0, no: [id] }; seen.add(id);
  const c = S.cards[id], g = graphOf(S), k = troubleOf(S, c); if (!c || c.status === 'done') return { t: 0, no: [] };
  if (k) return k === 'ext' && c.ext.eta > Date.now() ? { t: c.ext.eta - Date.now(), no: [id] } : { t: 0, no: [id] };
  if (c.status === 'running') { const t = etaOf(c); return t ? { t, no: [] } : { t: 0, no: [id] }; }
  const w = (g.wait[id] || []).filter(x => x[0] !== '@').map(x => eta(x, seen)); return { t: Math.max(0, ...w.map(x => x.t)), no: [...new Set(w.flatMap(x => x.no))], plan: true };
}

/* ---------- 一个 agent 现在怎样，说成一行 ---------- */
function agentRow(a) {
  const st = agentState(S, a), c = S.cards[st.card], t = etaOf(c || {}), w = c && (graphOf(S).wait[c.id] || []).filter(x => x[0] !== '@');
  const fin = Object.values(S.cards).filter(x => agentOf(x) === a && x.kind === 'activity' && x.status === 'done').sort((x, y) => (y.finished || 0) - (x.finished || 0))[0];
  const T = { run: () => `正在执行${ref(c)}，当前步骤「${c.stepNote || '开始'}」${t > MIN ? `，剩余约 ${fmtDur(t)}` : ''}`, wait: () => `等待决策：${ref(c)}`, fail: () => `${ref(c)}执行出错，需要处理`, stuck: () => `${ref(c)}已 ${fmtDur(Date.now() - c.quietAt)}无进展`, ext: () => `${ref(c)}，${extText(c.ext)}`, blocked: () => `等待执行${ref(c)}${w && w[0] ? `，需先完成${refId(w[0])}` : ''}`, off: () => '已暂停', idle: () => fin ? `当前无任务，最近完成${ref(fin)}` : '当前无任务' }[st.state];
  return { a, t: T(), id: c ? c.id : fin ? fin.id : null, tone: ['wait', 'fail', 'stuck'].includes(st.state) ? 'bad' : '' };
}
const srcRow = x => ({ ic: SRC[x.k][0], tone: SRC_RANK[x.k] > 1 ? '' : 'bad', t: x.k === 'loop' ? `${srcRef(x)}形成循环依赖` : x.lane ? `${nameOf(x.lane)}已暂停` : `${refId(x.id)}，${SRC[x.k][1]}`, d: x.out.length ? `影响 ${x.out.length} 项任务${x.solo === x.out.length ? '，均仅受此影响' : x.solo ? `，其中 ${x.solo} 项仅受此影响` : ''}` : '未影响其他任务', id: x.ids ? x.ids[0] : S.cards[x.id] ? x.id : null });

/* ---------- 整块看板 ---------- */
function ansNow(a) {
  const g = graphOf(S), C = Object.values(S.cards), todo = inboxItems(S), goal = C.find(c => c.kind === 'goal'), run = C.filter(c => c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt), top = g.src.find(x => x.out.length);
  if (a && S.meta[a].paused) { const h = Object.values(S.cards).filter(c => openTask(c) && agentOf(c) === a); return { who: 'board', lead: `${nameOf(a)}已暂停 ${fmtDur(Date.now() - (S.meta[a].at || Date.now()))}。`, p: [h.length ? `其队列中的 ${h.length} 项任务均未执行：${h.slice(0, 3).map(x => ref(x)).join('、')}。` : ''].filter(Boolean), acts: [{ t: '恢复执行', k: 'wake', v: a, ic: 'play' }], read: h.slice(0, 4).map(x => x.id), next: ['当前进展如何？'] }; }
  if (a) { const r = agentRow(a), q = S.lanes[a].map(id => S.cards[id]).filter(x => x && x.kind === 'plan' && !x.parked && x.id !== r.id), res = C.filter(c => c.kind === 'result' && c.by === a).sort((x, y) => y.at - x.at)[0]; return { who: a, lead: r.t + '。', p: [q.length ? `后续任务为${q.slice(0, 2).map(x => ref(x)).join('、')}${q.length > 2 ? `，共 ${q.length} 项` : ''}。` : '暂无后续任务。', res ? `最近提交的结果为${ref(res)}${res.look ? '：' + oneLine(firstSay(res.look)[0], 40) : ''}。` : ''].filter(Boolean), read: [r.id, ...q.slice(0, 2).map(x => x.id), res && res.id].filter(Boolean), next: ['预计何时完成？', '阻塞原因是什么？', '整体进展如何？'] }; }
  if (!C.length) return { lead: '当前看板暂无内容。', p: ['输入项目目标后，agent 将先拆解为若干步骤，供你确认。'], read: [] };
  const soon = run.map(c => ({ c, t: etaOf(c) })).filter(x => x.t > MIN).sort((x, y) => x.t - y.t)[0];
  return { lead: [run.length ? `**${run.length} 项进行中**` : '没有进行中的任务', g.stuck.size ? `**${g.stuck.size} 项受阻**` : '没有受阻的任务', todo.length ? `**${todo.length} 项待处理**` : '没有待处理事项'].join('，') + '。', p: [goal ? `目标为${ref(goal, goal.title)}${goal.crit ? `。完成标准：${oneLine(goal.crit, 70)}` : ''}。`.replace(/。。/g, '。') : '尚未设定目标。'], rows: AGENT_IDS.map(agentRow), foot: top ? `建议优先处理${srcRef(top)}，有 ${top.out.length} 项任务因此受阻。` : soon ? `预计最先完成的是${ref(soon.c)}，剩余约 ${fmtDur(soon.t)}。` : '', acts: [{ t: '引导浏览', k: 'walk', ic: 'tour' }, ...(todo.length ? [{ t: '前往处理', k: 'lens', v: 'todo', ic: 'inbox' }] : [])], next: [g.stuck.size ? '阻塞原因是什么？' : '后续有哪些工作？', '近期有哪些更新？', '有哪些需要关注的问题？'], read: [goal && goal.id, ...AGENT_IDS.map(x => agentState(S, x).card)].filter(Boolean), walk: tourStops() };
}
function ansStuck() {
  const g = graphOf(S), top = g.src.filter(x => x.out.length), rest = g.src.filter(x => !x.out.length);
  if (!g.src.length) return { lead: Object.values(S.cards).some(openTask) ? '没有受阻的任务，各项任务均正常推进。' : '没有受阻的任务，全部任务均已完成。', p: g.normal.length ? [`有 ${g.normal.length} 项任务正常排队，前置任务完成后自动开始，无需处理。`] : [], next: ['预计何时完成？', '有哪些需要关注的问题？'], read: [] };
  const x = top[0] || rest[0], hands = g.src.filter(y => SRC_RANK[y.k] < 2).length;
  return { lead: g.stuck.size > g.src.length ? `共 ${g.stuck.size} 项任务受阻，源头为 **${g.src.length} 个**。` : `共 ${g.stuck.size || g.src.length} 项任务受阻，原因各不相同。`, p: [hands < g.src.length && hands ? `其中 ${hands} 个可由你处理，其余需等待外部结果。` : ''].filter(Boolean), rows: [...top, ...rest].slice(0, 5).map(srcRow), foot: `建议优先处理${srcRef(x)}${x.solo ? `，可解除 ${x.solo} 项阻塞` : x.out.length ? `，影响 ${x.out.length} 项任务` : ''}。`, acts: [...(S.cards[x.id] && inboxItems(S).some(i => i.id === x.id) ? [{ t: '前往处理', k: 'todo', id: x.id, ic: 'inbox' }] : []), { t: '查看阻塞详情', k: 'lens', v: 'stuck', ic: '卡住' }], next: ['不处理有何影响？', '有哪些待处理事项？', '预计何时完成？'], read: g.src.slice(0, 5).flatMap(y => y.ids || [y.id]).filter(id => S.cards[id]), walk: [...top, ...rest].slice(0, 5).filter(y => S.cards[y.ids ? y.ids[0] : y.id]).map(y => ({ id: y.ids ? y.ids[0] : y.id, say: srcRow(y).t + '。' + srcRow(y).d + '。' })) };
}
function ansTodo() {
  const a = inboxItems(S), kn = knowOf(S).length; if (!a.length) return { lead: '当前没有待处理事项。', p: kn ? [`另有 ${kn} 项知会，无需处理。`] : ['新的提问和结果将显示在左侧栏。'], acts: kn ? [{ t: '查看知会', k: 'lens', v: 'know', ic: 'tell' }] : [], next: ['当前进展如何？', '后续有哪些工作？'], read: [] };
  const f = a[0]; return { lead: `共 **${a.length} 项**待处理，建议先处理${refId(f.id) || ''}${f.hold ? `，该事项影响 ${f.hold} 项任务` : ''}。`, rows: a.slice(0, 5).map(i => ({ ic: i.ic, tone: i.hold || i.pr < 1 ? 'bad' : '', t: S.cards[i.id] ? refId(i.id) : oneLine(i.t, 24), d: [i.label, i.hold ? `阻塞 ${i.hold} 项` : '', `${agoZh(i.at)}提出`].filter(Boolean).join(' · '), id: i.id })), foot: a.length > 5 ? `另有 ${a.length - 5} 项未列出。` : '', acts: [{ t: '逐项处理', k: 'lens', v: 'todo', ic: 'inbox' }], next: ['第一项的具体情况如何？', '不处理有何影响？'], read: a.slice(0, 5).map(i => i.id).filter(Boolean) };
}
function ansDiff() {
  const away = AWAY && AWAY.b === B.id, t0 = away ? AWAY.t : Date.now() - DAY, C = Object.values(S.cards), pick = (f, at) => C.filter(c => f(c) && at(c) > t0).map(c => [at(c), c]);
  const ev = [...pick(c => c.kind === 'activity' && c.status === 'done', c => c.finished || c.upd).map(([t, c]) => ({ t, k: 'done', x: `完成${ref(c)}`, d: c.doneLine, c })), ...pick(c => c.kind === 'result', c => c.rev > 1 ? c.upd : c.at).map(([t, c]) => ({ t, k: 'result', x: `提交${ref(c)}`, d: c.look, c })), ...pick(c => c.kind === 'decision' && c.status !== 'superseded', c => c.decidedAt || c.at).map(([t, c]) => ({ t, k: 'decision', x: `决定${ref(c)}`, d: c.why, c })), ...pick(c => c.status === 'failed', c => c.upd).map(([t, c]) => ({ t, k: 'failed', x: `${ref(c)}出错`, d: '', c, bad: 1 })), ...pick(isAsk, c => c.at).map(([t, c]) => ({ t, k: c.need ? 'need' : 'question', x: `新提问：${ref(c)}`, d: '', c, bad: 1 }))].sort((a, b) => b.t - a.t);
  const n = k => ev.filter(e => e.k === k).length, says = tellsOf(S).filter(x => x.at > t0);
  if (!ev.length) return { lead: `${away ? '上次查看后' : '近 24 小时'}没有新的更新。`, next: ['当前进展如何？'], read: [] };
  return { lead: `${away ? `上次查看后的 ${fmtDur(Date.now() - t0)}内` : '近 24 小时'}：${[n('done') && `完成 **${n('done')} 项**`, n('result') && `提交 **${n('result')} 个结果**`, n('decision') && `作出 **${n('decision')} 项决策**`, n('failed') && `**${n('failed')} 项出错**`, n('question') + n('need') && `新增 **${n('question') + n('need')} 项待处理**`].filter(Boolean).join('，')}。`, rows: ev.slice(0, 6).map(e => ({ ic: e.k, tone: e.bad ? 'bad' : '', t: e.x, d: [fmtNear(e.t), e.d ? oneLine(firstSay(e.d)[0], 34) : ''].filter(Boolean).join(' · '), id: e.c.id })), foot: says.length ? `另有 ${says.length} 项知会：${says.slice(0, 2).map(x => TELL[x.k][0]).join('、')}${says.length > 2 ? '等' : ''}。` : '', acts: [{ t: '引导浏览', k: 'walk', ic: 'tour' }, ...(says.length ? [{ t: '查看知会', k: 'lens', v: 'know', ic: 'tell' }] : [])], next: ['阻塞原因是什么？', '有哪些待处理事项？', '有哪些需要关注的问题？'], read: ev.slice(0, 6).map(e => e.c.id), walk: ev.slice(0, 7).reverse().map(e => ({ id: e.c.id, say: `${fmtNear(e.t)}，${e.x}。${e.d ? firstSay(mdPlain(e.d))[0] : ''}` })) };
}
function ansRisk() {
  const C = Object.values(S.cards), R = [...tellsOf(S).filter(n => ['odd', 'late', 'cost', 'clash', 'found', 'out'].includes(n.k)).map(n => ({ ic: n.k, t: `${TELL[n.k][0]}：${oneLine(firstSay(n.text)[0], 34)}`, id: n.card })), ...C.filter(c => c.kind === 'assumption' && c.status === 'open').map(c => ({ ic: 'assumption', t: `${ref(c)}尚未确认`, d: '如不成立，后续相关任务均需调整', id: c.id })), ...C.filter(c => c.status === 'failed').map(c => ({ ic: 'failed', tone: 'bad', t: `${ref(c)}出错${c.tries ? `，已尝试 ${c.tries} 次` : ''}`, id: c.id })), ...C.filter(c => c.quietAt && c.status === 'running').map(c => ({ ic: 'eta', tone: 'bad', t: `${ref(c)}已 ${fmtDur(Date.now() - c.quietAt)}无进展`, id: c.id })), ...C.filter(c => c.stale).map(c => ({ ic: 'again', t: `${ref(c)}的前提已变化，需重做`, id: c.id })), ...C.filter(c => c.doneWarn).map(c => ({ ic: 'warn', t: `${ref(c)}：${c.doneLine}`, id: c.id }))];
  if (!R.length) return { lead: '没有需要特别关注的问题。', p: ['没有出错的任务、未确认的假设或待重做的结果。'], next: ['当前进展如何？'], read: [] };
  return { lead: `需要关注的问题共 **${R.length} 项**。`, rows: R.slice(0, 6), next: ['第一项是否紧急？', '有哪些待处理事项？', '当前进展如何？'], read: R.map(r => r.id).filter(Boolean).slice(0, 6), foot: R.length > 6 ? `另有 ${R.length - 6} 项次要问题。` : '' };
}
const defOf = m => { const k = String(m.k || m).toLowerCase(), T = { ...TERM, ...(GLOSS[B.story] || {}) }, x = Object.keys(T).find(y => y.toLowerCase() === k); return m.note || (x ? T[x] : ''); };
/* 日期写成“几月几日”的那条线，还剩几天 */
function dueLeft() { const c = Object.values(S.cards).find(x => x.kind === 'constraint' && /(\d+) ?月 ?(\d+) ?[日号]/.test(x.title)); if (!c) return null; const [, a, b] = c.title.match(/(\d+) ?月 ?(\d+) ?[日号]/), n = new Date(), d = new Date(n.getFullYear(), a - 1, +b); if (d < n - DAY) d.setFullYear(n.getFullYear() + 1); return { c, n: Math.ceil((d - n) / DAY) }; }
function ansCost() {
  const hits = quotes(/\d ?(元|块)|\d ?万元|费用|额度|预算|花费/, 5); if (!hits.length) return null;
  return { lead: '白板中涉及费用的内容如下。', rows: hits, foot: '白板中没有汇总数据，无法给出总额。', acts: [{ t: '汇总费用', k: 'task', v: '将各项费用汇总成表', ic: 'plus' }], next: ['有哪些需要关注的问题？'], read: hits.map(h => h.id) };
}
function ansWho(c) {
  if (c && agentOf(c)) return { lead: `${ref(c)}由**${nameOf(agentOf(c))}**负责。`, p: [ACTORS[agentOf(c)].job ? `其职责为${ACTORS[agentOf(c)].job}。` : ''].filter(Boolean), acts: [{ t: '转交任务', k: 'menu', id: c.id, ic: 'send' }], read: [c.id], next: ['当前进度如何？', '预计何时完成？'] };
  return { lead: `共 ${AGENT_IDS.length} 个 agent。`, rows: AGENT_IDS.map(a => ({ a, t: `${nameOf(a)}${ACTORS[a].job ? '：' + ACTORS[a].job : ''}`, d: bare(agentRow(a).t), id: agentRow(a).id })), next: ['当前进展如何？'], read: [] };
}
function ansNext() {
  const g = graphOf(S), q = AGENT_IDS.map(a => { const c = S.lanes[a].map(id => S.cards[id]).find(x => x && x.kind === 'plan' && !x.parked && !x.ext); return c && { a, t: ref(c), d: g.wait[c.id] ? `需等待「${g.wait[c.id][0][0] === '@' ? nameOf(g.wait[c.id][0].slice(1)) + '恢复执行' : what(S.cards[g.wait[c.id][0]])}」` : '当前任务完成后开始', id: c.id, tone: g.roots[c.id] ? 'bad' : '' }; }).filter(Boolean);
  if (!q.length) return { lead: '暂无后续任务。', p: ['进行中的任务完成后，各 agent 将处于空闲状态。'], next: ['当前进展如何？'], read: [] };
  return { lead: `后续任务共 ${q.length} 项。`, rows: q, foot: q.some(x => x.tone) ? '橙色标记的任务需先解除阻塞。' : '可在白板上左右拖动以调整顺序。', next: ['阻塞原因是什么？', '预计何时完成？'], read: q.map(x => x.id) };
}
function ansLeft() {
  const T = Object.values(S.cards).filter(openTask), g = graphOf(S), run = T.filter(c => c.kind === 'activity' && c.status === 'running' && !c.quietAt), st = T.filter(c => g.stuck.has(c.id)), q = T.length - run.length - st.length, goal = Object.values(S.cards).find(c => c.kind === 'goal'), x = g.src[0]; if (!T.length) return { lead: '已安排的任务均已完成。', p: [goal && goal.crit ? `目标的完成标准：${oneLine(goal.crit, 60)}。` : ''].filter(Boolean), next: ['近期有哪些更新？'], read: goal ? [goal.id] : [] };
  return { lead: `共 **${T.length} 项**未完成：${[run.length && `${run.length} 项进行中`, st.length && `${st.length} 项受阻`, q > 0 && `${q} 项排队中`].filter(Boolean).join('，')}。`, p: [goal && goal.crit ? `完成标准：${oneLine(goal.crit, 60)}。` : ''].filter(Boolean), rows: (g.src.filter(y => y.out.length).length ? g.src.filter(y => y.out.length).slice(0, 4).map(srcRow) : T.slice(0, 5).map(c => ({ a: agentOf(c), t: ref(c), d: stateOf(S, c.id), id: c.id }))), foot: x ? `建议优先处理${srcRef(x)}。` : '', next: ['预计何时完成？', '应优先处理哪一项？'], read: [...run, ...st].slice(0, 6).map(c => c.id) };
}
function ansSkip(c) { const i = (c.steps || []).findIndex(s => s.s !== 'done'), s = c.steps[i], n = c.steps[i + 1]; return { lead: n ? `跳过「${s.t}」后，将直接执行「${n.t}」。` : `跳过「${s.t}」后，该任务即视为完成。`, p: ['后续是否依赖此步骤，白板中没有记录。如有依赖，可能再次出错。'], acts: [{ t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' }, { t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }], next: ['通俗说明', '已完成哪些步骤？'], read: [c.id] }; }
const optAt = (c, q) => (c.options || []).findIndex(o => q.includes(o.label) || (grams(o.label).size > 1 && lap(o.label, q) / grams(o.label).size > 0.6));
function ansOpt(c, i) { const o = c.options[i], P = c.plain && c.plain.o || []; return { lead: `**${o.label}**：${P[i] || o.detail || '白板中没有补充说明'}。`.replace(/。。/, '。'), p: [P[i] && o.detail ? `具体为${o.detail}。`.replace(/。。/, '。') : '', o.conflict ? `注意：${o.conflict}。` : '', o.rec ? '此为推荐选项。' : c.options.some(x => x.rec) ? `推荐选项为${c.options[recOf(c)].label}。` : ''].filter(Boolean), acts: isAsk(c) ? [{ t: '选择此项', k: 'answer', id: c.id, v: i, ic: 'check' }] : [], next: ['各选项有何区别？', '延后决定有何影响？', '决定后能否更改？'], read: [c.id] }; }
function ansWhenAll() {
  const run = Object.values(S.cards).filter(c => c.kind === 'activity' && c.status === 'running').map(c => ({ c, t: etaOf(c) })).sort((a, b) => (a.t || 1e15) - (b.t || 1e15)), g = graphOf(S), due = Object.values(S.cards).find(c => c.kind === 'constraint' && /\d+ ?月|\d+ ?日|年前|年底|周[一二三四五六日]|之前|以前/.test(c.title));
  return { lead: g.src.length ? '部分任务受阻，暂无法预计全部完成的时间。' : run.length ? `进行中的任务最迟还需约 ${fmtDur(Math.max(...run.map(x => x.t || 0)))}。` : '当前没有进行中的任务，无法估算。', p: [due ? `时间约束：${ref(due)}${dueLeft() ? `，剩余 **${dueLeft().n} 天**` : ''}。${due.why ? oneLine(firstSay(due.why)[0], 40) : ''}` : ''].filter(Boolean), rows: run.slice(0, 5).map(x => ({ a: agentOf(x.c), t: ref(x.c), d: x.t > MIN ? `剩余约 ${fmtDur(x.t)}` : '刚开始，暂无法估算', id: x.c.id })), foot: g.src[0] ? `如需加快，建议先处理${srcRef(g.src[0])}。` : '排队中的任务未注明时长，未计入。', next: ['阻塞原因是什么？', '后续有哪些工作？'], read: run.slice(0, 5).map(x => x.c.id).concat(due ? due.id : []) };
}

/* ---------- 说到一张具体的卡 ---------- */
function ansCard(c) {
  const g = graphOf(S), w = (g.wait[c.id] || []).filter(x => x[0] !== '@'), h = g.held[c.id] || [], me = g.by[c.id], o = { read: [c.id, ...w, ...h].slice(0, 6), p: [] }, st = (c.steps || []), k = st.findIndex(s => s.s !== 'done'), after1 = h.length ? `完成后，${refs(h.slice(0, 2))}即可开始。` : '';
  if (c.kind === 'question') return { ...ansPick(c), next: ['通俗说明', '此事项的背景是什么？', '延后决定有何影响？'] };
  if (c.kind === 'activity' && c.status === 'failed') { const s = st.find(x => x.s === 'fail'); return { ...o, lead: `在「${s ? s.t : '开始'}」步骤失败，已尝试 ${c.tries || 1} 次。`, p: [c.plain ? c.plain.t : c.error ? `错误信息：\`${oneLine(c.error, 90)}\`。` : '', me && me.out.length ? `因此受阻的任务有 ${me.out.length} 项。` : '未影响其他任务。'].filter(Boolean), acts: [{ t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }, { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' }], next: ['通俗说明', '跳过此步骤有何影响？', '已完成哪些步骤？'] }; }
  if (c.ext && openTask(c)) return { ...o, lead: `正在等待${extText(c.ext)}。`, p: [c.ext.note || '', `已等待 ${fmtDur(Date.now() - (c.ext.since || c.upd))}${me && me.out.length ? `，影响 ${me.out.length} 项任务` : ''}。`].filter(Boolean), acts: [{ t: '已就绪', k: 'came', id: c.id, ic: 'check' }], next: ['是否有其他方案？', '延误有何影响？'] };
  if (c.kind === 'activity' && c.status !== 'done') { const t = etaOf(c); return { ...o, lead: c.status === 'paused' ? `已暂停于「${c.stepNote || '开始'}」。` : c.quietAt ? `当前步骤「${c.stepNote || '开始'}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展。` : c.status === 'waiting' ? `任务已暂停，正在等待${refs(w) || '决策'}。` : `当前为第 ${k + 1} 步「${c.stepNote || '开始'}」，**${Math.round((c.progress || 0) * 100)}%**${t > MIN ? `，按当前速度剩余约 ${fmtDur(t)}` : ''}。`, p: [k > 0 ? `已完成${st.slice(0, k).slice(-3).map(s => s.t).join('、')}，后续步骤为${st.slice(k + 1).slice(0, 3).map(s => s.t).join('、') || '收尾工作'}。` : '', c.metric ? `当前指标：${c.metric}。` : '', after1].filter(Boolean), acts: c.status === 'paused' ? [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }] : c.quietAt ? [{ t: '催办', k: 'nudge', id: c.id, ic: 'play' }] : [], next: ['执行此任务的原因是什么？', '完成后的下一项是什么？', '能否加快进度？'] }; }
  if (c.kind === 'plan') { const n = queueNo(c), r = [...(g.roots[c.id] || [])].map(x => g.by[x]).filter(Boolean); return { ...o, lead: c.parked ? '已搁置，暂不执行。' : w.length ? `尚未开始，正在等待${refs(w.slice(0, 2))}${w.length > 2 ? `等 ${w.length} 项` : ''}。` : n === 1 ? '尚未开始，排在下一项。' : `尚未开始，前面还有 ${n - 1} 项。`, p: [r.length ? `阻塞源头为${srcRef(r[0])}，${SRC[r[0].k][1]}${r.length > 1 ? `；另有 ${r.length - 1} 个` : ''}。` : '', c.sub ? firstSay(mdPlain(c.sub))[0] : '', after1].filter(Boolean), acts: c.parked ? [{ t: '恢复', k: 'unpark', id: c.id, ic: 'undo' }] : r.length ? [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }] : n > 1 ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }] : [], next: ['执行此任务的原因是什么？', '预计何时开始？'], walk: r.length ? chainWalk(c) : null }; }
  if (c.kind === 'result') return ansTrust(c);
  if (c.kind === 'decision') return ansWhy(c);
  if (c.kind === 'activity') return { ...o, lead: `已完成：${c.doneLine || '完成'}。`, p: [st.length ? `共 ${st.length} 步：${st.slice(0, 5).map(s => s.t).join('、')}${st.length > 5 ? '…' : ''}。` : '', c.started && c.finished ? `用时 ${fmtDur(c.finished - c.started)}。` : '', trace(c.id, 1, 1).length ? `相关后续内容：${refs(trace(c.id, 1, 1).slice(0, 3).map(x => x.id))}。` : ''].filter(Boolean), acts: [{ t: '重做', k: 'redo', id: c.id, ic: 'again' }], next: ['执行此任务的原因是什么？', '结果用于何处？'] };
  return { ...o, lead: `${c.title || oneLine(c.text, 60)}。`.replace(/。。/, '。'), p: [c.why ? mdPlain(c.why) : c.body ? mdPlain(c.body) : ''].filter(Boolean), next: ['更改会影响哪些内容？', '作出此决定的理由是什么？'] };
}
const chainWalk = c => { const g = graphOf(S), out = [{ id: c.id, say: `从${ref(c)}开始追溯。` }]; let cur = c.id; for (let i = 0; i < 5; i++) { const w = (g.wait[cur] || []).filter(x => x[0] !== '@' && !out.some(o => o.id === x)); if (!w.length) break; const n = w.find(x => troubleOf(S, S.cards[x])) || w.find(x => g.roots[x]) || w[0]; out.push({ id: n, say: `该任务正在等待${refId(n)}，${stateOf(S, n)}。` }); cur = n; } return out; };
function ansPick(c) {
  if (c.need) return { lead: `需提供 ${c.need.items.length} 项：${c.need.items.map(x => x.t).join('、')}。`, p: [c.context ? mdPlain(c.context) : '', whyAsk(c) + '。', c.need.where ? (/\//.test(c.need.where) ? `存放位置：${c.need.where}。` : c.need.where + '。') : ''].filter(Boolean), acts: [{ t: '已全部提供', k: 'gave', id: c.id, ic: 'check' }], next: ['无法提供时如何处理？', '延后提供有何影响？'], read: [c.id, ...(graphOf(S).held[c.id] || [])] };
  if (!isAsk(c)) return c.options ? { lead: `已决定：**${c.title}**。`, p: [c.why ? `理由：${mdPlain(c.why)}。`.replace(/。。/, '。') : '', c.rejected && c.rejected.length ? `未采用：${c.rejected.map(x => oneLine(x, 18)).join('、')}。` : ''].filter(Boolean), acts: [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }], next: ['更改会影响哪些内容？'], read: [c.id] } : null;
  const r = c.options[recOf(c)], P = c.plain && c.plain.o || [];
  return { lead: c.options.some(o => o.rec) ? `推荐**${r.label}**${r.why && !/由你选择|你选的|自己写的|自行填写/.test(r.why) ? `，理由：${oneLine(r.why, 30)}` : r.detail ? `：${oneLine(r.detail, 40)}` : ''}。` : '各选项没有明显优劣，可按侧重点选择。', p: [c.context ? mdPlain(c.context) : ''].filter(Boolean), rows: c.options.map((o, i) => ({ n: i + 1, star: !!o.rec, t: o.label, d: [P[i] || o.detail, o.conflict].filter(Boolean).join('。'), tone: o.conflict ? 'bad' : '', act: { t: '选择', k: 'answer', id: c.id, v: i } })), foot: `${whyAsk(c)}。决定后仍可更改。`, next: ['通俗说明', '延后决定有何影响？', '此事项的背景是什么？'], read: [c.id, ...trace(c.id, 0, 1).map(x => x.id), ...(graphOf(S).held[c.id] || [])].slice(0, 6) };
}
function ansPlain(c) {
  if (!c) return { lead: '请指明需要说明的内容。', p: ['请先在白板上选中对应的卡片，再提问。'], next: ['当前进展如何？'], read: [] };
  const P = c.plain, o = c.options || [], base = c.kind === 'question' ? ansPick(c) : { read: [c.id] };
  if (P) return { ...base, lead: P.t, p: P.p || [], foot: P.f || base.foot || '', acts: base.acts && c.kind !== 'question' ? base.acts : [], next: c.kind === 'question' ? ['推荐哪个选项？', '延后决定有何影响？'] : ['是否紧急？', '需要我处理什么？'] };
  if (c.kind === 'question') return { ...base, lead: `问题是：${c.title}`, p: [c.context ? mdPlain(c.context) : '', c.need ? '' : '请从以下选项中选择一项，决定后仍可更改。'].filter(Boolean), foot: `${whyAsk(c)}。`, next: ['推荐哪个选项？', '延后决定有何影响？'] };
  if (c.kind === 'activity' && c.status === 'failed') { const s = (c.steps || []).find(x => x.s === 'fail'); return { lead: `「${s ? s.t : '该步骤'}」执行失败，已尝试 ${c.tries || 1} 次。`, p: ['可选择重试、跳过此步骤，或说明调整方式。'], acts: [{ t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }], next: ['跳过此步骤有何影响？'], read: [c.id] }; }
  if (c.metrics) return { lead: `${c.look ? firstSay(mdPlain(c.look))[0] : c.title}`, p: ['各项指标的含义：'], rows: c.metrics.slice(0, 6).map(m => ({ ic: 'result', t: `${m.k} ${m.v}`, d: defOf(m) || '白板中没有说明计算方式' })), next: ['此数值如何得出？', '结果是否可靠？'], read: [c.id] };
  const a = ansCard(c); return { ...a, lead: a.lead };
}
function ansWhy(c) {
  const up = trace(c.id, 0, 1), ev = up.filter(x => ['依据', '影响', '补充'].includes(x.e.rel)), read = [c.id, ...up.map(x => x.id)].slice(0, 6);
  if (c.kind === 'decision') return { lead: c.why ? firstSay(mdPlain(c.why))[0].replace(/[。]?$/, '。') : '白板中没有记录理由。', p: [firstSay(mdPlain(c.why || ''))[1], c.rejected && c.rejected.length ? `当时考虑过${c.rejected.map(x => oneLine(x, 18)).join('、')}，未采用。` : '', c.owner === 'user' || c.by === 'user' ? `由你于${at1(c.decidedAt || c.at, fmtWhen)}决定。` : ''].filter(Boolean), rows: ev.map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: oneLine(S.cards[x.id].look || S.cards[x.id].doneLine || S.cards[x.id].why || '', 36), id: x.id })), acts: c.options ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : [], next: ['更改会影响哪些内容？', '当时是否有其他方案？'], read };
  if (c.kind === 'assumption') return { lead: c.why ? firstSay(mdPlain(c.why))[0].replace(/[。]?$/, '。') : '白板中没有记录理由。', p: [firstSay(mdPlain(c.why || ''))[1], '此为 agent 的假设，尚未确认。'].filter(Boolean), acts: c.status === 'open' ? [{ t: '确认', k: 'assume', id: c.id, v: 1, ic: 'check' }, { t: '否决', k: 'assume', id: c.id, v: 0, ic: 'x' }] : [], next: ['假设不成立时需调整哪些内容？'], read };
  if (c.kind === 'question') return { lead: `${whyAsk(c)}。`, p: [c.context ? mdPlain(c.context) : '', 'agent 无法自行判断，因此提请决策。'].filter(Boolean), next: ['推荐哪个选项？', '延后决定有何影响？', '通俗说明'], read };
  const goal = Object.values(S.cards).find(x => x.kind === 'goal'), dn = trace(c.id, 1, 1); if (ev.length) return { lead: `原因：${ev.slice(0, 2).map(x => refId(x.id)).join('与')}。`, rows: ev.map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: `${SAY_REL[x.e.rel][0]}${S.cards[x.id].why || S.cards[x.id].look ? ' · ' + oneLine(firstSay(mdPlain(S.cards[x.id].why || S.cards[x.id].look))[0], 34) : ''}`, id: x.id })), next: ['不执行有何影响？', '完成后的下一项是什么？'], read };
  if (!isTask(c)) return { lead: c.why ? stop(firstSay(mdPlain(c.why))[0]) : /对话/.test(c.origin || '') ? `由你在对话中提出，白板中未记录原因。` : '白板中没有记录原因。', p: [c.why ? firstSay(mdPlain(c.why))[1] : c.kind === 'goal' && c.crit ? `仅记录了完成标准：${oneLine(c.crit, 60)}。` : ''].filter(Boolean), next: ['更改会影响哪些内容？'], read, miss: !c.why && !c.origin };
  if (c.aim) { const x = critState(S, c.aim), more = Object.values(S.cards).filter(y => y.id !== c.id && isTask(y) && y.aim === c.aim); return { lead: `用于达成目标中的标准：「${c.aim}」。`, p: [x ? `该标准的当前状态：${x.t}。` : '', more.length ? `相关任务还有${more.slice(0, 3).map(y => ref(y)).join('、')}。` : '', dn.length ? `完成后，${refs(dn.slice(0, 2).map(y => y.id))}才能继续。` : ''].filter(Boolean), next: ['不执行有何影响？', '预计何时完成？'], read: [...new Set([...read, ...(goal ? [goal.id] : []), ...more.map(y => y.id)])].slice(0, 6) }; }
  return { lead: dn.length ? `完成后，${refs(dn.slice(0, 2).map(x => x.id))}才能继续。` : '白板中没有记录执行原因。', p: [goal ? `服务于目标${ref(goal, goal.title)}。` : ''].filter(Boolean), next: ['不执行有何影响？', '预计何时完成？'], read: [...read, ...dn.map(x => x.id)].slice(0, 6), miss: !dn.length };
}
function ansFrom(c) {
  const up = trace(c.id, 0, 4, 6).map(x => S.cards[x.id]).filter(x => x.kind !== 'goal').sort((a, b) => (a.decidedAt || a.finished || a.at) - (b.decidedAt || b.finished || b.at));
  if (!up.length) return { lead: `白板中没有记录${ref(c)}的来源。`, p: [`由${c.by === 'user' ? '你' : nameOf(c.by)}于${at1(c.at, fmtWhen)}创建。`, c.context ? mdPlain(c.context) : ''].filter(Boolean), next: ['更改会影响哪些内容？'], read: [c.id] };
  return { lead: `相关过程如下，共 ${up.length} 项。`, rows: up.map((x, i) => ({ n: i + 1, t: `${DID[x.kind] || ''}${ref(x)}`, d: `${fmtNear(x.decidedAt || x.finished || x.at)}${x.why || x.look || x.doneLine ? ' · ' + oneLine(firstSay(mdPlain(x.look || x.doneLine || x.why))[0], 34) : ''}`, id: x.id })), foot: `最终形成${ref(c)}。`, acts: [{ t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' }], next: ['更改会影响哪些内容？', '当前进度如何？'], read: [c.id, ...up.map(x => x.id)], walk: [...up, c].map(x => ({ id: x.id, say: `${DID[x.kind] || ''}${ref(x)}。${firstSay(mdPlain(x.look || x.doneLine || x.why || x.context || ''))[0]}` })) };
}
function ansImpact(c) {
  const d = trace(c.id, 1, 4, 8), T = d.filter(x => openTask(S.cards[x.id])), R = d.filter(x => S.cards[x.id].kind === 'result'), D = d.filter(x => S.cards[x.id].kind === 'activity' && S.cards[x.id].status === 'done');
  if (!d.length) return { lead: `更改${ref(c)}不会影响其他内容。`, p: ['没有卡片依赖此项。'], next: ['作出此决定的理由是什么？'], read: [c.id] };
  return { lead: `将影响 **${d.length} 张**卡片${[T.length && `${T.length} 项未完成的任务需据此调整`, D.length + R.length && `${D.length + R.length} 项已完成的内容可能需要重做`].filter(Boolean).map((x, i) => (i ? '，' : '：') + x).join('')}。`, rows: d.slice(0, 6).map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: `${SAY_REL[x.e.rel][1].replace('本项', `「${what(S.cards[x.p])}」`)} · ${stateOf(S, x.id)}`, id: x.id })), foot: '更改后会先确认是否重做，不会自动执行。', acts: [...(c.options && c.kind === 'decision' ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : []), { t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' }], next: ['作出此决定的理由是什么？', '当前进展如何？'], read: [c.id, ...d.map(x => x.id)].slice(0, 7), walk: [{ id: c.id, say: `如更改${ref(c)}…` }, ...d.slice(0, 5).map(x => ({ id: x.id, say: `${refId(x.id)}将受影响，当前状态：${stateOf(S, x.id)}。` }))] };
}
function ansDelay(c, no) {
  if (c && openTask(c) && !graphOf(S).by[c.id]) return ansLate(c, no);   // 一件正常做着、排着的活
  const g = graphOf(S), x = c ? g.by[c.id] : g.src[0], me = c || (x && S.cards[x.id]), out = x ? x.out : [], run = Object.values(S.cards).filter(y => y.kind === 'activity' && y.status === 'running' && !g.stuck.has(y.id)), due = Object.values(S.cards).find(y => y.kind === 'constraint' && /月|日|年前|年底|周[一二三四五六日]|之前|以前/.test(y.title));
  if (!out.length) return { lead: '不紧急，没有其他任务依赖此项。', p: [run.length ? `进行中的 ${run.length} 项任务不受影响。` : ''].filter(Boolean), next: ['有哪些待处理事项？', '当前进展如何？'], read: me ? [me.id] : [] };
  return { lead: `${refs(out.slice(0, 2).map(o => o.id))}${out.length > 2 ? `等 ${out.length} 项` : ''}将持续受阻。`, p: [run.length ? `其他任务不受影响，${run.slice(0, 2).map(y => ref(y)).join('、')}正常执行。` : '当前没有其他进行中的任务，项目将整体停滞。', due ? `时间约束：${ref(due)}。` : ''].filter(Boolean), acts: me && isAsk(me) && !me.need && me.options.some(o => o.rec) ? [{ t: `采用推荐：${shortT(me.options[recOf(me)].label, 14)}`, k: 'answer', id: me.id, v: recOf(me), ic: 'auto' }] : [], next: !c || c !== me ? ['应优先处理哪一项？', '有哪些待处理事项？'] : me && isAsk(me) ? (me.need ? ['无法提供时如何处理？'] : ['推荐哪个选项？', '决定后能否更改？']) : me && me.status === 'failed' ? ['跳过此步骤有何影响？', '是否有其他方案？'] : ['有哪些待处理事项？', '是否有其他方案？'], read: [me && me.id, ...out.map(o => o.id)].filter(Boolean).slice(0, 6), walk: me ? [{ id: me.id, say: `如不处理${ref(me)}…` }, ...out.slice(0, 5).map(o => ({ id: o.id, say: `${refId(o.id)}无法开始。` }))] : null };
}
function ansWhen(c) {
  const e = eta(c.id), no = e.no.filter(x => x !== c.id), r = [c.id, ...e.no].slice(0, 5); if (c.status === 'done') return { lead: `已完成，${fmtWhen(c.finished || c.upd)}。`, next: ['结果用于何处？'], read: r };
  if (!openTask(c)) return ansDelay(c);
  if (c.status === 'running' && !c.quietAt) { const t = etaOf(c); return { lead: t > MIN ? `按当前速度，剩余约 **${fmtDur(t)}**，预计 ${fmtNear(Date.now() + t)} 完成。` : '刚开始，暂无法估算。', p: [`当前进度 ${Math.round((c.progress || 0) * 100)}%，已用 ${fmtDur(Date.now() - (c.started || c.at))}。`], next: ['能否加快进度？', '完成后的下一项是什么？'], read: r }; }
  if (troubleOf(S, c)) return { ...ansCard(c), lead: '暂无法预计，该任务目前受阻。' + ansCard(c).lead };
  if (no.length) return { lead: `暂无法预计，取决于${refs(no.slice(0, 2))}的完成时间。`, p: dueLeft() ? [`距离${ref(dueLeft().c)}剩余 ${dueLeft().n} 天。`] : [], rows: no.slice(0, 4).map(x => ({ ic: SRC[troubleOf(S, S.cards[x])] ? SRC[troubleOf(S, S.cards[x])][0] : 'wait', tone: 'bad', t: refId(x), d: stateOf(S, x), id: x })), foot: e.t ? `可估算的部分最快需 ${fmtDur(e.t)}。` : '', acts: [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }], next: ['应优先处理哪一项？'], read: r };
  return { lead: e.t > MIN ? `最快 **${fmtDur(e.t)}**后开始，预计 ${fmtNear(Date.now() + e.t)}。` : '当前任务完成后即开始。', p: ['白板中没有记录该任务所需时长。'], next: ['能否提前执行？', '执行此任务的原因是什么？'], acts: queueNo(c) > 1 ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }] : [], read: r };
}
const trustLine = c => c.stale ? '暂不建议使用，前提已变化。' : c.review === 'ok' ? '此结果已认可。' : (c.metrics || []).some(m => m.bad) ? '部分指标未达标，需谨慎使用。' : c.checked ? `已核对：${mdPlain(c.checked).replace(/[。]?$/, '。')}${c.doubt ? '存疑之处：' + bareDoubt(c.doubt).replace(/[。]?$/, '。') : ''}` : '未发现问题，但尚未核对。';
function ansTrust(c) {
  const e = Object.values(S.edges).find(x => x.to === c.id && x.rel === '产出'), a = e && S.cards[e.from], up = trace(c.id, 0, 2).filter(x => x.id !== (a && a.id));
  return { lead: `${c.look ? firstSay(mdPlain(c.look))[0].replace(/[。]?$/, '。') : c.title + '。'}`, p: [c.look ? firstSay(mdPlain(c.look))[1] : '', c.stale ? '**前提已变化，暂不建议使用。**' : '', a ? `由${ref(a)}产出${a.steps && a.steps.length ? `，共 ${a.steps.length} 步：${a.steps.slice(0, 4).map(s => s.t).join('、')}` : ''}。` : '白板中没有记录产出过程。', c.summary ? mdPlain(c.summary) + '。' : ''].filter(Boolean), rows: (c.metrics || []).slice(0, 4).map(m => ({ ic: 'result', t: `${m.k} **${m.v}**${m.d ? `（${m.d}）` : ''}`, d: defOf(m) || '白板中没有说明计算方式' })), acts: [...(c.files && c.files.length ? [{ t: '打开' + fileName(c.files[0], 16), k: 'file', id: c.id, v: 0, ic: 'file' }] : []), ...(c.review === 'pending' && !c.stale ? [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }] : []), ...(a ? [{ t: '重做', k: 'redo', id: a.id, ic: 'again' }] : [])], next: ['通俗说明', '后续有哪些工作？', ...(up.length ? ['此事项的背景是什么？'] : [])], read: [c.id, a && a.id, ...up.map(x => x.id)].filter(Boolean).slice(0, 6) };
}
function ansTerm(q, c) {
  const m = q.match(RX.term), w = m && (m[1] || m[2] || '').replace(/^(那|这个|这里的?)/, '').trim(); if (!w || w.length < 1 || RX.it.test(w)) return null;
  const T = { ...TERM, ...(GLOSS[B.story] || {}) }, k = Object.keys(T).find(x => x.toLowerCase() === w.toLowerCase()) || Object.keys(T).find(x => w.length > 1 && (x.toLowerCase().includes(w.toLowerCase()) || w.toLowerCase().includes(x.toLowerCase())) && x.length > 1);
  if (k) return { lead: `**${k}**：${T[k]}。`.replace(/。。/, '。'), next: ['与当前任务有何关联？', '通俗说明'], read: c ? [c.id] : [] };
  const h = mentions(S, w)[0]; if (h && h.sure) return ansCard(S.cards[h.id]);
  return null;
}
/* 做了哪几步。步骤多的按段说 */
const stepRows = (a, from = 0) => { if (!a.some(s => s.g)) return a.slice(0, 7).map((s, i) => ({ n: from + i + 1, t: s.t })); const G = []; a.forEach(s => { if (!G.length || last(G).g !== s.g) G.push({ g: s.g, a: [] }); last(G).a.push(s); }); return G.slice(0, 6).map((x, i) => ({ n: i + 1, t: x.g || '其他', d: `${x.a.length} 步：${x.a.slice(0, 4).map(s => s.t).join('、')}${x.a.length > 4 ? '…' : ''}` })); };
function ansSteps(c) {
  if (!isTask(c)) return ansCard(c); const st = c.steps || [], dn = st.filter(s => s.s === 'done'), k = st.findIndex(s => s.s !== 'done'), now = st[k], read = [c.id];
  if (c.status === 'done') return { lead: `已完成：${c.doneLine || '完成'}。`, p: [c.started && c.finished ? `用时 ${fmtDur(c.finished - c.started)}${st.length ? `，共 ${st.length} 步` : ''}。` : ''].filter(Boolean), rows: stepRows(st), foot: c.doneWarn ? '有一项未通过，请注意。' : '', next: ['结果用于何处？', '执行此任务的原因是什么？'], read };
  if (!dn.length) return { lead: c.kind === 'plan' || !st.length ? '尚未开始。' : `刚开始，第一步为「${now.t}」。`, p: [st.length ? `计划分 ${st.length} 步：${st.slice(0, 5).map(s => s.t).join('、')}${st.length > 5 ? '…' : ''}。` : '白板中尚未记录执行步骤。'], next: [c.kind === 'plan' ? '预计何时开始？' : '预计还需多长时间？', '执行此任务的原因是什么？'], read };
  return { lead: `已完成 **${dn.length} 步**${now ? `，${c.status === 'failed' ? '失败于' : c.status === 'paused' ? '暂停于' : '当前为'}「${now.t}」` : ''}。`, rows: stepRows(dn), foot: k >= 0 && st.length - k > 1 ? `剩余 ${st.length - k - 1} 步：${st.slice(k + 1, k + 5).map(s => s.t).join('、')}${st.length - k > 5 ? '…' : ''}。` : '', next: c.status === 'failed' ? ['跳过此步骤有何影响？', '是否紧急？'] : ['预计还需多长时间？', '完成后的下一项是什么？'], read };
}
function ansRemain(c) {
  const st = c.steps || [], k = st.findIndex(s => s.s !== 'done'), left = k < 0 ? [] : st.slice(k), t = etaOf(c); if (!openTask(c)) return { lead: isTask(c) ? '全部步骤均已完成。' : '该卡片不包含执行步骤。', next: isTask(c) ? ['结果用于何处？'] : [], read: [c.id] };
  if (!st.length) return { lead: '白板中没有记录执行步骤。', p: [t > MIN ? `按当前速度，剩余约 ${fmtDur(t)}。` : ''].filter(Boolean), next: ['预计何时完成？'], read: [c.id] };
  return { lead: `剩余 **${left.length} 步**${c.kind === 'activity' && c.status === 'running' ? `，正在执行「${left[0].t}」` : ''}。`, rows: stepRows(left, k), foot: t > MIN ? `按当前速度，剩余约 ${fmtDur(t)}。` : '', next: ['完成后的下一项是什么？', '能否加快进度？'], read: [c.id] };
}
function ansWaiting(c) {
  if (isAsk(c)) { const a = ansPick(c); return { ...a, lead: `正在等待你${c.need ? '提供材料' : '作出决策'}。`, p: [whyAsk(c) + '。'] }; }
  if (!openTask(c)) return { lead: '该项无需等待。', p: [isTask(c) ? '任务已完成。' : ''].filter(Boolean), next: isTask(c) ? ['结果用于何处？'] : [], read: [c.id] };
  if (c.ext) return ansCard(c); const g = graphOf(S), w = g.wait[c.id] || [], ids = w.filter(x => x[0] !== '@'), off = w.filter(x => x[0] === '@'), n = queueNo(c), r = [...(g.roots[c.id] || [])].map(x => g.by[x]).filter(Boolean);
  if (!w.length) return { lead: c.parked ? '该任务已搁置，未在等待。' : c.kind === 'plan' ? (n > 1 ? `无需等待其他任务，前面还有 ${n - 1} 项排队。` : '无需等待其他任务，当前任务完成后开始。') : c.status === 'paused' ? '任务已暂停，等待继续。' : c.status === 'failed' ? '任务出错并已停止，需要处理。' : c.quietAt ? `未说明等待原因，已 ${fmtDur(Date.now() - c.quietAt)}无进展。` : '未在等待，正在执行。', acts: c.parked ? [{ t: '恢复', k: 'unpark', id: c.id, ic: 'undo' }] : c.status === 'paused' ? [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }] : c.quietAt ? [{ t: '催办', k: 'nudge', id: c.id, ic: 'play' }] : c.kind === 'plan' && n > 1 ? [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }] : [], next: c.status === 'failed' ? ['是否紧急？', '跳过此步骤有何影响？'] : [c.kind === 'plan' ? '预计何时开始？' : c.quietAt ? '是否紧急？' : '预计还需多长时间？', '执行此任务的原因是什么？'], read: [c.id] };
  return { lead: ids.length ? `正在等待${refs(ids.slice(0, 2))}${ids.length > 2 ? `等 ${ids.length} 项` : ''}。` : `正在等待${nameOf(off[0].slice(1))}恢复执行，该 agent 已暂停。`, rows: ids.slice(0, 5).map(id => ({ ic: kindInfo(S.cards[id])[0], tone: troubleOf(S, S.cards[id]) ? 'bad' : '', t: refId(id), d: stateOf(S, id), id })), foot: r.length ? `阻塞源头为${srcRef(r[0])}，${SRC[r[0].k][1]}。` : '前置任务完成后自动开始，无需处理。', acts: r.length ? [{ t: '查看完整链路', k: 'tale', id: c.id, ic: 'rel' }] : [], next: ['预计何时开始？', ...(r.length ? ['不处理有何影响？'] : ['执行此任务的原因是什么？'])], read: [c.id, ...ids].slice(0, 6), walk: r.length ? chainWalk(c) : null };
}
/* 别的路：定过的说当时还想过什么；做着的说现在能怎么动 */
function ansElse(c) {
  if (isAsk(c) && c.need) return { lead: '如无法提供，请告知 agent，由其更换方案。', p: [whyAsk(c) + '。'], acts: [{ t: '要求更换方案', k: 'task', v: `无法提供${c.need.items.map(x => x.t).join('、')}，请更换方案`.slice(0, 80), a: agentOf(c), id: c.id, ic: 'plus' }], next: ['延后提供有何影响？', '是否紧急？'], read: [c.id] };
  if (isAsk(c)) { const a = ansPick(c); return { ...a, lead: `白板中共列出 ${c.options.length} 个方案。`, p: ['如均不合适，可在卡片上自行填写。'] }; } const no = c.rejected && c.rejected.length ? c.rejected : (c.options || []).map(o => o.label).filter(x => x !== c.title);
  if (!isTask(c)) return no.length ? { lead: `当时考虑过${no.slice(0, 3).map(x => `“${oneLine(x, 20)}”`).join('、')}。`, p: [c.why ? `未采用的原因：${firstSay(mdPlain(c.why))[0].replace(/^因为/, '')}`.replace(/[。]?$/, '。') : '白板中没有记录未采用的原因。'], acts: c.options && c.kind === 'decision' ? [{ t: '更改决定', k: 'rechoose', id: c.id, ic: 'swap' }] : [], next: ['更改会影响哪些内容？'], read: [c.id] } : { lead: '白板中没有记录其他方案。', p: [c.by === 'user' || c.owner === 'user' ? '该项由你直接决定。' : ''].filter(Boolean), next: ['更改会影响哪些内容？'], read: [c.id] };
  return { lead: '白板中没有记录其他方案。当前可执行的操作：', acts: [...(c.status === 'failed' ? [{ t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }, { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' }] : c.ext ? [{ t: '已就绪', k: 'came', id: c.id, ic: 'check' }] : []), ...(openTask(c) ? [{ t: '转交任务', k: 'menu', id: c.id, ic: 'send' }, ...(c.parked ? [] : [{ t: '搁置', k: 'park', id: c.id, ic: 'park' }])] : [{ t: '重做', k: 'redo', id: c.id, ic: 'again' }])], next: ['是否紧急？', '执行此任务的原因是什么？'], read: [c.id] };
}
/* 急不急：看有几件在等它，离那条时间线还有多远 */
function ansMatter(c) {
  const g = graphOf(S), me = g.by[c.id], out = me ? me.out.map(o => o.id) : g.held[c.id] || [], due = dueLeft(), bad = c.status === 'failed' || isAsk(c) || !!me, n = out.length, use = trace(c.id, 1, 2, 9), rt = [...(g.roots[c.id] || [])].map(x => g.by[x]).filter(Boolean)[0];
  const lead = c.stale ? '较紧急，前提已变化，暂不建议据此执行。' : c.kind === 'result' ? (c.review === 'pending' ? '不紧急，查看后确认是否认可即可。' : '不紧急，供了解。') : c.kind === 'assumption' && c.status === 'open' ? (use.length ? `较为重要，已有 ${use.length} 张卡片据此执行，如不成立均需调整。` : '不紧急，尚无其他内容据此执行。') : ['decision', 'constraint', 'goal'].includes(c.kind) ? (use.length ? `已确定的事项，无需处理。据此执行的卡片有 ${use.length} 张。` : '已确定的事项，无需处理。') : bad ? (n ? `较紧急，影响 ${n} 项任务。` : '不紧急，未影响其他任务。') : rt ? `该项本身无需处理，应处理阻塞源头${srcRef(rt)}。` : n ? `暂无需处理，任务正常推进，完成后有 ${n} 项后续任务。` : '不紧急，没有其他任务依赖此项。';
  return { lead, p: [bad && n && due ? `距离${ref(due.c)}剩余 **${due.n} 天**。` : ''].filter(Boolean), rows: (bad ? out : []).slice(0, 4).map(id => ({ ic: 'wait', t: refId(id), d: stateOf(S, id), id })), acts: inboxItems(S).some(i => i.id === c.id) ? [{ t: '前往处理', k: 'todo', id: c.id, ic: 'inbox' }] : [], next: bad ? (isAsk(c) ? ['延后决定有何影响？'] : ['跳过此步骤有何影响？', '已完成哪些步骤？'].slice(0, c.status === 'failed' ? 2 : 0).concat(c.status === 'failed' ? [] : ['正在等待什么？'])) : c.kind === 'result' ? ['后续有哪些工作？'] : ['有哪些待处理事项？'], read: [c.id, ...(bad ? out : [])].slice(0, 6) };
}
function ansLate(c, no) {
  const d = trace(c.id, 1, 3, 8).filter(x => openTask(S.cards[x.id])), due = dueLeft(); return { lead: d.length ? (no ? `后续 ${d.length} 项任务将无法开始。` : `后续 ${d.length} 项任务将相应延后。`) : no ? '没有其他任务依赖此项，不执行也不影响其他任务。' : '没有其他任务依赖此项，延误仅影响其自身。', p: [due ? `距离${ref(due.c)}剩余 **${due.n} 天**。` : ''].filter(Boolean), rows: d.slice(0, 5).map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: stateOf(S, x.id), id: x.id })), acts: d.length ? [{ t: '查看上下游', k: 'tale', id: c.id, ic: 'rel' }] : [], next: openTask(c) ? ['是否有其他方案？', '预计还需多长时间？'] : [], read: [c.id, ...d.map(x => x.id)].slice(0, 6) };
}
/* 要我做什么：说这一张；这张不用你，就说别的哪张要 */
function ansMe(c) {
  if (isAsk(c)) return ansPick(c); const it = inboxItems(S), me = it.find(i => i.id === c.id), rest = it.filter(i => i.id !== c.id);
  if (c.status === 'failed') return { lead: '需选择处理方式：重试、跳过，或说明调整方式。', p: [c.plain && c.plain.p && c.plain.p.length ? c.plain.p[0] : ''].filter(Boolean), acts: [{ t: '重试', k: 'retry', id: c.id, v: 1, ic: 'again' }, { t: '跳过此步骤', k: 'retry', id: c.id, v: 'skip', ic: 'next' }], next: ['跳过此步骤有何影响？', '是否紧急？'], read: [c.id] };
  if (c.kind === 'result' && c.review === 'pending') return { lead: '请查看结果，确认无误后认可。', p: [c.look ? firstSay(mdPlain(c.look))[0] : ''].filter(Boolean), acts: [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }], next: ['结果是否可靠？', '后续有哪些工作？'], read: [c.id] };
  if (c.kind === 'assumption' && c.status === 'open') return { ...ansWhy(c), lead: '请确认该假设是否成立。' };
  if (c.ext && openTask(c)) return { ...ansCard(c), lead: '外部环节有结果后，请点击“已就绪”。' };
  if (c.status === 'paused') return { lead: '任务已暂停，可点击继续执行。', acts: [{ t: '继续执行', k: 'resume', id: c.id, ic: 'play' }], next: ['是否紧急？', '已完成哪些步骤？'], read: [c.id] };
  return { lead: '该卡片无需处理。', p: [rest.length ? `其他卡片有 ${rest.length} 项待处理，建议先查看${S.cards[rest[0].id] ? refId(rest[0].id) : oneLine(rest[0].t, 20)}。` : '其他卡片也没有待处理事项。'], acts: rest.length ? [{ t: '逐项处理', k: 'lens', v: 'todo', ic: 'inbox' }] : [], next: rest.length ? ['有哪些待处理事项？'] : ['当前进展如何？'], read: [c.id, ...rest.slice(0, 2).map(i => i.id)].filter(x => S.cards[x]) };
}
/* 这张没有选项，却问选哪个 */
function ansNoPick(c) { const Q = Object.values(S.cards).filter(isAsk); return { lead: '该卡片没有可选项。', rows: Q.slice(0, 4).map(x => ({ ic: x.need ? 'need' : 'question', tone: 'bad', t: ref(x), d: x.options && x.options.some(o => o.rec) ? `推荐：${x.options[recOf(x)].label}` : '', id: x.id })), foot: Q.length ? `以上 ${Math.min(4, Q.length)} 项需要决策。` : '', next: Q.length ? ['第一项的详细情况'] : ['当前进展如何？'], read: (Q.length ? Q : [c]).slice(0, 4).map(x => x.id) }; }
/* 在白板的文字里找原话 */
function quotes(rx, n = 4) {
  const out = []; for (const c of Object.values(S.cards)) for (const t of [c.title, c.why, c.context, c.sub, c.look, c.doneLine, c.body, c.crit, c.text, c.mind, c.metric, c.ext && c.ext.note, ...(c.options || []).map(o => o.label + (o.detail ? '，' + o.detail : ''))]) {
    if (!t || out.length > 40) continue; const p = mdPlain(t).split(/(?<=[。！？；\n])/).find(x => rx.test(x)); if (p) { out.push({ ic: kindInfo(c)[0], t: ref(c), d: `“${shortT(p.trim(), 52)}”`, id: c.id, u: c.upd }); break; }
  }
  for (const x of tellsOf(S)) { const p = mdPlain(x.text).split(/(?<=[。！？；\n])/).find(y => rx.test(y)); if (p) out.push({ ic: x.k, t: `${nameOf(x.by)}的说明`, d: `“${shortT(p.trim(), 52)}”`, id: x.card, u: x.at }); }
  return out.sort((a, b) => b.u - a.u).slice(0, n);
}
/* 白板上的每段话都算一份：卡片、说过的事、问过的话。越少见的词越说明问题；白板上从没出现过的词不算数 */
function docs() {
  const key = LOG.length + '/' + HIST; if (B.dc && B.dc.key === key) return B.dc; const a = [], df = new Map();
  for (const c of Object.values(S.cards)) a.push({ k: 'card', id: c.id, title: `${c.title || ''} ${c.short || ''}`, text: cardText(c) });
  for (const n of tellsOf(S)) a.push({ k: 'tell', id: n.id, title: '', text: mdPlain(n.text) });
  for (const t of Object.values(S.threads)) if (!t.gone) t.msgs.forEach((m, i) => { const r = t.msgs[i + 1]; if (m.by === 'user' && r && r.by !== 'user') a.push({ k: 'talk', id: t.id, i, title: m.text, text: m.text + ' ' + mdPlain(r.text) }); });
  for (const d of a) { d.g = grams(mdPlain(d.text)); d.tg = grams(d.title); d.g.forEach(g => df.set(g, (df.get(g) || 0) + 1)); } return B.dc = { key, a, df, tv: new Set(a.flatMap(d => [...d.tg])) };
}
function seek(sub, rx, why) {
  const D = docs(), G = [...sub.g], in1 = G.filter(g => D.df.has(g)); if (!in1.length) return []; const w = g => 1 / Math.sqrt(D.df.get(g)), all = in1.reduce((n, g) => n + w(g), 0), cover = in1.length / G.length;
  return D.a.map(d => { let n = 0, tn = 0; for (const g of in1) { if (d.g.has(g)) n += w(g); if (d.tg.has(g)) tn += w(g); } return n ? { ...d, cover, score: n / all + tn / all * 0.35 + (d.k === 'tell' ? 0.12 : 0) + (rx && rx.test(d.text) ? 0.1 : 0) + (why && d.k === 'card' ? (S.cards[d.id].why || S.cards[d.id].look || S.cards[d.id].context || S.cards[d.id].doneLine ? 0.2 : -0.25) : 0) } : null; }).filter(Boolean).sort((x, y) => y.score - x.score);
}
/* 一段话里最贴着问题的那一句 */
function bestSent(text, sub, rx) { const G = [...sub.g]; let best = [0, '']; for (const p of String(text).split(/\n|(?<=[。！？；])/).map(x => mdPlain(x))) { const s = p.trim().toLowerCase(), n = G.filter(g => s.includes(g)).length + (n0(s, rx) ? 0.7 : 0); if (n > best[0]) best = [n, p.trim()]; } return best[1]; }
const n0 = (s, rx) => rx && rx.test(s), RT = /\d+ ?[月日号点天周]|明天|后天|昨天|下周|月底|年前|前后|上午|下午|晚上/, RN = /\d/;
const stop = t => t.replace(/[。；，,;\s]*$/, '。');
function ansTell(n) { const [h, r] = firstSay(mdPlain(n.text)); return { who: n.by, lead: stop(h), p: [r].filter(Boolean), foot: `记录时间：${fmtNear(n.at)}${n.card && S.cards[n.card] ? `，见${refId(n.card)}` : ''}。`, acts: (n.ops || []).filter(o => o.do === 'task').map(o => ({ t: o.t, k: 'task', v: o.title, a: o.to || n.by, ic: 'plus' })), read: n.card && S.cards[n.card] ? [n.card] : [], next: ['有哪些需要关注的问题？', '有哪些待处理事项？'] }; }
function ansTalk(d) { const t = S.threads[d.id], r = t.msgs[d.i + 1], [h, x] = firstSay(r.text); return { who: r.by, lead: stop(h), p: [x].filter(Boolean), foot: `你曾于${at1(t.msgs[d.i].at)}提出此问题，以上为当时的回复。`, read: t.card && S.cards[t.card] ? [t.card] : [], next: [] }; }
function ansQuote(c, s) { return { lead: stop(s), p: [s === c.title ? ansCard(c).lead : `出自${ref(c)}。`], read: [c.id], next: askIdeas(c).slice(0, 2).map(x => x[0]) }; }
function hitRow(h, sub) {
  if (h.k !== 'card') { const n = S.tells[h.id]; return { ic: h.k === 'tell' ? n.k : 'comment', t: h.k === 'tell' ? `${nameOf(n.by)}的说明：${TELL[n.k][0]}` : '历史提问', d: `“${shortT(bestSent(h.text, sub), 54)}”`, id: h.k === 'tell' ? n.card : S.threads[h.id].card }; }
  const c = S.cards[h.id], s = bestSent(h.text, sub); return { ic: kindInfo(c)[0], tone: troubleOf(S, c) ? 'bad' : '', t: ref(c), d: s && s !== c.title ? `“${shortT(s, 54)}”` : `${stateOf(S, c.id)}${c.look || c.doneLine || c.why || c.sub ? ' · ' + oneLine(firstSay(mdPlain(c.look || c.doneLine || c.why || c.sub))[0], 36) : ''}`, id: c.id };
}
function ansTopic(name, H, sub) { const ids = H.filter(h => h.k === 'card').map(h => h.id); return { who: 'board', lead: `${name ? `与“${name}”` : '与此'}相关的内容共 **${H.length} 处**。`, rows: H.slice(0, 6).map(h => hitRow(h, sub)), next: ids.length ? ['第一项的详细情况'] : [], read: ids.slice(0, 6) }; }
/* 问题里哪几个字，白板上真有 */
const known = (K, t) => { const sub = K.text; t = t.toLowerCase(); let b = ''; for (let i = 0; i < sub.length; i++) for (let j = i + 2; j <= sub.length; j++) if (j - i > b.length && t.includes(sub.slice(i, j).toLowerCase())) b = sub.slice(i, j); return b; };
/* 问的是一个数：最近一次是多少，怎么变过来的 */
function ansNumber(q) {
  const A = []; for (const c of Object.values(S.cards)) for (const m of c.metrics || []) if (q.includes(m.k) || (m.k.length > 2 && lap(m.k, q) / Math.max(1, grams(m.k).size) > 0.7)) A.push({ c, m, t: c.at }); const live1 = Object.values(S.cards).filter(c => c.kind === 'activity' && c.status === 'running' && c.metric && A.some(x => c.metric.includes(x.m.k))); if (!A.length) return null;
  const k = A[0].m.k, L = A.filter(x => x.m.k === k && !x.c.stale).sort((x, y) => x.t - y.t), z = last(L) || A[0], a = L[0], now = live1.find(c => c.metric.includes(k)), cur = now && now.metric.split(/[·；;]/).find(x => x.includes(k)), g = targetOf(k);
  return { who: agentOf(z.c) || 'board', lead: now ? `当前轮次为 **${cur.replace(k, '').trim()}**。` : `最近一次为 **${z.m.v}**。`, p: [now ? `上一次提交的结果为 ${z.m.v}（${ref(z.c)}）。` : `来自${ref(z.c)}，${fmtNear(z.t)}。`, L.length > 1 ? `从 ${a.m.v} 变化至 ${z.m.v}，共提交 ${L.length} 次。` : '', g ? `目标为${g.t}，${(g.up ? parseFloat(z.m.v) >= g.v : parseFloat(z.m.v) <= g.v) ? '已达成' : '尚未达成'}。` : '', defOf(z.m) ? `${k}：${defOf(z.m)}。` : ''].filter(Boolean), rows: L.length > 1 ? L.slice(-5).reverse().map(x => ({ ic: 'result', t: `**${x.m.v}** ${ref(x.c)}`, d: `${fmtNear(x.t)}${x.c.look ? ' · ' + oneLine(firstSay(mdPlain(x.c.look))[0], 30) : ''}`, id: x.c.id })) : [], read: [now && now.id, ...L.slice(-4).map(x => x.c.id)].filter(Boolean), next: ['此数值如何得出？', '后续有哪些工作？'] };
}

/* ---------- 说的是一句指令：照做，能撤销 ---------- */
const cleanAsk = m => clean(m).replace(/^(让|叫|请)?.{0,6}?(去|来)/, '').replace(/^(查|做)(一?下|一查)/, '$1').trim();
function ansDo(q, c, a) {
  const did1 = (lead, id, next) => ({ lead, ran: true, read: id ? [id] : [], next: next || ['当前进展如何？'] }), task = c && openTask(c), open = id => S.cards[id];
  if (/(都|全部|全|所有人?).{0,3}(停|暂停)/.test(q)) { AGENT_IDS.filter(x => !S.meta[x].paused).forEach(pauseAgent); return did1('所有 agent 均已暂停，当前进度已保留。', null, ['全部继续']); }
  if (/(都|全部|全).{0,3}(继续|接着|恢复)/.test(q)) { AGENT_IDS.filter(x => S.meta[x].paused).forEach(pauseAgent); return did1('所有 agent 均已恢复执行。', null); }
  if (c && isAsk(c) && !c.need) { const n = q.match(/第?\s*([一二三四五1-5])\s*(个|种|项)?/), i = c.options.findIndex(o => q.includes(o.label) || (grams(o.label).size > 1 && [...grams(o.label)].filter(g => q.toLowerCase().includes(g)).length / grams(o.label).size > 0.6)), j = i >= 0 ? i : /推荐|你定|听你|按你/.test(q) ? recOf(c) : n && /选|就|用|按|第/.test(q) ? '一二三四五'.indexOf(n[1]) >= 0 ? '一二三四五'.indexOf(n[1]) : +n[1] - 1 : -1; if (c.options[j]) { const h = (graphOf(S).by[c.id] || { out: [] }).out.length, l = c.options[j].label; userAnswer(c.id, j); return did1(`已决定：**${l}**。${h ? `${h} 项任务可继续。` : ''}`, c.id, ['后续有哪些工作？', '更改决定有何影响？']); } }
  if (c && c.need && isAsk(c) && /好了|给了|弄好|放好|搞定|可以了/.test(q)) { gaveNeed(c.id); return did1('已提供，任务继续执行。', c.id); }
  if (task && a && a !== agentOf(c) && /交给|给|让|换/.test(q)) { giveTo(c.id, a); return did1(`${ref(c)}已转交给**${nameOf(a)}**，排在下一项。`, c.id, ['执行此任务的原因是什么？']); }
  if (task && /先放|以后再说|先不做|先别做|搁/.test(q)) { parkTask(c.id); return did1(`${ref(c)}已搁置，暂不执行。`, c.id); }
  if (task && /先做|优先|提前|插队|赶紧|先赶|往前/.test(q)) { if (c.kind === 'plan') { doFirst(c.id); return did1(`${ref(c)}已排到最前，当前任务完成后执行。`, c.id); } return did1(`${ref(c)}正在执行中。`, c.id); }
  if (c && c.kind === 'activity' && ['running', 'waiting'].includes(c.status) && /停|暂停|别做|别跑/.test(q)) { pauseTask(c.id); return did1(`${ref(c)}已暂停，当前步骤「${c.stepNote || '开始'}」。`, c.id, ['继续执行']); }
  if (task && c.kind === 'plan' && /^(那就|那)?先/.test(q)) { doFirst(c.id); return did1(`${ref(c)}已排到最前，当前任务完成后执行。`, c.id); }
  if (c && c.status === 'paused' && /继续|接着|恢复|开始/.test(q)) { resumeTask(c.id); return did1(`${ref(c)}已继续执行。`, c.id); }
  if (c && c.parked && /拿回|继续|做吧|排回/.test(q)) { parkTask(c.id, false); return did1(`${ref(c)}已恢复排队。`, c.id); }
  if (c && c.status === 'failed' && /再试|重试|跳过/.test(q)) { retryTask(c.id, /跳过/.test(q) ? 'skip' : 1); return did1(/跳过/.test(q) ? '已跳过该步骤，继续执行。' : '已安排重试。', c.id); }
  if (c && c.quietAt && /催|问问|看看/.test(q)) { nudgeTask(c.id, 1); return did1('已催办。', c.id); }
  if (a && /停|暂停/.test(q)) { if (!S.meta[a].paused) pauseAgent(a); return did1(`**${nameOf(a)}**已暂停。`, null, [`恢复${nameOf(a)}`]); }
  if (a && /继续|接着|恢复/.test(q)) { if (S.meta[a].paused) pauseAgent(a); return did1(`**${nameOf(a)}**已恢复执行。`, null); }
  if (c && c.kind === 'result' && c.review === 'pending' && /认可|没问题|通过|可以了|行/.test(q)) { userReview(c.id, 'ok'); return did1(`${ref(c)}已认可。`, c.id); }
  if (c && /重做|重跑|重新|再做一遍|再来/.test(q)) { const src = c.kind === 'result' ? Object.values(S.edges).find(e => e.to === c.id && e.rel === '产出') : isTask(c) ? { from: c.id } : null; if (src && open(src.from)) { redoTask(src.from); return did1(`${refId(src.from)}已安排重做。`, src.from); } }
  const words = q.replace(/^(好|行|嗯|那|就)[，,。\s]*/, '').trim();
  if (/决策|以后.{0,10}(都|一律|就|不)|就这么定|定下来|统一/.test(q) && words.length > 5) return { lead: '是否保存为决策？保存后 agent 将据此执行。', p: [`“${shortT(words, 60)}”`], acts: [{ t: '保存为决策', k: 'decide', v: words.replace(/(，|。)?(记成?|作为)?(一条)?决策/, ''), ic: 'decision' }, { t: '保存为约束', k: 'rule', v: words, ic: 'constraint' }], read: c ? [c.id] : [], next: [] };
  if (/记一下|提醒|别忘|备忘/.test(q)) { const t = words.replace(/^(帮我)?(记一下|提醒(大家|它|我)?|别忘了?|备忘)[，：:,\s]*/, ''); chatNote(t); return did1('已保存为便签，相关 agent 均会读取。', null); }
  const w = a || (c && agentOf(c)) || AGENT_IDS[0], t = cleanAsk(words.replace(nameOf(w), '')) || words, order = /^(先|那就|现在|赶紧)?(帮我|帮忙|麻烦|请|让|叫|去|加|派|排|开|再|顺便|把|给|查|做|写|改|补|试|画|整理|对比|测|跑|算|列|找|换)/.test(words) || (a && /让|叫|交给/.test(q));
  // 不像吩咐，像是一句看法：别自作主张，问一声要怎么处理
  if (!order || (/^先/.test(words) && !c)) return words.length > 3 ? { lead: '请选择对此内容的处理方式。', p: [`“${shortT(words, 60)}”`], acts: [{ t: '分配给' + nameOf(w), k: 'task', v: words, a: w, id: c ? c.id : null, ic: 'plus' }, { t: '保存为决策', k: 'decide', v: words, ic: 'decision' }], read: c ? [c.id] : [], next: [] } : null;
  if (t.length > 2) { if (task && /再?加(一)?步|顺便|多做/.test(q)) { board.update(agentOf(c), c.id, stepPatch(c, [...(c.steps && c.steps.length ? c.steps : DEF()), { k: uid('s'), t: shortT(t, 18) }])); return did1(`已为${ref(c)}新增步骤：${shortT(t, 18)}。`, c.id); } const id = chatTask(t, w, c); return did1(`已分配给**${nameOf(w)}**：${ref(S.cards[id])}。`, id, ['预计何时开始？', '优先处理']); }
  return null;
}
/* 聊天里派的活、记的便签，来处写明“聊天” */
function chatTask(t, a, c) { const id = uid('u'), go = () => { emit({ type: 'place', by: 'user', card: { id, kind: 'plan', lane: a, agent: a, status: 'todo', title: shortT(t, 40), short: shortT(t, 12), sub: t.length > 40 ? t : '', origin: '对话', edited: { at: Date.now(), fields: ['new'] } } }); if (c && S.cards[c.id] && c.id !== id) emit({ type: 'link', by: 'user', id: eid(c.id, id), from: c.id, to: id, rel: relFor(c) }); }; go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go); return id; }
function chatNote(t) { const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind: 'note', lane: 'anchor', text: t, short: shortT(t, 10), origin: '对话', edited: { at: Date.now(), fields: ['new'] } } }); go(); did('新增便签', () => emit({ type: 'remove', by: 'user', id }), go); return id; }
function chatDecide(t, kind) { const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind, lane: kind === 'constraint' ? 'anchor' : 'decision', ...(kind === 'decision' ? { status: 'active', decidedAt: Date.now() } : {}), title: shortT(t, 40), short: shortT(t, 12), why: t.length > 40 ? t : '', origin: '对话', edited: { at: Date.now(), fields: ['new'] } } }); go(); did(kind === 'decision' ? '新增决策' : '新增约束', () => emit({ type: 'remove', by: 'user', id }), go); return id; }

/* ---------- 听懂在问什么 ---------- */
const alike = (a, b) => { const A = grams(a), Q = grams(b); if (!A.size || !Q.size) return a === b ? 1 : 0; let h = 0; A.forEach(g => { if (Q.has(g)) h++; }); return h / Math.max(A.size, Q.size); };
/* ctx 正看着的卡，to 指名问谁，past 上一个回答说到的卡 */
function think(q0, ctx, to, past) { { const o = S.cards[(ctx || [])[0]], x = o && (QA[o.id] || []).find(y => y[0] === q0.trim()); if (x) return ansQA(o, x, to); } const q = plainQ(q0), or = to ? null : oral(q, S.cards[(ctx || [])[0]]), a = or && typeof or !== 'string' ? or : think0(plainQ(or || q), ctx, to, past), k = q0.trim().replace(/[？?。]$/, ''); a.next = [...new Set(a.next || [])].filter(x => x.replace(/[？?。]$/, '') !== k); const t = x => typeof x === 'string' ? x.replace(/。{2,}/g, '。').replace(/[，：、]。/g, '。') : x; a.lead = t(a.lead); a.foot = t(a.foot); a.p = (a.p || []).map(t); (a.rows || []).forEach(r => { r.t = t(r.t); r.d = t(r.d); }); return a; }
const follows = q => { const k = q.replace(/[？?。]$/, ''); return !WHOLE_Q.test(q) && (k === '通俗说明' || Object.values(FORMAL).includes(k)); };
const ansQA = (o, x, to) => { const t = typeof x[1] === 'function' ? x[1](o) : x[1], [h, r] = firstSay(t); return { who: to || agentOf(o) || 'board', lead: h, p: r ? [r] : [], read: [o.id], next: [...(QA[o.id] || []).map(y => y[0]), ...askIdeas(o).map(y => y[0])].filter((y, i, a) => y !== x[0] && a.indexOf(y) === i).slice(0, 3) }; };
function think0(q, ctx = [], to = null, past = []) {
  q = q.trim(); { const o = S.cards[ctx[0]], x = o && (QA[o.id] || []).find(y => y[0] === q); if (x) return ansQA(o, x, to); } if (WHOLE_Q.test(q)) ctx = []; const m = mentions(S, q), ag = called(q), whole = RX.whole.test(q), nth = q.match(/第([一二三四五1-5])(件|个|条|处|项)/), pn = nth ? '一二三四五'.indexOf(nth[1]) >= 0 ? '一二三四五'.indexOf(nth[1]) : +nth[1] - 1 : -1;
  // 问的话里另有主语、和眼前这张不沾边：别硬往这张上套，去别处找
  const sub = gist(q), cur = S.cards[ctx[0]], R = k => RX[k].test(q), about = !!cur && (!sub.g.size || lap(sub, cardText(cur)) > 0 || RX.it.test(q) || (isAsk(cur) && R('pick'))), pick = m[0] && (m[0].sure || !about) ? m[0].id : null, nthId = pn >= 0 && (nth[2] !== '个' || !(cur && isAsk(cur))) ? past[pn] : null, rx = R('when') ? RT : R('num') ? RN : null;
  const H = sub.g.size && !WHOLE_Q.test(q) ? seek(sub, rx, R('why')).filter(h => h.cover > 0.24 && h.score > 0.45) : [], hits = about ? [] : H, h0 = hits[0], sure = m[0] && m[0].sure, near = h => H.filter(x => x.score > h.score * 0.8);
  const id = (sure && pick) || nthId || (h0 && h0.k === 'card' && !whole ? h0.id : null) || (!h0 && pick) || (whole ? null : about && ctx[0]) || (!cur && past[0] && (RX.it.test(q) || follows(q)) && past[0]) || null, c = S.cards[id] || null, done = a => a && { who: to || (c && agentOf(c)) || 'board', ...a };
  // 事先备好的问答
  const pool = Object.entries(QA).filter(([i]) => S.cards[i] && (!c || c.id === i)).flatMap(([i, a]) => a.map(x => [alike(x[0], q), x, i])).sort((x, y) => y[0] - x[0]), hit = pool[0];
  if (hit && hit[0] > 0.55) return ansQA(S.cards[hit[2]], hit[1], to);
  if (/^(你好|嗨|hi|hello|在吗)/i.test(q) && q.length < 8) return done({ lead: '你好，请输入问题。', next: ['当前进展如何？', '有哪些待处理事项？', '引导浏览'], read: [] });
  if (/^(谢谢|多谢|好的?|知道了|明白了?|懂了|ok|嗯+|行)[！!。~～]*$/i.test(q)) return done({ lead: '好的，如有疑问可随时提问。', next: c && isAsk(c) ? ['推荐哪个选项？'] : ['有哪些待处理事项？'], read: [] });
  { const x = recall(q, sure || (cur && about && RX.it.test(q))); if (x) return done(x); }
  if (R('tour')) return done({ ...ansNow(), who: 'board', lead: '以下按顺序浏览，点击右侧箭头查看下一张。', p: [], rows: [], foot: '', auto: 'walk' });
  const polite = /^(能不能|可不可以|可以|麻烦|请|帮我|帮忙)/.test(q), told = (ag && /^(先|那就|再|请|麻烦你?)?(让|叫|请|派)/.test(q)) || /^(帮我|帮忙|麻烦你?帮)/.test(q), isQ = !told && R('ask') && !(polite && !/为什么|怎么|多久|什么时候/.test(q));
  if (!R('plain')) { const x = ansCall(q, c || cur || null); if (x) return { who: 'board', ...x }; }
  if (!isQ && !R('plain')) { const t = !sure && H.find(h => h.k === 'card' && openTask(S.cards[h.id]) && h.score > 1.1), d = ansDo(q, t && !(cur && cur.id !== t.id && lap(sub, cur.title) >= lap(sub, S.cards[t.id].title)) ? S.cards[t.id] : c, ag); if (d) return { who: 'board', ...d }; }
  if (R('plain')) return done(ansPlain(c));
  const tm = ansTerm(q, c); if (tm) return done(tm);
  if (ag && !told && !sure && (R('now') || R('stuck') || R('why'))) return done(ansNow(ag));
  if (R('first')) return done({ who: 'board', ...(graphOf(S).src.length ? ansStuck() : ansTodo()) });
  if (R('left') && !(sure && c && c.kind === 'plan')) return done({ who: 'board', ...ansLeft() });
  if (R('num') && !sure) { const x = ansNumber(q); if (x) return x; }
  if (R('when') && /上线|上架|发布|交付|完工|结束/.test(q) && !sure && !about) return done({ who: 'board', ...ansWhenAll() });
  if (R('who') && !sure) { const x = AGENT_IDS.find(y => q.includes(nameOf(y))); if (x) return { who: 'board', lead: `由**${nameOf(x)}**负责${ACTORS[x].job ? `，其职责为${ACTORS[x].job}` : ''}。`, p: [`当前状态：${ansNow(x).lead}`], read: ansNow(x).read, next: ['整体进展如何？'] }; }
  // 以前问过、或者 agent 说过的，直接拿那时的话来答
  if (h0 && !sure && h0.k === 'talk' && (alike(h0.title, q) > 0.4 || h0.score > 0.9)) return ansTalk(h0);
  if (h0 && !sure && h0.k === 'tell' && (h0.cover > 0.5 || chars(sub, h0.text) >= 0.7)) return ansTell(S.tells[h0.id]);
  if (c && !sure && h0 && !R('plain') && !R('why')) {
    if (R('when') && ['goal', 'constraint'].includes(c.kind) && !RT.test(bestSent(h0.text, sub, RT))) return done({ who: 'board', ...ansWhenAll() });
    if (near(h0).length > 1 && !(rx && R('when')) && (h0.score > 0.75 || !/吗|能|会|有没有|是不是|(.)不\1/.test(q))) return done(ansTopic(known(sub, h0.text), near(h0), sub));
    if (h0.k === 'card' && !isAsk(c) && !(openTask(c) && !R('num'))) { const n = tellsOf(S, c.id).find(x => lap(sub, x.text) > 1); if (n) return ansTell(n); const s = bestSent(h0.text, sub, rx); if (s && (c.kind !== 'result' || rx) && !R('impact') && !R('from') && !R('done')) return done(ansQuote(c, s)); }
  }
  if (c && R('skip') && isTask(c)) return done(c.status === 'failed' ? ansSkip(c) : { lead: c.status === 'done' ? '任务已完成，没有可跳过的步骤。' : '任务未出错，无需跳过步骤。', p: c.status === 'done' ? [] : ['如需取消某一步骤，可双击卡片将其删除。'], next: c.status === 'done' ? ['结果用于何处？'] : ['剩余哪些步骤？'], read: [c.id] });
  if (c && isAsk(c) && !c.need) { const i = optAt(c, q); if (i >= 0 && !R('why')) return done(ansOpt(c, i)); }
  if (/(还能|能不能|可以).{0,4}(改|反悔)/.test(q)) return done({ lead: '可以更改。', p: ['在该决策上点击“更改决定”即可。已据此执行的内容会列出，由你确认是否重做，不会自动执行。'], next: ['更改会影响哪些内容？'], read: c ? [c.id] : [] });
  if (/(能|可以).{0,3}(快|提前)|快一点|加快/.test(q)) { const g = graphOf(S), x = c && [...(g.roots[c.id] || [])].map(y => g.by[y])[0]; return done(x ? { lead: `可以，需先处理${srcRef(x)}。`, p: [`其状态为「${SRC[x.k][1]}」，${c ? ref(c) : '后续任务'}因此受阻。`], acts: S.cards[x.id] ? [{ t: '前往处理', k: 'todo', id: x.id, ic: 'inbox' }] : [], read: [c.id, x.id].filter(y => S.cards[y]), next: ['不处理有何影响？'] } : c && c.kind === 'plan' ? { lead: '可排到最前。', acts: [{ t: '优先执行', k: 'first', id: c.id, ic: 'first' }], read: [c.id], next: [] } : { lead: '该任务当前未受阻，进度取决于执行本身。', p: ['可调整步骤：双击卡片并移除不需要的步骤，agent 将按新的步骤执行。'], read: c ? [c.id] : [], next: ['剩余哪些步骤？'] }); }
  if (c && !whole) {
    if (R('steps')) return done(ansSteps(c)); if (R('remain')) return done(ansRemain(c)); if (R('waitq') && !R('todo')) return done(ansWaiting(c)); if (R('me')) return done(ansMe(c)); if (R('matter') && !R('impact')) return done(ansMatter(c));
    if (R('other') || (c.need && isAsk(c) && /给不了|没有(这个|这些)?$|拿不到|弄不到/.test(q))) return done(ansElse(c)); if (R('wrong') && !isAsk(c)) return done(ansImpact(c)); if (R('late')) return done(isAsk(c) ? ansDelay(c) : ansLate(c));
    if (R('pick') && !c.options && !c.need) return done(ansNoPick(c));
    if (c.status === 'failed' && (R('why') || R('stuck') || R('now'))) return done(ansCard(c));
    { const n = tellsOf(S, c.id)[0]; if (n && c.kind !== 'decision' && !isAsk(c) && (R('why') || /晚|慢|贵|换|怎么回事/.test(q)) && (lap(q, n.text) || /晚|慢|贵|花|换|怎么回事/.test(q))) return ansTell(n); }
    if (R('risk') && about) return done(isAsk(c) ? ansPick(c) : ansCard(c));
    if (/做完(以后|之后|了)?(轮到|是)|后来用|用在哪|轮到什么/.test(q)) { const d = trace(c.id, 1, 1); return done(d.length ? { lead: `后续使用该结果的有${refs(d.slice(0, 3).map(x => x.id))}。`, rows: d.map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: stateOf(S, x.id), id: x.id })), read: [c.id, ...d.map(x => x.id)], next: ['预计何时完成？'] } : { lead: '白板中没有记录后续用途。', read: [c.id], next: ['执行此任务的原因是什么？'], miss: false }); }
    if (R('delay') && !R('pick')) return done(!isTask(c) && !isAsk(c) ? ansImpact(c) : ansDelay(c.status === 'done' ? null : c, /不做|不管|不处理/.test(q)));
    if (R('impact')) return done(ansImpact(c));
    if (R('pick') && (c.options || c.need)) return done(ansPick(c));
    if (c.kind === 'result' && /可信|靠谱|准吗|准不准|对吗|确定吗/.test(q)) { const a = ansTrust(c); return done({ ...a, lead: trustLine(c), p: [a.lead, ...a.p] }); }
    if (c.kind === 'result' && (R('trust') || R('from') || R('why'))) return done(ansTrust(c));
    if (R('from')) return done(ansFrom(c));
    if (R('who') && !AGENT_IDS.some(a => q.includes(nameOf(a)))) return done(ansWho(c));
    if (R('when')) return done(['constraint', 'goal'].includes(c.kind) ? { who: 'board', ...ansWhenAll() } : ansWhen(c));
    if (R('stuck') && (graphOf(S).wait[c.id] || troubleOf(S, c))) return done({ ...ansCard(c), walk: chainWalk(c) });
    if (R('why')) return done(ansWhy(c));
    if (/选择|选项|还有别的/.test(q) && (c.options || (c.rejected || []).length)) return done(c.options && isAsk(c) ? ansPick(c) : { lead: `当时考虑过${(c.rejected || c.options.map(o => o.label)).map(x => `“${oneLine(x, 20)}”`).join('、')}。`, p: ['白板中没有记录未采用的原因。'], read: [c.id], next: ['更改会影响哪些内容？'] });
    if (R('done')) { const a = ansCard(c); return done(c.status === 'done' ? a : { ...a, lead: '尚未完成。' + a.lead }); }
    if (R('now') || pick || pn >= 0 || /是什么|干什么|做什么|怎么|细一点|细说/.test(q)) return done(ansCard(c));
  }
  if (R('todo')) return done({ who: 'board', ...ansTodo() });
  if (R('delay')) return done({ who: 'board', ...ansDelay(null) });
  if (R('stuck')) return done({ who: 'board', ...ansStuck() });
  if (R('diff')) return done({ who: 'board', ...ansDiff() });
  if (R('risk')) return done({ who: 'board', ...ansRisk() });
  if (R('cost')) { const x = ansCost(); if (x) return done({ who: 'board', ...x }); }
  if (R('who')) return done({ who: 'board', ...ansWho(null) });
  if (R('next')) return done({ who: 'board', ...ansNext() });
  if (R('when')) return done({ who: 'board', ...ansWhenAll() });
  if (R('now')) return done(ansNow(ag || (to && !whole ? to : null)));
  if (ag) return done(ansNow(ag));
  // 问法没听懂，但白板上有原话：把原话找出来
  if (H[0] && !R('plain')) { const h = H[0]; if (h.k === 'tell' && (h.cover > 0.5 || chars(sub, h.text) >= 0.7)) return ansTell(S.tells[h.id]); if (h.k === 'talk' && h.score > 0.9) return ansTalk(h); if (near(h).length > 1 && h.score > 0.75) return done(ansTopic(known(sub, h.text), near(h), sub)); }
  const f = H.length ? { lead: '白板中没有直接的答案，以下为相关内容。', rows: H.slice(0, 3).map(h => hitRow(h, sub)), near: (H.find(h => h.k === 'card') || {}).id, read: H.filter(h => h.k === 'card').slice(0, 3).map(h => h.id) } : null, w = to || (f && S.cards[f.near] && agentOf(S.cards[f.near])) || routeTo(q) || (c && agentOf(c)) || AGENT_IDS[0];
  return { ...(f || { lead: '白板中没有相关记录。', p: [], read: [] }), who: 'board', wait: w ? { to: w, q, id: c ? c.id : f ? f.near : null } : null, foot: w ? `已转交给**${nameOf(w)}**，${agentState(S, w).state === 'run' ? '将在完成当前步骤后回复' : S.meta[w].paused ? '该 agent 已暂停，恢复后回复' : '即将查看'}。` : '', next: [] };
}
/* 转过去的问题，那个 agent 过一会儿回：知道的就说，不知道的老实讲，给你一个能往下走的办法 */
function lateAnswer(w) {
  const c = S.cards[w.id], t = shortT(w.q.replace(/[?？。\s]+$/, ''), 24);
  return { who: w.to, lead: '执行记录中没有相关内容，无法确认。', p: [`如需确切答案，可单独安排核查，不影响当前任务。`], acts: [{ t: '安排核查', k: 'task', v: '核查：' + t, a: w.to, id: c ? c.id : null, ic: 'plus' }], next: [], read: c ? [c.id] : [] };
}
/* 开聊之前，先用一两句说清现在 */
function sayNow() {
  const C = Object.values(S.cards), g = graphOf(S), n = inboxItems(S).length, run = C.filter(c => c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt).length, top = g.src.find(x => x.out.length); if (!C.length) return '当前看板暂无内容。输入项目目标即可开始。';
  return `${run ? `${run} 项进行中` : '当前没有进行中的任务'}${g.stuck.size ? `，${g.stuck.size} 项受阻` : ''}${n ? `，${n} 项待处理` : ''}。${top ? `建议优先处理${srcRef(top)}。` : ''}`;
}
/* 按眼前的情形，先备好几个最可能问的 */
function askIdeas(c) {
  if (!c) { const g = graphOf(S), away = AWAY && AWAY.b === B.id, far = away && Date.now() - AWAY.t > 3 * DAY; if (far) return [['项目回顾', 'history'], ['上次查看到何处？', 'here'], ['上次查看后有哪些更新？', 'activity'], checkItems().some(x => x.k === 'ruled') ? ['有哪些代为决策？', 'auto'] : ['有哪些待处理事项？', 'inbox']]; return [[away ? '上次查看后有哪些更新？' : '当前进展如何？', 'activity'], ...(g.stuck.size ? [['阻塞原因是什么？', '卡住']] : [['后续有哪些工作？', 'go']]), ...(inboxItems(S).length ? [['有哪些待处理事项？', 'inbox']] : []), [away ? '当前进展如何？' : '近期有哪些更新？', 'history']]; }
  const own = (QA[c.id] || []).map(x => [x[0], 'ask']);
  const K = { question: c.need ? [['需要这些材料的原因是什么？', 'why'], ['无法提供时如何处理？', 'ask'], ['延后提供有何影响？', 'later']] : [['通俗说明', 'plain'], ['推荐哪个选项？', 'star'], ['延后决定有何影响？', 'later'], ['此事项的背景是什么？', 'rel']], result: [['通俗说明', 'plain'], ['此数值如何得出？', 'result'], ['后续有哪些工作？', 'go']], decision: [['作出此决定的理由是什么？', 'why'], ['更改会影响哪些内容？', '影响']], assumption: [['作出此假设的依据是什么？', 'why'], ['假设不成立时需调整哪些内容？', '影响']], plan: [['预计何时开始？', 'clock'], ['执行此任务的原因是什么？', 'why'], ['正在等待什么？', 'wait']], goal: [critsOf(c).some(t => critState(S, t)) ? ['目标还有哪些标准未达成？', 'aim'] : ['距离目标还有哪些差距？', 'aim'], ['项目回顾', 'history']], constraint: [['设定此约束的原因是什么？', 'why'], ['更改会影响哪些内容？', '影响']], note: [['哪些 agent 已读取？', 'seen']], activity: c.status === 'failed' ? [['通俗说明', 'plain'], ['跳过此步骤有何影响？', 'next'], ['已完成哪些步骤？', 'steps']] : c.status === 'done' ? [['执行了哪些步骤？', 'steps'], ['结果用于何处？', 'go']] : [['当前进度如何？', 'activity'], ['预计还需多长时间？', 'clock'], ['执行此任务的原因是什么？', 'why']] }[c.kind] || [];
  return [...own.slice(0, 2), ...K].slice(0, 4);
}
/* 带看：目标、定过的事、在做的、停着的、等你的，一站一句 */
function tourStops() {
  const C = Object.values(S.cards), g = graphOf(S), out = [], put = (id, say) => { if (S.cards[id] && !out.some(o => o.id === id) && out.length < 8) out.push({ id, say }); }, goal = C.find(c => c.kind === 'goal'), dec = C.filter(c => c.kind === 'decision' && c.status !== 'superseded').sort((a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at)), rule = S.lanes.anchor.map(id => S.cards[id]).find(c => c && c.kind === 'constraint'), res = C.filter(c => c.kind === 'result' && !c.stale).sort((a, b) => b.at - a.at)[0], todo = inboxItems(S)[0], top = g.src.find(x => x.out.length && S.cards[x.id]);
  if (goal) put(goal.id, `项目目标：**${goal.title}**。${goal.crit ? `完成标准为「${oneLine(goal.crit, 44)}」。` : ''}`);
  if (rule) put(rule.id, `执行中须遵守的主要约束。${rule.why ? firstSay(mdPlain(rule.why))[0] : ''}`);
  if (dec[0]) put(dec[0].id, `已作出 ${dec.length} 项决策，此为最近一项。${dec[0].why ? firstSay(mdPlain(dec[0].why))[0] : ''}`);
  AGENT_IDS.map(a => ({ a, st: agentState(S, a) })).filter(x => x.st.state === 'run').slice(0, 3).forEach(({ a, st }) => { const c = S.cards[st.card], t = etaOf(c); put(c.id, `**${nameOf(a)}**正在执行此任务，当前步骤「${c.stepNote || '开始'}」${t > MIN ? `，剩余约 ${fmtDur(t)}` : ''}。`); });
  if (res) put(res.id, `最近提交的结果。${res.look ? firstSay(mdPlain(res.look))[0] : ''}`);
  if (top) put(top.id, `阻塞源头：${SRC[top.k][1]}，影响 ${top.out.length} 项任务。`);
  if (todo && todo.id) put(todo.id, `待处理事项，建议优先处理此项${todo.hold ? `，该事项影响 ${todo.hold} 项任务` : ''}。`);
  return out;
}
