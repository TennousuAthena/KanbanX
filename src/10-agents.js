/* --- 10-agents.js --- */
/* =========================================================
   第 7 部分：三个模拟 agent
   这里没有写死的时间线，只有一组规则：看白板现在的样子，决定下一步做什么。
   所以你暂停、加任务、改步骤、删卡片、改主意，它们都会跟着变。
   接上真实 agent 后，这个文件整个换掉，别的部分不用动。
   ========================================================= */
let SPEED = 1, STARTED = false, PASS = 0, LASTR = 0;
const isRan = b => !!b && b.id.startsWith('x_r_');   // 真 agent 跑出来的记录。看它的时候，模拟的项目先停住，别来插话
let SCRIPT = {}, BEATS = {}, QA = {};       // 每个看板自己的剧情
let CLK = {};    // 干活的钟：演示暂停或 agent 被暂停时不走
let RCLK = {};   // 回话的钟：演示暂停了也照样回你
let ARM = {}, VISIT = {};
const TICK = 2200;
/* 条件持续成立 ms 毫秒后做一次 fn；条件一断就重新计时 */
function after(key, a, ms, fn, clk = CLK) {
  const x = ARM[key] || (ARM[key] = { t: clk[a], r: clk === RCLK }); x.p = PASS;
  if (clk[a] - x.t >= ms) { delete ARM[key]; fn(); }
}
function tickSim(dt, now) {
  if (LIVE || !STARTED || !live()) return;
  for (const a of AGENT_IDS) if (!S.meta[a].paused) { CLK[a] += dt * SPEED; RCLK[a] += dt * Math.max(1, SPEED); }
  if (now - LASTR < 110) return;
  LASTR = now; PASS++;
  for (const a of AGENT_IDS) if (!S.meta[a].paused) { answerComments(a, now); readEdits(a); resumeWaiting(a); if (BEATS[a]) BEATS[a](); workAll(a); schedule(a); ownWay(a); }
  for (const k in ARM) if (ARM[k].p !== PASS) delete ARM[k];
}
const locked = id => !!(EDIT && EDIT.id === id);          // 你正在改的卡，agent 先不动
const mineOf = a => Object.values(S.cards).filter(c => agentOf(c) === a);
const isDone = id => !!S.cards[id] && S.cards[id].kind === 'activity' && S.cards[id].status === 'done';
const picked = id => { const q = S.cards[id]; return q && q.kind === 'decision' ? (q.answer >= 0 && q.answer < 3 ? q.answer : -1) : null; };   // null 没定，-1 你自己写的
const glue = (a, b) => a + (/[A-Za-z0-9]$/.test(a) !== /^[A-Za-z0-9]/.test(b) ? ' ' : '') + b;   // 中英文相接补一个空格
const st = (a, k = 0) => a.map((t, i) => ({ k: 's' + i, t, s: i < k ? 'done' : i === k && k ? 'run' : 'todo' }));
const DEF = () => st(['理解', '执行', '自查']);

/* ---------- 干活：一步一步往前走 ---------- */
function workAll(a) {
  for (const c of mineOf(a)) {
    if (c.kind !== 'activity' || c.status !== 'running' || locked(c.id) || c.quietAt) continue;
    const sc = SCRIPT[c.id] || {}, cur = (c.steps || []).find(s => s.s !== 'done');
    if (cur && sc.hold && sc.hold(c, cur)) continue;
    after('work:' + c.id, a, TICK, () => work(a, c, sc));
  }
}
function work(a, c, sc) {
  const steps = clone(c.steps && c.steps.length ? c.steps : DEF());
  let k = steps.findIndex(s => s.s !== 'done');
  if (k < 0) { finish(a, c, steps); return; }
  let f = (steps[k].s === 'run' ? c.frac || 0 : 0) + TICK / (sc.dur ? sc.dur(steps[k]) : c.pace || 5200);
  if (c.trap && !c.again && steps[k].k === c.trap.k && f > 0.5) { steps[k].s = 'fail'; board.update(a, c.id, { status: 'failed', steps, tries: c.trap.tries, error: c.trap.error }); return; }
  if (f >= 0.999) { steps[k].s = 'done'; k++; f = 0; }
  if (k >= steps.length) { finish(a, c, steps); return; }
  steps[k].s = 'run';
  board.update(a, c.id, { steps, frac: +f.toFixed(3), progress: +((k + f) / steps.length).toFixed(3), stepNote: steps[k].t, ...(sc.tick ? sc.tick(steps, k) : {}) });
}
function startTask(a, c) {
  const steps = clone(c.steps && c.steps.length ? c.steps : DEF()), k = Math.max(0, steps.findIndex(s => s.s !== 'done')), sc = SCRIPT[c.id] || {};
  steps[k].s = 'run';
  board.update(a, c.id, { kind: 'activity', status: 'running', started: Date.now(), focus: Date.now(), steps, frac: 0, progress: k / steps.length, stepNote: steps[k].t, blockedText: null, ...(sc.tick ? sc.tick(steps, k) : {}) });
}
function finish(a, c, steps) {
  const sc = SCRIPT[c.id] || {}, extra = steps.filter(s => s.u).map(s => s.t), r = sc.result ? sc.result() : c.out ? { head: c.fin, ...c.out } : sc.done || c.fin ? null : { title: c.title, look: '已完成（模拟）' };
  board.update(a, c.id, { status: 'done', progress: 1, frac: 0, steps: steps.map(s => ({ ...s, s: 'done' })), finished: Date.now(), doneLine: sc.done ? sc.done() : r && r.head || c.fin || '完成' });
  if (!r) return;
  const { head, ...card } = r;
  if (extra.length) card.look = (card.look ? card.look + '；' : '') + '另完成' + extra.map(x => shortT(x, 10)).join('、');
  const e = Object.values(S.edges).find(x => x.from === c.id && x.rel === '产出' && S.cards[x.to] && S.cards[x.to].kind === 'result');
  if (e) { const o = S.cards[e.to]; board.update(a, e.to, { ...card, id: e.to, stale: false, review: 'pending', rev: (o.rev || 1) + 1 }); return; }
  const id = card.id || uid('r');
  board.place(a, { ...card, id, kind: 'result', lane: a, review: 'pending' }, { after: c.id });
  board.link(a, c.id, id, '产出');
}
/* 前提变了要重做：按新的前提重新列步骤 */
function remake(c) {
  const sc = SCRIPT[c.id] || {}, m = sc.make ? sc.make() : null;
  if (sc.make && !m) return { kind: 'activity', status: 'done', doneLine: '无需执行', steps: [] };
  const steps = m ? st(m.steps) : (c.steps || []).map(s => ({ ...s, s: 'todo' })), keep = sc.keep || 0;
  steps.forEach((s, i) => { s.s = i < keep ? 'done' : 'todo'; });
  return { steps, progress: steps.length ? keep / steps.length : 0, ...(m ? { title: m.title, short: m.short } : {}) };
}

/* ---------- 排活：手头空了，就按这条线上的顺序拿下一个 ---------- */
const blockers = c => (graphOf(S).wait[c.id] || []).filter(x => x[0] !== '@').map(x => S.cards[x]);
function schedule(a) {
  const all = mineOf(a);
  if (all.some(c => c.kind === 'activity' && c.status === 'running') || overLimit(S)) return;   // 你盯着的看板：没看过的结果攒多了，先不往下做
  const line = S.lanes[a].map(id => S.cards[id]).filter(c => c && c.kind === 'plan' && agentOf(c) === a && !c.parked && !c.ext);
  for (const c of line) {
    if (locked(c.id)) continue;
    const bl = blockers(c);
    if (bl.length) {
      const txt = '等待' + bl.map(what).join('、');
      if (c.status !== 'blocked' || c.blockedText !== txt) after('blk:' + c.id, a, 900, () => board.update(a, c.id, { status: 'blocked', blockedText: txt }));
      continue;
    }
    after('pick:' + c.id, a, all.some(x => x.status === 'waiting') ? 4200 : 2300, () => startTask(a, c));
    return;
  }
}
/* 你说放手的看板：不卡着别人的小事，按推荐的先定，记下来等你盘 */
function ownWay(a) {
  if (stanceOf(S) !== 'free') return;
  for (const c of mineOf(a)) {
    if (!isAsk(c) || c.need || !c.options.some(o => o.rec && !o.conflict) || (graphOf(S).by[c.id] || { out: [] }).out.length || (POP && POP.th && POP.th.card === c.id) || (SEL === c.id && !BG)) continue;
    after('own:' + c.id, a, 9000, () => { const i = recOf(c), o = c.options[i]; board.update(a, c.id, { kind: 'decision', status: 'active', answer: i, owner: a, ask: c.title, title: o.decision || o.label, short: o.short || shortT(o.decision || o.label, 12), why: o.why || o.detail || '', rejected: c.options.filter((_, j) => j !== i).map(x => x.label), origin: nameOf(a) + '代为决策', decidedAt: Date.now() }); fileQ(c.id); });
    return;
  }
}
/* 等你回答的活：你一拍板（或者把问题删了）就接着做 */
function resumeWaiting(a) {
  for (const c of mineOf(a)) {
    if (c.status !== 'waiting' || locked(c.id)) continue;
    const q = S.cards[c.waitFor]; if (q && q.kind === 'question') continue;
    after('go:' + c.id, a, 1300, () => board.update(a, c.id, { status: 'running', waitFor: null, focus: Date.now() }));
  }
}

