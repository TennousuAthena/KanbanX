/* --- 06-panels.js --- */
/* =========================================================
   第 3 部分：左栏、顶部、右侧抽屉、时间轴、提示
   ========================================================= */
const INBOX_CACHE = new WeakMap();
function inboxItems(s) {
  const rev = s._rev || 0, min = Math.floor(Date.now() / 10000), ix = idxOf(s);
  const hit = INBOX_CACHE.get(s);
  if (hit && hit.rev === rev && hit.min === min && hit.rv === READ_VER && hit.lv === LANE_VER) return hit.out;
  const out = [];
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.kind === 'question' && c.status === 'open') out.push(c.need ? { id, pr: 0, k: 'need', ic: 'need', label: '待提供', t: c.title, at: c.at, who: [agentOf(c) || c.by] } : { id, pr: 0, k: 'question', ic: 'question', label: '待决策', t: c.title, at: c.at, who: c.stuck || [c.by] });
    if (c.kind === 'activity' && c.status === 'failed') out.push({ id, pr: 0.5, k: 'failed', ic: 'failed', label: '出错', t: c.title, at: c.upd, who: [agentOf(c)], q: [['retry', '1', '重试', 'again']] });
    if (c.kind === 'activity' && c.status === 'running' && c.quietAt && !(s.meta[agentOf(c)] || {}).paused) out.push({ id, pr: 0.6, k: 'stuck', ic: 'eta', label: '无进展', t: c.title, at: c.quietAt, who: [agentOf(c)], q: [['nudge', '1', '催办', 'play']] });
    if (c.impact) out.push({ id, pr: 1, k: 'impact', ic: 'warn', label: `影响 ${c.impact.ids.length} 张`, t: c.title, at: c.impact.at, n: c.impact.ids.length, q: [['impact', 'redo', '重做', 'again'], ['impact', 'skip', '忽略', 'x']] });
    if (c.suggest) out.push({ id, pr: 2, k: 'suggest', ic: 'suggest', label: '建议', t: `${FIELD_ZH[c.suggest.field]} + ${addedText(c[c.suggest.field], c.suggest.value)}`, at: c.suggest.at, who: [c.suggest.by], q: [['sg', '1', '采纳', 'check'], ['sg', '0', '忽略', 'x']] });
    if (c.kind === 'assumption' && c.status === 'open') out.push({ id, pr: 3, k: 'assumption', ic: 'assumption', label: '假设', t: c.title, at: c.at, who: [c.by], q: [['assume', '1', '确认', 'check'], ['assume', '0', '否决', 'x']] });
    if (c.kind === 'assumption' && c.status === 'rejected' && !(ix.openThreadsByCard.get(id) || []).some(t => last(t.msgs).by === 'user')) out.push({ id, pr: 3, k: 'assumption', ic: 'ask', label: '待说明调整方式', t: c.title, at: c.upd, who: [c.by] });
    if (c.kind === 'result' && c.review === 'pending' && !c.stale && !(ix.openThreadsByCard.get(id) || []).some(t => AGENT_IDS.includes(t.to) && last(t.msgs).by === 'user')) out.push({ id, pr: 5, k: 'result', ic: 'result', label: '新结果', t: c.title, at: c.upd, who: [c.by], q: [['review', 'ok', '认可', 'check'], ['review', 'ask', '追问', 'ask']] });
  }
  for (const t of unreadBack(s)) if (asksBack(t)) {
    const m = last(t.msgs); out.push({ id: t.card, lane: t.lane, tid: t.id, pr: 4, k: 'reply', ic: 'ask', label: '待回复', t: m.text, at: m.at, who: [m.by] });
  }
  for (const x of ix.callsAll) { const t = callDue(s, x); if (t) out.push({ id: x.card, cid: x.id, pr: -1, k: 'call', ic: x.whole ? 'park' : x.mine ? 'owe' : 'later', label: x.mine ? '我的提醒' : '已到期', t: callName(s, x), at: t, who: [], q: [['called', 'done', '已完成', 'check']] }); }
  const g = graphOf(s); for (const it of out) { const x = it.id && g.by[it.id]; it.hold = x ? x.out.length : 0; }
  out.sort((a, b) => a.pr - b.pr || b.hold - a.hold || a.at - b.at);
  INBOX_CACHE.set(s, { rev, min, rv: READ_VER, lv: LANE_VER, out });
  return out;
}
const LEGEND = [['goal', '目标', '--goal'], ['constraint', '约束', '--con'], ['decision', '决策', '--dec'], ['question', '待决策', '--q'], ['assumption', '假设', '--asm'], ['activity', '进行中', '--act'], ['result', '结果', '--res'], ['done', '已完成', '--done'], ['plan', '待开始', '--done'], ['note', '便签', '--asm']];

