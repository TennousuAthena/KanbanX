/* --- 06c-lens.js --- */
/* =========================================================
   换个摆法看同一批卡片。
   进行中 → 每个 agent 的现场；待处理 → 一件一件过；今日结果 → 摆在一起看；卡住、来龙去脉在 06d。
   打开时卡片从白板上的位置飞过来，关掉时飞回去，所以始终知道它们是哪几张
   ========================================================= */
let LENS = null;   // { k: run|todo|res, all 看全部看板, cur 正在处理的那件, late 稍后的, n 处理了几件, day 看哪几天 }
const LENS_DEF = {
  run: ['activity', '进行中', '各 agent 的当前任务。点击标题可在白板中定位'],
  todo: ['inbox', '待处理', '等待决策的事项，逐项处理；影响其他任务的优先'],
  stuck: ['卡住', '阻塞', '每行为一个阻塞源头，右侧为受影响的任务'],
  res: ['result', '今日结果', '提交的结果、完成的任务与作出的决策'],
  tale: ['rel', '上下游', '左侧为来源，右侧为受影响的内容。点击任一卡片可设为中心'],
};
const LENS_KEYS = ['run', 'stuck', 'todo', 'res'];
const scope = () => (LENS.all || MODE === 'wall' ? allBoards() : [B]);
const each = fn => scope().map(b => inBoard(b, () => fn(b)));

/* ---------- 换视图的动效 ----------
   只回答两件事：从哪边来，是不是同一张卡。
   方向跟着菜单的左右：点右边的，新内容从右边进，旧的往左边退；白板只在打开和关掉时露面，视图之间直接换。
   眼前看得见的卡，从它现在的位置移过去；看不见的就近淡入，不从画面外飞进来 */
