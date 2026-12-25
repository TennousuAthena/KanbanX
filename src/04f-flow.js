/* =========================================================
   谁在等谁、源头是什么、哪些事要告诉你。
   全部从卡片和它们的关系推出来，不另外存一份，所以永远和白板一致
   ========================================================= */
const openTask = c => !!c && isTask(c) && c.status !== 'done', isAsk = c => !!c && c.kind === 'question' && c.status === 'open';
/* 关系有前有后：前面的变了，后面的跟着变。依赖和取代是从后往前指的，其余从前往后 */
const BACKWARD = { 依赖: 1, 取代: 1 };
const causeOf = e => BACKWARD[e.rel] ? e.to : e.from, fruitOf = e => BACKWARD[e.rel] ? e.from : e.to;
/* 同一种关系，站在两头各怎么说：[说前面那张, 说后面那张] */
const SAY_REL = { 依赖: ['前置任务', '依赖本项'], 卡住: ['前置决策', '依赖本项'], 影响: ['遵循此项', '遵循本项'], 依据: ['参考此项', '参考本项'], 产出: ['由此项产出', '由本项产出'], 补充: ['补充说明', '由本项补充'], 取代: ['由本项取代', '取代本项'] };
/* 动不了的几种原因。前面几种你动手就能解开，后面两种只能等 */
const SRC = {
  ask: ['question', '待决策'], need: ['need', '待提供'], fail: ['failed', '出错'], loop: ['loop', '循环依赖'], quiet: ['eta', '无进展'], off: ['paused', '已暂停'], paused: ['paused', '已暂停'], ext: ['ext', '等待外部'], parked: ['park', '已搁置'],
};
const SRC_RANK = { ask: 0, need: 0, fail: 0, loop: 0, quiet: 0, off: 1, paused: 1, ext: 2, parked: 3 };
const troubleOf = (s, c) => !c ? '' : c.kind === 'question' ? (isAsk(c) ? c.need ? 'need' : 'ask' : '') : !openTask(c) ? '' : c.parked ? 'parked' : c.status === 'failed' ? 'fail' : c.ext ? 'ext' : c.status === 'paused' ? 'paused' : c.quietAt && c.status === 'running' && !(s.meta[agentOf(c)] || {}).paused ? 'quiet' : '';