/* 一条待处理；b 有值时是在“全部看板”里，右上角写看板名 */
function inboxHTML(it, on, b) {
  const at = b ? `data-b="${b.id}" ` : '';
  return `<div class="ib k-${it.k}${LENS && LENS.cur === todoKey(b || B, it) ? ' cur' : ''}" data-key="${esc(todoKey(b || B, it))}" ${at}${it.cid ? `data-cid="${it.cid}"` : it.tid ? `data-open="${it.tid}"` : `data-focus="${it.id}"`}><span class="kd" title="${it.label}">${icon(it.ic)}</span><div class="ib-m"><div class="ib-t">${esc(it.t)}</div><div class="ib-s">${(it.who || []).map(a => av(a, true)).join('')}${it.n ? `<span>影响 ${it.n} 张</span>` : it.hold ? `<span class="ib-h">阻塞 ${it.hold} 项</span>` : ''}<span>${b ? icon(bIcon(b)) + esc(b.name) : since(it.at)}</span></div></div>`
    + (it.q && on ? `<div class="ib-q">${it.q.map(q => `<button ${at}${it.cid ? `data-kend="${it.cid}/done"` : `data-act="${q[0]}" data-v="${q[1]}" data-id="${it.id}"`} class="${q[3] === 'x' ? 'no' : q[3] === 'check' ? 'yes' : ''}" title="${q[2]}">${icon(q[3])}</button>`).join('')}</div>` : '') + '</div>';
}
const ST = { run: ['st-run', '进行中', 'load'], wait: ['st-wait', '等待决策', 'question'], blocked: ['st-blocked', '等待中', 'wait'], idle: ['st-idle', '空闲', 'idle'], off: ['st-off', '已暂停', 'paused'], fail: ['st-fail', '出错', 'failed'], stuck: ['st-wait', '无进展', 'eta'], ext: ['st-blocked', '等待外部', 'ext'] };
function agentHTML(a, st, on) {
  const [cls, t, ic] = ST[st.state];
  const away = LIVE && live() && !lvOn(a), why = away && ['run', 'stuck', 'idle'].includes(st.state);
  return `<div class="ag${away ? ' away' : ''}" data-focus="${st.card || ''}">${av(a, false, '', MOOD_OF[st.state])}<div class="ag-main"><div class="ag-n">${esc(nameOf(a))}</div>${st.text ? `<div class="ag-t" title="${esc(st.text)}">${esc(st.text)}</div>` : ACTORS[a].job ? `<div class="ag-t kl">${esc(ACTORS[a].job)}</div>` : ''}</div>`
    + (on ? `<div class="ag-acts"><button class="ib-btn" data-lact="comment" data-lane="${a}" title="留言">${icon('comment')}</button><button class="ib-btn" data-lact="pause" data-lane="${a}" title="${V.meta[a].paused ? '继续' : '暂停'}">${icon(V.meta[a].paused ? 'play' : 'pause')}</button></div>` : '')
    + `<span class="st ${why ? 'st-off' : cls}" title="${why ? '离线' : t}">${icon(why ? 'moon' : ic, st.state === 'run' && !why ? 'spin' : '')}</span></div>`;
}
const resultsToday = s => inDay('d0', s).res;
/* 顶部中间：几种摆法。数字随时在变，点了就换过去 */
const pillsHTML = (run, stuck, todo, res, know) => [['board', 'wall', '白板', '', ''], ['run', 'activity', '进行中', run, run ? 'go' : ''], ['stuck', '卡住', '阻塞', stuck, stuck ? 'bad' : ''], ['todo', 'inbox', '待处理', todo, todo ? 'hot' : know ? 'know' : ''], ['res', 'result', '今日结果', res, res ? 'res' : '']].map(([k, i, t, n, cls], j) => `<button class="pill ${cls}${k === 'todo' && know ? ' dot' : ''}" data-lens="${k}" title="${k === 'board' ? '返回白板' : t}${j ? ' ' + j : ''}"${k === 'todo' && know ? ` data-why="另有 ${know} 项知会"` : ''}>${icon(i)}<span>${t}</span>${k === 'board' ? '' : `<b>${n}</b>`}</button>`).join('');
/* 要你知道的，左栏只写一句；全文在卡片上，也能打开一页看完 */
const KN_MAX = 3;
function knowList(rows) {
  const n = rows.length; $('#sec-know').hidden = !n; if (!n) return; setText($('#know-count'), n);
  setHTML($('#know-list'), rows.slice(0, n > KN_MAX ? KN_MAX - 1 : KN_MAX).map(({ n, b }) => { const at = b ? `data-b="${b.id}" ` : ''; return `<div class="kw" ${at}${n.tid ? `data-open="${n.tid}"` : n.card ? `data-focus="${n.card}"` : 'data-lens="know"'}><span title="${tellName(n)}">${icon(n.k)}</span><p><b>${tellName(n)}</b>${esc(oneLine(n.tid ? mdPlain(n.text) : firstSay(n.text)[0], 44))}</p><button class="mini" ${at}data-told="${n.id}" data-v="ok" title="已知悉">${icon('check')}</button></div>`; }).join('') + (n > 1 ? `<button class="ib-all kn-a" data-lens="know">${icon('tell')}${n > KN_MAX ? `其余 ${n - KN_MAX + 1} 项，` : ''}查看全部${icon('go')}</button>` : ''));
}
const none = (i, t) => `<div class="none">${icon(i)}${t}</div>`, EMPTY_INBOX = none('idle', '暂无待处理事项') + note('新的提问、假设和结果将显示在此处');
/* 事情太多时左栏只放最急的几件，其余进“待处理”一件件过，不把下面的 agent 挤走 */
const IB_MAX = 5, moreInbox = n => n > IB_MAX ? `<button class="ib-all" data-lens="todo">${icon('inbox')}其余 ${n - IB_MAX + 1} 项，逐项处理${icon('go')}</button>` : '';
function renderInbox() {
  const items = inboxItems(V), on = live(), other = elsewhere();
  const cnt = $('#inbox-count'); setText(cnt, items.length); cnt.classList.toggle('zero', !items.length);
  setHTML($('#inbox-list'), (items.length > IB_MAX ? items.slice(0, IB_MAX - 1) : items).map(it => inboxHTML(it, on)).join('') + moreInbox(items.length) || EMPTY_INBOX);
  $('#ib-rest').hidden = !other && !QUIET; $('#ib-more').hidden = false; setHTML($('#ib-more'), `${icon('wall')}其他看板<b>${other || ''}</b>`); setHTML($('#ib-hush'), icon(QUIET ? 'hush' : '提醒')); $('#ib-hush').classList.toggle('on', QUIET); renderMe();
  const sts = AGENT_IDS.map(a => [a, agentState(V, a)]);
  setHTML($('#agent-list'), sts.map(([a, st]) => agentHTML(a, st, on)).join(''));
  const num = {}; for (const id in V.cards) { const k = legendKey(V.cards[id]); num[k] = (num[k] || 0) + 1; }
  setHTML($('#legend'), LEGEND.map(([k, t, c]) => `<button class="lg${FILTER === k ? ' on' : ''}" data-leg="${k}" title="仅显示${t}"><span style="color:var(${c})">${icon(k)}</span>${t}<em>${num[k] || ''}</em></button>`).join(''));
  const res = resultsToday(V), runs = sts.filter(x => x[1].state === 'run'), tl = knowOf(V); knowList(on ? tl.map(n => ({ n })) : []);
  setHTML($('#lines'), `${icon('rel')}<span>${LINES ? '始终显示关联' : '悬停时显示关联'}</span><i></i>`); $('#lines').classList.toggle('on', LINES);
  setHTML($('#pills'), pillsHTML(runs.length, graphOf(V).stuck.size, items.length, res.length, tl.length)); pillsOn();
  setText($('#cmt-n'), Object.values(V.threads).filter(t => t.status === 'open' && !t.gone && !t.cardGone && !mates(t)).length || '');
}

