/* =========================================================
   关系：一张卡和谁有关，用话说清楚，不用画线。
   要加一条：选“等它做完 / 参考它 / 让它等这张”，再从列表里挑，或者直接点白板上的那张卡
   ========================================================= */
/* 一句话说清一条关系 */
const relText = (rel, a, b) => ({ 依赖: `${b}依赖${a}`, 卡住: `${b}取决于${a}`, 影响: `${b}遵循${a}`, 依据: `${b}参考${a}`, 产出: `${a}产出${b}`, 补充: `${a}补充${b}`, 取代: `${b}取代${a}` }[rel] || `${a}与${b}相关`);   // a 在前，b 在后
const relLine = (s, e) => relText(e.rel, `「${what(s.cards[causeOf(e)])}」`, `「${what(s.cards[fruitOf(e)])}」`);
/* 分四组：它在等谁、谁在等它、它从哪来、它牵动谁 */
function relGroups(s, id) {
  const g = graphOf(s), w = (g.wait[id] || []).filter(x => x[0] !== '@'), h = g.held[id] || [], out = { wait: [], hold: [], up: [], down: [] }, had = new Set();
  const put = (k, x, e) => { if (had.has(k + x)) return; had.add(k + x); out[k].push({ id: x, e }); };
  for (const { e, id: x } of g.up[id] || []) put(w.includes(x) ? 'wait' : 'up', x, e);
  for (const x of w) if (!had.has('wait' + x)) put('wait', x, null);
  for (const { e, id: x } of g.down[id] || []) put(h.includes(x) ? 'hold' : 'down', x, e);
  return out;
}
const REL_H = { wait: '前置', hold: '后续', up: '来源', down: '影响' };
const relDesc = (s, k, r) => { const c = s.cards[r.id]; return k === 'wait' || k === 'hold' ? stateOf(s, r.id) : (r.e ? SAY_REL[r.e.rel][k === 'up' ? 0 : 1] : '') + (openTask(c) || c.look || c.doneLine || c.why ? ' · ' + (openTask(c) ? stateOf(s, r.id) : oneLine(firstSay(mdPlain(c.doneLine || c.look || c.why))[0], 28)) : ''); };
function relRows(s, id, on, cut = 99) {
  const G = relGroups(s, id);
  return Object.keys(REL_H).filter(k => G[k].length).map(k => `<h4>${REL_H[k]}<em>${G[k].length}</em></h4>${G[k].slice(0, cut).map(r => { const c = s.cards[r.id], bad = (k === 'wait') && troubleOf(s, c); return `<div class="rr${bad ? ' bad' : ''}${r.e && POP && POP.fresh === r.e.id ? ' fresh' : ''}" data-focus="${r.id}"><span class="rr-i" style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(c.title || oneLine(c.text, 40))}</b><small>${esc(relDesc(s, k, r))}</small></span>${on && r.e && !['产出', '取代'].includes(r.e.rel) ? `<button class="mini" data-unlink="${r.e.id}" title="解除关联">${icon('unlink')}</button>` : ''}</div>`; }).join('')}${G[k].length > cut ? `<p class="nt">其余 ${G[k].length - cut} 张</p>` : ''}`).join('');
}
/* 这张卡能加哪几种关系 */
const relVerbs = c => openTask(c) ? [['wait', '设为前置', '对方完成后执行此项'], ['ref', '设为参考', '执行此项时参考对方'], ['front', '设为后续', '此项完成后执行对方']] : [['give', ['decision', 'constraint', 'goal'].includes(c.kind) ? '作为依据' : '供其参考', '对方执行时将读取此卡片']];
const relFor = c => ['decision', 'constraint', 'goal'].includes(c.kind) ? '影响' : c.kind === 'note' ? '补充' : '依据';
function relCan(id, v) {
  const C = Object.values(S.cards), g = graphOf(S), had = new Set([...(g.up[id] || []), ...(g.down[id] || [])].map(x => x.id)), me = S.cards[id], a = agentOf(me);
  return C.filter(c => c.id !== id && !had.has(c.id) && (v === 'wait' ? (openTask(c) || isAsk(c)) && !reaches(S, c.id, id) : v === 'front' ? openTask(c) && c.status !== 'running' && !reaches(S, id, c.id) : v === 'ref' ? !openTask(c) && !isAsk(c) && c.kind !== 'goal' && c.kind !== 'assumption' && c.status !== 'superseded' : openTask(c)))
    .sort((x, y) => (v === 'ref' ? (y.kind === 'result') - (x.kind === 'result') || y.upd - x.upd : (y.status === 'running') - (x.status === 'running') || (agentOf(y) === a) - (agentOf(x) === a) || x.at - y.at));
}
function openRel(id, pick) {
  if (!V.cards[id] || BG) return;
  if (EDIT) commitEdit(); if (MODE === 'wall') { switchTo(B, { card: id, side: 130, done: () => openRel(id, pick) }); return; } reveal(id); if (!inView(id, 24)) focusCard(id, false, vpRect().width > 760 ? 150 : 0);
  if (!openPop({ key: 'rel' + id, cls: 'rels', side: 'side', anchor: { card: id }, rel: id, html: '<div class="rl"></div>' })) return;
  SEL = id; scheduleRender(); if (pick || (live() && !relN(V.cards[id]))) startPick(); else renderRel();
}
function startPick(v) { const c = S.cards[POP.rel]; if (!c || !live()) return renderRel(); POP.pick = v || relVerbs(c)[0][0]; POP.q = POP.q || ''; POP.can = new Set(relCan(c.id, POP.pick).map(x => x.id)); scheduleRender(); renderRel(); const i = $('#pop input'); if (i) i.focus({ preventScroll: true }); }
function renderRel() {
  if (!POP || !POP.rel) return; const id = POP.rel, c = V.cards[id], host = $('#pop .rl'); if (!c) return closePop(); if (!host) return;
  const hd = `<div class="pop-hd"><span class="pop-t">${icon(kindInfo(c)[0])}${esc(what(c))}</span><button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div>`;
  if (!POP.pick || !live()) {
    setHTML(host, `${hd}<div class="rl-b">${relRows(V, id, live(), 12) || none('rel', '暂无关联')}</div><div class="rl-ft">${live() ? `<button class="btn" data-relv="">${icon('plus')}添加关联</button>` : ''}<button class="btn" data-tale="${id}">${icon('rel')}上下游</button></div>`);
    return;
  }
  const vs = relVerbs(c), v = POP.pick, q = POP.q.trim().toLowerCase(), a = relCan(id, v).filter(x => !q || (x.title || x.text || '').toLowerCase().includes(q));
  if (!$('.rl-l', host)) { host._h = null; host.innerHTML = `${hd}<div class="rl-v"></div><label class="rl-q">${icon('find')}<input id="rl-q" placeholder="搜索，或直接点击白板中的卡片" autocomplete="off"></label><div class="rl-b rl-l"></div>`; $('#rl-q').value = POP.q; }
  setHTML($('.rl-v', host), `<div class="seg2">${vs.map(([k, t]) => `<button data-relv="${k}" class="${k === v ? 'on' : ''}">${t}</button>`).join('')}</div>${note(vs.find(x => x[0] === v)[2])}`);
  setHTML($('.rl-l', host), a.slice(0, 40).map(x => `<div class="rr" data-relto="${x.id}"><span class="rr-i" style="color:var(${kindVar(x)})">${icon(kindInfo(x)[0])}</span><span><b>${esc(x.title || oneLine(x.text, 40))}</b><small>${agentOf(x) ? esc(nameOf(agentOf(x))) + ' · ' : ''}${stateOf(S, x.id)}</small></span></div>`).join('') || none('find', q ? '未找到' : '没有可选的卡片'));
}
function relChoose(x) {
  const id = POP.rel, v = POP.pick, c = S.cards[id], y = S.cards[x]; if (!POP.can.has(x)) { say(y && reaches(S, x, id) && v === 'wait' ? '无法添加：将形成循环依赖' : '此卡片不可选'); return; }
  const [a, b, rel] = v === 'wait' ? [id, x, '依赖'] : v === 'front' ? [x, id, '依赖'] : v === 'ref' ? [x, id, relFor(y)] : [id, x, relFor(c)];
  userLink(a, b, rel); Object.assign(POP, { pick: null, can: null, q: '', fresh: eid(a, b) }); scheduleRender(); renderRel(); say(relLine(S, S.edges[eid(a, b)]), true);
}