/* ---------- 读你的改动 ---------- */
function readEdits(a) {
  for (const c of Object.values(S.cards)) {
    if (!c.edited || (c.ack && c.ack.for === c.edited.at && c.ack.by.includes(a)) || !readersOf(c, S).includes(a)) continue;
    after(`ack:${c.id}:${c.edited.at}:${a}`, a, 1200 + AGENT_IDS.indexOf(a) * 420, () => board.ack(a, c.id, c.kind === 'note' ? '已读取' : null), RCLK);
  }
}

/* ---------- 回你的评论（按关键词模拟；能动手的就真的动手） ---------- */
const QA_SLEEP = {
  g1: [['κ 是什么？', '排除随机因素后的一致率。']],
  c2: [['是否足够？', '足够，基线模型规模较小。']],
  d1: [['为什么不采用 MASS？', '需要申请，周期不确定。']],
  d2: [['单导联的性能差距有多大？', '基线完成后，增加 EOG 对照一次即可得知。']],
  q5: [['DOD 的规模有多大？', 'DOD-H 25 晚，DOD-O 55 晚。']],
  da4: [['为什么要重采样？', 'ISRUC 是 200 Hz，训练用的是 100 Hz。']],
  da5: [['数据规模有多大？', 'DOD-H 25 晚，DOD-O 55 晚。']],
  ea3: [['为什么采用 5 折？', '仅有 78 人，固定测试集规模过小。'], ['预计还需多长时间？', c => { const n = (c.steps || []).filter(s => s.s !== 'done' && /折/.test(s.t)).length; return n ? `约 ${n * 18} 分钟。` : '即将完成。'; }]],
  ea4: [['不这样处理有何影响？', '同一受试者会进入测试集，导致分数虚高。']],
  q1: [['哪个更接近？', 'F4-A1，两者均位于额部。'], ['全部测试需要多长时间？', '增加约 40 分钟。']],
  q2: [['性能是否会下降？', '有可能，因此将与基线对照。']],
  er1: [['N1 的分数为什么较低？', 'N1 持续时间短，特征介于清醒与 N2 之间，人工评分也常有分歧。']],
  er2: [['哪些受试者下降较多？', '尚未按受试者拆分。如需要，请回复“按受试者拆分”。']],
  lr2: [['票数相同时如何处理？', '以一致性最高的技师为准。']],
};
const WHYBAR = { W: '清醒段特征明显，易于识别。', N1: 'N1 持续时间短，特征介于清醒与 N2 之间。', N2: 'N2 有纺锤波，识别较稳定。', N3: 'N3 依赖慢波幅度，更换导联后易下降。', REM: 'REM 依赖眼动判断，单导联易与 N1 混淆。' };
const WHYSTEP = { 选导联: 'ISRUC 没有 Fpz-Cz，需选择替代导联。', 切段: '模型以 30 秒为一段读取。', 质检: '剔除损坏和缺少标注的片段。', 对齐标注: '标注与信号的起点不一致。', 汇总: '需将 5 折结果合并为一个数值。' };
const clean = m => m.replace(/^(能不能|可不可以|可以|请|麻烦|帮我|帮忙|顺便|再|也|另外)+/, '').replace(/[。！!？?～~\s]+$/, '').replace(/(吗|吧|呢|一下)$/, '').replace(/^(加|补)(上|一?[个步张条份]|一下)?/, '').trim();
function answerComments(a, now) {
  const t = Object.values(S.threads).find(x => x.to === a && x.status === 'open' && !x.gone && !x.cardGone && last(x.msgs).by === 'user');
  if (!t) return;
  if (t.card) VISIT[a] = { id: t.card, until: now + 1800 };
  after(`re:${t.id}:${t.msgs.length}`, a, 1700, () => replyTo(a, t), RCLK);
}
function replyTo(a, t) {
  const m = last(t.msgs).text.trim(), c = t.card ? S.cards[t.card] : null, rep = (x, ref) => board.reply(a, t.id, x, ref);
  const step = t.part && t.part.startsWith('step:') ? t.part.slice(5) : null, open = c && isTask(c) && c.status !== 'done';
  const qa = c && (QA[c.id] || []).find(x => x[0] === m);
  if (qa) return rep(typeof qa[1] === 'function' ? qa[1](c) : qa[1]);
  if (c && c.status === 'failed') { rep('已收到，将更换方案后重试。'); emit({ type: 'update', by: a, id: c.id, patch: { status: 'running', error: null, again: (c.again || 0) + 1, focus: Date.now(), steps: c.steps.map(s => s.s === 'fail' ? { ...s, s: 'run' } : s) } }); return; }
  // 假设被否决：照你说的改，并标出受影响的卡
  if (c && c.kind === 'assumption' && c.status === 'rejected') {
    rep('已修改。'); board.update(a, c.id, { title: clean(m) || m, short: shortT(clean(m) || m, 12), why: '由你决定', status: 'confirmed' }); raiseImpact(c.id); return;
  }
  const why = /为什么|为啥|怎么来|什么意思|是什么|多久|多少|依据/.test(m);
  if (!why && /暂停|先停|停一下|停下|别跑|打住/.test(m)) {
    if (open) { rep('已暂停。'); board.update(a, c.id, { status: 'paused', was: c.status }); } else { rep('已暂停。'); emit({ type: 'lane', by: a, lane: a, patch: { paused: true } }); }
    return;
  }
  if (!why && /^(继续|接着|恢复)/.test(m) && open && c.status === 'paused') { rep('已继续。'); board.update(a, c.id, { status: c.was || 'running', focus: Date.now() }); return; }
  if (open && step && /跳过|不用做|不要|去掉|删/.test(m)) {
    const s = c.steps.find(x => x.k === step);
    if (!s || s.s === 'done') return rep('该步骤已完成。');
    board.update(a, c.id, stepPatch(c, c.steps.filter(x => x.k !== step))); return rep('已跳过。');
  }
  if (!why && c && c.kind === 'plan' && /先做|提前|优先|插队/.test(m)) { const f = S.lanes[a].map(x => S.cards[x]).find(x => x.kind === 'plan'); if (f && f.id !== c.id) board.file(a, c.id, a, { before: f.id }); return rep('已提前。'); }
  if (!why && c && !open && /重做|重跑|再跑|重新/.test(m)) {
    const src = c.kind === 'result' ? Object.values(S.edges).find(e => e.to === c.id && e.rel === '产出') : isTask(c) ? { from: c.id } : null;
    if (src && S.cards[src.from]) { rep('已安排重做。', src.from); redoTask(src.from); return; }
  }
  if (why || (/[?？]$/.test(m) && !/加|补|换|改|试|画|拆/.test(m))) return rep(explain(c, t, step, m));
  if (/加|补|换|改|试|对比|画|查|测|跑|整理|写|拆|做|分层|统计/.test(m)) {
    const text = clean(m) || m;
    if (open) { board.update(a, c.id, stepPatch(c, [...(c.steps && c.steps.length ? c.steps : DEF()), { k: uid('s'), t: shortT(text, 18) }])); return rep('已新增步骤。'); }
    const id = uid('u'); board.place(a, { id, kind: 'plan', lane: a, status: 'todo', title: shortT(text, 18), short: shortT(text, 12), sub: text.length > 18 ? text : '', origin: '来自评论' });
    if (c) board.link(a, id, c.id, '依据');
    return rep('已安排。', id);
  }
  rep('已收到。');
}
function explain(c, t, step, m) {
  if (t.part && t.part.startsWith('bar:')) return WHYBAR[(t.label || '').split(' ')[0]] || '尚未分析。';
  if (t.part && t.part.startsWith('metric')) return c && c.summary ? mdPlain(c.summary) + '。' : '白板中没有说明计算方式，确认后回复。';
  if (step) { const s = (c.steps || []).find(x => x.k === step); return s && WHYSTEP[s.t] || '后续步骤需要使用。'; }
  // 和聊天用同一套回答，只是说短一点
  const a = think(m, c ? [c.id] : [], t.to); return [a.lead, ...(a.p || []).slice(0, 2)].map(mdPlain).join('') || '暂无依据，确认后回复。';
}

