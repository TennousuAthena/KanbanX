/* =========================================================
   走和回。
   走：自动留个书签，也能给自己留一句；不用怕忘，放心去看别的。
   回：离开得越久，说得越多。先说你停在哪，再说和你上次看到的不一样的，最后说先做哪件
   ========================================================= */
let AWAY = null, BACK = null, SEEN_AT = 0;   // AWAY { b, t }：离开的那段时间，别处按它筛；BACK：正在给哪块看板做前情提要
let PREV = null, FF = null, FFT = 0;          // 刚才在哪块；正在快进
const lvOf = gone => gone > 5 * DAY ? 3 : gone > 3 * HOUR ? 2 : gone > 10 * MIN ? 1 : 0;

function checkAway(b) {
  if (BACK && BACK.b !== b.id) { BACK = AWAY = null; if (FF) stopFF(); } if (BACK || MODE !== 'board' || !STARTED || !live()) { renderAway(); return; }
  const m = b.mark, t = m ? m.t : b.seen; b.came = Date.now(); if (!t) { renderAway(); return; }
  const gone = Date.now() - t, lv = lvOf(gone), k = m ? Math.min(m.k, LOG.length - 1) : LOG.reduce((a, e, i) => e.t <= t ? i : a, 0), D = diffSince(k), big = D.rows.filter(r => r.w >= 60);
  if (!lv ? !big.length || gone < MIN : !D.n && !(m && (m.note || m.half)) && lv < 2) { renderAway(); return; }
  AWAY = { b: b.id, t }; BACK = { b: b.id, t, gone, k, lv, m, rows: D.rows, by: D.by, n: D.n, open: lv > 1, off: false, all: false }; needSync = true; renderAway();
  if (!BACK.open) { const R = BACK; later(() => { if (BACK === R && !R.open && !R.touch && !lv) backDo('x'); }, 9000); }
}
/* 你停在的那张，现在怎样了 */
function markNow(m) {
  const c = m && S.cards[m.id]; if (!c) return null; const now = isAsk(c) ? c.need ? '待提供' : '待决策' : looked(c), o = LOG.length > m.k + 1 ? project(m.k).cards[m.id] : c; return { c, now, same: !!o && looked(o) === looked(c) };
}
function renderAway() {
  if (MODE === 'wall') { renderBrief(); return; } $('#brf').hidden = true; const el = $('#away'), R = BACK, on = !!R && !R.off && MODE === 'board' && R.b === B.id && !LENS && live() && !FF && !TOUR; el.hidden = !on; if (!on) return;
  const m = R.m, x = markNow(m), top = inboxItems(S)[0], goal = Object.values(S.cards).find(c => c.kind === 'goal'), bt = (id, t) => `<button class="bk-c" data-bk="card" data-id="${id}">${esc(t)}</button>`;
  el.className = R.open ? 'bk' : 'bk min';
  if (!R.open) { setHTML(el, `<button class="bk-o" data-bk="open" title="更新概览">${icon('history')}<span>上次查看：${fmtSpan(R.gone)}前</span>${x ? `<span class="kl">上次位置：「${esc(what(x.c))}」</span>` : ''}${R.n ? `<b>${R.n} 处更新</b>` : ''}${icon('down')}</button>${x && !R.lv ? '' : x ? `<button class="btn" data-bk="go">返回上次位置</button>` : ''}<button class="mini" data-bk="x" title="已知悉">${icon('x')}</button>`); return; }
  // 之前做过的，按时间排、写原话：人靠这个最容易想起来
  const did = m ? myLast(3, m.t - 3 * DAY, m.k) : [], show = R.rows.filter(r => r.w >= 20), list = (R.all ? show : show.slice(0, 4)).map(r => { const c = S.cards[r.id]; return c ? `<li data-bk="card" data-id="${r.id}"><span style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(what(c))}</b>${r.a ? `<s>${esc(r.a)}</s>${icon('go')}` : ''}<em class="${r.bad ? 'bad' : ''}">${esc(r.z)}</em></span></li>` : ''; }).join('');
  setHTML(el, `<header><b>更新概览</b><span>上次查看：${fmtSpan(R.gone)}前</span><button class="mini" data-bk="fold" title="收起">${icon('upc')}</button><button class="mini" data-bk="x" title="已知悉">${icon('x')}</button></header><div class="bk-b">`
    + (R.lv > 2 && goal ? `<div class="bk-r">${icon('goal')}<div><p>项目目标<b>${esc(goal.title)}</b></p></div></div>` : '')
    + (x || (m && m.note) ? `<div class="bk-r">${icon('here')}<div>${x ? `<p>上次位置：${bt(m.id, what(x.c))}<span>${x.now}</span></p>` : ''}${m.note ? `<q>${esc(m.note)}</q>` : ''}${m.half ? `<small>未发送的内容：“${esc(oneLine(m.half, 40))}”</small>` : ''}${did.length ? `<small>${did.map(d => `${fmtShort(d.at)} ${esc(d.t)}`).join('　')}</small>` : ''}</div></div>` : '')
    + (R.n ? `<div class="bk-r">${icon('history')}<div><p>期间有 <b>${R.n} 处</b>更新</p><ul class="bk-l">${list}</ul>${show.length > 4 ? `<button class="lnk" data-bk="all">${R.all ? '收起' : `其余 ${show.length - 4} 处`}</button>` : ''}</div></div>` : `<div class="bk-r">${icon('history')}<div><p>期间没有更新</p></div></div>`)
    + (top ? `<div class="bk-r">${icon('go')}<div><p>建议优先处理${S.cards[top.id] ? bt(top.id, what(S.cards[top.id])) : `<b>${esc(oneLine(top.t, 20))}</b>`}<span>${top.label}${top.hold ? `，阻塞 ${top.hold} 项` : ''}</span></p></div></div>` : '')
    + `</div><footer>${x || (m && m.half) ? `<button class="btn on" data-bk="go">${icon('here')}返回上次位置</button>` : top ? `<button class="btn on" data-bk="top">${icon('inbox')}前往处理</button>` : ''}${R.n > 1 ? `<button class="btn" data-bk="ff" title="快速回放" data-why="按时间顺序播放上次查看后的更新">${icon('FastForward-f')}快速回放</button>` : ''}<button class="btn" data-bk="story" title="项目回顾" data-why="按时间顺序介绍项目的关键节点">${icon('tour')}项目回顾</button></footer>`);
}
/* 前情提要开在右边时，镜头把卡片放在左边空着的地方，不被它盖住 */
const backSide = () => BACK && BACK.open && !BACK.off && BACK.b === B.id && vpRect().width >= 900 ? 298 : 0;
function backDo(k, id) {
  const R = BACK; if (!R) return; R.touch = true;
  if (k === 'x') { R.off = true; if (B.mark) B.mark.read = 1; B.came = Date.now(); needSync = true; }
  if (k === 'open') R.open = true; if (k === 'fold') R.open = false; if (k === 'all') R.all = !R.all;
  if (k === 'card' && S.cards[id]) { R.open = innerWidth > 1200 && R.open; focusCard(id, true, backSide()); }
  if (k === 'go') { R.open = false; goMark(); } if (k === 'top') { R.open = false; const it = inboxItems(S)[0]; openLens('todo', { cur: it ? todoKey(B, it) : ' ' }); }
  if (k === 'ff') { R.open = false; startFF(); return; } if (k === 'story') { R.open = false; openChat({ ctx: [], q: '项目回顾' }); }
  renderAway();
}
/* 回到停下的地方：镜头到那张卡，没发完的话也还在 */
function goMark() { const m = B.mark || (BACK && BACK.m); if (!m) return; if (S.cards[m.id]) { SEL = m.id; focusCard(m.id); scheduleRender(); } if (m.half && CH.q.trim() === m.half) openChat(); }
/* 看着这块看板的时候，随时记下“看到这里” */
function markSeen(now) { if (now - SEEN_AT < 4000 || !STARTED || Date.now() - HERE_T > 2 * MIN) return; SEEN_AT = now; if (MODE === 'board' && document.visibilityState === 'visible' && !(BACK && BACK.b === B.id && !BACK.off)) B.seen = Date.now(); }

