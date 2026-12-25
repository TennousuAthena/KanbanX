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