/* ---------- 示例剧情：这几张卡做到哪一步会发生什么 ---------- */
const CLS = ['W', 'N1', 'N2', 'N3', 'REM'];
const BASE = [0.90, 0.47, 0.85, 0.84, 0.82], F4 = [0.84, 0.36, 0.77, 0.73, 0.62], C4 = [0.82, 0.33, 0.74, 0.70, 0.58];
const FOLD = ['0.78', '0.77', '0.79', '0.77', '0.79'];
const mean = a => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
const ser = (name, color, values) => ({ name, color, values });
const chName = () => { const o = picked('q1'); return o === null ? 'F4、C4' : o < 0 ? what(S.cards.q1) : ['F4-A1', 'C4-A1', 'F4、C4'][o]; };
const SCRIPT_SLEEP = {
  da4: { keep: 2, dur: s => s.t === '选导联' && !S.ever.q1 ? 15500 : 4300, hold: (c, s) => s.t === '选导联' && !S.ever.q1 && c.frac >= 0.27, done: () => `100 人 · ${chName()}` },
  da5: { dur: () => 8200, done: () => '80 晚' },
  da6: { dur: () => 9000, make: () => picked('q2') === 0 ? { title: '预处理 DOD', short: '预处理 DOD', steps: ['选导联', '切段', '合并评分'] } : null, done: () => '80 晚' },
  ea3: {
    dur: s => /折/.test(s.t) ? 9200 : 4400,
    tick: (ss) => { const n = Math.min(5, ss.filter(s => s.s === 'done' && /折/.test(s.t)).length); return { metric: n ? 'F1 ' + FOLD.slice(0, n).join(' · ') : null }; },
    result: () => ({ id: 'er1', short: '基线结果', title: '基线结果', head: 'F1 0.78', metrics: [{ k: '准确率', v: '0.83' }, { k: 'F1', v: '0.78' }, { k: 'κ', v: '0.75' }], chart: { title: '各睡眠阶段的 F1', classes: CLS, series: [ser('Sleep-EDF', '#0b78b8', BASE)] }, look: 'N1 最低', summary: `5 折平均，种子 42；${S.cards.ea4 ? S.cards.ea4.title : '按受试者划分'}`, files: ['baseline.md'] }),
  },
  ea5: {
    dur: () => 3300,
    result: () => {
      const o = picked('q1'), two = o === null || o === 2, only = o === 1 ? C4 : F4, nm = o === 1 ? 'C4' : o === -1 ? 'ISRUC' : 'F4', d = v => (0.78 - v).toFixed(2);
      return {
        id: 'er2', short: '跨数据集结果', title: '跨数据集结果', head: 'F1 0.78 → ' + mean(only),
        metrics: [{ k: 'Sleep-EDF', v: '0.78' }, { k: nm, v: mean(only) }, ...(two ? [{ k: 'C4', v: mean(C4) }] : [])],
        chart: { title: '更换数据集后各睡眠阶段的 F1', classes: CLS, series: [ser('Sleep-EDF', '#0b78b8', BASE), ser(nm, o === 1 ? '#a855f7' : '#f59e0b', only), ...(two ? [ser('C4', '#a855f7', C4)] : [])] },
        look: two ? `下降 ${d(mean(F4))}；改用 C4 再下降 0.03` : `下降 ${d(mean(only))}，REM 降幅最大`, summary: '仅在 Sleep-EDF 上训练，直接在 ISRUC 100 人上测试', files: ['cross-isruc.md'],
      };
    },
  },
  ea6: {
    dur: () => 13000, hold: (c, s) => s.t === '等待 DOD' && !!S.cards.da6 && !isDone('da6'),
    make: () => ({ 0: { title: '混合训练', short: '混合训练', steps: ['实现采样', '等待 DOD', '训练 5 折', '测试 ISRUC'] }, 1: { title: '测试时自适应', short: '自适应', steps: ['实现', '测试 ISRUC', '对比基线'] }, 2: { title: '增加 EOG 通道', short: '增加 EOG', steps: ['调整输入', '训练 5 折', '测试 ISRUC'] } }[picked('q2')] || { title: S.cards.q2 ? S.cards.q2.title : '改进', short: '改进', steps: ['列出方案', '执行方案', '测试 ISRUC'] }),
    result: () => {
      const o = picked('q2'), b = picked('q1') === 1 ? C4 : F4, add = { 0: [2, 4, 3, 3, 11], 1: [1, 1, 1, 3, 4], 2: [2, 3, 1, 1, 11] }[o] || [1, 2, 1, 2, 5], now = b.map((v, i) => +(v + add[i] / 100).toFixed(2));
      return { id: 'er3', short: '改进结果', title: (S.cards.ea6 ? S.cards.ea6.title : '改进') + '结果', head: `F1 ${mean(b)} → ${mean(now)}`, metrics: [{ k: '改进前', v: mean(b) }, { k: '改进后', v: mean(now), d: '+' + (mean(now) - mean(b)).toFixed(2) }], chart: { title: '改进前后各睡眠阶段的 F1', classes: CLS, series: [ser('改进前', '#f59e0b', b), ser('改进后', '#16a34a', now)] }, look: `提升 ${(mean(now) - mean(b)).toFixed(2)}，REM 增幅最大`, files: ['improve.md'] };
    },
  },
  la2: { dur: () => 5000, result: () => ({ id: 'lr2', short: 'DOD 评分', title: 'DOD 由 5 人评分', head: '可采用投票', look: '技师一致性可作为上限', summary: 'DOD-H 25 晚，DOD-O 55 晚，每晚 5 份', files: ['DOD 说明.md'] }) },
  la3: {
    dur: () => 11000,
    make: () => { const x = { 0: '混合训练', 1: '自适应', 2: 'EOG' }[picked('q2')] || '方法'; return { title: glue('调研', x), short: glue('调研', x), steps: ['检索', '筛选', '整理'] }; },
    result: () => ({ id: 'lr3', short: '方法对照', title: glue(S.cards.la3 ? S.cards.la3.title.replace(/^调研\s*/, '') : '', '对照表'), head: '已整理成表', look: '最接近的已标出', files: ['方法对照.md'] }),
  },
};
const Q1 = { id: 'q1', kind: 'question', lane: 'data', status: 'open', short: '替代导联', title: 'ISRUC 没有 Fpz-Cz 导联，采用哪个替代？', context: '仅有额部、中央、枕部对乳突的导联', blocks: ['da4'], stuck: ['data'], options: [
  { label: 'F4-A1', detail: '位置最近', decision: 'ISRUC 采用 F4-A1', short: 'ISRUC 用 F4', why: '距 Fpz-Cz 最近' },
  { label: 'C4-A1', detail: '最常用', decision: 'ISRUC 采用 C4-A1', short: 'ISRUC 用 C4', why: '临床最常用' },
  { label: '两个均测试', rec: true, detail: '增加 40 分钟', decision: 'ISRUC 测试 F4 与 C4', short: 'F4、C4 均测试', why: '可区分数据与导联的影响' }], plain: { t: '新数据缺少某一位置的电极，需要选择最接近的电极代替。', p: ['模型仅使用额部正中的电极，而新数据没有该位置。更换电极位置和更换受试者都会使分数下降；两个位置均测试，才能区分下降的原因。'], o: ['额部偏右，位置最近，信号最相似', '头顶位置，临床最常用，便于与其他研究对照', '增加 40 分钟，结论最明确'] } };
const Q2 = { id: 'q2', kind: 'question', lane: 'exp', status: 'open', short: '改进方案', title: '优先尝试哪种改进方案？', context: 'REM、N1 下降最多', stuck: ['exp'], options: [
  { label: '混合训练', detail: '约半天', decision: '优先尝试混合训练', short: '混合训练', why: '最直接' },
  { label: '自适应', rec: true, detail: '1 小时内', decision: '优先尝试测试时自适应', short: '自适应', why: '无需标签，耗时最短' },
  { label: '增加 EOG', detail: 'REM 提升明显', conflict: '与「仅用 Fpz-Cz」冲突', decision: '增加 EOG，改为双通道', short: '增加 EOG', why: 'REM 下降最多', supersedes: 'd2' }], plain: { t: '模型应用到其他医院的数据后性能下降，需要选择优先采用的改进方案。', p: ['下降最多的是快速眼动期（REM，即做梦阶段）和浅睡期（N1，即刚入睡阶段）。三种方案均有先例，区别在于所需时间以及是否需要增加电极。'], o: ['将两个数据集混合训练，最稳妥，需半天', '模型在新数据上自行调整，一小时内可得结果', '增加眼部电极，效果最好，但与“仅用一个电极”的约束冲突'] } };
const spawn = (a, id) => { const m = SCRIPT[id].make(); board.place(a, { id, kind: 'plan', lane: a, status: 'todo', title: m.title, short: m.short, steps: st(m.steps) }); board.link(a, 'q2', id, '影响'); };
const BEATS_SLEEP = {
  data() {
    const d = S.cards.da4;
    if (d && d.status === 'running' && !S.ever.q1 && !locked('da4') && SCRIPT.da4.hold(d, d.steps.find(s => s.s !== 'done') || {})) after('ask1', 'data', 1500, () => {
      board.place('data', Q1, { after: 'da4' }); board.link('data', 'q1', 'da4', '卡住'); board.update('data', 'da4', { status: 'waiting', waitFor: 'q1' });
    });
    if (picked('q2') === 0 && !S.ever.da6) after('da6', 'data', 2000, () => { spawn('data', 'da6'); if (S.cards.ea6) board.link('data', 'ea6', 'da6', '依赖'); });
  },
  exp() {
    if (stepsDone('ea3', 3) && S.cards.ea3.status === 'running' && !S.ever.tw && !S.ever.twq) after('tw', 'exp', 1500, () => speak('exp', { id: 'tw', card: 'ea3', k: 'way', text: '第 4 折已改用半精度训练。显存不足 2 GB，无法使用原批大小。两种精度已在第 1 折上对比，F1 相差仅 0.001，耗时减少约三成，不影响结论。', ask: '第 4 折改用半精度训练，是否同意？', ops: [{ t: '维持原方案', do: 'back' }] }));
    const r = S.cards.er2;
    if (r && !r.stale && !S.ever.q2) after('ask2', 'exp', 3400, () => { board.place('exp', Q2, { after: 'er2' }); board.link('exp', 'er2', 'q2', '依据'); });
    if (picked('q2') !== null && !S.ever.ea6) after('ea6', 'exp', 1600, () => { spawn('exp', 'ea6'); });
  },
  lit() {
    if (S.cards.lr2 && !S.ever.tf && !S.ever.tfq) after('tf', 'lit', 9000, () => speak('lit', { id: 'tf', card: 'lr2', k: 'found', text: 'ISRUC 中有 8 名受试者的两份评分差异较大。原论文未提及，疑似标注时发生错位。该问题不在本任务职责范围内，暂未处理；如不剔除，外部测试的分数可能略微偏低。', ask: 'ISRUC 中 8 名受试者的评分不一致，是否剔除？', ops: [{ t: '交由数据核查', do: 'task', title: '核查 ISRUC 评分不一致的 8 名受试者', to: 'data' }] }));
    const g = S.cards.g1;
    if (S.cards.lr2 && g && !g.suggest && !S.ever.sg1 && !locked('g1')) after('sg1', 'lit', 4200, () => board.suggest('lit', 'sg1', 'g1', 'crit', (g.crit ? g.crit + '；' : '') + '注明导联替换', '如不注明，他人无法对照'));
    if (picked('q2') !== null && !S.ever.la3) after('la3', 'lit', 2400, () => spawn('lit', 'la3'));
  },
};