/* ---------- 快进：从你走的那一刻放到现在 ---------- */
function startFF() {
  const R = BACK; if (!R || !live()) return; closePop(); if (EDIT) commitEdit(); endTour(); SEL = null;
  const say1 = i => { const e = LOG[i], p = e.patch || {}; if (e.by === 'user') return 0; return e.type === 'place' ? ['question', 'result', 'assumption', 'decision'].includes(e.card.kind) ? 3 : 1 : e.type === 'update' ? p.kind === 'decision' || p.status === 'failed' || p.quietAt ? 3 : p.status === 'done' ? 2 : p.status === 'running' && !p.progress ? 1 : 0 : e.type === 'tell' && !e.mute ? 2 : 0; };
  let ks = []; for (let i = R.k + 1; i < LOG.length; i++) { const w = say1(i); if (w) ks.push([i, w]); } for (const w of [1, 2]) if (ks.length > 14) ks = ks.filter(x => x[1] > w); if (ks.length > 14) { const n = ks.length; ks = ks.filter((x, i) => Math.floor(i * 14 / n) !== Math.floor((i - 1) * 14 / n)); }
  FF = { ks: ks.map(x => x[0]), i: -1, b: B }; $('#app').classList.add('ff'); renderAway(); fitAll(420); stepFF();
}
function stepFF() {
  const F = FF; if (!F || F.b !== B || LENS || MODE !== 'board') return stopFF(); const i = F.i++; if (i >= F.ks.length) return stopFF(true);
  const k = i < 0 ? BACK ? BACK.k : F.ks[0] - 1 : F.ks[i]; if (k >= LOG.length - 1) return stopFF(true); PLAY = PLAY || -1; enterHistory(k); PLAY = null;
  const e = LOG[k], id = e.id || (e.card && e.card.id) || null; F.id = i < 0 ? null : id; if (i < 0) $('#hb-text').innerHTML = `${icon('history')}上次查看时，${fmtWhen(BACK ? BACK.t : e.t)}`; needSync = true;
  clearTimeout(FFT); FFT = setTimeout(stepFF, i < 0 ? 1500 : 760);
}
function stopFF(done) {
  if (!FF) return; const F = FF; FF = null; clearTimeout(FFT); $('#app').classList.remove('ff'); if (F.b !== B) return; if (!live()) exitHistory(); needSync = true; renderAway();
  if (done) { say('已回到当前状态'); const R = BACK; later(() => { if (R) R.rows.filter(r => r.w >= 60).slice(0, 5).forEach(r => flashCard(r.id)); }, 260); }
}

