/* =========================================================
   第 3 部分：左栏、顶部、右侧抽屉、时间轴、提示
   ========================================================= */
function inboxItems(s) {
  const out = [];
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.kind === 'question' && c.status === 'open') out.push(c.need ? { id, pr: 0, k: 'need', ic: 'need', label: '待提供', t: c.title, at: c.at, who: [agentOf(c) || c.by] } : { id, pr: 0, k: 'question', ic: 'question', label: '待决策', t: c.title, at: c.at, who: c.stuck || [c.by] });
    if (c.kind === 'activity' && c.status === 'failed') out.push({ id, pr: 0.5, k: 'failed', ic: 'failed', label: '出错', t: c.title, at: c.upd, who: [agentOf(c)], q: [['retry', '1', '重试', 'again']] });
    if (c.kind === 'activity' && c.status === 'running' && c.quietAt && !(s.meta[agentOf(c)] || {}).paused) out.push({ id, pr: 0.6, k: 'stuck', ic: 'eta', label: '无进展', t: c.title, at: c.quietAt, who: [agentOf(c)], q: [['nudge', '1', '催办', 'play']] });
    if (c.impact) out.push({ id, pr: 1, k: 'impact', ic: 'warn', label: `影响 ${c.impact.ids.length} 张`, t: c.title, at: c.impact.at, n: c.impact.ids.length, q: [['impact', 'redo', '重做', 'again'], ['impact', 'skip', '忽略', 'x']] });
    if (c.suggest) out.push({ id, pr: 2, k: 'suggest', ic: 'suggest', label: '建议', t: `${FIELD_ZH[c.suggest.field]} + ${addedText(c[c.suggest.field], c.suggest.value)}`, at: c.suggest.at, who: [c.suggest.by], q: [['sg', '1', '采纳', 'check'], ['sg', '0', '忽略', 'x']] });
    if (c.kind === 'assumption' && c.status === 'open') out.push({ id, pr: 3, k: 'assumption', ic: 'assumption', label: '假设', t: c.title, at: c.at, who: [c.by], q: [['assume', '1', '确认', 'check'], ['assume', '0', '否决', 'x']] });
    if (c.kind === 'assumption' && c.status === 'rejected' && !openOnly(threadsOf(s, id)).some(t => last(t.msgs).by === 'user')) out.push({ id, pr: 3, k: 'assumption', ic: 'ask', label: '待说明调整方式', t: c.title, at: c.upd, who: [c.by] });
    if (c.kind === 'result' && c.review === 'pending' && !c.stale && !openOnly(threadsOf(s, id)).some(t => AGENT_IDS.includes(t.to) && last(t.msgs).by === 'user')) out.push({ id, pr: 5, k: 'result', ic: 'result', label: '新结果', t: c.title, at: c.upd, who: [c.by], q: [['review', 'ok', '认可', 'check'], ['review', 'ask', '追问', 'ask']] });
  }
  for (const t of unreadBack(s)) if (asksBack(t)) {
    const m = last(t.msgs); out.push({ id: t.card, lane: t.lane, tid: t.id, pr: 4, k: 'reply', ic: 'ask', label: '待回复', t: m.text, at: m.at, who: [m.by] });
  }
  for (const x of callsOf(s)) { const t = callDue(s, x); if (t) out.push({ id: x.card, cid: x.id, pr: -1, k: 'call', ic: x.whole ? 'park' : x.mine ? 'owe' : 'later', label: x.mine ? '我的提醒' : '已到期', t: callName(s, x), at: t, who: [], q: [['called', 'done', '已完成', 'check']] }); }
  // 同样是等你定的，卡着别人多的排前面
  const g = graphOf(s); for (const it of out) { const x = it.id && g.by[it.id]; it.hold = x ? x.out.length : 0; }
  return out.sort((a, b) => a.pr - b.pr || b.hold - a.hold || a.at - b.at);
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
    if (!BG && threadShown(t)) READ[t.id] = t.msgs.length;
    else toast({ ...base, ic: 'comment', c: 'var(--ink2)', title: '回复', body: e.text, go: () => (b === B && MODE === 'board' ? openTid(t.id) : switchTo(b, { card: t.card, done: () => openTid(t.id) })) });
  }
});