/* 整块看板的关系算一次，事件没变就一直用这份 */
function graphOf(s = V) {
  const key = LOG.length + '/' + HIST; if (B.gr && B.gr.key === key && B.gr.s === s) return B.gr;
  const C = s.cards, G = { key, s, up: {}, down: {}, wait: {}, held: {}, roots: {}, by: {}, src: [], normal: [], stuck: new Set(), ring: new Set() }, add = (m, k, v) => { (m[k] || (m[k] = [])).push(v); };
  for (const id in s.edges) { const e = s.edges[id], a = causeOf(e), b = fruitOf(e); if (!C[a] || !C[b]) continue; add(G.up, b, { e, id: a }); add(G.down, a, { e, id: b }); }
  const hold = (id, by) => { const w = G.wait[id] || (G.wait[id] = []); if (!w.includes(by)) { w.push(by); add(G.held, by, id); } };
  for (const id in C) {
    const c = C[id]; if (!openTask(c)) continue;
    if (c.status !== 'running') for (const { e, id: x } of G.up[id] || []) if (e.rel === '依赖' ? openTask(C[x]) || isAsk(C[x]) : e.rel === '卡住' && isAsk(C[x])) hold(id, x);
    if (c.waitFor && isAsk(C[c.waitFor])) hold(id, c.waitFor);
    const a = agentOf(c); if (a && s.meta[a] && s.meta[a].paused) hold(id, '@' + a);   // @ 开头的是整个 agent 停着
  }
  // 互相等：顺着往前找，绕回自己就是一圈
  const seen = {}, path = [], inLoop = G.ring, src = [];
  const walk = id => {
    seen[id] = 1; path.push(id);
    for (const x of G.wait[id] || []) { if (!C[x]) continue; if (seen[x] === 1) { const ring = path.slice(path.indexOf(x)); if (!ring.some(y => inLoop.has(y))) { ring.forEach(y => inLoop.add(y)); src.push({ id: '~' + ring[0], k: 'loop', ids: ring, at: Math.max(...ring.map(y => C[y].at)) }); } } else if (!seen[x]) walk(x); }
    path.pop(); seen[id] = 2;
  };
  for (const id in G.wait) if (!seen[id]) walk(id);
  for (const id in C) { const k = troubleOf(s, C[id]); if (k) src.push({ id, k, at: C[id].quietAt || (C[id].ext || {}).since || (k === 'ask' || k === 'need' ? C[id].at : C[id].upd) }); }
  for (const a of AGENT_IDS) if (s.meta[a].paused && G.held['@' + a]) src.push({ id: '@' + a, k: 'off', lane: a, at: s.meta[a].at || 0 });
  // 从每个源头往后数：它卡着谁，隔着几层
  for (const x of src) {
    const q = x.ids ? x.ids.slice() : [x.id], got = new Map(q.map(id => [id, x.ids ? 1 : 0])); x.out = (x.ids || []).map(id => ({ id, from: x.id, d: 1 }));   // 互相等的那几张，自己也算停着的
    while (q.length) { const id = q.shift(); for (const n of G.held[id] || []) if (!got.has(n)) { got.set(n, got.get(id) + 1); x.out.push({ id: n, from: id, d: got.get(id) + 1 }); q.push(n); } }
    x.out.forEach(o => { (G.roots[o.id] || (G.roots[o.id] = new Set())).add(x.id); });
  }
  for (const x of src) { x.solo = x.out.filter(o => G.roots[o.id].size === 1).length; x.out.forEach(o => G.stuck.add(o.id)); if (C[x.id] && isTask(C[x.id])) G.stuck.add(x.id); G.by[x.id] = x; }
  G.src = src.filter(x => !(x.k === 'parked' && (G.roots[x.id] || !x.out.length)) && !(x.k === 'paused' && G.roots[x.id])).sort((a, b) => SRC_RANK[a.k] - SRC_RANK[b.k] || b.solo - a.solo || b.out.length - a.out.length || a.at - b.at);
  for (const id in G.wait) if (!G.roots[id] && !inLoop.has(id)) G.normal.push(id);
  return B.gr = G;
}
/* 源头叫什么、为什么停着，说成一句话 */
const srcName = (s, x) => x.k === 'loop' ? x.ids.slice(0, 2).map(id => `「${what(s.cards[id])}」`).join('和') : x.lane ? nameOf(x.lane) : `「${what(s.cards[x.id])}」`;
const extText = (x, now = nowView()) => `${x.who}${x.what ? (/[A-Za-z0-9]$/.test(x.who) ? ' ' : '') + x.what : ''}` + (x.eta ? x.eta > now ? `，预计${fmtEta(x.eta)}有结果` : `，已超过预计时间` : '');
const fmtEta = t => { const k = -dayDiff(t); return (k === 0 ? '今天 ' + fmtClock(t) : k === 1 ? '明天 ' + fmtClock(t) : k === 2 ? '后天' : ' ' + mmdd(t)) + (k === 2 ? '' : ' '); };
/* 等的那件事现在怎样了，三四个字 */
function stateOf(s, id) {
  if (id[0] === '@') return '已暂停';
  if (graphOf(s).ring.has(id)) return '循环依赖';
  const c = s.cards[id], k = troubleOf(s, c); if (k) return { ask: '待决策', need: '待提供', fail: '出错', ext: '等待外部', paused: '已暂停', quiet: '无进展', parked: '已搁置' }[k];
  if (c.kind !== 'activity' && c.kind !== 'plan') return kindInfo(c)[1];
  if (c.status === 'done') return '已完成';
  if (c.kind === 'activity') { const t = etaOf(c); return c.status === 'waiting' ? '等待决策' : t > MIN ? `剩余约 ${fmtDur(t)}` : '进行中'; }
  return graphOf(s).wait[id] ? '等待中' : '待开始';
}
/* 从 a 往前找，会不会等到 b：再加一条“b 等 a”就成了互相等 */
function reaches(s, a, b) { const g = graphOf(s), q = [a], got = new Set(q); while (q.length) { const x = q.shift(); if (x === b) return true; for (const e of g.up[x] || []) if ((e.e.rel === '依赖' || e.e.rel === '卡住') && !got.has(e.id)) { got.add(e.id); q.push(e.id); } } return false; }