/* ---------- 刚离开：告诉你书签留在哪，想留一句就写 ---------- */
let MKT = 0;
function leftHere(r) {
  if (!r) return; PREV = { b: r.b, t: Date.now(), id: r.m.id }; if (r.open) setTimeout(() => markChip(r), 900);
}
function markChip({ b, m }) {
  const el = $('#mkc'); if (!BOARDS[b.id] || b.mark !== m || (b === B && MODE === 'board') || TOUR || innerWidth <= 760) return; const nm = m.id && inBoard(b, () => S.cards[m.id] ? what(S.cards[m.id]) : '');
  el.innerHTML = `${icon('here')}<span>「${esc(b.name)}」${nm ? `位置已保存：<b>${esc(nm)}</b>` : '位置已保存'}${m.half ? '，未发送的内容已保留' : ''}</span><label>${icon('edit')}<input id="mk-q" placeholder="添加备注" maxlength="80" autocomplete="off"></label><button class="mini" data-mkx="1" title="关闭">${icon('x')}</button>`; el._b = b; el.hidden = false; MKT = performance.now() + 7000;
}
function noteMark(v) { const b = $('#mkc')._b; if (b && b.mark && v.trim()) { b.mark.note = v.trim(); saveSoon(); WDIRTY = true; WAT = 0; say('备注已保存'); } $('#mkc').hidden = true; }
/* 一键回到刚才那块，画面还是走时的样子 */
function renderPrev() {
  if (roundOn() && !LENS && !FF) { const R = ROUND, nx = BOARDS[R.ids.slice(R.i + 1).find(id => BOARDS[id])], x = $('#bkto'); x.hidden = false; x.className = 'rd'; setHTML(x, `<em>${R.i + 1}/${R.ids.length}</em><span>${nx ? `下一个「${esc(nx.name)}」` : '完成'}</span>${icon(nx ? 'right' : 'check')}<kbd>B</kbd>`); return; }
  const el = $('#bkto'), on = !!PREV && BOARDS[PREV.b.id] === PREV.b && PREV.b !== B && MODE === 'board' && !LENS && !FF && Date.now() - PREV.t < 30 * MIN; el.hidden = !on; el.className = ''; if (on) setHTML(el, `${icon('left')}<span>返回「${esc(PREV.b.name)}」</span><kbd>B</kbd>`);
}
function backTo() { if (roundOn()) return nextRound(); if (!PREV || !BOARDS[PREV.b.id] || PREV.b === B) return; const { b, id } = PREV; switchTo(b, { done: () => { if (id && S.cards[id]) { SEL = id; scheduleRender(); } } }); }