const LENS_AT = ['board', 'run', 'stuck', 'todo', 'res'], TAB_AT = ['act', 'know', 'check'], lensAt = k => { const i = LENS_AT.indexOf(k); return i < 0 ? LENS_AT.length : i; };
const GLIDE = 'cubic-bezier(.3,0,.1,1)', SETTLE = 'cubic-bezier(.2,.8,.2,1)', UNITS = '[data-src],.ls-x,.sx-none,.td.end,.wires,.tc>h4,.tn-m';
let LSEQ = 0;   // 第几次开关；上一次没收尾的，到点了不许动这一次
const unitsOf = L => $$(UNITS, L).filter(el => !el.inert && !el.parentElement.closest(UNITS)), stillAll = L => L.getAnimations({ subtree: true }).forEach(a => a.cancel()), wasGone = () => $$('#lens-was').forEach(g => g.remove());
const RIDE_MAX = 4;   // 一次最多移几张，再多眼睛跟不过来
/* 这张卡眼下在白板上看得见吗：露出一半以上、大到认得出是哪张，才算 */
function boardRect(key) {
  const [bid, id] = String(key || '').split('/'), p = POS[id], el = EL[id]; if (MODE !== 'board' || !B || bid !== B.id || !p || p.in || !el || !el.isConnected) return null;
  const q = el.getBoundingClientRect(), r = vpRect(), w = Math.min(q.right, r.right) - Math.max(q.left, r.left), h = Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top);
  return q.width >= 64 && w > 0 && h > 0 && w * h > q.width * q.height * 0.5 ? q : null;
}
/* “阻塞”里一行有好几张：左边那张才是它自己，右边跟着停下的等它到位再出来 */
const cardIn = el => $(':scope>.sx-l', el) || el, restIn = el => el.matches('.sx') ? $$(':scope>.sx-c,:scope>.wires', el) : [];
/* 同一张卡：从 f 移到新位置；back 是原路退回。等比缩放，字不会被压扁；多出来的高度先裁着，快到位了再展开，路上不互相盖住 */
function glide(el, f, back) {
  const to = el.getBoundingClientRect(), s = f.width / to.width, cut = Math.max(-2, to.height - f.height / s), box = c => ({ clipPath: `inset(${c < -2 ? c : -2}px ${c < -2 ? c : -2}px ${c.toFixed(1)}px ${c < -2 ? c : -2}px round 18px)` });
  const far = { transform: `translate(${(f.left - to.left).toFixed(1)}px,${(f.top - to.top).toFixed(1)}px) scale(${s.toFixed(4)})` }, near = { transform: 'none' }, D = back ? 300 : 420; el.style.transformOrigin = '0 0';
  el.animate(back ? [{ ...box(-48), easing: GLIDE }, { ...box(cut), offset: 0.5 }, box(cut)] : [box(cut), { ...box(cut), offset: 0.5, easing: SETTLE }, box(-48)], { duration: D, fill: back ? 'forwards' : 'backwards' });
  return el.animate(back ? [{ ...near, opacity: 1, easing: GLIDE }, { ...far, opacity: 1, offset: 0.78 }, { ...far, opacity: 0 }] : [{ ...far, opacity: 0, easing: 'ease-out' }, { ...far, opacity: 1, offset: 0.2, easing: GLIDE }, { ...near, opacity: 1 }], { duration: D, fill: back ? 'forwards' : 'backwards' });
}
/* 其余的跟着整块内容，从 dir 那边进来，或者往另一边退 */
const drift = (el, dir, out, wait = 80) => out ? el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 16}px)` }], { duration: 130, easing: 'ease-in', fill: 'forwards' })
  : el.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, delay: wait, easing: SETTLE, fill: 'backwards' });
function lensEnter(dir, from, o = {}) {
  const L = $('#lens'), my = LSEQ; if (CALM) return; let n = 0;
  if (o.cover) L.animate([{ backgroundColor: 'transparent' }, {}], { duration: 140, easing: 'ease-out' });
  if (!o.head) $('.ls-hd', L).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 60, fill: 'backwards' });
  L.classList.add('mv'); setTimeout(() => { if (my === LSEQ) L.classList.remove('mv'); }, 460);
  const U = unitsOf(L).map(el => { const r = n < RIDE_MAX && el.dataset.src && from(el.dataset.src); if (r) n++; return [el, r]; });
  for (const [el, r] of U) {   // 移过来的先走，其余的等路让开了再补上
    if (el.matches('.wires')) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: n ? 320 : 160, fill: 'backwards' }); continue; }
    if (!r) { drift(el, dir, false, n && !el.matches('.ls-x') ? 190 : 80); continue; }
    glide(cardIn(el), r); for (const x of restIn(el)) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 280, fill: 'backwards' });
  }
}
/* 换之前留一份旧画面用来淡出，顺手记下每张卡刚才在哪 */
function lensShot() {
  const L = $('#lens'), at = {}; $$('[data-src]', L).forEach(el => { const r = cardIn(el).getBoundingClientRect(), k = el.dataset.src; if (!el.inert && r.width && r.bottom > 0 && r.top < innerHeight && !at[k]) at[k] = r; });
  wasGone(); const g = L.cloneNode(true); g.id = 'lens-was'; g.inert = true; g.removeAttribute('tabindex'); L.after(g); g.scrollTop = L.scrollTop; return { at, g };
}
function lensLeave({ g }, dir) { const b = $('.ls-b', g); g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-in', fill: 'forwards' }); if (b) drift(b, dir, true); setTimeout(() => g.remove(), 150); }
/* 同一个视图里换一页：只动内容，标题留在原处 */
function lensSwap(dir, fn) {
  if (CALM || !LENS) { fn(); return; } const shot = lensShot(), hd = $('.ls-hd', shot.g); if (hd) hd.style.visibility = 'hidden'; LSEQ++; fn(); stillAll($('.ls-b', $('#lens'))); lensLeave(shot, dir); lensEnter(dir, k => shot.at[k], { head: 1 });
}
/* 一排选项里，高亮块从原来那格滑到现在这格 */
function thumb(btn, was) {
  if (!btn || !was || CALM) return; const r = btn.getBoundingClientRect(), l = was.left - r.left, w = r.right - was.right; if (!r.width || Math.abs(l) + Math.abs(w) < 2) return;
  btn.animate([{ left: l.toFixed(1) + 'px', right: w.toFixed(1) + 'px' }, { left: '0px', right: '0px' }], { duration: 260, easing: GLIDE, pseudoElement: '::before' });
}
function openLens(k, o = {}) {
  if (k === 'know') { k = 'todo'; o = { ...o, tab: 'know' }; }
  if (k === 'tale' && !V.cards[o.id]) return;
  if (LENS && LENS.k === k && !o.cur && !o.day && !o.id && !o.tab) { closeLens(); return; }
  if (!STARTED || TD || (DRAG && DRAG.moved)) return;
  if (EDIT) commitEdit(); closePop(); closeSwitch(); endTour(); if (HELP) closeHelp(); if (!live() && k !== 'tale') exitHistory(); tipOff(); tipHide();
  const was = LENS, L = $('#lens'), tab = o.tab || 'act';
  if (was && was.k === k && k !== 'tale') {   // 已经在这个视图里：只换里面那一件，不整个重来
    const turn = () => { Object.assign(LENS, { tab, cur: o.cur || null, day: o.day || LENS.day }); renderLens(); };
    if (tab !== was.tab) lensSwap(TAB_AT.indexOf(tab) > TAB_AT.indexOf(was.tab) ? 1 : -1, turn);
    else { if (k === 'todo') { const a = todoList(), at = x => a.findIndex(y => y.key === x); LENS.dir = at(o.cur) >= at(LENS.cur) ? 1 : -1; } turn(); } return;
  }
  const shot = was && !CALM ? lensShot() : null, dir = o.side || (was ? Math.sign(lensAt(k) - lensAt(was.k)) || 1 : 1);
  LENS = { k, all: was ? was.all : false, cur: o.cur || null, late: was ? was.late : [], n: 0, day: o.day || 'd0', tab, id: o.id || null, path: [] }; LSEQ++;
  SEL = null; HOV = null; scheduleRender();
  stillAll(L); L.innerHTML = ''; L._h = null; L.hidden = false; L.style.pointerEvents = ''; L.className = 'ls-' + k; L.scrollTop = 0;
  $('#app').classList.add('lens'); renderAway(); renderLens(); if (shot) { lensLeave(shot, dir); lensEnter(dir, x => shot.at[x]); } else lensEnter(dir, boardRect, { cover: 1 }); pillsOn();
  L.focus({ preventScroll: true });
}
/* quick：接着要去别处（换看板、看某张卡），只淡出，不一张张退回 */
function closeLens(quick) {
  if (!LENS) return;
  const L = $('#lens'), my = ++LSEQ, end = () => { if (my === LSEQ && !LENS) { L.hidden = true; L.innerHTML = ''; L.style.pointerEvents = ''; stillAll(L); } };
  if (document.activeElement && L.contains(document.activeElement)) document.activeElement.blur();
  LENS = null; $('#app').classList.remove('lens'); pillsOn(); renderAway(); scheduleRender(); wasGone(); stillAll(L);
  if (CALM) { end(); return; } L.style.pointerEvents = 'none';   // 正在退场，点到的就是下面的白板
  if (quick) { L.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' }); setTimeout(end, 150); return; }
  let n = 0; L.animate([{}, { backgroundColor: 'transparent' }], { duration: 200, delay: 40, easing: 'ease-in-out', fill: 'both' }); $('.ls-hd', L).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' });
  for (const el of unitsOf(L)) { const f = n < RIDE_MAX && el.dataset.src && boardRect(el.dataset.src); if (!f) { drift(el, -1, true); continue; } glide(cardIn(el), f, true); n++; for (const x of restIn(el)) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: 'forwards' }); }   // 白板在菜单最左边，内容往右边退
  setTimeout(end, 310);
}
function pillsOn() {
  const P = $('#pills'), k = LENS ? LENS.k : 'board', old = $('.on', P); if (old && old.dataset.lens === k) return; const was = old && old.getBoundingClientRect(); let cur = null;
  $$('[data-lens]', P).forEach(p => { const on = p.dataset.lens === k; if (on) cur = p; p.classList.toggle('on', on); p.setAttribute('aria-pressed', on); }); thumb(cur, was);
}
function renderLens() {
  if (!LENS) return; if (LENS.day === 'away' && !AWAY) LENS.day = 'd0';
  const L = $('#lens'), [ic, t, why0] = LENS_DEF[LENS.k], wall = MODE === 'wall', why = LENS.k === 'todo' ? { act: why0, know: '无需处理，供了解', check: '尚未确认的决策，以及需要再次确认的事项' }[LENS.tab] : why0, know = LENS.k === 'todo' && LENS.tab === 'know', chk = LENS.k === 'todo' && LENS.tab === 'check', cnt = k => k === 'run' ? () => AGENT_IDS.filter(a => agentState(S, a).state === 'run').length : k === 'stuck' ? () => graphOf(S).stuck.size : know ? () => tellsOf(S).length : chk ? () => checkItems(wall || LENS.all).length : k === 'todo' ? () => inboxItems(S).length : () => inDay(LENS.day, S).res.length;
  const tale = LENS.k === 'tale', f = cnt(LENS.k), sum = f => scope().reduce((n, b) => n + inBoard(b, () => f(b)), 0), here = tale ? 0 : f(B), all = tale ? 0 : allBoards().reduce((n, b) => n + inBoard(b, () => f(b)), 0);
  if (!$('.ls-hd', L)) L.innerHTML = '<div class="ls-hd"></div><div class="ls-b"></div>';
  const segs = $$('.ls-hd .seg2', L).map(s => { const x = $('.on', s); return x && x.getBoundingClientRect(); });
  setHTML($('.ls-hd', L), `<div class="ls-t"><h2>${LENS.path.length ? `<button class="tbi" data-taleback="1" title="上一张卡片">${icon('left')}</button>` : icon(ic)}${LENS.k === 'res' ? { d0: '今日结果', d1: '昨日结果', d7: '近 7 天的结果', all: '全部结果', away: '上次查看后的结果' }[LENS.day] : t}</h2>${note(why)}</div>`
    + (LENS.k === 'todo' ? `<div class="seg2">${[['act', '待决策', sum(() => inboxItems(S).length)], ['know', '知会', sum(() => knowOf(S).length)], ['check', '复核', sum(() => checkItems(wall || LENS.all).length)]].map(([v, n, m]) => `<button data-tab="${v}" class="${LENS.tab === v ? 'on' : ''}">${n}<em>${m || ''}</em></button>`).join('')}</div>` : '')
    + (LENS.k === 'res' ? `<div class="seg2">${dayTabs().map(([v, n]) => `<button data-day="${v}" class="${LENS.day === v ? 'on' : ''}">${n}</button>`).join('')}</div>` : '')
    + (wall || tale ? '' : `<div class="seg2"><button data-scope="0" class="${LENS.all ? '' : 'on'}">${icon(bIcon(B))}${esc(B.name)}<em>${here}</em></button><button data-scope="1" class="${LENS.all ? 'on' : ''}">${icon('wall')}全部<em>${all}</em></button></div>`)
    + `<button class="btn ls-back" data-lens="board">${icon('x')}返回白板<kbd>Esc</kbd></button>`);
  $$('.ls-hd .seg2', L).forEach((s, i, A) => { if (A.length === segs.length) thumb($('.on', s), segs[i]); });
  L.classList.toggle('know', know);
  let host = $('.ls-b', L); const mode = LENS.k + (know ? '/know' : chk ? '/check' : ''); if (host._m !== mode) { if (host._m) { const n = host.cloneNode(false); host.replaceWith(n); host = n; } host._m = mode; }
  (know ? lensKnow : { run: lensRun, stuck: lensStuck, todo: lensTodo, res: lensRes, tale: lensTale }[LENS.k])(host);
}
/* 按键更新一组元素：内容没变的不动，动画和输入框都不会被打断 */
function keyed(host, list) {
  const old = Object.fromEntries([...host.children].map(e => [e.dataset.key, e])); let at = null;
  for (const { key, cls, html, src } of list) {
    let el = old[key]; delete old[key];
    if (!el) { el = document.createElement('div'); el.dataset.key = key; }
    if (el.className !== cls) el.className = cls; if (src && el.dataset.src !== src) el.dataset.src = src;
    const f = document.activeElement; if (!(el.contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName))) setHTML(el, html);
    const next = at ? at.nextSibling : host.firstChild; if (next !== el) putBefore(host, el, next); at = el;
  }
  for (const k in old) old[k].remove();
}

/* ---------- 进行中：每个 agent 一格，看得到做到哪、刚做了什么、接着做什么 ---------- */
/* 这个 agent 最近几件事，说成短句 */
function trail(a, n = 3) {
  const out = []; let seen = '';
  for (let i = LOG.length - 1; i >= 0 && out.length < n && LOG.length - i < 400; i--) {
    const e = LOG[i]; if (e.by !== a) continue;
    const p = e.patch || {}, nm = x => '「' + shortT(S.names[x] || '', 14) + '」'; let t = '';
    if (e.type === 'place') t = `${{ question: '提问', result: '提交', assumption: '假设' }[e.card.kind] || '新增'}${nm(e.card.id)}`;
    else if (e.type === 'comment') t = '回复：' + oneLine(e.text, 20);
    else if (e.type === 'ack') t = '查看' + nm(e.id);
    else if (e.type === 'suggest') t = '建议修改' + nm(e.id);
    else if (e.type === 'update' && p.status) t = `${{ running: '开始', done: '完成', waiting: '等待决策', blocked: '等待', paused: '暂停', failed: '出错' }[p.status] || ''}${nm(e.id)}`;
    else if (e.type === 'update' && p.stepNote) t = `进行至「${p.stepNote}」`;
    if (!t.trim() || t === seen) continue; seen = t; out.push([e.t, t]);
  }
  return out;
}
const RANK = { wait: 0, fail: 1, stuck: 1.5, run: 2, ext: 2.5, blocked: 3, off: 4, idle: 5 };
function liveHTML(b, a, st) {
  const c = S.cards[st.card], act = c && c.kind === 'activity' && c.status !== 'done' && !c.ext, pct = act ? Math.round((c.progress || 0) * 100) : 0, q = S.lanes[a].map(id => S.cards[id]).filter(x => x && x.kind === 'plan' && x.id !== st.card), [cls, zh, ic] = ST[st.state], at = `data-b="${b.id}"`;
  let mid = '';
  if (st.state === 'idle') mid = `<p class="lv-e">当前无任务</p><label class="lv-in">${icon('plus')}<input data-give="${b.id}/${a}" placeholder="输入任务，按回车分配" autocomplete="off"></label>`;
  else if (c) {
    const s = c.steps || [], k = s.findIndex(x => x.s !== 'done'), i = k < 0 ? s.length : k, near = s.slice(Math.max(0, i - 1), i + 3), left = s.length - Math.min(s.length, i + 3);
    mid = `<h3><button ${at} data-go="${c.id}" title="在白板中查看">${esc(c.title)}${icon('go')}</button></h3>`
      + (act ? `<div class="lv-p"><i style="width:${pct}%"></i></div><div class="lv-m"><b>${pct}%</b><span>已用 ${span(c.started || c.at)}${etaOf(c) > MIN ? ` · 剩余约 ${fmtDur(etaOf(c))}` : ''}</span>${s.length ? `<span>第 ${Math.min(i + 1, s.length)} 步，共 ${s.length} 步</span>` : ''}</div>` : '')
      + (['wait', 'fail', 'stuck'].includes(st.state) ? `<button class="btn on lv-do" ${at} data-todo="${c.id}">${icon({ wait: 'question', fail: 'failed', stuck: 'eta' }[st.state])}前往处理</button>`
        : st.state === 'ext' ? `<p class="lv-w">${icon('ext')}${esc(extText(c.ext))}</p>` : st.state === 'blocked' ? `<p class="lv-w">${icon('wait')}${esc(c.blockedText || '等待其他任务')}</p>`
          : near.length ? `<ol class="sl">${near.map(x => stepRow(c, x, s.indexOf(x)).replace(/<button class="pin.*?<\/button>/g, '')).join('')}${left > 0 ? `<li class="more"><span class="si"></span><span>其余 ${left} 步</span></li>` : ''}</ol>` : '');
  }
  const tr = trail(a);
  return `<header>${av(a, false, '', MOOD_OF[st.state])}<div><b>${esc(nameOf(a))}</b>${ACTORS[a].job ? `<span class="kl">${esc(ACTORS[a].job)}</span>` : ''}</div><span class="lv-s ${cls}">${icon(ic, st.state === 'run' ? 'spin' : '')}${zh}</span></header>${mid}`
    + (tr.length ? `<div class="lv-l"><h4>近期动态</h4>${tr.map(([t, x]) => `<p><time>${fmtNear(t)}</time>${esc(x)}</p>`).join('')}</div>` : '')
    + (q.length ? `<div class="lv-q"><h4>后续任务</h4><p>${q.slice(0, 3).map(x => esc(what(x))).join('、')}${q.length > 3 ? ` 等 ${q.length} 项` : ''}</p></div>` : '')
    + `<footer><button class="btn" ${at} data-lp="${a}">${icon(S.meta[a].paused ? 'play' : 'pause')}${S.meta[a].paused ? '继续' : '暂停'}</button><button class="btn" ${at} data-lt2="${a}">${icon('comment')}留言</button></footer>`;
}
function lensRun(host) {
  const rows = each(b => AGENT_IDS.map(a => { const st = agentState(S, a); return { b, a, st, key: b.id + '/' + a, src: b.id + '/' + (st.card || Object.keys(S.cards)[0] || ''), cls: 'lv is-' + st.state, html: liveHTML(b, a, st) }; }));
  const n = {}; rows.flat().forEach(x => { n[x.st.state] = (n[x.st.state] || 0) + 1; });
  if (!host._run) { host.innerHTML = '<p class="ls-sum ls-x"></p><div class="lv-secs"></div>'; host._run = 1; }
  setHTML(host.firstChild, [['run', '个进行中'], ['wait', '个待决策'], ['fail', '个出错'], ['stuck', '个无进展'], ['ext', '个等待外部'], ['blocked', '个等待其他任务'], ['off', '个已暂停'], ['idle', '个空闲']].filter(([k]) => n[k]).map(([k, t]) => `<span class="c-${k}"><b>${n[k]}</b> ${t}</span>`).join(''));
  // 看全部时一块看板一小片，宽屏上并排放
  const many = rows.length > 1, secs = host.lastChild; secs.className = 'lv-secs' + (many ? '' : ' one'); $('#lens').classList.toggle('wide', many);
  const old = Object.fromEntries([...secs.children].map(e => [e.dataset.bid, e])); let at = null;
  for (const r of rows) {
    if (!r.length) continue; const b = r[0].b; let s = old[b.id]; delete old[b.id];
    if (!s) { s = document.createElement('section'); s.dataset.bid = b.id; s.innerHTML = '<div class="lv-h ls-x"></div><div class="lv-g"></div>'; }
    s.style.setProperty('--n', r.length > 4 ? Math.ceil(r.length / 2) : r.length); const next = at ? at.nextSibling : secs.firstChild; if (next !== s) putBefore(secs, s, next); at = s;
    setHTML(s.firstChild, many ? `<button class="lv-bd" data-b="${b.id}" data-goto="1">${icon(bIcon(b))}${esc(b.name)}<span>${esc(projOf(b).name)}</span></button>` : '');
    keyed(s.lastChild, r.sort((x, y) => RANK[x.st.state] - RANK[y.st.state]));
  }
  for (const k in old) old[k].remove();
}
/* 高矮不一的卡片往上填满，不留空洞 */
function packGrid(g) { for (const el of g.children) { const n = Math.ceil((el.offsetHeight + 16) / 4); if (el._n !== n) { el._n = n; el.style.gridRowEnd = 'span ' + n; } } }

/* ---------- 待处理：一次只看一件，处理完自动到下一件 ---------- */
const todoKey = (b, it) => `${b.id}/${it.cid || it.tid || it.id}/${it.k}`;
function todoList() {
  const late = LENS.late, rows = each(b => (LENS.tab === 'check' ? checkItems(LENS.all || MODE === 'wall') : inboxItems(S)).map(it => ({ ...it, b, key: todoKey(b, it) }))).flat().sort((x, y) => x.pr - y.pr || x.at - y.at);
  // 到点的先说；其余同一块看板的挨着，急的那块在前。一块过完再换下一块，不用来回想
  if (scope().length > 1) { const best = {}; rows.forEach((x, i) => { if (x.k !== 'call' && !(x.b.id in best)) best[x.b.id] = i; }); rows.sort((x, y) => (y.k === 'call') - (x.k === 'call') || (best[x.b.id] ?? 0) - (best[y.b.id] ?? 0) || x.pr - y.pr || x.at - y.at); }
  return [...rows.filter(x => !late.includes(x.key)), ...rows.filter(x => late.includes(x.key)).sort((x, y) => late.indexOf(x.key) - late.indexOf(y.key))];
}
const TODO_ZH = { ...CK_ZH, call: '已到期', question: '待决策', need: '待提供', failed: '出错', stuck: '无进展', impact: '是否重做', suggest: '建议', assumption: '假设', reply: '回复', result: '新结果' };
const big = (n, act, v, i, t, d = '', cls = '') => `<button class="bo ${cls}" data-do="${act}" data-v="${v}"><kbd>${n}</kbd>${i ? icon(i) : ''}<span><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span></button>`;
const sayBox = (act, ph, chips = []) => `<div class="td-say">${chips.length ? `<div class="chips">${chips.map(x => `<button data-do="${act}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}<label>${icon('edit')}<input data-say="${act}" placeholder="${ph}" autocomplete="off"></label></div>`;
function focusHTML(it) {
  const c = S.cards[it.id], t = it.tid && S.threads[it.tid], who = (it.who || [])[0] || (c && agentOf(c)), T = c ? c.title || oneLine(c.text, 40) : '';
  const hd = `<div class="td-hd"><span class="kd">${icon(it.ic)}</span><b>${TODO_ZH[it.k] || it.label}</b>${who ? `${av(who, true)}<span>${esc(nameOf(who))}</span>` : ''}<span class="sp"></span><span>${icon(bIcon(it.b))}${esc(it.b.name)}</span>${it.k === 'gone' ? '' : `<span>${icon('clock')}<span>${LENS.tab === 'check' ? agoZh(it.at) : it.k === 'call' ? '已到期' : `${span(it.at)}前提出`}</span></span>`}</div>`;
  let b = '';
  const G0 = (LENS.all || MODE === 'wall') && it.k !== 'gone' && Object.values(S.cards).find(x => x.kind === 'goal'), sw = G0 && G0.id !== it.id ? `<p class="td-bd">${icon(bIcon(it.b))}<span>${esc(projOf(it.b) ? projOf(it.b).name : '')} / ${esc(it.b.name)}</span><b>${esc(G0.title)}</b></p>` : '';
  if (LENS.tab === 'check') b = checkHTML(it);
  if (it.k === 'call') { const x = S.calls[it.cid]; b = `<h1>${esc(callName(S, x))}</h1><p class="td-why">${icon(x.mine ? 'owe' : 'later')}${x.mine ? '个人提醒' : '定时提醒'}，${agoZh(x.made)}创建${x.on === 'done' ? '。该任务已完成' : x.on === 'change' ? '。该卡片有更新' : ''}</p>${c ? `<button class="td-card" data-b="${it.b.id}" data-go="${c.id}" title="在白板中查看"><span style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(c.title || oneLine(c.text, 40))}</b><small>${looked(c)}</small></span>${icon('go')}</button>` : ''}<div class="bos">${big(1, 'called', 'done', 'check', x.whole ? '恢复查看' : '已完成', x.whole ? '先展示更新概览' : '')}${big(2, 'called', 'later', 'later', '明天提醒', fmtThen(whenPicks().find(p => p[0] === '明天早上')[1]))}${big(3, 'called', 'drop', 'x', '不再提醒', '取消此提醒')}</div>`; }
  if (it.k === 'need') b = `<h1>${esc(T)}</h1>${c.context ? `<div class="md">${md(c.context)}</div>` : ''}<p class="td-why">${icon('info')}${esc(whyAsk(c))}</p>${needHTML(c, true).replace(/data-act="got"/g, `data-b="${it.b.id}" data-act="got"`)}<div class="bos">${big(1, 'gave', 1, 'check', '已全部提供', '将据此继续执行')}</div>${sayBox('cant', '无法提供？请说明原因')}`;
  if (it.k === 'question') b = `<h1>${esc(T)}</h1>${c.context ? `<div class="md">${md(c.context)}</div>` : ''}<p class="td-why">${icon('info')}${esc(whyAsk(c))}</p><div class="bos">${c.options.map((o, i) => big(i + 1, 'answer', i, '', `${esc(o.label)}${o.rec ? `<em>${solid('star')}推荐</em>` : ''}`, `${esc(o.detail || '')}${o.conflict ? `<i>${icon('warn')}${esc(o.conflict)}</i>` : ''}`, o.rec ? 'rec' : '')).join('')}</div>${sayBox('answer', '以上均不合适？可自行填写')}`;
  if (it.k === 'failed') b = `<h1>${esc(T)}</h1><p class="td-why">${icon('failed')}${esc((c.steps || []).find(s => s.s === 'fail' || s.s === 'run') ? `失败步骤「${(c.steps || []).find(s => s.s === 'fail' || s.s === 'run').t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</p>${c.error ? `<pre class="mc"><code>${esc(c.error)}</code></pre>` : ''}<div class="bos">${big(1, 'retry', 1, 'again', '重试', '适用于临时性问题')}${big(2, 'retry', 'skip', 'next', '跳过此步骤', '适用于后续不依赖此步骤')}</div>${sayBox('tell', '说明调整方式')}`;
  if (it.k === 'stuck') { const cur = (c.steps || []).find(s => s.s === 'run'); b = `<h1>${esc(T)}</h1><p class="td-why">${icon('eta')}当前步骤「${esc(cur ? cur.t : '开始')}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展，可能已阻塞</p>${c.tool ? `<pre class="mc"><code>${esc(c.tool)}</code></pre>` : ''}<div class="bos">${big(1, 'nudge', 1, 'play', '催办', '要求说明情况并继续')}${big(2, 'nudge', 'again', 'again', '从此步骤重新执行', '保留已完成的步骤')}${big(3, 'stop', 1, 'pause', '暂停任务', '稍后再处理')}</div>${sayBox('tell', '说明调整方式')}`; }
  if (it.k === 'impact') b = `<h1>「${esc(T)}」已修改，后续内容是否重做？</h1><p class="td-why">${icon('info')}以下 ${c.impact.ids.length} 项基于修改前的内容</p><ul class="td-rel">${c.impact.ids.map(id => S.cards[id]).filter(Boolean).map(x => `<li>${icon(kindInfo(x)[0])}<b>${esc(x.title)}</b><span>${esc(oneLine(x.look || x.doneLine || '', 24))}</span></li>`).join('')}</ul><div class="bos">${big(1, 'impact', 'redo', 'again', '全部重做', '按新的前提重新执行')}${big(2, 'impact', 'skip', 'x', '无需重做', '保留现有结果')}</div>`;
  if (it.k === 'suggest') { const g = c.suggest; b = `<h1>建议修改「${esc(what(c))}」的${FIELD_ZH[g.field]}</h1><p class="td-diff">${diffHTML(c[g.field], g.value)}</p><p class="td-why">${icon('info')}${esc(g.why || '')}</p><div class="bos">${big(1, 'sg', 1, 'check', '采纳', '按建议内容修改')}${big(2, 'sg', 0, 'x', '不采纳', '保留原有内容')}</div>`; }
  if (it.k === 'assumption') { const no = c.status === 'rejected', dn = downstream(S, c.id).map(x => S.cards[x]); b = `<h1>${esc(T)}</h1>${c.why ? `<div class="md">${md(c.why)}</div>` : ''}<p class="td-why">${icon('info')}${no ? '已否决，请说明调整方式' : `尚未确认，暂按此执行${dn.length ? `。影响「${esc(what(dn[0]))}」${dn.length > 1 ? `等 ${dn.length} 项` : ''}` : ''}`}</p>${no ? sayBox('fix', '请说明调整方式', ['按晚划分', '再按年龄分层']) : `<div class="bos">${big(1, 'assume', 1, 'check', '确认', '后续均按此执行')}</div>${sayBox('deny', '不成立？请说明调整方式')}`}`; }
  if (it.k === 'result') b = `<h1>${esc(T)}</h1>${c.look ? `<p class="td-look">${mdi(c.look)}</p>` : ''}${c.out ? outHTML(c, it.b.id) : ''}${c.checked ? `<p class="td-why ckd">${icon('check2')}${mdi(c.checked)}</p>` : ''}${c.doubt ? `<p class="td-why ckd dbt">${icon('doubt')}${mdi(c.doubt)}</p>` : ''}${c.metrics ? metricsHTML(c, true).replace(/<button class="pin.*?<\/button>/g, '') : ''}${c.chart ? `<div class="chart">${barChart(c)}</div>` : ''}${c.files ? `<div class="files">${filesHTML(c, it.b.id)}</div>` : ''}<div class="bos">${big(1, 'review', 'ok', 'check', '认可', '结果确认无误')}</div>${sayBox('ask', '如有疑问，可直接提问', (QA[c.id] || []).map(x => x[0]).slice(0, 2))}`;
  if (it.k === 'reply') b = `<h1>${esc(c ? T : S.meta[t.lane].title)}</h1><div class="td-th">${t.msgs.slice(-4).map(msgHTML).join('')}</div><div class="bos">${big(1, 'solve', 1, 'done', '已知悉', '关闭此评论')}</div>${sayBox('reply', '继续回复')}`;
  const G = c ? relGroups(S, c.id) : null, rel = G ? ['hold', 'wait', 'up', 'down'].flatMap(k => G[k].map(r => ({ k, r, o: S.cards[r.id] }))).slice(0, 6) : [];
  if (c && it.k !== 'gap') b += `<div class="td-ask"><span>${icon('chat')}需要更多信息？</span>${askIdeas(c).slice(0, 3).map(([t]) => `<button data-ask="${esc(t)}" data-b="${it.b.id}" data-id="${c.id}">${esc(t)}</button>`).join('')}<button data-ask="" data-b="${it.b.id}" data-id="${c.id}">其他问题</button></div>`;
  return `${hd}${sw}<div class="td-b">${b}</div>` + (rel.length ? `<div class="td-ctx"><h4>相关</h4>${rel.map(({ k, r, o }) => `<button data-b="${it.b.id}" data-go="${o.id}" title="在白板中查看"><span style="color:var(${kindVar(o)})">${icon(kindInfo(o)[0])}</span><span><b>${esc(o.title || oneLine(o.text, 30))}</b><small>${esc((k === 'wait' || k === 'hold' ? REL_H[k] + '，' : '') + relDesc(S, k, r))}</small></span></button>`).join('')}</div>` : '');
}
function lensTodo(host) {
  const a = todoList(); let i = a.findIndex(x => x.key === LENS.cur); const was = LENS.i ?? 0;
  if (i < 0) { i = Math.min(was, a.length - 1); if (i >= 0 && LENS.late.includes(a[i].key) && a.some(x => !LENS.late.includes(x.key))) i = 0; }
  LENS.i = Math.max(0, i); LENS.cur = i >= 0 ? a[i].key : null;
  if (!host._td) { host.innerHTML = '<div class="td-dots ls-x"></div><div class="td-w"></div><div class="td-ft ls-x"></div>'; host._td = 1; }
  const [dots, w, ft] = host.children, cur = a[i], old = $$('.td', w).find(x => !x.inert);   // 正在退场的不算
  setHTML(dots, a.length ? `<span>第 ${i + 1} 项，共 ${a.length} 项</span>${a.map((x, n) => `<button data-to="${esc(x.key)}" class="k-${x.k}${n === i ? ' on' : ''}" title="${TODO_ZH[x.k] || x.label} · ${esc(shortT(x.t, 18))}">${icon(x.ic)}</button>`).join('')}` : '');
  setHTML(ft, a.length ? `<button class="btn" data-mv="-1" ${i ? '' : 'disabled'} title="上一项 ←">${icon('left')}上一项</button><button class="btn" data-late="1" title="移至最后 S" ${a.length > 1 ? '' : 'disabled'}>${icon('later')}稍后处理</button><button class="btn" data-b="${cur.b.id}" data-go="${cur.id || ''}" data-lane="${cur.lane || ''}">${icon('open')}在白板中查看</button><button class="btn" data-mv="1" ${i < a.length - 1 ? '' : 'disabled'} title="下一项 →">下一项${icon('right')}</button>${note(LENS.tab === 'check' ? '数字键选择，S 移至最后，⌘Z 撤回上一项' : '数字键选择，回车采用推荐方案，S 移至最后')}` : '');
  if (!cur) {
    const more = LENS.all || MODE === 'wall' || LENS.tab === 'check' ? 0 : elsewhere();
    if (!old || old.dataset.key !== 'end') { if (old) old.remove(); const el = document.createElement('div'); el.className = 'td end'; el.dataset.key = 'end'; el.innerHTML = LENS.tab === 'check' ? checkEnd() : `<div class="td-mates">${scope().flatMap(b => inBoard(b, () => AGENT_IDS.map(x => `<span>${av(x, false, '', 'excited')}</span>`))).slice(0, 7).join('')}</div><h1>已全部处理</h1><p>${LENS.n ? `本次共处理 ${LENS.n} 项。` : ''}新的事项将显示在此处及左侧栏。</p>${more ? `<button class="btn on" data-scope="1">${icon('wall')}其他看板有 ${more} 项待处理</button> ` : ''}<button class="btn${more ? '' : ' on'}" data-lens="board">返回白板</button>`; w.append(el); if (!CALM && LENS.n) el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.1)' }); }
    return;
  }
  const html = inBoard(cur.b, () => focusHTML(cur));
  if (old && old.dataset.key === cur.key) { const f = document.activeElement; if (!(old.contains(f) && f.tagName === 'INPUT')) setHTML(old, html); return; }
  const el = document.createElement('div'); el.className = 'td tk-' + cur.k; el.dataset.key = cur.key; el.dataset.src = cur.b.id + '/' + cur.id; setHTML(el, html);
  const dir = LENS.dir || 1; LENS.dir = 0;
  if (old && !CALM) {   // 处理完的往上收走，翻看的左右滑开
    const r = old.getBoundingClientRect(), q = w.getBoundingClientRect(); Object.assign(old.style, { position: 'absolute', left: r.left - q.left + 'px', top: r.top - q.top + 'px', width: r.width + 'px', pointerEvents: 'none' }); old.removeAttribute('data-src'); old.inert = true;
    old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: LENS.did ? 'translateY(-60px) scale(.94)' : `translateX(${-dir * 90}px)` }], { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).onfinish = () => old.remove();
    el.animate([{ opacity: 0, transform: LENS.did ? 'translateY(26px)' : `translateX(${dir * 90}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 60, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
  } else if (old) old.remove();
  LENS.did = false; w.append(el); w.scrollTop = 0; WDIRTY = true; WAT = 0;   // 左栏也跟着标出现在是哪件
}
/* 在这里做的每件事都能撤，撤了它会回到眼前 */
function todoDo(k, v) {
  const cur = LENS && LENS.k === 'todo' && todoList().find(x => x.key === LENS.cur); if (!cur) return;
  const { b, id, tid } = cur, key = cur.key; let msg = '';
  if (LENS.tab === 'check') { if (['edit', 'swap', 'go'].includes(v) && k === 'ck') return checkGo(cur, v); msg = inBoard(b, () => checkDo(cur, k, v)); if (!msg) return; const q = n => inBoard(b, () => { if (['old', 'spot'].includes(cur.k)) ckUse(cur.k, n); }); q(1); LENS.n++; LENS.did = true; LENS.cur = null; LENS.back = key; WDIRTY = true; renderLens(); say(msg, v === 'down' ? false : () => { undoOn(b); q(-1); LENS && (LENS.cur = key, LENS.n = Math.max(0, LENS.n - 1), renderLens()); }); return; }
  const post = (text, o) => emit({ type: 'comment', by: 'user', tid: o && o.tid || uid('t'), text, ...(o && o.tid ? {} : { card: id, part: null, label: null, to: agentOf(S.cards[id]) || AGENT_IDS[0] }) });
  inBoard(b, () => {
    const c = S.cards[id]; if (id && !c && k !== 'called') return;
    if (k === 'answer') { const i = /^\d+$/.test(v) && c.options[+v] ? +v : -1; userAnswer(id, i, String(v)); msg = '已决定：' + shortT(i < 0 ? v : c.options ? c.options[i].label : v, 16); }
    if (k === 'called') { const x = S.calls[cur.cid], at = v === 'later' ? whenPicks().find(p => p[0] === '明天早上')[1] : 0; endCall(cur.cid, v === 'later' ? 'wait' : v, at); msg = v === 'later' ? '将于明天提醒' : v === 'drop' ? '已取消提醒' : x.whole ? '已恢复' : '已完成'; }
    if (k === 'gave') { gaveNeed(id); msg = '已提供'; } if (k === 'cant') { post(v); msg = '已告知'; }
    if (k === 'assume') { userAssume(id, true); msg = '已确认'; }
    if (k === 'deny') { const s0 = snapshot(id); act('reject', id, { status: 'rejected' }); post(v); did('否决', () => emit({ type: 'restore', by: 'user', ...s0 }), () => act('reject', id, { status: 'rejected' })); msg = '已告知'; }
    if (k === 'fix' || k === 'ask' || k === 'tell') { if (k === 'tell') { if (c.quietAt) nudgeTask(id, 1); else retryTask(id, 1); } post(v); msg = k === 'ask' ? '已提问，收到回复后将再次显示' : '已告知'; }
    if (k === 'review') { userReview(id, 'ok'); msg = '已认可'; }
    if (k === 'sg') { userSuggest(id, v === '1'); msg = v === '1' ? '已采纳' : '未采纳'; }
    if (k === 'impact') { resolveImpact(id, v); msg = v === 'redo' ? '已安排重做' : '已标记为无需重做'; }
    if (k === 'nudge') { nudgeTask(id, v); msg = v === 'again' ? '已从此步骤重新执行' : '已催办'; }
    if (k === 'stop') { pauseTask(id); msg = '已暂停'; }
    if (k === 'retry') { retryTask(id, v); msg = v === 'skip' ? '已跳过' : '已安排重试'; }
    if (k === 'reply') { post(v, { tid }); setRead(tid, S.threads[tid].msgs.length); msg = '已回复'; }
    if (k === 'solve') { setRead(tid, S.threads[tid].msgs.length); const go = x => emit({ type: 'thread', by: 'user', tid, patch: { status: x } }); go('resolved'); did('解决', () => go('open'), () => go('resolved')); msg = '已关闭'; }
  });
  LENS.n++; LENS.did = true; LENS.cur = null; LENS.late = LENS.late.filter(x => x !== key); LENS.back = key; WDIRTY = true;
  renderLens(); say(msg, ['reply', 'ask', 'fix', 'tell', 'cant'].includes(k) ? false : () => { undoOn(b); LENS && (LENS.cur = key, LENS.n = Math.max(0, LENS.n - 1), renderLens()); });
}
function todoMove(d) { const a = todoList(), i = a.findIndex(x => x.key === LENS.cur) + d; if (!a[i]) return; LENS.dir = d; LENS.cur = a[i].key; renderLens(); }
function todoLater() { const a = todoList(), i = a.findIndex(x => x.key === LENS.cur); if (a.length < 2) return; const key = LENS.cur; LENS.cur = (a[i + 1] || a[0]).key; LENS.late = [...LENS.late.filter(x => x !== key), key]; LENS.dir = 1; renderLens(); say('已移至最后'); }

/* ---------- 今日结果：交回来的摆在一起看，旁边是做完的和定下的 ---------- */
const DAYS = [['d0', '今天'], ['d1', '昨天'], ['d7', '近 7 天'], ['all', '全部']], dayTabs = () => AWAY ? [['away', '上次查看后'], ...DAYS] : DAYS;
function inDay(k, s) {
  const d = new Date(); d.setHours(0, 0, 0, 0); const t0 = d.getTime(), [a, b] = { d0: [t0, Infinity], d1: [t0 - DAY, t0], d7: [t0 - 6 * DAY, Infinity], all: [0, Infinity], away: [AWAY ? AWAY.t : t0, Infinity] }[k], ok = t => t >= a && t < b, C = Object.values(s.cards), by = f => (x, y) => f(y) - f(x);
  const got = c => c.rev > 1 ? c.upd : c.at;
  return { res: C.filter(c => c.kind === 'result' && ok(got(c))).sort(by(got)), done: C.filter(c => c.kind === 'activity' && c.status === 'done' && ok(c.finished || c.upd)).sort(by(c => c.finished || c.upd)), dec: C.filter(c => c.kind === 'decision' && ok(c.decidedAt || c.at)).sort(by(c => c.decidedAt || c.at)) };
}
function resHTML(b, c) {
  const st = c.stale ? ['again', '待重做', 'con'] : c.review === 'pending' ? ['seen', '待查看', 'q'] : ['done', '已认可', 'act'];
  return `<div class="rs-hd">${av(c.by, true)}<b>${esc(nameOf(c.by))}</b><span>${esc(b.name)}</span><time>${fmtNear(c.rev > 1 ? c.upd : c.at)}</time><span class="rs-st" style="color:var(--${st[2]})">${icon(st[0])}${st[1]}</span></div><h3><button data-b="${b.id}" data-go="${c.id}" title="在白板中查看">${esc(c.title)}${c.rev > 1 ? `<em>第 ${c.rev} 版</em>` : ''}${icon('go')}</button></h3>`
    + (c.look ? `<p class="td-look">${mdi(c.look)}</p>` : '') + (c.metrics ? metricsHTML(c, true).replace(/<button class="pin.*?<\/button>/g, '') : '') + (c.chart ? `<div class="chart">${barChart(c)}</div>` : '')
    + (c.files || (c.review === 'pending' && !c.stale) ? `<footer>${filesHTML(c, b.id)}${c.review === 'pending' && !c.stale ? `<button class="btn ok" data-b="${b.id}" data-act="review" data-v="ok" data-id="${c.id}">${icon('check')}认可</button><button class="btn" data-b="${b.id}" data-ask="" data-id="${c.id}">${icon('chat')}追问</button>` : ''}</footer>` : '');
}
/* 同一个指标交过三次以上：画一条走势，一眼看出在变好还是变差 */
function trends(s) {
  const m = new Map();
  Object.values(s.cards).filter(c => c.kind === 'result' && c.metrics && !c.stale).sort((a, b) => a.at - b.at).forEach(c => c.metrics.forEach(x => { const v = parseFloat(String(x.v).replace(/,/g, '')); if (!isFinite(v)) return; const id = c.lane + '/' + x.k; if (!m.has(id)) m.set(id, []); m.get(id).push({ v, t: x.v, c, k: x.k, note: x.note }); }));   // 只连同一条线上交的，不同 agent 的数不混着比
  return [...m.values()].filter(a => a.length >= 3).slice(0, 4);
}
/* 目标里写了“某某 ≥ 60%”这样的数，就画条虚线 */
function targetOf(k) { const g = Object.values(S.cards).find(c => c.kind === 'goal'), m = g && String(g.crit || '').match(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(≥|≤|>=|<=|>|<)\\s*([\\d.]+)\\s*(%?)')); return m ? { up: /[≥>]/.test(m[1]), v: +m[2], t: m[1] + ' ' + m[2] + m[3] } : null; }
function trendHTML(b, a) {
  const k = a[0].k, z = last(a), g = targetOf(k), all = [...a.map(p => p.v), ...(g ? [g.v] : [])], W = 168, H = 46, lo = Math.min(...all), hi = Math.max(...all), x = i => 5 + (W - 10) * i / (a.length - 1), y = v => hi === lo ? H / 2 : 7 + (H - 14) * (1 - (v - lo) / (hi - lo)), ok = g && (g.up ? z.v >= g.v : z.v <= g.v);
  return `<div class="tr"><span title="${esc(k)}" data-why="${esc(z.note || TERM[k] || '')}">${esc(k)}</span><p><b>${esc(z.t)}</b><em>起始 ${esc(a[0].t)}，共 ${a.length} 次</em>${g ? `<em class="${ok ? 'ok' : 'ng'}">${ok ? '已达标' : '未达标'} ${esc(g.t)}</em>` : ''}</p><svg viewBox="0 0 ${W} ${H}">${g ? `<line x1="0" x2="${W}" y1="${y(g.v).toFixed(1)}" y2="${y(g.v).toFixed(1)}"/>` : ''}<polyline points="${a.map((p, i) => x(i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ')}"/>${a.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === a.length - 1 ? 3.8 : 2.5}" data-b="${b.id}" data-go="${p.c.id}" data-tip="${esc(p.t)}" data-why="${esc(p.c.title)} · ${mmdd(p.c.at)}"/>`).join('')}</svg></div>`;
}
function lensRes(host) {
  const rows = each(b => ({ b, ...inDay(LENS.day, S), run: AGENT_IDS.map(a => ({ a, st: agentState(S, a) })).filter(x => x.st.state === 'run').map(x => { const c = S.cards[x.st.card]; return { c, t: etaOf(c) || Infinity }; }), goal: Object.values(S.cards).find(c => c.kind === 'goal') }));
  const n = k => rows.reduce((m, r) => m + r[k].length, 0), dz = dayTabs().find(d => d[0] === LENS.day)[1], wait = rows.reduce((m, r) => m + inBoard(r.b, () => inboxItems(S).length), 0), bad = rows.reduce((m, r) => m + inBoard(r.b, () => Object.values(S.cards).filter(c => c.status === 'failed').length), 0), line = (b, c, t, i, d) => `<button data-b="${b.id}" data-go="${c.id}" title="在白板中查看"><span>${icon(i)}</span><span><b>${esc(c.title)}</b>${d ? `<small>${esc(oneLine(d, 34))}</small>` : ''}</span><time>${fmtNear(t)}</time></button>`;
  if (!host._res) { host.innerHTML = '<p class="ls-sum ls-x"></p><div class="rs-tr ls-x"></div><div class="rs-w"><div class="rs-g"></div><aside class="rs-s ls-x"></aside></div>'; host._res = 1; }
  const [sum, tr, w] = host.children, [grid, side] = w.children, g = rows.length === 1 && rows[0].goal;
  setHTML(sum, `<span>${dz}提交 <b>${n('res')}</b> 个结果</span><span>完成 <b>${n('done')}</b> 项任务</span><span>作出 <b>${n('dec')}</b> 项决策</span><span><b>${n('run')}</b> 项进行中</span>${bad ? `<span class="c-fail"><b>${bad}</b> 项出错</span>` : ''}${wait ? `<button class="rs-go" data-lens="todo">${icon('inbox')}${wait} 项待处理${icon('go')}</button>` : ''}${g && g.crit ? `<span class="rs-crit" title="标准" data-why="${esc(WHY.标准)}">${icon('aim')}${esc(oneLine(g.crit, 60))}</span>` : ''}`);
  setHTML(tr, rows.length === 1 ? rows.flatMap(r => inBoard(r.b, () => trends(S).map(x => trendHTML(r.b, x)))).join('') : '');
  const list = rows.flatMap(r => inBoard(r.b, () => r.res.map(c => ({ at: c.rev > 1 ? c.upd : c.at, key: r.b.id + '/' + c.id, src: r.b.id + '/' + c.id, stale: !!c.stale, cls: 'rs' + (c.stale ? ' stale' : ''), html: resHTML(r.b, c) })))).sort((a, b) => a.stale - b.stale || b.at - a.at);
  if (!list.length) { const nx = rows.flatMap(r => r.run).sort((a, b) => a.t - b.t)[0]; list.push({ key: 'none', cls: 'rs-no ls-x', html: `${icon('result')}<h3>${dz}暂无结果</h3><p>${nx ? `预计最先完成的是「${esc(what(nx.c))}」${nx.t < Infinity ? `，预计还需 ${fmtDur(nx.t)}` : ''}` : '当前没有进行中的任务'}</p>${LENS.day === 'd0' ? `<button class="btn" data-day="d7">查看近 7 天</button>` : ''}` }); }
  keyed(grid, list); packGrid(grid);
  const sec = (t, k, i, f, d) => { const a = rows.flatMap(r => r[k].map(c => [r.b, c])).sort((x, y) => f(y[1]) - f(x[1])); return a.length ? `<section><h4>${t}<em>${a.length}</em></h4>${a.slice(0, 12).map(([b, c]) => line(b, c, f(c), i, d(c))).join('')}${a.length > 12 ? `<p class="more">另有 ${a.length - 12} 项较早记录</p>` : ''}</section>` : ''; };
  setHTML(side, sec('已完成任务', 'done', 'done', c => c.finished || c.upd, c => c.doneLine) + sec('已作决策', 'dec', 'decision', c => c.decidedAt || c.at, c => c.why));
}

/* ---------- 视角里的点击和按键 ---------- */
function lensClick(e) {
  const q = s => e.target.closest(s); let b;
  const on = x => BOARDS[x.dataset.b] || B;
  if (q('[data-ask]')) return false;
  if ((b = q('[data-tab]'))) { const v = b.dataset.tab; if (v !== LENS.tab) lensSwap(TAB_AT.indexOf(v) > TAB_AT.indexOf(LENS.tab) ? 1 : -1, () => { LENS.tab = v; LENS.cur = null; $('#lens').scrollTop = 0; renderLens(); }); return true; }
  if ((b = q('[data-told]'))) { const t = on(b), m = inBoard(t, () => tellDo(b.dataset.told, b.dataset.v)); WDIRTY = true; renderLens(); if (m) say(m, () => { undoOn(t); if (LENS) renderLens(); }); return true; }
  if (q('[data-knowall]')) { const done = scope().map(t => inBoard(t, () => { const ids = knowOf(S).map(n => n.id); if (!ids.length) return null; const go = v => ids.forEach(nid => toldSet(nid, v)); go('ok'); did('全部已知悉', () => go('new'), () => go('ok')); return t; })).filter(Boolean); WDIRTY = true; renderLens(); say('已全部标记为知悉', () => { done.forEach(undoOn); if (LENS) renderLens(); }); return true; }
  if ((b = q('[data-sdo]'))) { stuckDo(on(b), b.dataset.sid, b.dataset.sdo); return true; }
  if (q('[data-more]')) { LENS.more = !LENS.more; renderLens(); return true; }
  if ((b = q('[data-wide]'))) { LENS.wide = { ...LENS.wide, [b.dataset.wide]: 1 }; renderLens(); return true; }
  if (q('[data-taleback]')) { LENS.id = LENS.path.pop(); LENS.wide = null; renderLens(); return true; }
  if ((b = q('[data-tale]'))) { if (b.dataset.tale !== LENS.id) { LENS.path.push(LENS.id); LENS.id = b.dataset.tale; LENS.wide = null; $('#lens').scrollTop = 0; renderLens(); } return true; }
  if ((b = q('[data-addrel]'))) { const id = b.dataset.addrel; closeLens(true); switchTo(B, { card: id, done: () => openRel(id, true) }); return true; }
  if ((b = q('[data-todo2]'))) { const t = on(b), id = b.dataset.todo2; closeLens(true); switchTo(t, { card: id, done: () => openThread({ card: id, ph: '希望采用什么方案？' }) }); return true; }
  if (q('[data-policy]')) { openPolicy(); return true; }
  if ((b = q('[data-stance]'))) { setStance(b.dataset.stance); const E = $('.td.end'); if (E) E.innerHTML = checkEnd(); say('已调整为' + STANCE[b.dataset.stance][0], true); return true; }
  if ((b = q('[data-then]'))) { const k = LENS.cur, t = BOARDS[k.split('/')[0]]; seeThen(t, b.dataset.then); return true; }
  if ((b = q('[data-day]'))) { const v = b.dataset.day, at = x => dayTabs().findIndex(d => d[0] === x); if (v !== LENS.day) lensSwap(at(v) > at(LENS.day) ? 1 : -1, () => { LENS.day = v; $('#lens').scrollTop = 0; renderLens(); }); return true; }
  if ((b = q('[data-scope]'))) { const v = b.dataset.scope === '1', go = () => { LENS.all = v; LENS.cur = null; renderLens(); }; if (v === LENS.all) return true; if (LENS.k === 'todo') { LENS.dir = v ? 1 : -1; go(); } else lensSwap(v ? 1 : -1, go); return true; }
  if ((b = q('[data-to]'))) { const a = todoList(); LENS.dir = a.findIndex(x => x.key === b.dataset.to) > a.findIndex(x => x.key === LENS.cur) ? 1 : -1; LENS.cur = b.dataset.to; renderLens(); return true; }
  if ((b = q('[data-mv]'))) { todoMove(+b.dataset.mv); return true; }
  if (q('[data-late]')) { todoLater(); return true; }
  if ((b = q('[data-do]'))) { todoDo(b.dataset.do, b.dataset.v); return true; }
  if ((b = q('[data-todo]'))) { const t = on(b), id = b.dataset.todo, it = inBoard(t, () => inboxItems(S).find(x => x.id === id)); if (t !== B && !LENS.all) LENS.all = true; openLens('todo', { cur: it ? todoKey(t, it) : ' ' }); return true; }
  if ((b = q('[data-lp]'))) { const t = on(b); inBoard(t, () => pauseAgent(b.dataset.lp)); if (t !== B) say(inBoard(t, () => nameOf(b.dataset.lp) + (S.meta[b.dataset.lp].paused ? '已暂停' : '已继续')), () => undoOn(t)); WDIRTY = true; renderLens(); return true; }
  if ((b = q('[data-lt2]'))) { const t = on(b), a = b.dataset.lt2; closeLens(true); switchTo(t, { fit: true, done: () => openThread({ lane: a }) }); return true; }
  if ((b = q('[data-goto]'))) { const t = on(b); closeLens(true); switchTo(t, { fit: true }); return true; }
  if ((b = q('[data-file]'))) { openFile(b.dataset.id, +b.dataset.file, on(b)); return true; }
  if ((b = q('[data-go]'))) { const t = on(b), id = b.dataset.go; closeLens(true); if (id) switchTo(t, { card: id }); else switchTo(t, { fit: true, done: () => b.dataset.lane && openThread({ lane: b.dataset.lane }) }); return true; }
  if ((b = q('[data-act]')) && b.dataset.b) { inBoard(on(b), () => cardAct(b)); if (on(b) !== B && b.dataset.act === 'review') say('已认可', () => undoOn(on(b))); WDIRTY = true; renderLens(); return true; }
  return false;
}
function lensKey(e) {
  const k = e.key.toLowerCase(), t = e.target, hit = f => { e.preventDefault(); f(); return true; }, inp = /^(INPUT|TEXTAREA)$/.test(t.tagName);
  if (inp) {
    if (k === 'escape') return hit(() => t.blur());
    if (k !== 'enter' || !t.value.trim()) return true;
    if (t.dataset.say) return hit(() => { const v = t.value.trim(); t.blur(); todoDo(t.dataset.say, v); });
    if (t.dataset.give) return hit(() => { const [bid, a] = t.dataset.give.split('/'), v = t.value.trim(); t.value = ''; t.blur(); giveNew(BOARDS[bid], a, v); });
    return true;
  }
  if (e.metaKey || e.ctrlKey) { if (k === 'z' && LENS.back) return hit(() => { const b = BOARDS[LENS.back.split('/')[0]], key = LENS.back; LENS.back = null; if (b) undoOn(b); LENS.cur = key; WDIRTY = true; renderLens(); }); return false; }
  if (e.altKey) return false;
  if (k === 'escape') return hit(() => closeLens());
  if (LENS.k === 'tale' && (k === 'backspace' || k === 'arrowleft') && LENS.path.length) return hit(() => { LENS.id = LENS.path.pop(); LENS.wide = null; renderLens(); });
  if (LENS.k === 'todo' && LENS.tab !== 'know') {
    if (/^[1-9]$/.test(k)) return hit(() => { const x = $$('.td:not([inert]) .bo')[+k - 1]; if (x) x.click(); });
    if (k === 'enter' && !t.closest('button')) return hit(() => { const x = $('.td:not([inert]) .bo.rec') || $('.td:not([inert]) .bo'); if (x) x.click(); });
    if (k === 'arrowright' || k === 'j') return hit(() => todoMove(1));
    if (k === 'arrowleft' || k === 'k') return hit(() => todoMove(-1));
    if (k === 's') return hit(todoLater);
    if (k === 'c' || k === '/') return hit(() => { const x = $('.td:not([inert]) .td-say input'); if (x) x.focus(); });
  } else if (/^[1234]$/.test(k)) return hit(() => openLens(LENS_KEYS[+k - 1]));
  return ['f', 'n', 'l', 'e', 'p', 'g', 'r', '[', ']', '=', '-', '+', ' ', 'backspace', 'delete'].includes(k) && !t.closest('button');   // 白板上的单键在这里不起作用
}
/* 直接派一个活 */
function giveNew(b, a, text) {
  inBoard(b, () => {
    const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind: 'plan', lane: a, agent: a, status: 'todo', title: shortT(text, 40), short: shortT(text, 12), edited: { at: Date.now(), fields: ['new'] } } });
    go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go);
  });
  WDIRTY = true; renderLens(); say('已分配给' + inBoard(b, () => nameOf(a)), () => undoOn(b));
}

/* --- 06d-flow-lens.js --- */
/* =========================================================
   另外两种摆法，都是按关系排的，所以线是直的：
   卡住 → 一个源头一行，左边是源头和能马上按的按钮，右边是跟着停下的；
   来龙去脉 → 以一张卡为中心，左边是它的由来，右边是它牵动的，点哪张就换哪张当中心
   ========================================================= */
/* 在几块元素之间连线：从左边那块的右缘，到右边那块的左缘 */
function wires(box, list) {
  let g = $(':scope>.wires', box); if (!g) { box.insertAdjacentHTML('afterbegin', '<svg class="wires" aria-hidden="true"></svg>'); g = $(':scope>.wires', box); }
  const o = box.getBoundingClientRect(), n = v => v.toFixed(1);
  setHTML(g, list.map(({ a, b, cls = '' }) => {
    if (!a || !b) return ''; const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(), x1 = p.right - o.left, x2 = q.left - o.left - 7; if (x2 - x1 < 12) return '';
    const y1 = p.top + p.height / 2 - o.top, y2 = q.top + q.height / 2 - o.top, k = (x2 - x1) * 0.5;
    return `<g class="${cls}"><path d="M${n(x1)},${n(y1)} C${n(x1 + k)},${n(y1)} ${n(x2 - k)},${n(y2)} ${n(x2)},${n(y2)}"/><polygon points="${n(x2 + 7)},${n(y2)} ${n(x2 - 1)},${n(y2 - 4.5)} ${n(x2 - 1)},${n(y2 + 4.5)}"/></g>`;
  }).join(''));
}

/* ---------- 卡住 ---------- */
const go2 = (b, id, t) => `<button data-b="${b.id}" data-go="${id}" title="在白板中查看">${esc(t)}${icon('go')}</button>`;
function srcHTML(b, x) {
  const c = S.cards[x.id], at = `data-b="${b.id}" data-sid="${esc(x.id)}"`, [ic, zh] = SRC[x.k], who = x.lane || (c && agentOf(c)), btn = (v, i, t, on) => `<button class="btn${on ? ' on' : ''}" ${at} data-sdo="${v}">${i ? icon(i) : ''}${esc(t)}</button>`, cur = c && (c.steps || []).find(s => s.s === 'fail' || s.s === 'run');
  let T = c ? go2(b, c.id, c.title) : '', w = '', act = '';
  if (x.k === 'ask') { w = c.context ? `<div class="sx-p">${txt(c, 'context').replace(/<button class="lnk fx".*?<\/button>/g, '')}</div>` : ''; act = c.options.slice(0, 3).map((o, i) => btn('answer:' + i, o.rec ? 'Star-f' : '', shortT(o.label, 16), o.rec)).join('') + `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${c.options.length > 3 ? `查看全部 ${c.options.length} 个选项` : '查看详情'}</button>`; }
  if (x.k === 'need') { w = (c.context ? `<div class="sx-p">${para(c.context)}</div>` : '') + needHTML(c, true).replace(/data-act="got"/g, `data-b="${b.id}" data-act="got"`); act = btn('gave', 'check', '已全部提供', true) + `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${icon('comment')}无法提供</button>`; }
  if (x.k === 'fail') { w = `<p class="sx-p">${esc(cur ? `失败步骤「${cur.t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</p>${c.error ? `<pre class="mc"><code>${esc(shortT(c.error, 160))}</code></pre>` : ''}`; act = btn('retry:1', 'again', '重试', true) + btn('retry:skip', 'next', '跳过此步骤') + `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${icon('comment')}更换方案</button>`; }
  if (x.k === 'quiet') { w = `<p class="sx-p">当前步骤「${esc(cur ? cur.t : '开始')}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展</p>`; act = btn('nudge:1', 'play', '催办', true) + btn('nudge:again', 'again', '从此步骤重新执行'); }
  if (x.k === 'paused') { w = `<p class="sx-p">暂停于「${esc(cur ? cur.t : '开始')}」</p>`; act = btn('resume', 'play', '继续执行', true); }
  if (x.k === 'parked') { w = '<p class="sx-p">此项已搁置，后续任务相应暂停</p>'; act = btn('unpark', 'undo', '恢复', true); }
  if (x.k === 'ext') { w = `<p class="sx-p">${esc(extText(c.ext))}</p>${c.ext.note ? `<div class="sx-p">${para(c.ext.note)}</div>` : ''}`; act = btn('came', 'check', '已就绪') + `<button class="btn" data-b="${b.id}" data-todo2="${c.id}">${icon('comment')}更换方案</button>`; }
  if (x.k === 'off') { T = `${av(x.lane, false, '', 'asleep')}<span>${esc(nameOf(x.lane))}已暂停</span>`; w = '<p class="sx-p">该 agent 已暂停，其排队任务均不执行</p>'; act = btn('wake', 'play', '恢复执行', true); }
  if (x.k === 'loop') {
    const R = x.ids; T = R.map(id => `「${esc(what(S.cards[id]))}」`).join('等待') + `等待「${esc(what(S.cards[R[0]]))}」`; w = '<p class="sx-p">任务之间形成循环依赖，解除任意一处即可继续</p>';
    act = R.map((id, i) => { const y = R[(i + 1) % R.length]; return `<button class="btn wrap" ${at} data-sdo="cut:${id}:${y}">${icon('unlink')}解除「${esc(what(S.cards[id]))}」对「${esc(what(S.cards[y]))}」的依赖</button>`; }).join('');
  }
  return `<header><span class="kd">${icon(ic)}</span><b>${zh}</b>${who && x.k !== 'off' ? `${av(who, true)}<span>${esc(nameOf(who))}</span>` : ''}${LENS.all || MODE === 'wall' ? `<span class="sx-b">${icon(bIcon(b))}${esc(b.name)}</span>` : ''}${x.at ? `<time>${icon('clock')}${fmtDur(Date.now() - x.at)}</time>` : ''}</header><h3>${T}</h3>${w}<div class="sx-a">${act}${c ? `<button class="btn icon" data-ask="" data-b="${b.id}" data-id="${c.id}" title="提问" data-why="处理前先了解情况">${icon('chat')}</button>` : ''}</div>`;
}
function lensStuck(host) {
  const rows = each(b => ({ b, g: graphOf(S) })), all = rows.flatMap(({ b, g }) => g.src.map(x => ({ b, g, x, key: b.id + '/' + x.id }))).sort((p, q) => SRC_RANK[p.x.k] - SRC_RANK[q.x.k] || q.x.solo - p.x.solo || q.x.out.length - p.x.out.length || p.x.at - q.x.at);
  const n = rows.reduce((m, r) => m + r.g.stuck.size, 0), main = all.filter(o => o.x.out.length), rest = all.filter(o => !o.x.out.length), norm = rows.flatMap(({ b, g }) => g.normal.map(id => ({ b, g, id })));
  if (!host._sx) { host.innerHTML = '<p class="sx-sum ls-x"></p><div class="sx-m"></div><h4 class="sx-h ls-x"></h4><div class="sx-r2"></div><div class="sx-n ls-x"></div>'; host._sx = 1; }
  const [sum, M, h4, R, N] = host.children, top = main[0], nm = top && inBoard(top.b, () => srcName(S, top.x));
  setHTML(sum, n || all.length ? `${n ? `<b>${n}</b> 项任务受阻` : '没有受阻的任务'}${all.length ? `，共 <b>${all.length}</b> 个源头。` : '。'}${top ? `建议优先处理${esc(nm)}，${top.x.solo === top.x.out.length ? `可解除 <b>${top.x.solo}</b> 项阻塞` : top.x.solo ? `影响 ${top.x.out.length} 项任务，其中 <b>${top.x.solo}</b> 项仅受此影响` : `影响 ${top.x.out.length} 项任务，这些任务同时受其他事项影响`}。` : ''}` : '');
  keyed(M, main.map(({ b, x, key }) => inBoard(b, () => {
    const D = [1, 2, 3].map(d => x.out.filter(o => o.d === d)), far = x.out.filter(o => o.d > 3).length, g = graphOf(S);
    const node = o => { const c = S.cards[o.id], more = [...(g.roots[o.id] || [])].filter(r => r !== x.id).map(r => g.by[r]).filter(Boolean), a = agentOf(c); return `<button class="sn${more.length ? ' also' : ''}" data-b="${b.id}" data-go="${o.id}" data-n="${o.id}" data-p="${o.from}" title="在白板中查看">${a ? av(a, true) : ''}<span><b>${esc(c.title)}</b><small>${more.length ? `另需${esc(srcName(S, more[0]))}：${SRC[more[0].k][1]}` : '仅受此影响'}</small></span></button>`; };
    return { key, src: b.id + '/' + (S.cards[x.id] ? x.id : x.ids ? x.ids[0] : (S.lanes[x.lane] || [])[0] || ''), cls: `sx k-${x.k}${LENS.cur === x.id ? ' cur' : ''}`, html: `<div class="sx-l" data-n="${esc(x.id)}">${srcHTML(b, x)}</div><div class="sx-c">${D.filter(a => a.length).map(a => `<div class="sx-d">${a.slice(0, 6).map(node).join('')}${a.length > 6 ? `<span class="sx-more">其余 ${a.length - 6} 项</span>` : ''}</div>`).join('')}${far ? `<div class="sx-d"><span class="sx-more">后续另有 ${far} 项</span></div>` : ''}</div>` };
  })));
  for (const el of M.children) { const L = $('.sx-l', el), by = Object.fromEntries($$('.sn', el).map(e => [e.dataset.n, e])); wires(el, innerWidth < 760 ? [] : $$('.sn', el).map(e => ({ a: by[e.dataset.p] || L, b: e, cls: el.classList.contains('k-fail') ? 'bad' : 'hold' }))); }
  h4.hidden = !rest.length; setHTML(h4, main.length ? '受阻，但未影响其他任务' : '受阻任务');
  keyed(R, rest.map(({ b, x, key }) => inBoard(b, () => ({ key, src: b.id + '/' + (S.cards[x.id] ? x.id : ''), cls: `sx one k-${x.k}${LENS.cur === x.id ? ' cur' : ''}`, html: `<div class="sx-l">${srcHTML(b, x)}</div>` }))));
  setHTML(N, norm.length ? `<button class="sx-t" data-more="1">${icon(LENS.more ? 'upc' : 'down')}正常排队 ${norm.length} 项，无需处理</button>${LENS.more ? `<ul>${norm.slice(0, 30).map(({ b, g, id }) => inBoard(b, () => { const c = S.cards[id], w = g.wait[id]; return `<li><button data-b="${b.id}" data-go="${id}">${av(agentOf(c), true)}<b>${esc(c.title)}</b><span>等待${w.slice(0, 2).map(y => `「${esc(what(S.cards[y]))}」`).join('、')}${w.length > 2 ? `等 ${w.length} 项` : ''}，${stateOf(S, w[0])}</span></button></li>`; })).join('')}</ul>` : ''}` : '');
  let none1 = $('.sx-none', host); if (!all.length !== !!none1) { if (none1) none1.remove(); else { none1 = document.createElement('div'); none1.className = 'sx-none'; host.insertBefore(none1, N); } }
  if (!all.length) setHTML(none1, `<div class="td-mates">${scope().flatMap(b => inBoard(b, () => AGENT_IDS.map(a => `<span>${av(a, false, '', 'joy')}</span>`))).slice(0, 7).join('')}</div><h3>没有阻塞</h3><p>各项任务均正常推进</p>`);
  if (LENS.cur && !LENS.seen) { LENS.seen = 1; const el = $('.sx.cur', host); if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' })); }
}
/* 在这里直接把源头解开 */
function stuckDo(b, sid, act) {
  const [k, v, w] = act.split(':'); let msg = '';
  inBoard(b, () => {
    const g = graphOf(S), x = g.by[sid], n = x ? x.solo : 0, c = S.cards[sid], u0 = UNDO.length; if (!x) return;
    if (k === 'answer') { userAnswer(sid, +v); msg = '已决定'; } if (k === 'gave') { gaveNeed(sid); msg = '已提供'; } if (k === 'retry') { retryTask(sid, v); msg = v === 'skip' ? '已跳过' : '已安排重试'; }
    if (k === 'nudge') { nudgeTask(sid, v); msg = v === 'again' ? '已从此步骤重新执行' : '已催办'; } if (k === 'resume') { resumeTask(sid); msg = '已继续'; } if (k === 'unpark') { parkTask(sid, false); msg = '已恢复'; } if (k === 'came') { cameTask(sid); msg = '已继续'; }
    if (k === 'wake') { pauseAgent(x.lane); msg = nameOf(x.lane) + '已继续'; }
    if (k === 'cut') { const e = Object.values(S.edges).find(e => fruitOf(e) === v && causeOf(e) === w && (e.rel === '依赖' || e.rel === '卡住')); if (e) userUnlink(e.id); msg = '已解除依赖'; }
    if (n && ['answer', 'gave', 'came', 'cut', 'wake', 'resume', 'unpark'].includes(k)) msg += `，${n} 项任务可继续`; void c; void u0;
  });
  WDIRTY = true; renderLens(); if (msg) say(msg, () => { undoOn(b); if (LENS) renderLens(); });
}

/* ---------- 来龙去脉 ---------- */
function taleSide(g, id, m, depth) {
  const cols = [], got = new Set([id]); let cur = [id];
  for (let d = 0; d < depth && cur.length; d++) {
    const by = new Map(); for (const p of cur) for (const { e, id: x } of m[p] || []) { if (got.has(x)) continue; const o = by.get(x); if (o) o.p.push(p); else by.set(x, { id: x, e, p: [p] }); }
    if (!by.size) break; by.forEach((_, x) => got.add(x));
    const at = p => cur.indexOf(p), s = g.s, rank = x => { const c = s.cards[x.id]; return troubleOf(s, c) ? 0 : openTask(c) ? 1 : 2; };
    const col = [...by.values()].sort((x, y) => (d ? x.p.reduce((n, p) => n + at(p), 0) / x.p.length - y.p.reduce((n, p) => n + at(p), 0) / y.p.length : rank(x) - rank(y)) || s.cards[y.id].upd - s.cards[x.id].upd);
    cols.push(col); cur = col.map(x => x.id);
  }
  return cols;
}
function lensTale(host) {
  const id = LENS.id, c = V.cards[id]; if (!c) { closeLens(); return; }
  const g = graphOf(V), W = host.clientWidth || innerWidth, slim = W < 700, MAX = 6, L = taleSide(g, id, g.up, 3), R = taleSide(g, id, g.down, 3), was = {};
  // 放得下几列就摆几列，两边轮着加；一列太窄字就挤坏了
  { const room = slim ? 2 : Math.max(2, Math.floor((W - 64 - 330) / 238)); let l = Math.min(1, L.length), r = Math.min(1, R.length); while (l + r < room && (l < L.length || r < R.length)) { if (l < L.length && (l <= r || r >= R.length)) l++; else r++; } L.length = l; R.length = r; }
  if (host._id && host._id !== id) $$('[data-t]', host).forEach(e => { was[e.dataset.t] = e.getBoundingClientRect(); });
  const more = (m, x, shown) => (m[x] || []).filter(o => !shown.has(o.id)).length, all = new Set([id, ...L.flat().map(x => x.id), ...R.flat().map(x => x.id)]);
  const node = (x, side) => { const o = V.cards[x.id], a = agentOf(o), k = troubleOf(V, o), n = more(side ? g.down : g.up, x.id, all), hold = x.p.some(p => side ? (g.wait[x.id] || []).includes(p) && g.by[p] : (g.wait[p] || []).includes(x.id) && k); return `<button class="tn${k ? ' bad' : ''}${hold ? ' hold' : ''}" data-tale="${x.id}" data-t="${x.id}" data-src="${B.id}/${x.id}" data-ps="${x.p.join(' ')}" style="--acc:var(${kindVar(o)})"><small>${icon(kindInfo(o)[0])}${SAY_REL[x.e.rel][side].replace(/本项/, x.p[0] === id ? '本项' : '该项')}</small><b>${esc(o.title || oneLine(o.text, 40))}</b>${openTask(o) || k ? '' : `<p>${esc(oneLine(firstSay(mdPlain(o.look || o.doneLine || o.why || ''))[0], 34))}</p>`}<span>${a ? av(a, true) : ''}${esc(stateOf(V, x.id))}${n ? `<em>${side ? '后续' : '上游'}另有 ${n} 张</em>` : ''}</span></button>`; };
  const col = (a, side, d) => { const key = (side ? 'r' : 'l') + d, on = LENS.wide && LENS.wide[key], cut = a.length > MAX + 1 && !on; return `<div class="tc ${side ? 'r' : 'l'}">${d ? '' : `<h4>${side ? '影响' : '来源'}</h4>`}${(cut ? a.slice(0, MAX) : a).map(x => node(x, side)).join('')}${cut ? `<button class="tn-m" data-wide="${key}">其余 ${a.length - MAX} 张</button>` : ''}</div>`; };
  const x = g.by[id], say = c.kind === 'activity' && c.status !== 'done' ? (c.status === 'failed' ? `<div class="sx-p">${esc(shortT(c.error || '执行失败', 120))}</div>` : c.ext ? `<div class="sx-p">${esc(extText(c.ext))}</div>` : `<div class="lv-p"><i style="width:${Math.round((c.progress || 0) * 100)}%"></i></div><div class="lv-m"><b>${Math.round((c.progress || 0) * 100)}%</b><span>${esc(c.stepNote || '')}</span>${etaOf(c) > MIN ? `<span>剩余约 ${fmtDur(etaOf(c))}</span>` : ''}</div>`) : '';
  const body = c.why || c.context || c.look || c.doneLine || c.sub || c.body || (c.kind === 'note' ? c.text : '');
  setHTML(host, `<div class="tale${slim ? ' slim' : ''}">${slim ? '' : [...L].reverse().map((a, i) => col(a, 0, L.length - 1 - i)).join('')}${slim && L[0] ? col(L[0], 0, 0) : ''}<div class="tc mid">${slim ? '' : '<h4>&nbsp;</h4>'}<article class="tm" data-t="${id}" data-src="${B.id}/${id}" style="--acc:var(${kindVar(c)})"><header>${kd(...kindInfo(c))}<b>${kindInfo(c)[1]}</b>${agentOf(c) ? av(agentOf(c), true) + `<span>${esc(nameOf(agentOf(c)))}</span>` : ''}<time>${fmtNear(c.upd)}</time></header><h3>${esc(c.title || oneLine(c.text, 60))}</h3>${say}${body && !say ? `<div class="sx-p">${para(oneLine(body, 220))}</div>` : ''}${x && x.out.length ? `<p class="tm-h">${icon('卡住')}阻塞 ${x.out.length} 项</p>` : (g.wait[id] || []).length ? `<p class="tm-h${g.roots[id] ? '' : ' ok'}">${icon('wait')}${g.roots[id] ? `受阻，源头：${esc([...g.roots[id]].slice(0, 2).map(y => srcName(V, g.by[y])).join('、'))}${g.roots[id].size > 2 ? `等 ${g.roots[id].size} 个` : ''}` : `待 ${g.wait[id].length} 项完成后开始`}</p>` : ''}<footer><button class="btn" data-go="${id}">${icon('open')}在白板中查看</button>${live() ? `<button class="btn" data-addrel="${id}">${icon('plus')}添加关联</button>` : ''}</footer></article>${L.length || R.length ? '' : note('暂无关联。添加后，agent 执行时将参考关联内容')}</div>${R.map((a, i) => col(a, 1, i)).join('')}</div>`);
  const T = host.firstChild, by = {}; $$('[data-t]', T).forEach(e => { by[e.dataset.t] = e; });
  const draw = () => wires(T, slim ? [] : $$('.tn', T).flatMap(e => e.dataset.ps.split(' ').map(p => ({ a: e.closest('.l') ? e : by[p], b: e.closest('.l') ? by[p] : e, cls: e.classList.contains('hold') ? 'hold' : '' })))); draw();
  if (host._id && host._id !== id && !CALM) {   // 换了中心：都从原来的位置滑过去
    $$('[data-t]', T).forEach(e => { const a = was[e.dataset.t], z = e.getBoundingClientRect(); e.animate(a ? [{ transform: `translate(${(a.left - z.left).toFixed(0)}px,${(a.top - z.top).toFixed(0)}px)`, opacity: 0.7 }, { transform: 'none', opacity: 1 }] : [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: a ? 380 : 260, delay: a ? 0 : 120, easing: 'cubic-bezier(.2,.85,.25,1)', fill: 'backwards' }); });
    const w = $('.wires', T); w.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 460 });
  }
  host._id = id;
}

/* ---------- 要你知道：一页看完，不用一件一件点 ---------- */
const polSeg = k => `<span class="seg2 pol">${POL.map(([v, t]) => `<button data-pol="${k}" data-v="${v}" class="${polOf(k) === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;
function lensKnow(host) {
  const list = each(b => knowOf(S).map(n => ({ b, n }))).flat().sort((x, y) => y.n.at - x.n.at), old = each(b => Object.values(S.tells).filter(n => n.st !== 'new').map(n => ({ b, n }))).flat().sort((x, y) => y.n.at - x.n.at).slice(0, 20);
  if (!host._kn) { host.innerHTML = '<div class="kn-b ls-x"></div><div class="kn"></div><div class="kn-o ls-x"></div>'; host._kn = 1; }
  const [bar, K, O] = host.children;
  setHTML(bar, `${note('已知悉的事项将移至下方')}<span class="sp"></span><button class="btn" data-policy="1">${icon('policy')}通知规则</button>${list.length > 1 ? `<button class="btn on" data-knowall="1">${icon('check')}全部已知悉</button>` : ''}`);
  keyed(K, list.map(({ b, n }) => inBoard(b, () => { const [h, r] = firstSay(n.text), c = n.card && S.cards[n.card], at = `data-b="${b.id}"`; return { key: b.id + '/' + n.id, src: b.id + '/' + (n.card || ''), cls: 'kn-i', html: `<span class="kd">${icon(n.k)}</span><div><header><b>${tellName(n)}</b>${av(n.by, true)}<span>${esc(nameOf(n.by))}</span>${LENS.all || MODE === 'wall' ? `<span class="sx-b">${icon(bIcon(b))}${esc(b.name)}</span>` : ''}<time>${fmtNear(n.at)}</time></header>${n.tid ? (q => q ? `<p class="kn-q">你的评论：${esc(oneLine(q.text, 60))}</p>` : '')(S.threads[n.tid].msgs.filter(m => m.by === 'user').pop()) : ''}<h3>${mdi(h)}</h3>${r ? `<div class="md">${md(r)}</div>` : ''}${c ? `<button class="kn-c" ${at} data-go="${c.id}" title="在白板中查看">${icon(kindInfo(c)[0])}${esc(c.title)}</button>` : ''}<footer>${tellBtns(n, at)}${askBtn(n, at)}</footer></div>` }; })));
  if (!list.length) setHTML(K, `<div class="sx-none"><h3>暂无新的知会</h3><p>方案调整、进度延后、费用超出，以及对评论的回复，将显示在此处</p></div>`);
  setHTML(O, old.length ? `<h4>已知悉</h4><ul>${old.map(({ b, n }) => inBoard(b, () => `<li><button data-b="${b.id}" data-go="${n.card || ''}">${icon(n.k)}<b>${TELL[n.k][0]}</b><span>${esc(oneLine(firstSay(n.text)[0], 60))}</span><time>${n.st === 'mute' ? '仅记录' : fmtNear(n.at)}</time></button></li>`)).join('')}</ul>` : '');
}
/* 什么事要找我：每一类自己定。写进摘要，agent 照着做 */
function paintPolicy() {
  $('#help').innerHTML = `<div class="hp pl"><header><h2>通知规则</h2><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><p class="pl-n">存在疑问或需要提供材料时，始终会事先确认。以下类别可自行设定。</p><div class="pl-b">${Object.entries(TELL).map(([k, [t, d]]) => `<div class="pl-r"><span>${icon(k)}</span><div><b>${t}</b><small>${d}</small></div>${polSeg(k)}</div>`).join('')}</div><footer><p class="pl-n"><b>事先确认</b>：暂停执行，等待确认。<b>事后告知</b>：执行后通知。<b>仅作记录</b>：不通知，仅保留记录。</p></footer></div>`; $('#help').hidden = false;
}
function openPolicy() { if (HELP) closeHelp(); closePop(); closeSwitch(); HELP = 'policy'; paintPolicy(); }