/* ---------- 卡片最下面一行：在等谁、卡着几件。只写现在用得上的，其余收在右上角的数字里 ---------- */
function waitRow(c) {
  const g = graphOf(V), w = (openTask(c) && g.wait[c.id] || []).filter(x => x[0] !== '@'), bad = g.roots[c.id], out = [];
  if (w.length) {
    const far = bad && [...bad].filter(x => !w.includes(x) && x[0] !== '@').map(x => g.by[x])[0], x = w.find(y => troubleOf(V, V.cards[y])) || w[0];   // 先说有问题的那件
    out.push(`<button class="wr${bad ? ' bad' : ''}" data-rel="${c.id}" title="${bad ? '受阻' : '等待前置任务'}" data-why="${esc('等待：' + w.map(y => what(V.cards[y]) + '（' + stateOf(V, y) + '）').join('、'))}">${icon('wait')}<span><i>等待「${esc(what(V.cards[x]))}」${w.length > 1 ? `等 ${w.length} 项` : ''}</i><em>${stateOf(V, x)}</em></span></button>`);
    if (far && !troubleOf(V, V.cards[x]) && !g.ring.has(c.id)) out.push(`<button class="wr src" data-stuck="${far.id}" title="源头" data-why="点击查看完整链路">${icon('卡住')}<span><i>源头：${esc(srcName(V, far))}</i><em>${SRC[far.k][1]}</em></span></button>`);
  }
  const me = g.by[c.id], n = me ? me.out.length : openTask(c) && !bad ? (g.held[c.id] || []).length : 0;   // 自己都动不了的，就不再说后面还有谁
  if (n) out.push(`<button class="wr ${me ? 'hold' : ''}" ${me ? 'data-stuck' : 'data-rel'}="${c.id}" title="${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}" data-why="${esc((me ? me.out.map(o => o.id) : g.held[c.id]).slice(0, 5).map(x => what(V.cards[x])).join('、'))}">${icon(me ? '卡住' : 'rel')}<span>${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}</span></button>`);
  return out.length ? `<div class="wrs">${out.join('')}</div>` : '';
}
/* 右上角的数字：和几张卡有关系。指着它亮出来，点开能看、能加、能断 */
const relN = c => { const g = graphOf(V); return new Set([...(g.up[c.id] || []), ...(g.down[c.id] || [])].map(x => x.id)).size; };