/* ---------- 右侧抽屉 ---------- */
let DTAB = 'detail', CALLS_SEEN = 0;
const drawerOpen = () => $('#drawer').classList.contains('open');
function openDrawer(tab) {
  DTAB = tab || DTAB;
  $('#drawer').classList.add('open'); $('#drawer').classList.toggle('wide', DTAB === 'agent' || DTAB === 'file'); $('#drawer').classList.toggle('talk', DTAB === 'chat'); $('.dr-tab[data-dr=file]').hidden = !DOC;
  $$('.dr-tab').forEach(b => b.classList.toggle('on', b.dataset.dr === DTAB));
  $$('.dr-pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + DTAB));
  $$('#topbar [data-dr]').forEach(b => b.classList.toggle('on', b.dataset.dr === DTAB));
  renderDrawer(true);
  setTimeout(() => { minimapDirty = true; }, 300);
}
function closeDrawer() {
  if (DTAB === 'chat') { peek([]); $('#chto').hidden = true; }
  $('#drawer').classList.remove('open');
  $$('#topbar [data-dr]').forEach(b => b.classList.remove('on'));
  setTimeout(() => { minimapDirty = true; }, 300);
}
function renderDrawer(force) {
  if (!drawerOpen()) return;
  ({ chat: renderChat, detail: renderDetail, cmts: renderCmts, agent: renderSummary, calls: renderCalls, file: renderFile })[DTAB](force);
}
const msgHTML = m => `<div class="msg">${av(m.by, true)}<div class="mt"><b>${nameOf(m.by)}</b>${fmtShort(m.at)}</div><div class="mb md">${md(m.text)}</div></div>`;
/* 一次修改改了什么：旧字划掉、新字标出 */
function changeHTML(e) {
  return editFields(e).map(f => LIST_GET[f] ? `${FIELD_ZH[f]}　${esc(listDiff(e.before && e.before[f], e.patch[f], LIST_GET[f]))}` : `${FIELD_ZH[f]}　${diffHTML(e.before && e.before[f], e.patch[f])}`).join('<br>');
}
function renderDetail() {
  const p = $('#pane-detail'), c = SEL && V.cards[SEL];
  if (!c) { setHTML(p, none('info', '未选择卡片')); return; }
  const [ik, label] = kindInfo(c), on = live(), rich = t => t ? `<div class="md">${md(t)}</div>` : '', row = (i, k, v) => v ? `<dt title="${k}">${icon(i)}${word(k)}</dt><dd>${v}</dd>` : '', sec = (i, t, h) => `<div class="dr-sec"><h4>${icon(i)}${t}</h4>${h}</div>`;
  const rels = relRows(V, c.id, on), said = Object.values(V.tells).filter(n => n.card === c.id).sort((a, b) => b.at - a.at);
  const hist = c.hist.filter(i => LOG[i] && (on || i <= HIST)).slice().reverse().map(i => {
    const e = LOG[i], d = e.type === 'edit' ? changeHTML(e) : ['link', 'unlink', 'comment', 'relane', 'suggest'].includes(e.type) || (e.type === 'update' && e.patch.progress != null && !e.patch.status) ? esc(describe(e)[1]) : '';
    return `<div class="hi"><span class="hi-i" title="${verb(e)}">${icon(verbIc(e))}</span><div>${av(e.by, true)}<b>${verb(e)}</b><time>${fmtWhen(e.t)}</time>${d ? `<p>${d}</p>` : ''}</div></div>`;
  }).join('');
  const ts = threadsOf(V, c.id);
  setHTML(p, `<div class="card-hd" style="--acc:var(${kindVar(c)});--tint:var(--hover)">${kd(ik, label)}${av(isTask(c) ? agentOf(c) || c.by : c.owner || c.by, true)}</div>
    ${c.kind === 'note' ? noteFull(c) : `<div class="title" style="font-size:18px">${esc(c.title)}</div>${stripHTML(c)}`}${note(WHY[label] || '')}
    ${on ? `<div class="dr-acts"><button class="btn" data-act="edit" data-id="${c.id}">${icon('edit')}编辑</button><button class="btn" data-act="thread" data-whole="1" data-id="${c.id}">${icon('comment')}评论</button></div>` : ''}
    <div class="dr-sec"><dl class="kv">${row('body', '说明', rich(c.summary || c.body))}${row('out', '原文', c.out ? outHTML(c) : '')}${row('checked', '核对', rich(c.checked))}${row('doubt', '存疑', rich(c.doubt))}${row('crit', '标准', rich(c.crit))}${row('why', '理由', rich(c.why))}${row('context', '背景', rich(c.context))}${row('mind', '注意', rich(c.mind))}${row('rejected', '未选', esc((c.rejected || []).join('、')))}${row('sub', '备注', rich(c.sub))}${row('failed', '错误', c.error ? `<code>${esc(c.error)}</code>` : '')}${row('origin', '来自', esc(c.origin || ''))}${row('created', '创建', fmtWhen(c.at))}${c.upd !== c.at ? row('updated', '更新', fmtWhen(c.upd)) : ''}${row('used', '用时', c.finished && c.started ? fmtDur(c.finished - c.started) : '')}${row('calls', '命令', c.tool ? `<span class="file">${esc(c.tool)}</span>` : '')}</dl></div>
    ${c.detail ? `<details class="dr-sec tech"><summary>${icon('calls')}技术细节</summary><div class="md">${md(c.detail)}</div></details>` : ''}
    ${c.steps && c.steps.length ? sec('steps', '步骤', `<ul class="steps">${c.steps.map(s => `<li class="${s.s}">${s.s === 'done' ? solid('done') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? solid('failed') : icon('plan')}${esc(s.t)}</li>`).join('')}</ul>`) : ''}
    ${said.length ? sec('tell', '知会记录', said.map(n => `<div class="tl"><div class="tl-h">${icon(n.k)}<b>${TELL[n.k][0]}</b>${av(n.by, true)}<span class="when">${fmtWhen(n.at)}</span></div><p>${para(n.text)}</p>${n.st === 'new' && on ? `<div class="acts">${tellBtns(n)}</div>` : ''}</div>`).join('')) : ''}
    ${rels ? sec('rel', '关联', `<div class="rl-b">${rels}</div><button class="btn" data-tale="${c.id}">${icon('rel')}上下游</button>`) : ''}
    ${ts.length ? sec('comment', '评论', ts.map(ctHTML).join('')) : ''}
    ${sec('history', '历史', `<div class="hist">${hist}</div>`)}`);
}
function ctHTML(t) {
  const c = t.card && V.cards[t.card];
  return `<div class="ct${t.status === 'open' ? '' : ' closed'}" data-open="${t.id}"><div class="ct-h">${c ? icon(kindInfo(c)[0]) : ''}${esc(c ? shortT(c.title || c.text, 18) : V.meta[t.lane] ? V.meta[t.lane].title : '')}${t.label ? `<span class="at">${esc(t.label)}</span>` : ''}</div>${t.msgs.slice(-3).map(msgHTML).join('')}</div>`;
}
function renderCmts() {
  const all = Object.values(V.threads).filter(t => !t.gone && !t.cardGone).sort((x, y) => last(y.msgs).at - last(x.msgs).at), a = all.filter(t => !mates(t)), M = all.filter(mates), o = a.filter(t => t.status === 'open'), d = a.filter(t => t.status !== 'open');
  setHTML($('#pane-cmts'), (o.length ? o.map(ctHTML).join('') : none('comment', '暂无评论')) + (d.length ? `<div class="dr-sec"><h4>${icon('done')}已解决 ${d.length}</h4>${d.map(ctHTML).join('')}</div>` : '') + (M.length ? `<details class="tech"><summary>agent 之间 ${M.length}</summary>${note('agent 之间的协调信息，无需处理')}${M.map(ctHTML).join('')}</details>` : ''));
}
const TOOLS = [['board_open', '启动', 'open'], ['board_plan', '安排任务', 'task'], ['board_update', '更新进度', 'activity'], ['board_result', '提交结果', 'result'], ['board_ask', '提问', 'question'], ['board_wait', '等待决策', 'wait'], ['board_decide', '记录决策', 'decision'], ['board_tell', '知会', 'tell'], ['board_reply', '回复', 'comment'], ['board_read', '查看详情', 'summary']];
function renderCalls(force) {
  const rows = [];
  for (let i = live() ? LOG.length - 1 : HIST; i >= 0 && rows.length < 160; i--) {
    const e = LOG[i], d = describe(e)[1]; if (['link', 'ack'].includes(e.type) && AGENT_IDS.includes(e.by)) continue;   // 顺带连的线、读过的记号，不单独占一行
    rows.push(`<div class="call${i >= CALLS_SEEN && !force ? ' new' : ''}"><time>${fmtSec(e.t)}</time>${av(e.by, true)}<div><b class="cv">${icon(verbIc(e))}${verb(e)}</b><div class="cd">${esc(d)}</div></div></div>`);
  }
  CALLS_SEEN = LOG.length;
  setHTML($('#pane-calls'), `<div class="dr-sec">${note('按时间倒序显示各方操作')}${rows.join('')}</div><details class="tech"><summary>agent 用的工具</summary><div class="tools-list">${TOOLS.map(([a, b, i]) => `<span>${icon(i)}</span><code>${a}</code><span>${b}</span>`).join('')}</div></details>`);
}

/* ---------- 时间轴回放 ---------- */
let PLAY = null;
function renderTimeline() {
  const r = $('#tl-range');
  r.max = Math.max(0, LOG.length - 1); r.value = live() ? r.max : HIST;
  setText($('#tl-label'), live() ? '现在' : fmtWhen(LOG[HIST].t));
  const n = Math.max(1, LOG.length - 1), T = []; LOG.forEach((e, i) => { const k = e.type === 'update' && e.op === 'answer' ? ['--dec', '决策 ' + e.patch.title] : e.type === 'place' && e.card.kind === 'decision' ? ['--dec', '决策 ' + e.card.title] : e.type === 'place' && e.card.kind === 'result' ? ['--res', '结果 ' + e.card.title] : e.type === 'update' && e.patch.status === 'failed' ? ['--warn', '出错 ' + S.names[e.id]] : null; if (k) T.push([i, ...k]); });
  setHTML($('#tl-ticks'), T.slice(-80).map(([i, c, t]) => `<i data-at="${i}" title="${esc(shortT(t, 22))}" data-why="${fmtWhen(LOG[i].t)}" style="left:${(i / n * 100).toFixed(2)}%;--c:var(${c})"></i>`).join(''));
}
function enterHistory(k) {
  k = clamp(k | 0, 0, LOG.length - 1);
  if (k >= LOG.length - 1 && !PLAY) { exitHistory(); return; }
  if (live()) { if (EDIT) commitEdit(); closePop(); endTour(); }
  HIST = k; V = project(k);
  $('#app').classList.add('history');
  const e = LOG[k], id = e.type === 'link' || e.type === 'unlink' ? e.from : e.id || (e.card && e.card.id) || (S.threads[e.tid] || {}).card, c = id && (V.cards[id] || S.cards[id]);
  $('#hb-text').innerHTML = `${icon('history')}${fmtWhen(e.t)}${av(e.by, true)}${icon(verbIc(e))}${verb(e)}${c ? ' ' + esc(shortT(c.short || c.title || c.text, 14)) : ''}`;
  $('#history-banner').hidden = false;
  scheduleRender();
}
function exitHistory() {
  stopPlay(); HIST = null; V = S;
  $('#app').classList.remove('history'); $('#history-banner').hidden = true;
  scheduleRender();
}
function stopPlay() { if (PLAY) { clearInterval(PLAY); PLAY = null; $('#tl-play').innerHTML = solid('play'); } }
function togglePlay() {
  if (PLAY) { stopPlay(); return; }
  let k = live() ? 0 : HIST; if (k >= LOG.length - 1) k = 0;
  $('#tl-play').innerHTML = solid('pause');
  PLAY = -1; enterHistory(k); fitAll(500);
  PLAY = setInterval(() => { if (live() || HIST >= LOG.length - 1) exitHistory(); else enterHistory(HIST + 1); }, 240);
}

/* ---------- 提示：右上角是 agent 的消息，底部是你刚做的操作 ---------- */
/* 你正忙着就先攒着，闲下来再弹 */
function toast(o) { if (holdIt(o)) { HELD.push(o); if (HELD.length > 30) HELD.shift(); } else showToast(o); }
function showToast(o) {
  const el = document.createElement('div');
  el.className = 'toast'; el.style.setProperty('--c', o.c);
  el.innerHTML = `<div class="tt"><span class="kd" style="--acc:var(--c)">${icon(o.ic)}</span>${o.title}${av(o.by, true)}${o.at ? `<span class="at-b">${icon(bIcon(o.b))}${esc(o.at)}</span>` : ''}<button class="mini" data-x title="关闭">${icon('x')}</button></div><div class="tb"><span>${esc(shortT(o.body, 46))}</span><button class="btn icon" data-go title="查看">${icon('go')}</button></div>`;
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.querySelector('[data-x]').onclick = kill;
  el.querySelector('[data-go]').onclick = () => { kill(); o.go(); };
  $('#toasts').prepend(el);
  setTimeout(kill, 8000);
  $$('.toast').slice(3).forEach(x => x.remove());
}
let SAY_T = 0;
let SAY_UNDO = null;
function say(text, canUndo) {
  if (BG) return;
  const b = B; SAY_UNDO = typeof canUndo === 'function' ? canUndo : () => { if (BOARDS[b.id]) undoOn(b); };   // 哪怕已经换了看板，撤的也是当时那件事
  const el = $('#say');
  el.innerHTML = `<span>${esc(text)}</span>${canUndo ? `<button data-undo="1">${icon('undo')}撤销</button>` : ''}`;
  el.hidden = true; void el.offsetWidth; el.hidden = false;
  clearTimeout(SAY_T); SAY_T = setTimeout(() => { el.hidden = true; }, canUndo ? 5200 : 2200);
}
/* 又做了别的事，上一条提示里的“撤销”就过时了：再点会撤错，先收起来 */
function sayStale() { const el = $('#say'); if (el && !el.hidden && el.querySelector('[data-undo]')) { clearTimeout(SAY_T); el.hidden = true; } }
LISTENERS.push(e => {
  if (SEEDING || !AGENT_IDS.includes(e.by)) return;
  const b = B, at = BG ? b.name : '', base = { by: e.by, at, b }, card = id => () => (b === B && MODE === 'board' ? focusCard(id) : switchTo(b, { card: id }));
  if (e.type === 'place') {
    const c = e.card;
    if (c.kind === 'question') toast({ ...base, ic: 'question', c: 'var(--q)', title: '提问', body: c.title, go: card(c.id) });
    if (c.kind === 'result' && !BG) toast({ ...base, ic: 'result', c: 'var(--res)', title: '新结果', body: c.title, go: card(c.id) });   // 后台看板只在要你拍板时打扰
    if (c.kind === 'assumption' && !BG) toast({ ...base, ic: 'assumption', c: 'var(--asm)', title: '假设', body: c.title, go: card(c.id) });
  }
  if (e.type === 'tell' && !e.mute && !BG) toast({ ...base, ic: e.k, c: 'var(--ink2)', title: TELL[e.k][0], body: mdPlain(firstSay(e.text)[0]), go: e.id ? card(e.id) : () => openLens('know') });
  if (e.type === 'suggest' && !BG) toast({ ...base, ic: 'suggest', c: 'var(--act)', title: '建议', body: addedText(S.cards[e.id] && S.cards[e.id][e.field], e.value), go: card(e.id) });
  if (e.type === 'comment') {
    const t = S.threads[e.tid];
    if (!BG && threadShown(t)) setRead(t.id, t.msgs.length);
    else toast({ ...base, ic: 'comment', c: 'var(--ink2)', title: '回复', body: e.text, go: () => (b === B && MODE === 'board' ? openTid(t.id) : switchTo(b, { card: t.card, done: () => openTid(t.id) })) });
  }
});

/* --- 06b-reader.js --- */
/* =========================================================
   右侧抽屉里“读”的部分：摘要和文件
   摘要是一页 Markdown，agent 开工先读它；人看的是同一份，只是排好了版，提到的卡片能点过去
   ========================================================= */
const mdLink = (c, t) => `[${String(t || c.title || mdPlain(c.text) || '未命名').replace(/[[\]\n]/g, ' ').trim()}](#${c.id})`;
const oneLine = (t, n = 160) => shortT(mdPlain(t), n);
const SUM_CACHE = new WeakMap();
function agentSummary(s) {
  const rev = s._rev || 0, upto = live() ? LOG.length - 1 : HIST, min = Math.floor(nowView() / 60e3), hit = SUM_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER && hit.upto === upto && hit.min === min) return hit.text;
  const C = Object.values(s.cards), L = [], H = t => L.push('', '## ' + t, ''), tail = t => (t ? '：' + oneLine(t) : ''), nm = id => (s.cards[id] ? mdLink(s.cards[id], shortT(s.names[id], 18)) : shortT(s.names[id] || '已删除', 18));
  const goal = C.find(c => c.kind === 'goal'), by = k => C.filter(c => c.kind === k), cell = t => String(t || '').replace(/\|/g, '/');
  L.push('# ' + (goal ? goal.title : '尚未设定目标'), '');
  if (goal && (goal.body || goal.crit)) L.push(...[goal.body && '> ' + oneLine(goal.body, 300), goal.crit && '> **标准**：' + oneLine(goal.crit, 300)].filter(Boolean), '');
  L.push(`更新于 ${fmtWhen(nowView())}`);
  // 你动过的地方放最前面，agent 先看这个
  const mine = [];
  for (let i = upto; i >= 0 && mine.length < 8; i--) {
    const e = LOG[i]; if (e.by !== 'user' || !['edit', 'relane', 'remove', 'lane', 'suggestion', 'update'].includes(e.type) || (e.type === 'update' && !['pause', 'resume', 'redo', 'reject'].includes(e.op)) || (e.type === 'edit' && !editFields(e).length)) continue;
    if (nowView() - e.t > 6 * 3600e3) break;
    const f = e.type === 'edit' ? editFields(e).map(k => LIST_GET[k] ? `${FIELD_ZH[k]} ${listDiff(e.before && e.before[k], e.patch[k], LIST_GET[k])}` : `${FIELD_ZH[k]} ${oneLine(e.before && e.before[k] || '无内容', 20)} → ${oneLine(e.patch[k], 30)}`).join('；') : '';
    mine.push(`- ${fmtClock(e.t)} **${verb(e)}** ${e.type === 'lane' ? s.meta[e.lane] ? s.meta[e.lane].title : '' : nm(e.id)}${f ? '，' + f : ''}`);
  }
  if (mine.length) { H('用户近期修改'); L.push(...mine); }
  const ts = Object.values(s.threads).filter(t => t.status === 'open' && !t.gone && !t.cardGone && last(t.msgs).at > nowView() - 3 * DAY);
  if (ts.length) { H('未解决的评论'); ts.slice(-10).forEach(t => L.push(`- ${t.card ? nm(t.card) : s.meta[t.lane] ? s.meta[t.lane].title : ''}${t.label ? '（' + t.label + '）' : ''}：${oneLine((t.msgs.filter(m => m.by === 'user').pop() || t.msgs[0]).text, 60)}${last(t.msgs).by === 'user' && t.to ? `，**待${nameOf(t.to)}回复**` : ''}`)); }
  const rules = s.lanes.anchor.map(id => s.cards[id]).filter(c => c && c.kind === 'constraint');   // 按你排的先后
  if (rules.length) { H('约束'); rules.forEach(c => L.push(`- ${mdLink(c)}${tail(c.why)}`)); }
  if (s.stance) { H('关注级别'); L.push(`- **${STANCE[stanceOf(s)][0]}**：${STANCE[stanceOf(s)][2]}`, ...STANCE[stanceOf(s)][3].slice(0, 2).map(x => '- ' + x)); }
  { const g = Object.values(s.cards).find(c => c.kind === 'goal'), X = critsOf(g).map(t => [t, critState(s, t)]).filter(x => x[1]); if (X.length) { H('目标标准'); X.forEach(([t, x]) => L.push(`- ${t}：${x.t}`)); } }
  { const X = callsOf(s).filter(x => x.mine); if (X.length) { H('用户的提醒事项'); X.forEach(x => L.push(`- ${callWhen(x)}：${callName(s, x)}`)); } }
  const ds = by('decision').sort((a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at)), on = ds.filter(c => c.status !== 'superseded'), off = ds.filter(c => c.status === 'superseded');
  if (ds.length) {
    H('决策'); on.slice(0, 12).forEach(c => L.push(`- ${mdLink(c)}${tail(c.why)}${c.rejected && c.rejected.length ? `。未采用：${c.rejected.map(x => oneLine(x, 16)).join('、')}` : ''}`));
    if (on.length > 12) L.push(`- 另有 ${on.length - 12} 条较早的记录，可按需查询`);
    off.slice(0, 6).forEach(c => L.push(`- ~~${mdLink(c)}~~ 已作废${s.cards[c.supersededBy] ? '，已改为 ' + mdLink(s.cards[c.supersededBy]) : ''}`));
  }
  const qs = by('question').filter(c => c.status === 'open');
  if (qs.length) { H('待用户决策'); L.push('> 请勿代替用户决定。', ''); qs.forEach(c => { L.push(`- **${mdLink(c)}**`); c.options.forEach((o, i) => L.push(`  ${i + 1}. ${oneLine(o.label, 40)}${o.rec ? '（推荐）' : ''}${tail(o.detail)}`)); }); }
  const as = by('assumption'), wait = as.filter(c => c.status !== 'confirmed'), ok = as.filter(c => c.status === 'confirmed');
  if (as.length) { H('假设'); [...wait, ...ok.slice(-6)].forEach(c => L.push(`- [${c.status === 'confirmed' ? 'x' : ' '}] ${mdLink(c)}${tail(c.why)}${c.status === 'open' ? '，**尚未确认**' : c.status === 'rejected' ? '，**已否决，需调整**' : ''}`)); }
  const g = graphOf(s); if (g.src.some(x => x.out.length)) { H('阻塞'); g.src.filter(x => x.out.length).forEach(x => L.push(`- ${x.ids ? x.ids.map(id => mdLink(s.cards[id])).join(' 和 ') : x.lane ? nameOf(x.lane) : mdLink(s.cards[x.id])}：**${SRC[x.k][1]}**${x.k === 'ext' ? '，' + extText(s.cards[x.id].ext) : ''}，影响 ${x.out.length} 项（${x.out.slice(0, 4).map(o => mdLink(s.cards[o.id], what(s.cards[o.id]))).join('、')}${x.out.length > 4 ? ' 等' : ''}）`)); }
  const bad = C.filter(c => c.status === 'failed'); if (bad.length) { H('出错'); bad.forEach(c => L.push(`- ${mdLink(c)}${tail(c.error)}${c.tries ? `，已尝试 ${c.tries} 次` : ''}`)); }
  H('任务分工'); L.push('| Agent | 状态 | 当前任务 | 后续任务 |', '|---|---|---|---|');
  AGENT_IDS.forEach(a => {
    const st = agentState(s, a), c = s.cards[st.card], q = s.lanes[a].map(id => s.cards[id]).filter(x => x && x.kind === 'plan' && x.id !== st.card), pct = c && c.kind === 'activity' && c.status !== 'done' ? ` ${Math.round((c.progress || 0) * 100)}%` : '';
    L.push(`| ${cell(nameOf(a))} | ${ST[st.state][1]}${pct} | ${c && st.state !== 'idle' ? cell(mdLink(c, what(c))) + (st.state === 'run' && c.stepNote ? ' · ' + cell(c.stepNote) : '') : ''} | ${q.slice(0, 2).map(x => cell(mdLink(x, what(x)))).join('、')}${q.length > 2 ? ` 等 ${q.length} 项` : ''} |`);
  });
  const rs = by('result').sort((a, b) => b.at - a.at);
  if (rs.length) { H('结果'); rs.slice(0, 6).forEach(c => L.push(`- ${mdLink(c)}${tail(c.look)}${c.stale ? '，**待重做**' : c.review === 'pending' ? '，待查看' : ''}`)); if (rs.length > 6) L.push(`- 另有 ${rs.length - 6} 个较早的结果`); }
  const aside = C.filter(c => c.parked); if (aside.length) { H('已搁置'); L.push('> 用户要求暂不执行，请勿处理。', ''); aside.forEach(c => L.push(`- ${mdLink(c)}`)); }
  H('通知规则'); POL.forEach(([v, t]) => { const a = Object.keys(TELL).filter(k => polOf(k, s) === v); if (a.length) L.push(`- **${t}**：${a.map(k => TELL[k][0]).join('、')}`); });
  const ns = C.filter(c => c.kind === 'note' && (c.text || (c.media || []).length)); if (ns.length) { H('便签'); ns.slice(-8).forEach(c => L.push(`- ${oneLine(c.text, 200) || '无文字'}${mediaTail(c)}`)); }
  const ms = C.filter(c => c.kind !== 'note' && (c.media || []).length); if (ms.length) { H('附件'); ms.slice(-8).forEach(c => L.push(`- ${mdLink(c)}${mediaTail(c)}`)); }
  const text = L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  SUM_CACHE.set(s, { rev, lv: LANE_VER, upto, min, text });
  return text;
}
let RAW = false;   // 看排好版的，还是看 agent 读的原文
function renderSummary() {
  const t = agentSummary(V);
  setHTML($('#pane-agent'), `<div class="rd-hd"><div class="seg2">${[['', '排版', 'summary'], ['1', '原文', 'calls']].map(([v, n, i]) => `<button data-raw="${v}" class="${!!v === RAW ? 'on' : ''}">${icon(i)}${n}</button>`).join('')}</div><span class="rd-n">${t.replace(/\s/g, '').length} 字</span><button class="btn icon" data-copy="sum" title="复制原文">${icon('copy')}</button></div>`
    + note('agent 开始工作前读取此页，内容随白板实时更新') + (RAW ? `<pre class="mc raw">${esc(t)}</pre>` : `<div class="md">${md(t)}</div>`));
}

