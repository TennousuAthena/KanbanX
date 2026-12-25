/* =========================================================
   第 5 部分：评论、菜单、工具条
   ========================================================= */
let POP = null, POP_CLOSED = { key: '', t: 0 };   // 同一时间只有一个弹层
let DRAFTS = {};                                 // 没发出去的评论先留着

/* ---------- 弹层跟着卡片走 ---------- */
function openPop(o) {
  if (BG) return null;
  if (POP_CLOSED.key === o.key && performance.now() - POP_CLOSED.t < 350) { POP_CLOSED.key = ''; return null; }   // 再点一次就是关
  closePop();
  const el = $('#pop');
  el.className = o.cls; el.innerHTML = o.html; el.hidden = false;
  POP = o; placePop();
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130 });
  return el;
}
function closePop() { if (!POP) return; POP = null; const el = $('#pop'); if (el.contains(document.activeElement)) document.activeElement.blur(); el.hidden = true; el.innerHTML = ''; }
function anchorRect(a) {
  if (a.card) { const b = box(a.card); return b && { x: b.x * CAM.z + CAM.x, y: b.y * CAM.z + CAM.y, w: b.w * CAM.z, h: b.h * CAM.z }; }
  if (a.lane) { const h = FEL[a.lane].hd.getBoundingClientRect(), r = vpRect(); return { x: h.left - r.left, y: h.top - r.top, w: h.width, h: h.height }; }
  return { x: a.x * CAM.z + CAM.x, y: a.y * CAM.z + CAM.y, w: 0, h: 0 };
}
function placePop() {
  const b = anchorRect(POP.anchor); if (!b) { closePop(); return; }
  const el = $('#pop'), r = vpRect(), w = el.offsetWidth, h = el.offsetHeight, m = 8;
  let x, y;
  if (POP.side === 'side') {
    x = b.x + b.w + 14; if (x + w > r.width - m) x = b.x - w - 14;
    if (x < m) x = clamp(b.x + b.w - w * 0.5, m, r.width - w - m);
    y = b.y + (POP.dy || 0) * CAM.z;
  } else { x = b.x; y = b.y + b.h + 7; if (y + h > r.height - m) y = b.y - h - 7; }
  x = clamp(x, m, Math.max(m, r.width - w - m)); y = clamp(y, m, Math.max(m, r.height - h - m));
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (el._t !== t) { el.style.transform = t; el._t = t; }
}