/* --- 10c-recall.js --- */
/* =========================================================
   帮你想起来：从头说起、上次停在哪、它们替你定了什么、你答应过什么、你说过的话在哪。
   和 10b 一样，只用白板上真有的，说得出时间和出处
   ========================================================= */
const RC = {
  start: /从哪(儿|里|块)?(开始|下手|看起|做起)|先(看|去|忙|管|弄)(哪|什么)|今天.{0,3}(做|干|忙|看)(什么|啥|哪)|(看|过|巡)一(圈|遍)|没空|顾不过来|太多了/,
  story: /从头(说|讲|来|捋|再说)|前情|怎么走到(今天|现在|这一步)|想不起来|(?<!别)忘(光|得差不多|记)?了|(这块|这个项目|这个看板|这)是(做|干|搞)什么的/,
  mark: /(上次|刚才|之前|走之前).{0,5}(看|停|做|弄|到)(到|在)?(哪|哪儿|哪里|什么地方)|我停在哪/,
  ruled: /(它们?|agent|你们|他们).{0,4}(替|帮|代)我(定|选|做主|决定)|没(有)?(经过|问过?)我|自作主张|背着我/i,
  owe: /我(答应|说好|欠|说过要|该做的|承诺)(过|了|的)?|替我记(着|了|的)|(你)?记着(什么|哪些|啥)|提醒我(什么|哪些)/,
  old: /还算数|过时|旧的?(决定|规矩|约束)|很久以前定/,
  crit: /(标准|目标).{0,6}(没人|漏|缺|差|多远)|没人(管|做)|离目标|还差哪(条|几条)/,
  mine: /我.{0,6}(在)?(忙|干|做|弄)(了|过)?(什么|啥|嘛|哪些)|我.{0,4}(定|说|改)(了|过)(什么|哪些)/,
  look: /(哪|什么).{0,5}(没看|没管|好久没|忘了看|该看)|多久没看/,
};
const isRecall = (k, q) => RC[k].test(q);

/* 从头说起：这块看板怎么走到今天。只讲拐弯的地方，不念流水账 */
function ansStory() {
  const C = Object.values(S.cards), g = graphOf(S), goal = C.find(c => c.kind === 'goal'), T = []; if (!C.length) return { lead: '当前看板暂无内容。', read: [], next: [] };
  const add = (w, c, t, x, d, bad) => T.push({ w, c, t, x, d, bad }), one = s => oneLine(firstSay(mdPlain(s || ''))[0], 40);
  for (const c of C) {
    const t = c.decidedAt || c.finished || c.at, n = (g.down[c.id] || []).length;
    if (c.kind === 'decision') add(c.status === 'superseded' ? 8 : ownCall(c) ? 9 : 6 + Math.min(n, 2), c, t, c.status === 'superseded' ? `曾决定${ref(c)}，后已取代` : ownCall(c) ? `${nameOf(agentOf(c) || c.by)}代为决定${ref(c)}` : `你决定${ref(c)}`, one(c.why), ownCall(c));
    else if (c.kind === 'activity' && c.status === 'failed') add(9, c, c.upd, `${ref(c)}出错，目前仍受阻`, c.plain ? one(c.plain.t) : one(c.error), 1);
    else if (c.kind === 'result' && !c.stale) add(5 + (c.metrics ? 1 : 0), c, c.at, `提交${ref(c)}`, one(c.look)); else if (isAsk(c)) add(7, c, c.at, `提出${ref(c)}，待决策`, '', 1);
    else if (c.kind === 'activity' && c.status === 'done' && n > 1) add(4, c, t, `完成${ref(c)}`, c.doneLine);
  }
  for (const n of Object.values(S.tells)) if (['way', 'cost', 'odd', 'out'].includes(n.k) && n.st !== 'mute' && S.cards[n.card]) add(7, S.cards[n.card], n.at, `${TELL[n.k][0]}：${mdPlain(firstSay(n.text)[0]).replace(/。$/, '')}`, '', 0);
  const pick = T.sort((a, b) => b.w - a.w || b.t - a.t).slice(0, 7).sort((a, b) => a.t - b.t), t0 = Math.min(...C.map(c => c.at)), turn = pick.filter(x => x.w >= 8).length;
  const rows = pick.map(x => ({ ic: kindInfo(x.c)[0], tone: x.bad ? 'bad' : '', t: x.x, d: [fmtNear(x.t), x.d].filter(Boolean).join(' · '), id: x.c.id }));
  return { who: 'board', lead: goal ? `项目目标为${ref(goal, goal.title)}，于 ${agoZh(t0)}启动。` : `项目于 ${agoZh(t0)}启动，尚未设定目标。`, p: [goal && goal.body ? mdPlain(goal.body) : '', turn ? `期间共有 **${turn} 次关键变化**，主要节点如下：` : '项目按计划推进，主要节点如下：'].filter(Boolean), rows, foot: `当前状态：${bare(sayNow())}`, acts: [{ t: '引导浏览', k: 'walk', ic: 'tour' }, ...(checkItems().length ? [{ t: '复核', k: 'check', ic: 'check2' }] : [])], next: ['上次查看到何处？', '有哪些代为决策？', '有哪些待处理事项？'], read: [goal && goal.id, ...rows.map(r => r.id)].filter(Boolean), walk: [...(goal ? [{ id: goal.id, say: `项目起点：${ref(goal, goal.title)}。${goal.body ? firstSay(mdPlain(goal.body))[0] : ''}` }] : []), ...pick.map(x => ({ id: x.c.id, say: `${fmtNear(x.t)}，${x.x}。${x.d ? x.d.replace(/。?$/, '。') : ''}` }))].filter((x, i, a) => a.findIndex(y => y.id === x.id) === i) };
}
/* 上次停在哪 */
function ansMark() {
  const m = BACK && BACK.b === B.id && BACK.m || B.mark, x = m && markNow(m), k = m ? m.k : LOG.length - 1, did = myLast(5, 0, k); if (!m && !did.length) return { who: 'board', lead: '你在此看板暂无操作记录。', next: ['项目回顾', '有哪些待处理事项？'], read: [] };
  return { who: 'board', lead: x ? `上次查看为 ${m ? agoZh(m.t) : ''}，停留在${ref(x.c)}，当前状态：${x.now}。` : m ? `上次查看为 ${agoZh(m.t)}，未停留在具体卡片。` : '你最近的操作如下：', p: [m && m.note ? `备注：“${m.note}”` : '', did.length && x ? '此前的操作：' : ''].filter(Boolean), rows: did.map(d => ({ ic: d.id && S.cards[d.id] ? kindInfo(S.cards[d.id])[0] : 'here', t: d.t, d: fmtNear(d.at), id: S.cards[d.id] ? d.id : null })), acts: x ? [{ t: '返回上次位置', k: 'mark', ic: 'here' }] : [], next: ['上次查看后有哪些更新？', '项目回顾'], read: [x && x.c.id, ...did.map(d => d.id)].filter(id => S.cards[id]).slice(0, 5) };
}
/* 它们替你定了什么 */
function ansRuled() {
  const a = Object.values(S.cards).filter(c => (ownCall(c) && !c.okd) || (c.kind === 'assumption' && c.status === 'open')).sort((x, y) => (y.decidedAt || y.at) - (x.decidedAt || x.at)), seen = Object.values(S.cards).filter(c => ownCall(c) && c.okd).length;
  if (!a.length) return { who: 'board', lead: '没有待确认的代为决策。', p: [seen ? `此前的 ${seen} 项均已确认。` : ''].filter(Boolean), next: ['有哪些待处理事项？', '历史决策是否仍然有效？'], read: [] };
  return { who: 'board', lead: `共 **${a.length} 项**由 agent 代为决定，待确认。`, rows: a.slice(0, 6).map(c => ({ a: agentOf(c) || c.by, t: ref(c), d: `${fmtNear(c.decidedAt || c.at)} · ${c.kind === 'assumption' ? '暂按假设执行' : '代为决策'}${c.why ? ' · ' + oneLine(firstSay(mdPlain(c.why))[0], 30) : ''}`, id: c.id, tone: usesOf(c.id) ? 'bad' : '' })), acts: [{ t: '逐项复核', k: 'check', ic: 'check2' }], next: ['第一项的详细情况', '历史决策是否仍然有效？'], read: a.slice(0, 6).map(c => c.id) };
}
/* 你答应过的、让我到时候叫你的 */
function ansOwe() {
  const a = callsOf(S).sort((x, y) => (x.at || 9e15) - (y.at || 9e15)), n = Object.values(S.cards).filter(c => isAsk(c) && c.need); if (!a.length && !n.length) return { who: 'board', lead: '暂无提醒事项。', p: ['输入“周五上午提醒我联系财务”即可创建提醒。'], next: ['有哪些待处理事项？'], read: [] };
  return { who: 'board', lead: a.length ? `共有 **${a.length} 项**提醒。` : '暂无提醒，但有材料待提供。', rows: [...a.map(x => ({ ic: x.whole ? 'park' : x.mine ? 'owe' : 'later', t: callName(S, x), d: `${remindZh(callWhen(x))} · 创建于 ${fmtNear(x.made)}`, id: x.card })), ...n.map(c => ({ ic: 'need', tone: 'bad', t: ref(c), d: `${agoZh(c.at)}提出`, id: c.id }))].slice(0, 7), next: ['有哪些待处理事项？'], read: [...a.map(x => x.card), ...n.map(c => c.id)].filter(Boolean).slice(0, 5) };
}
/* 旧的决定还算数吗 */
function ansOld() {
  const age = c => Math.max(c.okd || 0, c.decidedAt || c.at), a = Object.values(S.cards).filter(c => ['constraint', 'decision'].includes(c.kind) && c.status !== 'superseded' && !byAgent(c) && daysTo(c) === null).sort((x, y) => age(x) - age(y)).slice(0, 5); if (!a.length) return { who: 'board', lead: '暂无决策记录。', next: ['项目回顾'], read: [] };
  return { who: 'board', lead: `最早的决策为${ref(a[0])}，作出于 ${agoZh(age(a[0]))}。`, rows: a.map(c => { const n = usesOf(c.id); return { ic: kindInfo(c)[0], t: ref(c), d: `${fmtNear(age(c))} · ${n ? `${n} 项任务据此执行` : '目前没有任务使用'}`, id: c.id }; }), foot: '目前未使用的决策可删除，以减少 agent 的读取内容。', acts: checkItems().some(x => x.k === 'old') ? [{ t: '复核', k: 'check', ic: 'check2' }] : [], next: ['第一项的详细情况', '有哪些代为决策？'], read: a.map(c => c.id) };
}
/* 目标还差哪几条 */
function ansCrit() {
  const g = Object.values(S.cards).find(c => c.kind === 'goal'), X = critsOf(g).map(t => [t, critState(S, t)]); if (!X.some(x => x[1])) return null; const bad = X.filter(x => x[1] && x[1].k === 'gap'), ok = X.filter(x => x[1] && x[1].k === 'ok');
  return { who: 'board', lead: bad.length ? `共 ${X.length} 条标准，已达成 ${ok.length} 条，**${bad.length} 条需要关注**。` : ok.length === X.length ? '各项标准均已达成。' : `共 ${X.length} 条标准，已达成 ${ok.length} 条，其余均在推进。`, rows: X.map(([t, x]) => ({ ic: x ? CRIT_IC[x.k] : 'info', tone: x && x.k === 'gap' ? 'bad' : '', t, d: x ? x.t : '白板中没有对应的任务记录', id: x && x.ids[0] })), acts: bad.length ? [{ t: '复核', k: 'check', ic: 'check2' }] : [], next: ['预计何时完成？', '阻塞原因是什么？'], read: [g.id, ...X.flatMap(x => x[1] ? x[1].ids : [])].slice(0, 6) };
}
/* 这一段时间你做过什么。说得出哪天就按那天，不然最近一周 */
function mineSpan(q) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const day = n => { const d = new Date(d0); d.setDate(d.getDate() + n); return d.getTime(); }, cur = (d0.getDay() + 6) % 7; let m;
  if (/今天/.test(q)) return [day(0), 9e15, '今天']; if (/昨天|昨晚/.test(q)) return [day(-1), day(0), '昨天']; if (/前天/.test(q)) return [day(-2), day(-1), '前天'];
  if ((m = q.match(/(上)?个?(?:周|星期|礼拜)([一二三四五六日天])/))) { const w = '一二三四五六日'.indexOf(m[2] === '天' ? '日' : m[2]); let n = w - cur - (m[1] ? 7 : 0); if (n > 0) n -= 7; return [day(n), day(n + 1), (m[1] ? '上' : '') + '周' + m[2]]; }
  if (/上(个)?(周|星期)/.test(q)) return [day(-cur - 7), day(-cur), '上周']; if (/这(个)?(周|星期)/.test(q)) return [day(-cur), 9e15, '这周']; return [Date.now() - 7 * DAY, 9e15, '近一周'];
}
function ansMine(q, wall) {
  const [a, b, name] = mineSpan(q), only = /定/.test(q), rows = (wall ? allBoards() : [B]).map(x => inBoard(x, () => { const L = myLast(60, a).filter(y => y.at < b && (!only || /^(决定|确认|新增约束)/.test(y.t))); return { x, L }; })).filter(r => r.L.length).sort((p, r) => r.L[0].at - p.L[0].at), n = rows.reduce((s, r) => s + r.L.length, 0);
  if (!n && !wall && name === '近一周') { const a = ansMark(); return { ...a, lead: '近一周没有操作记录。' + a.lead }; }
  if (!n) return { who: 'board', lead: `${name}没有${only ? '决策记录' : '操作记录'}。`, next: wall ? ['哪些项目有待处理事项？'] : ['项目回顾'], read: [] };
  if (wall) return { who: 'board', lead: `${name}你在 **${rows.length} 个看板**中共有 ${n} 项操作。`, rows: rows.slice(0, 6).map(({ x, L }) => ({ b: x.id, ic: bIcon(x), t: `**${x.name}**：${L.length} 项`, d: L.slice(0, 3).map(y => y.t).join('；'), id: L[0].id && inBoard(x, () => S.cards[L[0].id]) ? L[0].id : null })), foot: '点击任意一行可返回该看板。', next: ['哪些看板有更新？', '哪些项目有待处理事项？'], read: [] };
  const L = rows[0].L; return { who: 'board', lead: `${name}你共有 **${n} 项**${only ? '决策' : '操作'}。`, rows: L.slice(0, 7).map(y => ({ ic: y.id && S.cards[y.id] ? kindInfo(S.cards[y.id])[0] : 'here', t: y.t, d: fmtNear(y.at), id: S.cards[y.id] ? y.id : null })), next: ['上次查看到何处？', '有哪些待处理事项？'], read: L.map(y => y.id).filter(id => S.cards[id]).slice(0, 5) };
}
/* 哪几句归这里答 */
function recall(q, sure) {
  if (isRecall('mark', q)) return ansMark(); if (isRecall('ruled', q)) return ansRuled(); if (isRecall('owe', q)) return ansOwe(); if (isRecall('story', q) && !sure) return ansStory(); if (isRecall('old', q) && !sure) return ansOld(); if (isRecall('crit', q)) { const a = ansCrit(); if (a) return a; } if (isRecall('mine', q) && !sure && !/要我/.test(q)) return ansMine(q); return null;
}