/* ---------- 要你知道的事：不用你动手，但该让你知道 ---------- */
const TELL = {
  way: ['方案调整', '原方案不可行，已改用其他方案', 'tell'], late: ['进度延后', '晚于预计时间', 'tell'], cost: ['费用超出', '费用、额度或时间超出预计', 'tell'], odd: ['结果异常', '结果与预期差异较大', 'tell'],
  gone: ['不可撤销', '删除、发布、对外发送等操作', 'ask'], out: ['外部变化', '接口、价格或规定发生变化', 'tell'], clash: ['修改冲突', '两个 agent 修改了同一处内容', 'tell'], found: ['额外发现', '职责范围之外发现的问题', 'tell'],
};
const POL = [['ask', '事先确认'], ['tell', '事后告知'], ['mute', '仅作记录']], polOf = (k, s = S) => (s.policy || {})[k] || STANCE_POL[stanceOf(s)][k] || TELL[k][2];
const tellsOf = (s, id) => Object.values(s.tells || {}).filter(n => n.st === 'new' && (id ? n.card === id : !n.card || s.cards[n.card])).sort((a, b) => b.at - a.at);
/* 它回了你的话：不用拍板的放在“要你知道”；回话里反过来问你的，才算要你定 */
const asksBack = t => { const x = mdPlain(last(t.msgs).text).trim(); return /[？?][”"』」)）]?$/.test(x) || /(?:告诉我|告知我|请(?:确认|选择|决定|说明|告知)|你说改|你来定|你定|由你(?:决定|确认)|等你)[^。！!]{0,16}[。！!]?$/.test(x); }, mates = t => !t.msgs.some(m => m.by === 'user') && AGENT_IDS.includes(t.msgs[0].by) && ((AGENT_IDS.includes(t.to) && t.to !== t.msgs[0].by) || !(t.card && S.cards[t.card] && (S.cards[t.card].by === 'user' || S.cards[t.card].owner === 'user' || S.cards[t.card].edited))), unreadBack = s => Object.values(s.threads).filter(t => t.status === 'open' && !t.gone && !t.cardGone && (!t.card || s.cards[t.card]) && isUnread(t) && !mates(t));   // mates：agent 之间说的，或者它在自己卡上留的话，不算回你
const knowOf = s => [...tellsOf(s), ...unreadBack(s).filter(t => !asksBack(t)).map(t => { const m = last(t.msgs); return { id: 'rp:' + t.id, tid: t.id, k: 'reply', by: m.by, card: t.card, text: m.text, at: m.at, ops: [] }; })].sort((a, b) => b.at - a.at), tellName = n => n.k === 'reply' ? '已回复' : TELL[n.k][0];
const toldSet = (nid, st) => { if (!nid.startsWith('rp:')) return emit({ type: 'told', by: 'user', nid, st }); const tid = nid.slice(3), t = S.threads[tid]; if (t) { READ[tid] = t.msgs.length; emit({ type: 'thread', by: 'user', tid, patch: { status: st === 'new' ? 'open' : 'resolved' } }); } };
/* 第一句是结论，单独拎出来 */
function firstSay(t) { t = String(t || '').trim(); const m = t.match(/^[^\n]*?[。！？!?](?=.)|^[^\n]+(?=\n)/); return m && m[0].length >= 4 && m[0].length <= 60 && t.length > m[0].length + 6 && !((m[0].match(/\*\*|`/g) || []).length % 2) ? [m[0], t.slice(m[0].length).trim()] : [t, '']; }
function tellHTML(c) {
  const a = tellsOf(V, c.id); if (!a.length) return '';
  return a.slice(0, 2).map(n => { const [h, r] = firstSay(n.text); return `<div class="tl"><div class="tl-h">${icon(n.k)}<b>${TELL[n.k][0]}</b><span class="when">${fmtShort(n.at)}</span></div><p><b>${mdi(h)}</b>${r ? ' ' + mdi(r) : ''}</p>${live() ? `<div class="acts">${tellBtns(n)}${askBtn(n)}</div>` : ''}</div>`; }).join('') + (a.length > 2 ? `<button class="lnk" data-lens="know">其余 ${a.length - 2} 条</button>` : '');
}
const TELL_IC = { back: 'undo', policy: 'policy', pause: 'pause', task: 'plus', first: 'first', redo: 'again', say: 'comment', pick: 'check' };
const tellBtns = (n, at = '') => `<button class="btn ok" ${at} data-told="${n.id}" data-v="ok">${icon('check')}已知悉</button>` + (n.ops || []).map((o, i) => `<button class="btn" ${at} data-told="${n.id}" data-v="${i}">${icon(TELL_IC[o.do] || 'go')}${esc(o.t)}</button>`).join('');
/* 想多问一句：带着这件事去聊 */
const askBtn = (n, at = '') => `<button class="btn icon" ${at} data-ask="${n.card ? '' : esc('「' + firstSay(mdPlain(n.text))[0].replace(/。$/, '') + '」，具体情况是什么？')}" data-id="${n.card || ''}" title="提问" data-why="了解更多信息">${icon('chat')}</button>`;
/* 看到了、或者让它照你说的办。都能撤 */
function tellDo(nid, v) {
  if (nid.startsWith('rp:')) { if (!live()) return; toldSet(nid, 'ok'); did('已知悉', () => toldSet(nid, 'new'), () => toldSet(nid, 'ok')); return '已知悉'; }
  const n = S.tells[nid]; if (!n || !live()) return; const c = n.card && S.cards[n.card], o = v === 'ok' ? null : n.ops[+v], mark = (st, how) => emit({ type: 'told', by: 'user', nid, st, how }), u0 = UNDO.length;
  mark('ok', o ? o.t : null); if (!o) { did('已知悉', () => mark('new'), () => mark('ok')); return '已知悉'; }
  if (o.do === 'policy') setPolicy(n.k, 'ask');
  else if (o.do === 'pause' && c && c.status === 'running') pauseTask(c.id);
  else if (o.do === 'first' && c && c.kind === 'plan') doFirst(c.id);
  else if (o.do === 'redo' && c) redoTask(c.id);
  else if (o.do === 'task') { const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind: 'plan', lane: o.to || n.by, agent: o.to || n.by, status: 'todo', title: o.title || firstSay(n.text)[0], short: shortT(o.title || firstSay(n.text)[0], 12), origin: '额外发现', edited: { at: Date.now(), fields: ['new'] } } }); go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go); }
  else { const tid = uid('t'); emit({ type: 'comment', by: 'user', tid, text: o.say || o.t, card: n.card, lane: n.card ? null : n.by, part: null, label: null, to: n.by }); did(o.t, () => emit({ type: 'thread', by: 'user', tid, patch: { gone: true } }), () => emit({ type: 'thread', by: 'user', tid, patch: { gone: false } })); }
  // 两步合成一步撤
  if (UNDO.length > u0) { const u = UNDO.pop(); did(o.t, () => { u.back(); mark('new'); }, () => { u.again(); mark('ok', o.t); }); }
  return o.do === 'task' ? '已分配给' + nameOf(o.to || n.by) : o.do === 'policy' ? '今后此类事项将事先确认' : '已告知：' + o.t;
}
function setPolicy(k, v) { const was = polOf(k); if (was === v) return; const go = x => emit({ type: 'policy', by: 'user', k, v: x }); go(v); did('调整「' + TELL[k][0] + '」', () => go(was), () => go(v)); }
/* agent 有事要说：按你定的档位，先问、说一声、或者只记下来 */
function speak(a, n) {
  const v = polOf(n.k);
  if (v === 'ask') { const [h, r] = firstSay(n.text); board.place(a, { id: n.id + 'q', kind: 'question', lane: a, status: 'open', stuck: [a], short: TELL[n.k][0], title: n.ask || h, context: n.ask ? n.text : r, blocks: [], options: n.options || [{ label: '同意，按此执行', rec: true, detail: '', decision: n.ask || h, why: '已获同意' }, { label: '不同意，维持原方案', detail: '', decision: '不同意：' + (n.ask || h), why: '由你决定' }] }); if (n.card) board.link(a, n.card, n.id + 'q', '依据'); return; }
  emit({ type: 'tell', by: a, nid: n.id, id: n.card || null, k: n.k, text: n.text, ops: n.ops || [], mute: v === 'mute' });
}
