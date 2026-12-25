/* =========================================================
   从哪开始。
   几块看板同时在跑，费脑子的不是做，是先看哪块。
   给一个顺序，每块一句理由，一次最多三块；再说清楚哪些现在可以不管。
   “看一圈”：照这个顺序一块块过，看完点“下一块”，有头有尾，不用自己来回找
   ========================================================= */
let BRIEF = null, ROUND = null, HERE_T = Date.now();   // BRIEF { gone }：正打开着；ROUND { ids, i }：正在一块块看；HERE_T：你最后一次动它
const BR_MAX = 3;

/* 这块为什么要看：只说最要紧的那一个理由 */
function whyLook(b) {
  const r = relOf(b), m = b.mark; if (r.down) return { b, r, w: 0, n: 0 };
  return inBoard(b, () => {
    const a = inboxItems(S), x = a[0], c = x && S.cards[x.id], nm = c ? `「${what(c)}」` : '', o = { b, r, n: a.length, id: c ? x.id : m && S.cards[m.id] ? m.id : null };
    if (x && x.k === 'call') return { ...o, w: 100, bad: 1, t: `${x.label}：${x.t}` };
    if (x && x.pr < 1) return { ...o, w: 90 - x.pr * 10 + Math.min(x.hold, 8), bad: 1, t: ({ question: `待决策：${nm}`, need: `待提供：${nm}`, failed: `${nm}出错`, stuck: `${nm}无进展` }[x.k] || x.label + nm) + (x.hold ? `，阻塞 ${x.hold} 项` : '') };
    if (r.late && r.n) return { ...o, w: 70, late: 1, t: updZh(r) };
    if (m && m.half) return { ...o, w: 60, id: S.cards[m.id] ? m.id : null, t: `未发送的内容：“${shortT(m.half, 16)}”` }; if (m && m.note && !m.read) return { ...o, w: 55, id: S.cards[m.id] ? m.id : null, t: `备注：“${shortT(m.note, 18)}”` };
    if (x) return { ...o, w: 40 - x.pr, t: { impact: `${nm}已修改，后续内容待确认是否重做`, suggest: `${nm}有一条建议`, assumption: `${nm}待确认`, reply: '有新的回复', result: `新结果${nm}` }[x.k] || x.label + nm };
    return { ...o, w: r.n ? 10 + Math.min(r.n, 9) : 0, t: r.n ? `${r.n} 处更新` : '' };
  });
}
const moreLook = x => [x.n > 1 || (x.n && x.late) ? `共 ${x.n} 项待处理` : '', !x.late && x.r.n && x.w >= 20 ? `${x.r.n} 处更新` : '', !x.late && x.r.gone > HOUR ? `上次查看 ${fmtDur(x.r.gone)}前` : ''].filter(Boolean).join(' · ');
function briefRows() { const a = allBoards().map(whyLook).sort((x, y) => y.w - x.w || y.r.gone - x.r.gone), top = a.filter(x => x.w >= 30).slice(0, BR_MAX), rest = a.filter(x => !top.includes(x)); return { top, some: rest.filter(x => x.w), none: rest.filter(x => !x.w) }; }
const lookName = x => x.b.name + (x.r.down ? `（${fmtThen(x.r.down.at, true)}提醒）` : '');
/* 离开了多久：别的看板里最近看过的那块，隔了多久 */
const FEW = 4, tending = () => allBoards().filter(b => { const r = relOf(b); return !r.down && r.st !== 'free'; }).length;   // 一个人通常顾得过来三四块
const goneAll = () => { const a = allBoards().map(b => relOf(b).gone).filter(g => g > HOUR / 2); return a.length ? Math.min(...a) : 0; };