/* ---------- 左栏：接着做、替你记着、管多细 ---------- */
function renderMe() {
  const wall = MODE === 'wall', r = wall ? null : relOf(B), n = wall ? briefRows().top.length : 0, ck = live() ? (wall ? allBoards() : [B]).reduce((s, b) => s + inBoard(b, () => checkItems(wall).length), 0) : 0;
  setHTML($('#me-row'), (wall ? `<button class="me-a" data-me="brief" title="优先事项 B" data-why="建议的查看顺序及原因">${icon('tour')}<b>优先事项</b><span>${n ? `${n} 项` : '暂无'}</span>${icon('down')}</button>`
    : `<button class="me-a" data-me="st" title="关注级别" data-why="设定查看频率，以及 agent 何时需要确认">${icon(STANCE[r.st][1])}<b>${STANCE[r.st][0]}</b><span>${r.down ? `已搁置，${fmtThen(r.down.at, true)}提醒` : STANCE[r.st][2]}</span>${icon('down')}</button>`)
    + (ck ? `<button class="me-c" data-me="check" title="复核" data-why="尚未确认的决策，以及需要再次确认的事项">${icon('check2')}${ck}</button>` : ''));
  if (wall) { setHTML($('#brf'), `${icon('tour')}优先事项`); renderBrief(); }
  // 看全部时：最近停在哪几块，一点就接上
  const ms = wall ? allBoards().filter(b => b.mark && Date.now() - b.mark.t < 21 * DAY && !relOf(b).down).map(b => ({ b, m: b.mark, nm: inBoard(b, () => S.cards[b.mark.id] ? what(S.cards[b.mark.id]) : '') })).filter(x => x.nm || x.m.note).sort((a, b) => b.m.t - a.m.t).slice(0, 3) : [];
  $('#sec-cont').hidden = !ms.length; if (ms.length) setHTML($('#cont-list'), ms.map(({ b, m, nm }) => `<button class="ct0" data-cont="${b.id}"><span style="color:${projOf(b).color}">${solid(bIcon(b))}</span><span><b>${esc(b.name)}</b>${nm ? `<small>上次位置：「${esc(nm)}」</small>` : ''}${m.note ? `<q>${esc(m.note)}</q>` : ''}</span><time>${agoZh(m.t)}</time></button>`).join(''));
  const ks = (wall ? [...allBoards(), ...shelved()] : [B]).flatMap(b => inBoard(b, () => callsOf(S).filter(x => !callDue(S, x)).map(x => ({ b, x, nm: callName(S, x), when: callWhen(x) })))).sort((a, b) => (a.x.at || 9e15) - (b.x.at || 9e15));
  $('#sec-keep').hidden = !live(); setHTML($('#keep-list'), ks.slice(0, 6).map(({ b, x, nm, when }) => `<div class="kp" data-b="${b.id}" ${SHELF[b.id] ? `data-shelf="${b.id}"` : x.card ? `data-focus="${x.card}"` : ''}><span title="${x.mine ? '我的提醒' : '定时提醒'}">${icon(x.whole ? 'park' : x.mine ? 'owe' : 'later')}</span><p>${esc(nm)}<small>${when}${wall && !x.whole ? ' · ' + esc(b.name) : ''}</small></p><button class="mini" data-b="${b.id}" data-kend="${x.id}/done" title="已完成">${icon('check')}</button><button class="mini" data-b="${b.id}" data-kend="${x.id}/drop" title="取消提醒">${icon('x')}</button></div>`).join(''));
}
/* 随手记一句：“周五上午问财务”，听得出时间就到时候叫你 */
function keepLine(v) {
  v = v.trim(); if (!v) return; const w = parseWhen(v); if (!w) { say('请补充时间，例如“明天下午”'); return false; } const o = MODE === 'wall' ? allBoards().find(b => v.includes(b.name)) || B : B;
  inBoard(o, () => addCall({ text: w.rest || v, at: w.at, mine: true, id: null })); say(`已设置，${fmtThen(w.at)} 提醒`, () => undoOn(o)); renderPanel(); return true;
}
/* 到点了：出现在待处理最上面，别的看板的也会叫你 */
let CALLED = new Set(), CALLT = 0;
function tickCalls(now) {
  if (now - CALLT < 1000 || !STARTED) return; CALLT = now;
  if (!camAnim && !TD) for (const b of shelved()) if (inBoard(b, () => callsOf(S).some(x => callDue(S, x)))) onWall(b.id);   // 收起来的，到点了自己回来
  for (const b of allBoards()) inBoard(b, () => { for (const x of callsOf(S)) { const key = b.id + x.id + (x.at || ''), t = callDue(S, x); if (!t || CALLED.has(key)) continue; CALLED.add(key); WDIRTY = true; if (Date.now() - t < 5 * MIN) toast({ by: 'board', at: BG ? b.name : '', b, ic: x.mine ? 'owe' : 'later', c: 'var(--q)', title: x.mine ? '我的提醒' : '已到期', body: callName(S, x), urgent: 1, go: () => { const it = inBoard(b, () => inboxItems(S).find(i => i.cid === x.id)); if (b !== B) activate(b); openLens('todo', { cur: it ? todoKey(b, it) : ' ' }); } }); } });
  if (!$('#mkc').hidden && now > MKT && !$('#mkc').matches(':hover,:focus-within')) $('#mkc').hidden = true; renderPrev(); flushHeld(now);
}