/* ---------- “到时候叫我” ---------- */
function ansCall(q, c) {
  const w = parseWhen(q), me = /(提醒|叫|喊|通知)(一下|一声)?我/.test(q), text = w ? w.rest : tidyWhen(q), on = !w && c && /做完|弄好|搞定/.test(q) ? 'done' : !w && c && /变化|消息|进展|动静/.test(q) ? 'change' : null, it = on || /^(它|这个|这张|这件|这事|看(看|一下)?)?$/.test(text) ? '' : text;
  if (me && (w || on)) { addCall({ id: c ? c.id : null, text: it, at: w ? w.at : 0, on, mine: !!it }); return { lead: `已设置提醒：**${on === 'done' ? '任务完成后' : on === 'change' ? '内容更新时' : fmtThen(w.at)}**${it ? `：${it}` : c ? `查看${ref(c)}` : ''}。`, p: ['到期时将显示在待处理中。'], ran: true, read: c ? [c.id] : [], next: ['我设置了哪些提醒？'] }; }
  if (me) return { lead: '请选择提醒时间。', acts: whenPicks().slice(0, 4).map(([t, at]) => ({ t, k: 'call', id: c ? c.id : null, v: JSON.stringify({ at, text: it }), ic: 'later' })), read: c ? [c.id] : [], next: [] };
  if (w && /^(那|好|行|嗯)?[，, ]?(我|回头|改天)/.test(q.replace(/^(先|等)/, ''))) return { lead: `是否设置提醒？时间：${fmtThen(w.at)}。`, p: [`“${shortT(w.rest || q, 40)}”`], acts: [{ t: '设置提醒', k: 'call', id: c ? c.id : null, v: JSON.stringify({ at: w.at, text: w.rest || q }), ic: 'owe' }], read: c ? [c.id] : [], next: [] };
  return null;
}

/* 交给真模型的那一段：他和这块看板的关系。它最该帮上的就是“想起来” */
function meDump() {
  const R = BACK && BACK.b === B.id ? BACK : null, m = R ? R.m : B.mark, x = m && markNow(m), k = R ? R.k : m ? Math.min(m.k, LOG.length - 1) : -1, L = [], own = Object.values(S.cards).filter(c => ownCall(c) && !c.okd), cs = callsOf(S), did = myLast(6);
  if (m) L.push(`上次查看：${agoZh(m.t)}${x ? `，停留在 ${mdLink(x.c)}，该卡片当前状态：${x.now}` : ''}`); if (m && m.note) L.push(`备注：${m.note}`); if (m && m.half) L.push(`未发送的内容：${m.half}`);
  if (k >= 0) { const D = diffSince(k).rows.filter(r => r.w >= 20).slice(0, 10); if (D.length) L.push('此后的更新（箭头前为上次查看时的状态，箭头后为当前状态）：', ...D.map(r => `- ${mdLink(S.cards[r.id])}：${r.a ? r.a + ' → ' : ''}${r.z}`)); }
  if (did.length) L.push('近期操作：' + did.map(d => `${fmtNear(d.at)} ${d.t}`).join('；')); if (own.length) L.push('agent 代为决定、尚未确认的事项：' + own.map(c => mdLink(c)).join('、')); if (cs.length) L.push('提醒事项：' + cs.map(c => `${callWhen(c)} ${callName(S, c)}`).join('；'));
  return L.join('\n');
}