/* ---------- 评论：可以落在整张卡、卡里某一处、整条工作线 ---------- */
function toOf(o) { if (o.lane) return LANE_DEF[o.lane].agent || AGENT_IDS[0]; const r = readersOf(S.cards[o.card], S); return r.length === 1 ? r[0] : AGENT_IDS[0]; }
function openThread(o) {
  if (!live() || BG) return;
  if (MODE === 'wall') { switchTo(B, { card: o.card, side: 130, done: () => openThread(o) }); return; }
  if (EDIT) commitEdit(); if (o.card) reveal(o.card);
  const open = openOnly(o.card ? threadsOf(S, o.card) : laneThreads(S, o.lane));
  const own = open.filter(t => (t.part || null) === (o.part || null));
  const tid = o.tid || (!o.ph && own.length ? last(own).id : null);
  const key = `th:${o.card || o.lane}:${o.part || ''}`;
  let dy = 0;
  if (o.el && o.card && EL[o.card]) dy = (o.el.getBoundingClientRect().top - EL[o.card].getBoundingClientRect().top) / CAM.z - 20;
  const el = openPop({
    key, cls: 'thread', side: o.card ? 'side' : 'below', dy, anchor: o.card ? { card: o.card } : { lane: o.lane },
    th: { card: o.card || null, lane: o.lane || null, part: o.part || null, label: o.label || null, to: tid ? S.threads[tid].to : toOf(o), tid, ph: o.ph || null, all: !o.part, key },
    html: `<div class="pop-hd"><span class="pop-t"></span>${o.card ? `<button class="mini" data-ask="" data-id="${o.card}" title="打开对话" data-why="在右侧对话中进一步了解">${icon('chat')}</button>` : ''}<button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div><div class="th-list"></div><div class="th-new"><div class="th-top"></div><textarea rows="1"></textarea><div class="th-bar"></div></div>`,
  });
  if (!el) return;
  if (o.card) { SEL = o.card; scheduleRender(); }
  const ta = $('textarea', el); ta.value = DRAFTS[key] || '';
  renderThread(); autosize(ta); placePop(); ta.focus({ preventScroll: true });
}
const threadShown = t => !!(POP && POP.th && (t.card ? POP.th.card === t.card : POP.th.lane === t.lane) && (POP.th.all || POP.th.part === t.part));
function openTid(tid) {
  const t = S.threads[tid]; if (!t) return;
  if (t.card) { if (!S.cards[t.card]) return; if (!inView(t.card, 30) || CAM.z < 0.7) focusCard(t.card, false, 130); openThread({ card: t.card, part: t.part, label: t.label, tid }); }
  else { flyLane(t.lane); openThread({ lane: t.lane, tid }); }
}
function markRead(t) { if ((READ[t.id] || 0) === t.msgs.length) return; READ[t.id] = t.msgs.length; if (t.card) redraw(t.card); else scheduleRender(); }
function threadHTML(t) {
  const wait = last(t.msgs).by === 'user' && AGENT_IDS.includes(t.to) && t.status === 'open';
  return `<div class="th${t.status === 'open' ? '' : ' closed'}"><div class="th-hd">${t.label ? `<span class="at" title="${esc(t.label)}">${esc(t.label)}</span>` : ''}<button class="mini" data-pop="solve" data-tid="${t.id}" title="${t.status === 'open' ? '解决' : '重新打开'}">${icon(t.status === 'open' ? 'done' : 'undo')}</button><button class="mini" data-pop="del" data-tid="${t.id}" title="删除">${icon('trash')}</button></div>`
    + t.msgs.map(m => { const c = m.ref && S.cards[m.ref]; return msgHTML(m).replace(/<\/div>$/, '') + (c ? `<button class="ref" data-focus="${c.id}">${icon(kindInfo(c)[0])}${esc(what(c))}${icon('go')}</button>` : '') + '</div>'; }).join('')
    + (wait ? `<div class="msg">${av(t.to, true)}${S.meta[t.to].paused ? '<div class="mt">已暂停，恢复后回复</div>' : LIVE && !lvOn(t.to) ? '<div class="mt">当前离线，上线后将查看</div>' : '<div class="dots" title="正在查看"><i></i><i></i><i></i></div>'}</div>` : '') + '</div>';
}
function quickOf(h) {
  const t = h.tid && S.threads[h.tid]; if (t && last(t.msgs).by === 'user') return [];
  const c = h.card && S.cards[h.card];
  if (!c) return LANE_DEF[h.lane].agent ? [S.meta[h.lane].paused ? '继续' : '暂停'] : [];
  const asked = threadsOf(S, c.id).filter(x => !h.part || x.part === h.part).flatMap(x => x.msgs.map(m => m.text)), fresh = a => a.filter(x => !asked.includes(x)).slice(0, 3);
  if (h.part) return fresh(h.part.startsWith('step:') ? ['执行原因是什么？', '跳过此步骤'] : /^(bar|metric)/.test(h.part) ? ['此数值的依据是什么？'] : []);
  if (c.kind === 'assumption' && c.status === 'rejected') return ['按晚划分', '再按年龄分层'];
  return fresh([...(QA[c.id] || []).map(x => x[0]), ...({ activity: c.status === 'done' ? ['重做'] : c.status === 'paused' ? ['继续'] : ['暂停'], plan: ['优先处理'], result: ['重做'], decision: ['理由是什么？'], assumption: ['理由是什么？'] }[c.kind] || [])]);
}
function renderThread() {
  if (!POP || !POP.th) return;
  const h = POP.th, el = $('#pop'), c = h.card && S.cards[h.card];
  if ((h.card && !c) || (h.lane && !LANE_DEF[h.lane])) { closePop(); return; }   // 卡删了，或者这条线撤掉了
  const scope = (h.card ? threadsOf(S, h.card) : laneThreads(S, h.lane)).sort((a, b) => a.at - b.at), shown = scope.filter(t => h.all || t.part === h.part), rest = scope.length - shown.length;
  if (h.tid && (!S.threads[h.tid] || S.threads[h.tid].gone || S.threads[h.tid].status !== 'open')) h.tid = null;
  setHTML($('.pop-t', el), (c ? icon(kindInfo(c)[0]) : LANE_DEF[h.lane].agent ? av(h.lane, true) : icon('comment')) + esc(c ? c.title || c.text : S.meta[h.lane].title));
  const list = $('.th-list', el), html = shown.map(threadHTML).join('') + (rest > 0 ? `<button class="lnk" data-pop="all">另有 ${rest} 条</button>` : '');
  if (setHTML(list, html)) list.scrollTop = list.scrollHeight;
  shown.forEach(markRead);
  const t = h.tid && S.threads[h.tid], many = shown.filter(x => x.status === 'open').length;
  const ctx = t ? (many ? `<div class="th-ctx"><span class="at">${t.label ? '回复 ' + esc(t.label) : '回复'}</span><button class="mini" data-pop="new" title="新建评论">${icon('plus')}</button></div>` : '')
    : h.label ? `<div class="th-ctx"><span class="at">${esc(h.label)}</span><button class="mini" data-pop="unpart" title="改为评论整张卡片">${icon('x')}</button></div>` : '';
  const q = quickOf(h);
  setHTML($('.th-top', el), ctx + (q.length ? `<div class="chips">${q.map(x => `<button data-pop="quick">${esc(x)}</button>`).join('')}</div>` : ''));
  $('textarea', el).placeholder = h.ph || (t ? '回复…' : h.lane ? '留言…' : '评论…');
  setHTML($('.th-bar', el), (t ? av(t.to || 'board', true) : AGENT_IDS.map(a => `<button class="to${h.to === a ? ' on' : ''}" data-pop="to" data-v="${a}" title="发给${nameOf(a)}">${av(a, true)}</button>`).join('') + `<button class="to-none${h.to ? '' : ' on'}" data-pop="to" data-v="" title="仅记录，无需回复">${icon('mark')}</button>`) + `<button class="btn on icon send" data-pop="send" title="发送 ↵">${icon('up')}</button>`);
}
function sendComment(text) {
  const h = POP && POP.th; text = String(text || '').trim(); if (!h || !text) return;
  if (!h.tid) h.tid = uid('t');
  const fresh = !S.threads[h.tid];
  emit({ type: 'comment', by: 'user', tid: h.tid, text, ...(fresh ? { card: h.card, lane: h.lane, part: h.part, label: h.label, to: h.to } : {}) });
  h.ph = null; delete DRAFTS[h.key];
  const ta = $('#pop textarea'); ta.value = ''; autosize(ta); renderThread(); ta.focus({ preventScroll: true });
}
function popClick(b) {
  const h = POP && POP.th, k = b.dataset.pop, tid = b.dataset.tid;
  if (k === 'close') closePop();
  if (!h) return;
  if (k === 'send') sendComment($('#pop textarea').value);
  if (k === 'quick') sendComment(b.textContent);
  if (k === 'new') { h.tid = null; renderThread(); $('#pop textarea').focus({ preventScroll: true }); }
  if (k === 'unpart') { h.part = h.label = null; h.all = true; renderThread(); }
  if (k === 'all') { h.all = true; renderThread(); }
  if (k === 'to') { h.to = b.dataset.v || null; renderThread(); }
  if (k === 'solve') { const to = S.threads[tid].status === 'open' ? 'resolved' : 'open', go = v => emit({ type: 'thread', by: 'user', tid, patch: { status: v } }); go(to); did(to === 'open' ? '重新打开' : '解决', () => go(to === 'open' ? 'resolved' : 'open'), () => go(to)); renderThread(); }
  if (k === 'del') { const go = v => emit({ type: 'thread', by: 'user', tid, patch: { gone: v } }); go(true); did('删除评论', () => go(false), () => go(true)); say('已删除', true); renderThread(); }
}