/* ---------- 文件：点卡片上的文件名，在这里读 ---------- */
let DOC = null;   // 正在读的文件 { b 看板, id 卡片, i 第几个 }；便签上的附件是 { b, id, mid }
const docM = c => c && DOC.mid ? (c.media || []).find(m => m.id === DOC.mid) : null;
/* 结果卡自带的数字、图、步骤，排成一篇报告 */
function reportOf(c) {
  const L = ['# ' + c.title, ''], src = Object.values(V.edges).find(e => e.to === c.id && e.rel === '产出'), a = src && V.cards[src.from], rel = Object.values(V.edges).filter(e => (e.from === c.id || e.to === c.id || (a && (e.from === a.id || e.to === a.id))) && e.rel !== '产出').map(e => ({ rel: e.rel, c: V.cards[[c.id, a && a.id].includes(e.from) ? e.to : e.from] })).filter(x => x.c);
  if (c.summary) L.push('> ' + c.summary, '');
  if (c.look) L.push('## 结论', '', c.look, '');
  if (c.metrics) L.push('## 数字', '', '| 指标 | 数值 | 说明 |', '|---|--:|---|', ...c.metrics.map(m => `| ${m.k} | **${m.v}** | ${m.note || TERM[m.k] || ''} |`), '');
  if (c.chart) L.push('## ' + (c.chart.title || '分项'), '', `| | ${c.chart.series.map(x => x.name).join(' | ')} |`, `|---|${c.chart.series.map(() => '--:').join('|')}|`, ...c.chart.classes.map((k, i) => `| ${k} | ${c.chart.series.map(x => x.values[i].toFixed(2)).join(' | ')} |`), '');
  if (a && a.steps && a.steps.length) L.push('## 执行过程', '', ...a.steps.map((x, i) => `${i + 1}. ${x.t}`), '');
  if (a && a.tool) L.push('```sh', a.tool, '```', '');
  if (rel.length) L.push('## 相关', '', ...rel.map(x => `- ${x.rel}：${mdLink(x.c)}`), '');
  return L.join('\n');
}
const docOf = (c, f) => { const own = typeof RANS !== 'undefined' && RANS[B.id.replace(/^x_r_/, '')], d = (own && own.docs[f]) || DOCS[f]; return typeof d === 'function' ? d(c) : d || (/\.md$/i.test(f) ? reportOf(c) : ''); };
function openFile(id, i, b = B) { const c = (b === B ? V : b.V).cards[id]; if (!c || !(c.files || [])[i]) return; DOC = { b: b.id, id, i }; openDrawer('file'); }
const inDoc = fn => DOC && BOARDS[DOC.b] ? inBoard(BOARDS[DOC.b], fn) : fn();
function renderFile() {
  inDoc(() => {
    const c = DOC && V.cards[DOC.id], at = docM(c), f = at ? at.name || '未命名' : c && (c.files || [])[DOC.i], p = $('#pane-file');
    if (!f) { setHTML(p, none('file', '尚未打开文件')); return; }
    const L = at ? noteDoc(at) : LIVE ? liveDoc(B, c, DOC.i) : null, t = L ? L.text || '' : docOf(c, f), ext = f.split('.').pop().toLowerCase(), body = L && L.pdf ? `<iframe class="rd-pdf" src="${esc(L.pdf)}#view=FitH" title="${esc(f)}"></iframe>` : L && !L.text ? (L.img ? `<div class="rd-svg"><img src="${L.img}" alt="${esc(f)}"></div>` : `<div class="rd-no">${fileIcon(f)}<p>${L.wait ? '正在打开…' : esc(L.err || '文件为空')}</p>${L.path ? `<code>${esc(L.path)}</code>` : ''}</div>`) : !t ? `<div class="rd-no">${fileIcon(f)}<p>演示中未包含此文件的内容</p></div>` : ext === 'md' ? `<div class="md">${md(t)}</div>` : ext === 'svg' ? `<div class="rd-svg">${t}</div>` : /^html?$/.test(ext) ? `<iframe class="rd-if" sandbox="allow-scripts" srcdoc="${esc(t)}" title="${esc(f)}"></iframe>` : /^[ct]sv$/.test(ext) ? csvHTML(t, ext === 'tsv' ? '\t' : ',') : `<pre class="mc" data-lang="${esc(ext)}"><code>${esc(t)}</code></pre>`;
    setHTML(p, `<div class="rd-hd"><span class="rd-f">${fileIcon(f)}${esc(f)}</span><span class="rd-b">${t && !/^(svg|html?)$/.test(ext) ? `<button class="btn icon" data-copy="file" title="复制">${icon('copy')}</button>` : ''}${at ? `<button class="btn icon" data-ndl="${esc(at.id)}" data-id="${c.id}" title="下载">${icon('dl')}</button>` : LIVE ? `<button class="btn icon" data-lvopen="show" title="在文件夹中显示">${icon('project')}</button><button class="btn icon" data-lvopen="open" title="打开" data-why="使用本机程序打开">${icon('open')}</button>` : ''}</span></div>`
      + `<button class="rd-from" data-focus="${c.id}">${av(c.by, true)}${icon(kindInfo(c)[0])}${esc(shortT(c.title || mdPlain(c.text), 20))}<time>${fmtWhen(c.upd || c.at)}</time></button>${body}`);
    if (p._doc !== DOC.id + f) { p.scrollTop = 0; p._doc = DOC.id + f; }
  });
}
/* 表格文件：摆成表，数字靠右；太长只摆前面 */
function csvHTML(t, sep) {
  const R = [[]]; let s = '', q = false; for (let i = 0; i < t.length && R.length < 5e4; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { s += '"'; i++; } else q = false; } else s += c; } else if (c === '"' && !s) q = true; else if (c === sep) { R[R.length - 1].push(s); s = ''; } else if (c === '\n') { R[R.length - 1].push(s.replace(/\r$/, '')); s = ''; R.push([]); } else s += c; }
  R[R.length - 1].push(s); const L = R.filter(x => x.some(y => y.trim())), hd = (L.shift() || []).map(x => x.replace(/^\uFEFF/, '')), W = Math.min(30, Math.max(hd.length, ...L.slice(0, 50).map(x => x.length))), B1 = L.slice(0, 300), isN = i => { const V1 = B1.map(x => (x[i] || '').trim()).filter(Boolean); return V1.length > 0 && V1.filter(x => /^[-+¥$€£]?\s?[\d,]*\.?\d+\s?%?$/.test(x)).length > V1.length * 0.8; }, N = Array.from({ length: W }, (_, i) => isN(i)), cell = (x, k) => Array.from({ length: W }, (_, i) => `<${k}${N[i] ? ' style="text-align:right"' : ''}>${esc(x[i] || '')}</${k}>`).join('');
  return `<div class="md"><div class="mt-w"><table><thead><tr>${cell(hd, 'th')}</tr></thead><tbody>${B1.map(x => `<tr>${cell(x, 'td')}</tr>`).join('')}</tbody></table></div></div>${L.length > 300 ? `<p class="nt">仅显示前 300 行，共 ${L.length.toLocaleString()} 行</p>` : ''}`;
}
function copyDoc(k) {
  const t = k === 'file' ? inDoc(() => { const c = DOC && V.cards[DOC.id], at = docM(c); return c && (at ? noteDoc(at).text : LIVE ? liveDoc(B, c, DOC.i).text : docOf(c, c.files[DOC.i])); }) : agentSummary(V); if (!t) return;
  navigator.clipboard ? navigator.clipboard.writeText(t).then(() => say('已复制'), () => say('复制失败')) : say('复制失败');
}
/* 指标和术语的一句话解释：悬停能看到，报告里也写上 */
const TERM = {
  准确率: '判断正确的比例', F1: '精确率与召回率的综合指标，越接近 1 越好', κ: '排除随机因素后的一致率', 'Sleep-EDF': '在训练数据集上的结果', F4: '外部测试，采用 F4-A1 导联', C4: '外部测试，采用 C4-A1 导联', ISRUC: '外部测试数据集', 通过: '通过的用例', 失败: '未通过的用例', 改进前: '采用改进方案前的结果', 改进后: '采用改进方案后的结果',
  耗时: '从开始到完成的时间', 召回率: '应识别的样本中被识别的比例', 精确率: '识别结果中正确的比例', 延迟: '从发出请求到返回结果的时间',
};
/* 演示用的几份文件；没写的 .md 由结果卡自动排成报告 */
const DOCS = {
  '评测方法.md': () => `# 跨数据集评测方法

> 仅整理评测方法，不比较各方法的得分。

## 三种方法

| 方法 | 是否需要目标库标签 | 篇数 |
|---|---|--:|
| 直接测试 | 否 | 2 |
| 自适应 | 否 | 1 |
| 微调 | 是 | 2 |

## 可借鉴之处

1. **明确说明导联。** 5 篇中仅 2 篇给出了替换规则。
2. **按受试者划分。** 同一受试者的两晚数据不可分属训练集与测试集。
3. 至少报告三项指标：准确率、F1、κ。

## 后续工作

- [x] 列出 5 篇论文的划分方式
- [ ] 选取两篇提供代码的论文进行复现
`,
  'DOD 说明.md': () => `# DOD 数据集

**包含两个子集**，每晚数据均由 5 位技师独立评分。

| 子集 | 人群 | 晚数 |
|---|---|--:|
| DOD-H | 健康人群 | 25 |
| DOD-O | 睡眠呼吸暂停患者 | 55 |

## 5 份评分的合并方式

采用多数投票；票数相同时，以一致性最高的技师为准。

> 5 位技师之间的一致性，可视为模型性能的上限。
`,
  '讲稿.md': () => `# 周五组会讲稿

**开场**（1 分钟）
更换数据集后，模型性能还能保留多少？

**方法**（3 分钟）

1. 仅在一个数据集上训练
2. 直接在另外两个数据集上测试
3. 按睡眠阶段分析性能下降的来源

**结果**（4 分钟）
先展示总表，再展示分阶段的图。

**总结**（1 分钟）
下一步尝试测试时自适应。
`,
  'method.tex': `\\section{Method}
\\subsection{Data}
Single-channel EEG (Fpz-Cz), resampled to 100 Hz,
split into 30-second epochs.

\\subsection{Protocol}
Train on one dataset only. Test on the others as is.`,
  'add.tsx': `export function AddPage() {
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <Page>
      <Keypad value={amount} onChange={setAmount} />
      <KindGrid value={kind} onPick={setKind} />
      <Save disabled={!amount || !kind} />
    </Page>
  );
}`,
  'flow.svg': () => `<svg viewBox="0 0 440 190" role="img" aria-label="流程图">${[['一个数据集', '训练', 20], ['直接应用', '外部测试', 165], ['分阶段', '分析下降', 310]].map(([a, b, x], i) => `<rect x="${x}" y="55" width="110" height="80" rx="12"/><text x="${x + 55}" y="91">${a}</text><text x="${x + 55}" y="113">${b}</text>${i < 2 ? `<path d="M${x + 116} 95h21m-6 -5l6 5l-6 5"/>` : ''}`).join('')}</svg>`,
};