/* ---------- 全部看板一起想 ---------- */
/* 记得有这么回事，忘了在哪块：每块都翻一遍 */
function wallSeek(q) {
  const out = []; for (const b of [...allBoards(), ...shelved()]) inBoard(b, () => { const sub = gist(q); if (!sub.g.size) return; for (const h of seek(sub, null, false).slice(0, 3)) { const c = h.k === 'card' ? S.cards[h.id] : null, n = h.k === 'tell' ? S.tells[h.id] : null, t = h.k === 'talk' ? S.threads[h.id] : null; if (h.cover < 0.34) continue; const s = bestSent(h.text, sub), at = c ? c.decidedAt || c.finished || c.at : n ? n.at : t.msgs[h.i].at; out.push({ b, id: c ? c.id : n ? n.card : t.card, name: c ? what(c) : n ? TELL[n.k][0] : '历史提问', kind: c ? kindInfo(c)[1] : '', s, at, sc: h.cover * 2 + h.score + chars(sub, h.text), ic: c ? kindInfo(c)[0] : n ? n.k : 'comment' }); } });
  return out.sort((x, y) => y.sc - x.sc);
}
function ansStart() {
  const { top, some, none } = briefRows(), nm = a => a.map(lookName).join('、'), foot = [some.length ? `可稍后查看：${nm(some)}` : '', none.length ? `暂无更新：${nm(none)}` : ''].filter(Boolean).join('。'); if (!top.length) return { who: 'board', lead: '暂无需要处理的事项。', p: foot ? [foot + '。'] : [], next: ['我近期处理了哪些内容？'], read: [] };
  return { who: 'board', lead: `建议先查看**「${top[0].b.name}」**：${top[0].t}。`, rows: top.map(x => ({ b: x.b.id, ic: bIcon(x.b), tone: x.bad ? 'bad' : '', t: `**${x.b.name}**：${x.t}`, d: moreLook(x), id: x.id })), foot: foot && foot + '。', acts: top.length > 1 ? [{ t: '依次查看', k: 'round', ic: 'tour' }] : [], next: ['我近期处理了哪些内容？', '哪些看板有更新？'], read: [] };
}
function wallRecall(q) {
  if (isRecall('start', q)) return ansStart();
  if (isRecall('look', q)) { const a = allBoards().map(b => ({ b, r: relOf(b) })).filter(x => x.r.gone > HOUR || x.r.down).sort((x, y) => !!y.r.n - !!x.r.n || y.r.gone - x.r.gone), n = a.filter(x => x.r.n && !x.r.down).length; return a.length ? { who: 'board', lead: n ? `**${n} 个看板**自上次查看以来有更新。` : '各看板均没有新的更新。', rows: a.slice(0, 6).map(({ b, r }) => ({ b: b.id, ic: bIcon(b), t: `**${b.name}**：${r.down ? `已搁置，${remindZh(fmtThen(r.down.at, true))}` : r.n ? `${r.n} 处更新` : '暂无更新'}`, d: `上次查看 ${agoZh(r.t)} · ${STANCE[r.st][0]}` })), next: ['我近期处理了哪些内容？', '哪些项目有待处理事项？'], read: [] } : { who: 'board', lead: '各看板均为最新状态。', next: ['我近期处理了哪些内容？'], read: [] }; }
  const each1 = (f, lead, none, d) => { const rows = allBoards().map(b => inBoard(b, () => { const a = f(); return a.length ? { b: b.id, ic: bIcon(b), t: `**${b.name}**：${a.length} 项`, d: a.slice(0, 3).map(d).join('、'), id: a[0].id || a[0].card || null, n0: a.length } : null; })).filter(Boolean).sort((x, y) => y.n0 - x.n0); return rows.length ? { who: 'board', lead: lead(rows.reduce((n, r) => n + r.n0, 0), rows.length), rows, next: ['我近期处理了哪些内容？', '哪些项目有待处理事项？'], read: [] } : { who: 'board', lead: none, next: ['哪些项目有待处理事项？'], read: [] }; };
  if (isRecall('ruled', q)) return { ...each1(() => Object.values(S.cards).filter(c => (ownCall(c) && !c.okd) || (c.kind === 'assumption' && c.status === 'open')), (n, k) => `${k} 个看板中共有 **${n} 项**代为决策待确认。`, '没有待确认的代为决策。', what), acts: [{ t: '统一复核', k: 'check', ic: 'check2' }] };
  if (isRecall('owe', q)) return each1(() => callsOf(S), n => `共有 **${n} 项**提醒。`, '暂无提醒。输入“周五提醒我联系财务”即可创建。', x => `${callName(S, x)}（${callWhen(x)}）`); if (isRecall('mine', q) || isRecall('mark', q)) return ansMine(q, true);
  if (/^(好|行|嗯)?[，, ]?.*(提醒|叫)我/.test(q) || (parseWhen(q) && /^我/.test(q))) { const b = allBoards().find(x => q.includes(x.name)) || B; return inBoard(b, () => ansCall(q, null)); }
  const H = wallSeek(q), h = H[0]; if (!h || h.sc < 1.6) return null; const near = H.filter(x => x.sc > h.sc * 0.72).slice(0, 5);
  return { who: 'board', lead: near.length > 1 && near.some(x => x.b !== h.b) ? `共 ${new Set(near.map(x => x.b)).size} 个看板提及相关内容，最相关的是**「${h.b.name}」**中的「${h.name}」。` : `位于**「${h.b.name}」**：${h.name}。`, p: [h.s && h.s !== h.name ? `“${shortT(h.s, 70)}”` : ''].filter(Boolean), rows: near.map(x => ({ b: x.b.id, ic: x.ic, t: `**${x.b.name}** · ${x.name}`, d: [fmtNear(x.at), x.s && x.s !== x.name ? `“${shortT(x.s, 40)}”` : ''].filter(Boolean).join(' · '), id: x.id })), foot: '点击任意一行可前往查看。', next: ['我近期处理了哪些内容？'], read: [] };
}

/* --- 10e-oral.js --- */

/* =========================================================
   口语里的问法。
   “这是在问我什么”“做到了吗”“所以呢”“在哪看”：话里没有主语，说的就是眼前这张卡。
   能换成聊天听得懂的问法就换，换不了的在这里答。答的还是白板上有的，没有就直说没有
   ========================================================= */