function renderBrief() {
  const el = $('#away'), on = !!BRIEF && MODE === 'wall' && !LENS && STARTED; $('#brf').hidden = on || MODE !== 'wall' || !STARTED; if (!on) { el.hidden = true; return; }
  const { top, some, none } = briefRows(), many = tending(), lv = x => Math.floor(x.w / 20), drop = many > FEW ? [...none, ...some].filter(x => !x.r.down && x.r.st === 'reg' && x.b !== B).sort((x, y) => lv(x) - lv(y) || y.r.gone - x.r.gone)[0] : null, all = allBoards().reduce((n, b) => n + pending(b), 0); el.hidden = false; el.className = 'bk bk-w';
  setHTML(el, `<header><b>优先事项</b><span>${BRIEF.gone > HOUR ? `上次查看：${fmtSpan(BRIEF.gone)}前` : ''}</span><button class="mini" data-br="x" title="已知悉">${icon('x')}</button></header><div class="bk-b">`
    + (top.length ? `<ol class="br-l">${top.map((x, i) => { const d = moreLook(x); return `<li data-br="go" data-v="${x.b.id}"><i>${i + 1}</i><span style="color:${projOf(x.b).color}">${solid(bIcon(x.b))}</span><p><b>${esc(x.b.name)}</b><em class="${x.bad ? 'bad' : ''}">${esc(x.t)}</em>${d ? `<small>${d}</small>` : ''}</p>${icon('right')}</li>`; }).join('')}</ol>` : `<p class="br-0">暂无需要处理的事项</p>`)
    + (some.length ? `<p class="br-r">${icon('later')}<b>可稍后查看</b><span>${esc(some.map(lookName).join('、'))}</span></p>` : '') + (none.length ? `<p class="br-r">${icon('check')}<b>暂无更新</b><span>${esc(none.map(lookName).join('、'))}</span></p>` : '')
    + (drop ? `<div class="br-m">${icon('park')}<span>当前并行 ${many} 个看板，可暂时搁置「${esc(drop.b.name)}」</span><button class="btn" data-br="drop" data-v="${drop.b.id}">搁置至下周一</button></div>` : '')
    + `</div><footer>${top.length > 1 ? `<button class="btn on" data-br="round" title="依次查看" data-why="按此顺序逐个查看，完成后点击“下一个”">${icon('tour')}依次查看</button>` : ''}${all ? `<button class="btn" data-br="todo" title="待处理" data-why="仅处理待决策事项，不进入看板">${icon('inbox')}逐项处理 ${all}</button>` : ''}</footer>`);
}
function openBrief(gone) { BRIEF = { gone: gone || goneAll() }; renderAway(); }
function briefDo(k, id) {
  if (k === 'open') { if (BRIEF) { BRIEF = null; renderAway(); } else openBrief(); return; }
  if (k === 'drop') { putDown(BOARDS[id], whenPicks().find(x => x[0] === '下周一')[1]); refreshWall(performance.now()); renderAway(); return; }
  BRIEF = null; renderAway(); if (k === 'go') goLook(BOARDS[id]); if (k === 'round') startRound(); if (k === 'todo') openLens('todo', { cur: ' ' });
}

/* ---------- 看一圈 ---------- */
function goLook(b, done) { if (!b) return; const id = whyLook(b).id; switchTo(b, { card: id, done }); }
function startRound() { const ids = briefRows().top.map(x => x.b.id); if (!ids.length) { say('暂无需要处理的事项'); return; } ROUND = { ids, i: 0 }; goLook(BOARDS[ids[0]], renderPrev); }
function nextRound() {
  const R = ROUND; if (!R) return; R.i++; while (R.i < R.ids.length && !BOARDS[R.ids[R.i]]) R.i++;
  if (R.i < R.ids.length) { goLook(BOARDS[R.ids[R.i]], renderPrev); return; }
  const n = R.ids.length; ROUND = null; goWall(); say(`已查看 ${n} 个看板`);
}
const roundOn = () => !!ROUND && MODE === 'board' && B.id === ROUND.ids[ROUND.i];

/* ---------- 人在不在：十分钟没动过，再动就算回来了。页面开着、人走开了，也一样 ---------- */
function stillHere() {
  const t = Date.now(), gap = t - HERE_T; HERE_T = t; if (gap < 10 * MIN || !STARTED || BG) return; const t0 = t - gap;
  if (MODE === 'board' && live() && !LENS && !EDIT) {
    if (!B.mark || B.mark.t < t0 - MIN) B.mark = { t: t0, k: LOG.reduce((a, e, i) => e.t <= t0 ? i : a, 0), id: markCard(t0 - HOUR), half: CH.q.trim(), note: '' };
    BACK = AWAY = null; checkAway(B);
  } else if (MODE === 'wall' && gap > 3 * HOUR) openBrief(gap);
}