/* ---------- 菜单 ---------- */
function openMenu(anchor, items, key, extra = '') {
  return openPop({
    key: 'm:' + key, cls: 'menu', side: anchor.card ? 'side' : 'below', anchor, items,
    html: items.map((m, i) => m.h ? `<div class="mi-h">${esc(m.h)}</div>` : m.s ? '<div class="mi-s"></div>'
      : `<button class="mi${m.danger ? ' danger' : ''}${m.on ? ' on' : ''}" data-mi="${i}">${m.sw ? `<i class="sw" style="--c:${m.sw}"></i>` : m.a ? av(m.a, true) : m.i ? (m.c ? `<span style="color:${m.c}">${icon(m.i)}</span>` : icon(m.i)) : ''}${esc(m.t)}${m.k ? `<kbd>${m.k}</kbd>` : m.d ? `<small>${esc(m.d)}</small>` : ''}</button>`).join('') + extra,
  });
}
const worldOf = (cx, cy) => { const r = vpRect(); return { x: (cx - r.left - CAM.x) / CAM.z, y: (cy - r.top - CAM.y) / CAM.z }; };
const under = el => { const b = el.getBoundingClientRect(); return worldOf(b.left, b.bottom); };
function cardMenu(id, anchor) {
  const c = S.cards[id], a = agentOf(c), k = c.kind, it = [];
  if (k === 'note') it.push(...(notePics(c).length ? [{ i: 'fit', t: '查看大图', d: '双击图片', f: () => openMedia(id) }] : []), { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) }, { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ id }) }, { i: 'look2', t: '颜色', f: () => openMenu(anchor, [], 'tone' + id, tonesHTML(c)) }, { i: 'copy', t: '复制一张', k: '⌘D', f: () => copyNote(id) }, ...(c.free ? [{ i: 'first', t: '置于顶层', f: () => noteTop(id) }] : []), { s: 1 }, { i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) });
  else it.push({ i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) }, { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) });
  it.push({ i: 'comment', t: '评论', k: 'C', f: () => openThread({ card: id }) }, { i: 'rel', t: '关联', k: 'L', f: () => openRel(id) }, { i: 'rel', t: '上下游', k: 'R', f: () => openLens('tale', { id }) }, { s: 1 });
  if (c.parked) it.push({ i: 'undo', t: '恢复', f: () => parkTask(id, false) });
  if (c.ext && openTask(c)) it.push({ i: 'check', t: '已就绪', f: () => cameTask(id) });
  if (k === 'activity' && c.status === 'failed') it.push({ i: 'again', t: '重试', f: () => retryTask(id, 1) }, { i: 'next', t: '跳过此步骤', f: () => retryTask(id, 'skip') });
  else if (k === 'activity' && !c.ext) it.push(c.status === 'done' ? { i: 'again', t: '重做', f: () => redoTask(id) } : c.status === 'paused' ? { i: 'play', t: '继续', k: 'P', f: () => resumeTask(id) } : { i: 'pause', t: '暂停', k: 'P', f: () => pauseTask(id) });
  if (k === 'plan' && !c.parked) it.push({ i: 'first', t: '优先', f: () => doFirst(id) });
  if (openTask(c) && !c.parked) it.push({ i: 'park', t: '搁置', f: () => parkTask(id) });
  if (k === 'result') { const src = Object.values(S.edges).find(e => e.to === id && e.rel === '产出'); if (src) it.push({ i: 'again', t: '重做', f: () => redoTask(src.from) }); }
  if (k === 'decision' && c.options) it.push({ i: 'swap', t: '更改决定', f: () => rechooseMenu(id) });
  { const x = callsOf(S).find(y => y.card === id && !callDue(S, y)); it.push(x ? { i: 'later', t: '取消提醒', d: callWhen(x), f: () => { endCall(x.id, 'drop'); say('取消提醒', true); } } : { i: 'later', t: '设置提醒…', f: () => callMenu(id, anchor) }); }
  if (k === 'decision' || k === 'constraint') it.push({ i: 'history', t: '查看决策时的状态', f: () => seeThen(B, id) });
  if (isTask(c) && c.status !== 'done') AGENT_IDS.filter(x => x !== a).slice(0, 4).forEach(x => it.push({ a: x, t: '转交给' + nameOf(x), f: () => giveTo(id, x) }));
  if (k === 'note') it.push({ i: 'task', t: '转为任务', f: () => convertNote(id, 'plan') }, { i: 'decision', t: '转为决策', f: () => convertNote(id, 'decision') }, { i: 'constraint', t: '转为约束', f: () => convertNote(id, 'constraint') });
  if (k !== 'question' && Object.keys(BOARDS).length > 1) it.push({ i: 'send', t: '移动到…', f: () => sendMenu(id, anchor) });
  if (!['question', 'result', 'goal', 'note'].includes(k)) it.push({ i: 'copy', t: '复制', k: '⌘D', f: () => copyCard(id) });
  it.push({ i: 'info', t: '详情', f: () => { SEL = id; scheduleRender(); openDrawer('detail'); } }, { s: 1 }, { i: 'trash', t: '删除', k: '⌫', danger: 1, f: () => removeCard(id) });
  openMenu(anchor, it, 'card' + id);
}
function newMenu(pt) {
  const it = [{ i: 'note', t: '新建便签', k: 'N', f: () => newNoteAt(pt) }, { i: 'Clipboard', t: '粘贴', k: '⌘V', f: () => pasteAt(pt) }, { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ x: pt.x, y: pt.y }) }, { s: 1 }];
  AGENT_IDS.forEach(a => it.push({ a, t: '新建任务', d: nameOf(a), f: () => newCard('plan', { lane: a }) }));
  it.push({ i: 'decision', t: '新建决策', f: () => newCard('decision') }, { i: 'constraint', t: '新建约束', f: () => newCard('constraint') });
  const st = Object.values(B.fl.items); it.push({ s: 1 }, ...(st.some(x => x.k === 'stack') ? [{ i: 'fold', t: '全部展开', f: () => foldAll(true) }] : []), ...(st.some(x => x.k === 'grip') ? [{ i: 'fold', t: '全部收起', f: () => foldAll(false) }] : []), { i: 'rel', t: LINES ? '隐藏连线' : '显示连线', k: 'G', f: () => setLines(!LINES) }, { s: 1 }, { i: 'SearchZoomIn', t: '放大到此处', d: '双击', f: () => { const r = vpRect(); zoomInAt(r.left + pt.x * CAM.z + CAM.x, r.top + pt.y * CAM.z + CAM.y); } }, { i: 'fit', t: '查看全貌', k: 'F', f: () => fitAll(600) });
  openMenu(pt, it, 'new');
}
function edgeMenu(id, pt) {
  const e = S.edges[id]; if (!e) return; const a = causeOf(e), b = fruitOf(e), task = openTask(S.cards[b]) && openTask(S.cards[a]);
  openMenu(pt || EMID[id], [{ h: relLine(S, e) }, { i: kindInfo(S.cards[a])[0], t: what(S.cards[a]), f: () => focusCard(a) }, { i: kindInfo(S.cards[b])[0], t: what(S.cards[b]), f: () => focusCard(b) }, { s: 1 }, { i: 'rel', t: '上下游', f: () => openLens('tale', { id: b }) },
    ...(task && e.rel !== '依赖' ? [{ i: 'wait', t: '改为依赖关系', f: () => { userUnlink(id); userLink(b, a, '依赖'); } }] : task ? [{ i: '依据', t: '改为仅供参考', f: () => { userUnlink(id); userLink(a, b, '依据'); } }] : []), { i: 'unlink', t: '解除关联', danger: 1, f: () => userUnlink(id) }], 'edge' + id);
}
/* 收着的卡之间的连线：点开看是哪几张，点一条就去看 */
function edgeList(ids, pt) {
  const es = ids.map(id => V.edges[id]).filter(Boolean); if (!es.length) return;
  openMenu(pt, [{ h: `${es.length} 个关联` }, ...es.slice(0, 12).map(e => { const hid = rep(e.from) !== e.from ? e.from : e.to, o = V.cards[hid]; return { i: kindInfo(o)[0], t: relLine(V, e), f: () => focusCard(hid) }; }), { s: 1 }, { i: 'fold', t: '展开此组', f: () => { es.forEach(e => { reveal(e.from); reveal(e.to); }); saveSoon(); } }], 'es' + ids[0]);
}
function rechooseMenu(id) {
  const c = S.cards[id];
  const el = openMenu({ card: id }, [{ h: c.ask || c.title }, ...c.options.map((o, i) => ({ i: i === c.answer ? 'done' : 'plan', on: i === c.answer, t: o.label, d: shortT(o.detail, 12), f: () => rechoose(id, i) }))], 're' + id, `<div class="own" style="padding:4px 5px 5px;margin:2px 0 0"><label>${icon('edit')}<input data-re="${id}" placeholder="其他…" autocomplete="off"></label></div>`);
  if (el) el.style.setProperty('--q', 'var(--dec)');
}