/* ---------- 管多细：选一档；或者整块先放下 ---------- */
function paintStance() {
  const v = stanceOf(S), dn = downOf(S);
  $('#help').innerHTML = `<div class="hp st3"><header><h2>「${esc(B.name)}」的关注级别</h2><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><div class="st-g">${Object.entries(STANCE).map(([k, [t, ic, d, L]]) => `<button class="st-c${k === v ? ' on' : ''}" data-stance="${k}" aria-pressed="${k === v}">${icon(ic)}<b>${t}</b><span>${d}</span><ul>${L.map(x => `<li>${x}</li>`).join('')}</ul></button>`).join('')}</div><footer><span>${icon('park')}${dn ? `已搁置，${fmtThen(dn.at)}提醒` : '暂时搁置此看板'}</span>${dn ? `<button class="btn" data-down="0">${icon('undo')}立即恢复</button>` : whenPicks().filter(x => /早上|下周|一个月/.test(x[0])).map(([t, at]) => `<button class="btn" data-down="${at}">${t}</button>`).join('')}</footer></div>`; $('#help').hidden = false;
}
function openStance(b) { if (b && b !== B) activate(b); if (HELP) closeHelp(); closePop(); closeSwitch(); HELP = 'stance'; paintStance(); }

/* ---------- 少打扰：你正忙着就先攒着，闲下来再说 ---------- */
let QUIET = false, TYPED = 0; const HELD = [];
const busyNow = () => performance.now() - TYPED < 3500 || (DRAG && DRAG.moved) || TOUR || FF || (HELP && HELP !== true);
const holdIt = o => { const b = o.b || B, far = BG > 0 || b !== B || MODE === 'wall';   // BG：正在替后台的看板干活，那它就不是你眼前这块
  return busyNow() || (far && inBoard(b, () => !!downOf(S))) || (QUIET && far && !o.urgent); };
function flushHeld() {
  if (!HELD.length || busyNow()) return; const go = HELD.filter(o => !holdIt(o)); if (!go.length) return; for (const o of go) HELD.splice(HELD.indexOf(o), 1);
  if (go.length < 3) { go.forEach(showToast); return; } const f = go.find(o => o.urgent) || last(go); showToast({ ...f, title: `${go.length} 条新通知`, body: go.map(o => o.body).map(x => oneLine(x, 12)).slice(0, 3).join('、'), at: '', go: () => openLens('todo') });
}
function setQuiet(on) { QUIET = on; put('agent-board/quiet', on); WDIRTY = true; WAT = 0; say(on ? '已开启免打扰，其他看板仅提示紧急事项' : '已关闭免打扰'); if (!on) flushHeld(); }
