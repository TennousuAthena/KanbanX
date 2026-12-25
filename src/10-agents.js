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
  const x = ARM[key] || (ARM[key] = { t: clk[a] }); x.p = PASS;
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