/* ---------- 选中一张卡：上方出工具条 ---------- */
function toolbarHTML(c) {
  const b = (k, i, t, key) => `<button data-tb="${k}" title="${t}${key ? ' ' + key : ''}">${icon(i)}</button>`, k = c.kind;
  if (k === 'note') return b('edit', 'edit', '编辑', 'E') + b('img', 'Image', '添加图片或文件') + b('tone', 'look2', '颜色') + '<i class="sep"></i>' + b('comment', 'comment', '评论', 'C') + b('conv', 'convert', '转换类型') + b('rel', 'rel', '关联', 'L') + `<i class="sep"></i><button data-tb="more" title="更多">${icon('more')}</button>`;
  return b('chat', 'chat', '提问', '/') + b('comment', 'comment', '评论', 'C') + b('edit', 'edit', '编辑', 'E')
    + (c.parked ? b('unpark', 'undo', '恢复') : c.ext && openTask(c) ? b('came', 'check', '已就绪') : k === 'activity' ? (c.status === 'failed' ? b('retry', 'again', '重试') : c.status === 'done' ? b('redo', 'again', '重做') : c.status === 'paused' ? b('resume', 'play', '继续', 'P') : b('pause', 'pause', '暂停', 'P')) : '')
    + (k === 'plan' && !c.parked ? b('first', 'first', '优先') : '') + (k === 'decision' && c.options ? b('re', 'swap', '更改决定') : '')
    + b('rel', 'rel', '关联', 'L') + `<i class="sep"></i><button data-tb="more" title="更多">${icon('more')}</button>`;
}
function renderToolbar() {
  const tb = $('#ctb'), c = SEL && live() && !EDIT && !(POP && POP.rel) && !(DRAG && DRAG.moved) ? S.cards[SEL] : null;
  tb.hidden = !c; if (c) setHTML(tb, toolbarHTML(c));
}
function placeToolbar() {
  placeGrip(); placeOffer();
  const tb = $('#ctb'); if (tb.hidden) return;
  const b = SEL && anchorRect({ card: SEL }); if (!b) { tb.hidden = true; return; }
  const r = vpRect(), out = b.x + b.w < 0 || b.y + b.h < 0 || b.x > r.width || b.y > r.height;
  if (tb._out !== out) { tb.style.visibility = out ? 'hidden' : ''; tb._out = out; }
  const w = tb.offsetWidth, h = tb.offsetHeight, x = clamp(b.x + b.w / 2 - w / 2, 8, Math.max(8, r.width - w - 8));
  let y = b.y - h - 12; if (y < 8) y = b.y + b.h + 12 < r.height - 70 ? b.y + b.h + 12 : 8;
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (tb._t !== t) { tb.style.transform = t; tb._t = t; }
}
function cardOp(k, id, el) {
  const c = S.cards[id]; if (!c || !live()) return;
  if (k === 'chat') openChat({ ctx: [id] });
  if (k === 'comment') openThread({ card: id });
  if (k === 'edit') startEdit(id);
  if (k === 'pause') pauseTask(id);
  if (k === 'resume') resumeTask(id);
  if (k === 'redo') redoTask(id);
  if (k === 'retry') retryTask(id, 1);
  if (k === 'first') doFirst(id);
  if (k === 're') rechooseMenu(id);
  if (k === 'rel') openRel(id);
  if (k === 'img') pickMedia({ id });
  if (k === 'tone') openMenu(under(el), [], 'tone' + id, tonesHTML(c));
  if (k === 'unpark') parkTask(id, false);
  if (k === 'came') cameTask(id);
  if (k === 'conv') openMenu(under(el), [{ i: 'task', t: '任务', f: () => convertNote(id, 'plan') }, { i: 'decision', t: '决策', f: () => convertNote(id, 'decision') }, { i: 'constraint', t: '约束', f: () => convertNote(id, 'constraint') }], 'conv' + id);
  if (k === 'more') cardMenu(id, under(el));
}

const cardAt = (x, y) => { const el = document.elementsFromPoint(x, y).find(q => !q.closest('.mate')), c = el && el.closest('.card'); return c ? c.dataset.id : null; };   // 小家伙可能正坐在卡片角上，透过它看

/* ---------- 换图标：项目、看板都能自己挑 ---------- */
const PICK = 'Folder Kanban Flask TestTube BookOpen DocumentText PenNib PresentationPlay Presentation2 Microphone Database Pie Chart2 Cpu CodeSquare Window Server Bug Rocket Verified ShieldCheck Sparkles Image Palette2 Camera Video MusicNote Gamepad Wallet Coins ShoppingBag Ticket Airplane Map MapPoint Bed Compass Globe Calendar Checklist CommentDots Users GraduationCap LanguageCircle HeartPulse Heart Home2 Coffee MoonSleep Leaf Fire Star Crown Flag'.split(' ');
function pickIcon(anchor, cur, set) {
  openPop({ key: 'icons', cls: 'icons', side: 'below', anchor, pick: set, html: PICK.map(n => `<button data-ic="${n}"${n === cur ? ' class="on"' : ''}>${icon(n)}</button>`).join('') });
}