/* --- 06f-recap.js --- */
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

/* --- 06g-check.js --- */
/* =========================================================
   盘一盘：你可能忘了的，和没经过你的。
   放手让它们做，久了心里就没数。隔几天花两分钟过一遍：一次一件，按数字选。
   挑的都是会悄悄跑偏的：它替你定的、目标里没人管的、很久以前定的、一直放着的，再抽一件做完的看看
   ========================================================= */
/* 有几件还没做完的活照着它来 */
const usesOf = id => { const c = S.cards[id], all = Object.values(S.cards).filter(openTask); if (c && c.kind === 'constraint' && !(graphOf(S).down[id] || []).length) return all.length; return trace(id, 1, 3, 30).filter(x => openTask(S.cards[x.id])).length; };
const nearAim = t => { const g = gist(t), a = AGENT_IDS.map(x => [lap(g, `${nameOf(x)} ${ACTORS[x].job || ''} ${Object.values(S.cards).filter(c => agentOf(c) === x).map(c => c.title).join(' ')}`), x]).sort((x, y) => y[0] - x[0]); return a[0] && a[0][0] ? a[0][1] : AGENT_IDS[0]; };   // 这条标准交给谁最合适
function checkHTML(it) {
  const c = S.cards[it.id], who = c && (agentOf(c) || c.by), n = c ? usesOf(it.id) : 0, line = (i, t) => `<p class="td-why">${icon(i)}${t}</p>`, why = c && c.why ? `<div class="md">${md(c.why)}</div>` : '', then = c ? `<button class="lnk td-then" data-then="${it.id}">${icon('history')}查看决策时的状态</button>` : '';
  if (it.k === 'gone') { const r = relOf(it.b), nm = r.m && S.cards[r.m.id] ? what(S.cards[r.m.id]) : ''; return `<h1>「${esc(it.b.name)}」${r.n ? `有 ${r.n} 处更新` : '暂无更新'}</h1>${line('history', `上次查看：${fmtDur(r.gone)}前`)}${nm ? line('here', `上次位置：「${esc(nm)}」`) : ''}<div class="bos">${big(1, 'ck', 'go', 'open', '查看更新', '先展示更新概览')}${big(2, 'ck', 'free', 'free', '改为自主推进', '仅在必要时通知')}${big(3, 'ck', 'down', 'park', '暂时搁置', `${fmtThen(whenPicks().find(x => x[0] === '下周一')[1])} 提醒`)}</div>`; }
  if (it.k === 'fin') { const d = Object.values(S.cards).filter(isTask).length, r = Object.values(S.cards).filter(x => x.kind === 'result').length; return `<h1>「${esc(it.b.name)}」已全部完成</h1>${line('done', `已完成 ${d} 项任务${r ? `，提交 ${r} 个结果` : ''}，最近 ${fmtDur(Date.now() - it.at)}无新增内容`)}<div class="bos">${big(1, 'ck', 'shelf', 'fold', '归档', '不再显示，仍可搜索和恢复')}${big(2, 'ck', 'ok', 'later', '暂不归档', '一周后再次提示')}</div>`; }
  if (it.k === 'gap') { const a = nearAim(it.crit); return `<h1>标准「${esc(it.crit)}」尚未安排</h1>${line('aim', '目标包含此标准，但目前没有对应的任务')}<div class="bos">${big(1, 'ck', 'give', 'plus', `分配给${esc(nameOf(a))}`, '由其先提出实施计划')}${big(2, 'ck', 'skip', 'later', '暂不处理', '待前期任务完成后再安排')}${big(3, 'ck', 'nocrit', 'x', '移除此标准', '从目标中删除')}</div>${sayBox('ckgive', `填写任务内容，分配给${esc(nameOf(a))}`)}`; }
  const alts = it.k === 'ruled' ? (c.rejected || []).slice(0, 2) : [];
  if (it.k === 'ruled') return `<h1>${esc(c.title)}</h1>${why}${line('auto', `由${zhPad(esc(nameOf(who)))}于${zhPad(agoZh(c.decidedAt || c.at))}代为决策，待确认${n ? `。${n} 项任务据此执行` : ''}`)}${c.rejected && c.rejected.length ? line('rejected', `未采用：${c.rejected.map(x => esc(oneLine(x, 20))).join('、')}`) : ''}${then}<div class="bos">${big(1, 'ck', 'ok', 'check', '同意', '后续均按此执行')}${alts.map((x, i) => big(i + 2, 'ck', 'alt:' + i, 'swap', `改为「${esc(oneLine(x, 18))}」`, n ? `${n} 项任务将据此调整` : '后续将据此执行')).join('')}${big(alts.length + 2, 'ck', 'ask', 'question', '本次同意，今后事先确认', stanceOf(S) === 'free' ? '关注级别调整为常规关注' : '方案调整前先行确认')}</div>${sayBox('ckdeny', '不同意？请说明调整方式')}`;
  if (it.k === 'old') return `<h1>${esc(c.title)}</h1>${why}${line('history', `${mmdd(it.at)} ${c.kind === 'constraint' ? '设定的约束' : '作出的决策'}（${agoZh(it.at)}）。${n ? `目前 ${n} 项任务据此执行` : '目前没有任务据此执行'}`)}${then}<div class="bos">${big(1, 'ck', 'ok', 'check', '仍然有效', '继续按此执行')}${big(2, 'ck', 'edit', 'edit', '需要修改', '前往白板修改')}${big(3, 'ck', 'drop', 'trash', '撤销', n ? `${n} 项任务将受影响` : '删除此项')}</div>`;
  if (it.k === 'parked') return `<h1>${esc(c.title)}</h1>${c.sub ? `<div class="md">${md(c.sub)}</div>` : ''}${line('park', `已搁置 ${fmtDur(Date.now() - it.at)}`)}<div class="bos">${big(1, 'ck', 'back', 'undo', '恢复', `重新加入${esc(nameOf(who))}的任务队列`)}${big(2, 'ck', 'ok', 'later', '继续搁置', '一周后再次提示')}${big(3, 'ck', 'drop', 'trash', '取消任务', '删除此卡片')}</div>`;
  const st = c.steps || []; return `<h1>${esc(c.title)}</h1>${line('spot', `由${zhPad(esc(nameOf(who)))}于${zhPad(agoZh(c.finished || c.upd))}完成，可抽查执行过程`)}<p class="td-look">${mdi(c.doneLine || '完成')}</p>${st.length ? `<ul class="td-st">${st.slice(0, 6).map(s => `<li>${solid('done')}${esc(s.t)}</li>`).join('')}${st.length > 6 ? `<li>…共 ${st.length} 步</li>` : ''}</ul>` : ''}${c.started && c.finished ? line('used', `用时 ${fmtDur(c.finished - c.started)}`) : ''}<div class="bos">${big(1, 'ck', 'ok', 'check', '确认无误', '')}${big(2, 'ck', 'redo', 'again', '要求重做', '从第一步重新执行')}</div>${sayBox('ckask', '如有疑问，可直接提问')}`;
}
/* 做了什么，回一句话；返回 false 表示去了别处，这件还留着 */
function checkDo(it, k, v) {
  const id = it.id, c = S.cards[id], okd = () => { const was = c.okd || null, go = x => emit({ type: 'okd', by: 'user', id, v: x }), t = Date.now(); go(t); return [() => go(was), () => go(t)]; }, post = text => emit({ type: 'comment', by: 'user', tid: uid('t'), text, card: id, part: null, label: null, to: agentOf(c) || (AGENT_IDS.includes(c.by) ? c.by : AGENT_IDS[0]) }), both = (label, a, b) => did(label, () => { b[0](); a[0](); }, () => { a[1](); b[1](); });
  if (k === 'ckgive' || v === 'give') { const a = nearAim(it.crit), t = k === 'ckgive' ? v : '达成：' + it.crit, nid = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id: nid, kind: 'plan', lane: a, agent: a, status: 'todo', title: shortT(t, 40), short: shortT(t.replace(/^达成：/, ''), 12), aim: it.crit, origin: '复核', edited: { at: Date.now(), fields: ['new'] } } }); go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id: nid }), go); return '已分配给' + nameOf(a) + ''; }
  if (k === 'ckdeny') { const a = okd(); post(v); did('说明调整方式', a[0], a[1]); return '已告知'; } if (k === 'ckask') { const a = okd(); post(v); did('提问', a[0], a[1]); return '已提问，收到回复后将显示在待处理中'; }
  if (v === 'shelf') { const b = it.b; setTimeout(() => shelve(b, true), 60); return `「${b.name}」已归档`; }
  if (v === 'ok') { const a = okd(); did('复核', a[0], a[1]); return { fin: '暂不归档', ruled: '已同意', old: '已确认仍然有效', parked: '继续搁置', spot: '已确认' }[it.k]; }
  if (v === 'ask') { const a = okd(), free = stanceOf(S) === 'free', was = free ? S.stance && S.stance.v : polOf('way'), go = x => emit(free ? { type: 'stance', by: 'user', v: x } : { type: 'policy', by: 'user', k: 'way', v: x }); go(free ? 'reg' : 'ask'); both('今后事先确认', a, [() => go(was), () => go(free ? 'reg' : 'ask')]); return '今后将事先确认'; }
  if (/^alt:/.test(v)) { const to = c.rejected[+v.slice(4)], s0 = snapshot(id), o = (c.options || []).find(x => x.label === to), go = () => { emit({ type: 'edit', by: 'user', id, patch: { title: o ? o.decision || o.label : to, short: shortT(o && o.short || to, 12), why: o ? o.why || o.detail || '由你修改' : '由你修改', rejected: [c.short || c.title, ...c.rejected.filter(x => x !== to)], ...(o ? { answer: c.options.indexOf(o) } : {}) }, before: { title: c.title } }); emit({ type: 'update', by: 'user', id, patch: { owner: 'user', decidedAt: Date.now() } }); raiseImpact(id); }; go(); did('改为' + shortT(to, 8), () => emit({ type: 'restore', by: 'user', ...s0 }), go); return `已改为「${shortT(to, 10)}」`; }
  if (v === 'skip') { const go = x => emit({ type: 'crit', by: 'user', k: it.crit, v: x }); go('skip'); did('暂不处理', () => go(null), () => go('skip')); return '已标记为暂不处理'; }
  if (v === 'nocrit') { const left = critsOf(c).filter(x => x !== it.crit).join('；'); userEdit(id, { crit: left }, '调整标准'); return '已从目标中删除'; }
  if (v === 'back') { const s0 = snapshot(id), go = () => act('unpark', id, { parked: null }); go(); did('恢复', () => emit({ type: 'restore', by: 'user', ...s0 }), go); return '已重新加入任务队列'; }
  if (v === 'drop') { const s0 = snapshot(id), go = () => emit({ type: 'remove', by: 'user', id }); go(); did('删除', () => emit({ type: 'restore', by: 'user', ...s0 }), go); return '撤销'; }
  if (v === 'redo') { redoTask(id); return '已安排重做'; } if (v === 'free') { setStance('free'); return '已调整为自主推进'; } if (v === 'down') { putDown(it.b, whenPicks().find(x => x[0] === '下周一')[1]); return '已搁置'; }
  return false;
}
/* 要去白板上弄的几种：改、换一个、去看看 */
function checkGo(it, v) { const { b, id } = it; closeLens(true); if (v === 'go') { switchTo(b); return; } switchTo(b, { card: id, done: () => { emit({ type: 'okd', by: 'user', id }); if (v === 'edit') startEdit(id); else rechooseMenu(id); } }); }
/* 看看当时：回到定下来的那一刻，白板是什么样 */
function seeThen(b, id) {
  if (LENS) closeLens(true); const go = () => { const c = S.cards[id]; if (!c) return; const t = c.decidedAt || c.at; let k = LOG.findIndex(e => (e.id === id || (e.card && e.card.id === id)) && e.t >= t - 1000 && (e.type === 'place' || e.op === 'answer' || (e.patch && e.patch.kind === 'decision'))); if (k < 0) k = LOG.findIndex(e => e.t >= t); if (k < 0 || k >= LOG.length - 1) { say('该决策为最新记录'); focusCard(id); return; } enterHistory(k); later(() => { if (!live()) { focusCard(id); } }, 120); };
  if (b !== B || MODE !== 'board') switchTo(b, { fit: true, done: go }); else go();
}
/* 看你最近怎么定的，建议松一点还是紧一点 */
function stanceHint() {
  const a = LOG.filter(e => e.type === 'update' && e.op === 'answer' && e.by === 'user').slice(-6), rec = a.filter(e => { const c = S.cards[e.id]; return c && c.options && c.options[e.patch.answer] && c.options[e.patch.answer].rec; }).length, no = LOG.filter(e => e.by === 'user' && e.type === 'update' && e.patch.owner === 'user' && !e.op).length + Object.values(S.cards).filter(c => c.kind === 'assumption' && c.status === 'rejected').length, v = stanceOf(S);
  if (no >= 2 && v !== 'close') return ['close', `近期调整了 ${no} 项决策，可考虑提高关注级别`]; if (a.length >= 3 && rec === a.length && v !== 'free' && !no) return ['free', `最近 ${a.length} 次均采用推荐方案，可考虑改为自主推进`]; return null;
}
/* 盘完了：顺手定一下以后管多细 */
const checkEnd = () => { const h = stanceHint(); return `<div class="td-mates">${AGENT_IDS.map(x => `<span>${av(x, false, '', 'excited')}</span>`).slice(0, 7).join('')}</div><h1>${LENS.n ? '复核完成' : '没有需要复核的事项'}</h1><p>${LENS.n ? `本次复核 ${LENS.n} 项。` : '决策均已确认，标准均已安排。'}请选择此看板后续的关注级别。</p><div class="ck-s">${Object.entries(STANCE).map(([k, [t, ic, d]]) => `<button class="${stanceOf(S) === k ? 'on' : ''}" data-stance="${k}">${icon(ic)}<b>${t}</b><small>${d}</small></button>`).join('')}</div>${h ? `<p class="ck-h">${icon('auto')}${h[1]}</p>` : ''}<button class="btn on" data-lens="board">返回白板</button>`; };

/* --- 06h-brief.js --- */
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