const whenBy = c => { const w = at1(c.decidedAt || c.at, fmtWhen); return c.owner === 'user' || c.by === 'user' ? `由你于${w}决定` : `由${nameOf(c.owner || c.by)}于${w}${c.kind === 'constraint' ? '添加' : '决定'}`; };
const bareDoubt = t => mdPlain(t).replace(/^(?:我觉得)?最(?:可能|容易|大的?)[^：:，。]{0,14}[：:]\s*/, '');
const doubtLine = c => c.doubt ? `agent 标注的存疑之处：${stop(bareDoubt(c.doubt))}` : '';
const openFiles = c => (c.files || []).slice(0, 3).map((f, i) => ({ t: '打开' + fileName(f, 16), k: 'file', id: c.id, v: i, ic: 'file' }));
/* 选错了会怎样：能不能反悔，照它往下做的有哪些 */
function ansSlip(c) {
  if (c.need || !c.options) return ansPick(c); const dn = (graphOf(S).held[c.id] || []).filter(id => S.cards[id]), hard = /收不回|删除|删掉|清空|覆盖|付款|下单|群发|发布|停机|不可逆/.test([c.title, c.context, ...c.options.map(o => o.label + ' ' + (o.detail || ''))].join(' '));
  return { ...ansPick(c), lead: hard ? '该操作难以撤销，请先了解影响再选择。' : '决定后仍可更改。', p: [dn.length ? `据此执行的有${dn.slice(0, 2).map(refId).join('、')}${dn.length > 2 ? `等 ${dn.length} 项` : ''}，更改时会确认是否重做。` : '没有其他任务依赖此项，更改影响较小。'], foot: '', next: ['推荐哪个选项？', '延后决定有何影响？'] };
}
/* 所以呢、是好是坏：先下判断，再说依据 */
function ansSoWhat(c, q) {
  const M = c.metrics || [], bad = M.filter(m => m.bad), ok = (c.meets || []).length, say = c.stale ? '暂不适用，前提已变化。' : bad.length && bad.length === M.length ? '结果不理想。' : bad.length ? '部分指标理想，部分不理想。' : ok ? '结果良好，已达成标准。' : '白板中没有记录不足之处。', [h, r] = c.look ? firstSay(mdPlain(c.look)) : [c.title, ''], judge = /好|坏/.test(q);
  return { lead: judge ? say : stop(h), p: [judge ? stop(h) : '', r, ok ? `已达成的标准：${c.meets.slice(0, 3).map(t => `「${t}」`).join('')}。` : '', bad.length ? `不理想的指标：${bad.slice(0, 3).map(m => `${m.k} ${m.v}`).join('、')}。` : '', !judge && c.stale ? '**前提已变化，暂不建议使用。**' : ''].filter(Boolean), foot: doubtLine(c), next: ['结果是否可靠？', '后续有哪些工作？'], read: [c.id] };
}
function ansUsable(c) {
  return { lead: c.stale ? '暂不建议使用，前提已变化。' : c.review === 'ok' ? '可以，此结果已认可。' : '已完成，待确认后使用。', p: [c.look ? stop(firstSay(mdPlain(c.look))[0]) : '', doubtLine(c)].filter(Boolean), acts: [...openFiles(c).slice(0, 1), ...(c.review === 'pending' && !c.stale ? [{ t: '认可', k: 'ok', id: c.id, ic: 'check' }] : [])], next: ['结果是否可靠？', '后续有哪些工作？'], read: [c.id] };
}
function ansWhere(c) {
  const F = c.files || [];
  return { lead: F.length ? F.length > 1 ? `共 ${F.length} 个文件，可在下方打开。` : `位于「${fileName(F[0], 24)}」，可在下方打开。` : c.out ? '原文位于此卡片，可直接复制。' : '没有单独的文件，全部内容均在此卡片中。', p: [F.length && c.out ? '可直接使用的内容，可在卡片中复制。' : '', !F.length && !c.out && c.look ? stop(firstSay(mdPlain(c.look))[0]) : ''].filter(Boolean), acts: openFiles(c), next: ['结果是否可靠？', '结果说明了什么？'], read: [c.id] };
}
function ansVersus(c) {
  const M = (c.metrics || []).filter(m => m.d || /原来|原为|此前/.test(m.note || '')); if (!M.length) return { lead: '白板中没有记录此前的数值，无法比较。', p: [c.look ? stop(firstSay(mdPlain(c.look))[0]) : ''].filter(Boolean), next: ['结果说明了什么？', '结果是否可靠？'], read: [c.id] };
  return { lead: `与此前相比，${M.slice(0, 2).map(m => m.d ? `${glue(m.k, /^[-−]/.test(m.d) ? '减少' : '增加')} **${String(m.d).replace(/^[-+−]/, '')}**` : `${glue(m.k, '当前为')} **${m.v}**`).join('，')}。`, rows: M.slice(0, 5).map(m => ({ ic: 'result', tone: m.bad ? 'bad' : '', t: `${m.k} **${m.v}**${m.d ? `（${m.d}）` : ''}`, d: m.note || '' })), foot: doubtLine(c), next: ['结果是否可靠？', '结果说明了什么？'], read: [c.id] };
}
/* 有没有问题：出错的、不好的数、它说过的、它自己不放心的 */
function ansFlaw(c) {
  const a = ansCard(c), T = tellsOf(S, c.id), bad = (c.metrics || []).filter(m => m.bad); if (c.status === 'failed' || troubleOf(S, c)) return { ...a, lead: '有。' + a.lead };
  const L = [c.stale ? '前提已变化，暂不建议使用。' : '', bad.length ? `部分指标不理想：${bad.slice(0, 3).map(m => `${m.k} ${m.v}`).join('、')}。` : '', ...T.slice(0, 2).map(n => stop(firstSay(mdPlain(n.text))[0])), doubtLine(c)].filter(Boolean);
  return L.length ? { lead: L[0], p: L.slice(1), acts: a.acts || [], next: c.kind === 'result' ? ['结果是否可靠？', '后续有哪些工作？'] : ['是否紧急？', '预计还需多长时间？'], read: [c.id] } : { ...a, lead: c.kind === 'result' ? '白板中没有记录问题。' : '未发现问题。', p: [a.lead, ...(a.p || []).slice(0, 1)] };
}
/* 约束守住了没有：有人回过就用它的原话，没回过只能说读到了 */
function ansKept(c) {
  const R = Object.values(S.threads).filter(t => t.card === c.id && !t.gone).flatMap(t => t.msgs.filter(m => AGENT_IDS.includes(m.by))).sort((a, b) => b.at - a.at), seen = c.ack ? c.ack.by.filter(a => AGENT_IDS.includes(a)) : [], who = readersOf(c, S).filter(a => AGENT_IDS.includes(a));
  if (R.length) return { who: R[0].by, lead: stop(firstSay(mdPlain(R[0].text))[0]), p: [firstSay(mdPlain(R[0].text))[1], `由${nameOf(R[0].by)}于${at1(R[0].at, fmtWhen)}回复。`].filter(Boolean), next: ['更改会影响哪些内容？', '设定此约束的原因是什么？'], read: [c.id] };
  const pf = Object.values(S.cards).filter(r => r.kind === 'result' && !r.stale).map(r => [r, (r.meets || []).find(t => alike(t, c.title) > 0.3)]).find(x => x[1]); if (pf) return { lead: `${nameOf(agentOf(pf[0]))}在提交${ref(pf[0])}时说明已达成：「${pf[1]}」。`, p: [pf[0].checked ? `已核对：${stop(mdPlain(pf[0].checked))}` : '未说明核对方式。'], next: ['结果是否可靠？', '设定此约束的原因是什么？'], read: [c.id, pf[0].id] };
  return { who: 'board', lead: '没有 agent 反馈无法遵守，也没有核对记录。', p: [seen.length ? `已读取此项的 agent：${seen.map(nameOf).join('、')}。` : who.length ? `适用于${who.slice(0, 3).map(nameOf).join('、')}。` : ''].filter(Boolean), acts: who.length ? [{ t: '安排核对', k: 'task', v: `核对：${shortT(c.title, 20)}`, a: who[0], id: c.id, ic: 'plus' }] : [], next: ['设定此约束的原因是什么？', '更改会影响哪些内容？'], read: [c.id] };
}
function ansLoosen(c) {
  const d = trace(c.id, 1, 2, 6); return { lead: c.owner === 'user' || c.by === 'user' ? '可以，该约束由你设定。' : `可以，该约束由${nameOf(c.owner || c.by)}添加，可由你调整。`, p: ['双击卡片可编辑或删除，相关任务将收到更新。', d.length ? `目前据此执行的卡片有 ${d.length} 张。` : ''].filter(Boolean), rows: d.slice(0, 4).map(x => ({ ic: kindInfo(S.cards[x.id])[0], t: refId(x.id), d: stateOf(S, x.id), id: x.id })), next: ['设定此约束的原因是什么？', '是否已遵守？'], read: [c.id, ...d.map(x => x.id)].slice(0, 6) };
}
function ansValid(c) {
  if (c.status === 'superseded') return { lead: `已失效${S.cards[c.supersededBy] ? `，已由${refId(c.supersededBy)}取代` : ''}。`, p: [c.why ? stop(firstSay(mdPlain(c.why))[0]) : ''].filter(Boolean), next: ['作出此决定的理由是什么？'], read: [c.id, c.supersededBy].filter(id => S.cards[id]) };
  const d = trace(c.id, 1, 2, 6), n = daysTo(c); return { lead: `有效。${whenBy(c)}，此后未作更改。`, p: [n !== null ? (n >= 0 ? `距离所定日期剩余 **${n} 天**。` : '所定日期已过。') : '', d.length ? `据此执行的卡片有 ${d.length} 张。` : '目前没有卡片据此执行。'].filter(Boolean), next: ['更改会影响哪些内容？', '作出此决定的理由是什么？'], read: [c.id, ...d.map(x => x.id)].slice(0, 6) };
}
function ansMineOr(c) {
  const mine = c.owner === 'user' || c.by === 'user', heard1 = mine && AGENT_IDS.includes(c.by) && !c.ask; return { lead: mine ? `是，${whenBy(c)}。` : c.kind === 'constraint' ? `${whenBy(c)}，依据你提出的要求。` : `否，${whenBy(c)}，尚未确认。`, p: [heard1 ? '由 agent 根据对话内容记录。如不属实，请点击“不属实”。' : mine && c.ask ? `当时的问题：${stop(c.ask).replace(/[？?]。$/, '？')}` : '', c.why ? `理由：${stop(firstSay(mdPlain(c.why))[0])}` : ''].filter(Boolean), next: mine ? ['是否仍然有效？', '更改会影响哪些内容？'] : ['作出此决定的理由是什么？', '能否更改？'], read: [c.id] };
}
/* 为什么这么慢：做了多久、停在哪一步、有没有拖住它的 */
function ansSlow(c) {
  const st = c.steps || [], T = tellsOf(S, c.id).find(n => ['late', 'cost', 'way', 'odd'].includes(n.k)); if (c.status === 'done') return { lead: c.started && c.finished ? `共用时 **${fmtDur(c.finished - c.started)}**。` : '已完成，未记录用时。', p: [st.length ? `分 ${st.length} 步：${st.slice(0, 5).map(s => s.t).join('、')}${st.length > 5 ? '…' : ''}。` : '', T ? stop(firstSay(mdPlain(T.text))[0]) : '白板中没有记录用时原因。'].filter(Boolean), next: ['执行了哪些步骤？', '结果用于何处？'], read: [c.id] };
  if (!openTask(c) || c.kind === 'plan' || troubleOf(S, c) || c.status !== 'running') return ansWaiting(c); const a = ansWhen(c);
  return { lead: `已用时 **${fmtDur(Date.now() - (c.started || c.at))}**，当前步骤「${c.stepNote || '开始'}」。`, p: [T ? stop(firstSay(mdPlain(T.text))[0]) : '任务未受阻，正常执行中。', a.lead].filter(Boolean), next: ['能否加快进度？', '剩余哪些步骤？'], read: [c.id] };
}
/* 有没有跑偏：标准有没有人管、它们自己定了什么 */
function ansDrift() {
  const g = Object.values(S.cards).find(c => c.kind === 'goal'); if (!g) return { lead: '尚未设定目标，无法判断是否偏离。', p: ['设定目标后方可对照检查。'], next: ['当前进展如何？'], read: [] };
  const X = critsOf(g).map(t => [t, critState(S, t)]), gap = X.filter(x => x[1] && x[1].k === 'gap'), own = Object.values(S.cards).filter(c => ownCall(c) && !c.okd).sort((a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at));
  return { lead: gap.length ? `目标中有 ${gap.length} 条标准尚未安排。` : own.length ? `整体方向未偏离，有 **${own.length} 项**代为决策待确认。` : '未发现偏离目标的情况。', p: gap.length || own.length ? [] : [`目标为${ref(g, g.title)}，各项标准均已达成或正在推进。`], rows: [...gap.slice(0, 4).map(x => ({ ic: 'aim', tone: 'bad', t: x[0], d: x[1].t || '未安排', id: g.id })), ...own.slice(0, 5 - Math.min(4, gap.length)).map(c => ({ ic: 'decision', t: ref(c), d: oneLine(c.why || '', 34), id: c.id }))], next: ['有哪些代为决策？', '目标还有哪些标准未达成？'], read: [g.id, ...own.map(c => c.id)].slice(0, 6) };
}
/* 按钮上的问法是书面语，听的时候换回最常说的那句，后面只认一套。没在这里的原样往下走 */
const FORMAL = { 当前进展如何: '现在什么情况', 整体进展如何: '整体什么情况', 后续有哪些工作: '接下来做什么', 近期有哪些更新: '最近有什么变化', 有哪些待处理事项: '哪些等我', 阻塞原因是什么: '为什么停着', 有哪些需要关注的问题: '有什么要留意的', 预计何时完成: '什么时候能做完', 应优先处理哪一项: '先处理哪个', 不处理有何影响: '不处理会怎样', 第一项的具体情况如何: '第一件是怎么回事', 第一项是否紧急: '第一条要紧吗', 第一项的详细情况: '第一件细说', 引导浏览: '带我看一遍', 上次查看后有哪些更新: '我不在的时候发生了什么', 项目回顾: '从头说起', 上次查看到何处: '我上次看到哪了', 有哪些代为决策: '它们替我定了什么', 目标还有哪些标准未达成: '目标还差哪几条', 距离目标还有哪些差距: '现在离目标多远', 我近期处理了哪些内容: '我最近在忙什么', 历史决策是否仍然有效: '旧的决定还算数吗', 我设置了哪些提醒: '我答应过什么', 今日应优先查看哪个看板: '今天先看哪块', 哪些看板有更新: '哪块好久没看了', 哪些项目有待处理事项: '哪些项目在等我', 哪些任务受阻: '哪里停着', 当前进度如何: '做到哪了', 预计还需多长时间: '还要多久', 执行此任务的原因是什么: '为什么要做这个', 完成后的下一项是什么: '做完轮到什么', 能否加快进度: '能快一点吗', 预计何时开始: '什么时候能开始', 能否提前执行: '能提前吗', 正在等待什么: '在等什么', 跳过此步骤有何影响: '跳过会怎样', 已完成哪些步骤: '前面做了什么', 执行了哪些步骤: '做了什么', 结果用于何处: '后来用在哪了', 剩余哪些步骤: '后面还有几步', 是否有其他方案: '有没有别的办法', 延误有何影响: '晚了会怎样', 延后决定有何影响: '晚点定会怎样', 延后提供有何影响: '晚点给会怎样', 无法提供时如何处理: '给不了怎么办', 需要这些材料的原因是什么: '为什么要这些', 推荐哪个选项: '你推荐哪个', 各选项有何区别: '几个差在哪', 决定后能否更改: '选了还能改吗', 能否更改: '还能改吗', 更改会影响哪些内容: '改了会牵动什么', 更改决定有何影响: '改主意要紧吗', 作出此决定的理由是什么: '为什么这么定', 采用此做法的理由是什么: '为什么这么做', 当时是否有其他方案: '当时还有别的选择吗', 此事项的背景是什么: '这件事怎么来的', 设定此约束的原因是什么: '为什么有这条', 作出此假设的依据是什么: '为什么这么假设', 假设不成立时需调整哪些内容: '不对的话要改哪些', 不执行有何影响: '不做会怎样', 此数值如何得出: '这个数怎么来的', 结果是否可靠: '可信吗', 结果说明了什么: '说明什么', 是否紧急: '要紧吗', 需要我处理什么: '要我做什么', 与当前任务有何关联: '和我有什么关系', '哪些 agent 已读取': '谁读过了', 是否已遵守: '做到了吗', 是否仍然有效: '还算数吗', 优先处理: '先做这个', 全部继续: '都继续吧', 继续执行: '接着做吧', 理由是什么: '为什么这么定', 依据是什么: '为什么这么假设' };
const plainQ = q => { const k = String(q).trim().replace(/[？?。]$/, ''); return Object.prototype.hasOwnProperty.call(FORMAL, k) ? FORMAL[k] + '？' : q; };
const LOOSE = '(?:这|它|这个|这张|这件|这条|这里|那|那这个)?', ENDS = '(?:呢|啊|呀|吧|了|吗|嘛|么|没有|没)*$', oralRe = s => new RegExp(`^${LOOSE}(?:${s})${ENDS}`);
/* [哪几种卡, 怎么问的, 换成哪句，或者直接答]。没选中卡的写 * */
const ORAL = [
  ['question', oralRe('(?:到底|究竟)?(?:是|在|是在)?问(?:我|的)?(?:是)?(?:什么|啥)(?:意思)?|(?:到底|究竟)?(?:是)?(?:什么|啥)意思|(?:什么|啥)|(?:能不能|可以|能)?(?:说|讲)?(?:得)?简单(?:一)?点(?:说|讲)?|没明白|听不懂'), '通俗说明'],
  ['question', /选错|选得不对|选坏|选歪/, ansSlip],
  ['result', oralRe('所以|说明(?:了)?(?:什么|啥)(?:问题)?|(?:意味着|代表)(?:什么|啥)|结论(?:是)?(?:什么|啥)?|(?:是)?好(?:事)?(?:还)?是坏(?:事)?|(?:算|是)?(?:不)?好(?:不好|事)?'), ansSoWhat],
  ['result', oralRe('(?:是不是)?(?:现在)?(?:能不能|可不可以|能|可以)(?:直接|拿去)?(?:用|上线|发|发出去)'), ansUsable],
  ['result', /(?:在|去|从)?哪(?:儿|里)?(?:能|可以)?(?:看|打开|找|下载)|怎么(?:看|打开)$|(?:文件|报告|稿子|原文|东西)(?:在|放)(?:在)?哪|放(?:在)?哪/, ansWhere],
  ['result', /(?:跟|和|比|同)(?:起)?(?:之前|以前|原来|上次|上回|昨天|前面).{0,5}(?:比|差|变|好|高|低|多|少|$)|(?:涨|降|变|提升|多|少)了?多少/, ansVersus],
  ['result activity', oralRe('(?:有没有|有)(?:什么|啥)?(?:问题|毛病|不对(?:的地方|劲)?|坑)|(?:哪里|哪儿)(?:不对|有问题)|(?:出)?(?:什么|啥)问题|正常'), ansFlaw],
  ['constraint', oralRe('(?:都)?(?:做到|守住|照做|遵守|符合)|(?:有没有|有)(?:人)?违反|(?:有没有|有)(?:人)?照(?:着)?做'), ansKept],
  ['constraint', oralRe('(?:能不能|可不可以|可以|能)?(?:放宽|放松|松一点|松点|去掉|取消|不要|改)(?:一下|这条)?'), ansLoosen],
  ['decision constraint', /(?:还|现在)?(?:算数|作数|有效|管用)(?:不|吗|么|没)?|过时|过期/, ansValid],
  ['decision constraint assumption', oralRe('(?:是不是|是|算)?我(?:自己)?(?:定|说|要求|提|选)(?:的|过)'), ansMineOr],
  ['plan', oralRe('(?:能不能|可不可以|可以|能)?(?:先|提前)做(?:这个|它|这件)?|插队'), '能快点吗？'],
  ['plan activity', /为(?:什么|啥)(?:还|一直)?(?:没有|没|不)(?:做|开始|动|弄|开工)|怎么还(?:没|不)(?:做|开始|动|弄)/, '正在等待什么？'],
  ['activity', /为(?:什么|啥)(?:这么|那么)(?:慢|久)|怎么(?:这么|那么)(?:慢|久)|拖(?:了)?(?:这么|那么)久|太慢/, ansSlow],
  ['*', /^(?:今天|昨天|这两天|最近|刚才)(?:都|他们|它们|大家)?(?:做|干|弄|忙|搞)了?(?:些)?(?:什么|啥|哪些)/, '近期有哪些更新？'],
  ['*', /^(?:重点|关键|主要)(?:是|该|要)?(?:看|盯|管|关注)?(?:什么|啥|哪)|^(?:我)?(?:最)?该(?:看|盯)(?:什么|啥|哪)/, '应优先处理哪一项？'],
  ['*', /跑偏|走偏|偏了|偏没偏|方向(?:对|错)/, ansDrift],
  ['*', /^(?:出|有)(?:了)?(?:什么|啥|没有)?(?:问题|毛病|岔子)(?:了)?(?:吗|没有|没)?$|^出(?:了)?(?:什么|啥)事/, '有哪些需要关注的问题？'],
];
function oral(q, c) {
  const t = String(q).replace(/[？?。！!~～…\s]+$/g, '').replace(/^(?:那|请问|话说|嗯|哎|诶)[，,\s]+/, ''), k = c ? c.kind === 'activity' && isAsk(c) ? 'question' : c.kind : '*';
  for (const [on, re, to] of ORAL) if (on.split(' ').includes(k) && re.test(t)) return typeof to === 'string' ? to : { who: (c && agentOf(c)) || 'board', ...to(c, t) };
  return null;
}
