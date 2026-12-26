/* --- 05-render.js --- */
/* =========================================================
   第 2 部分：把状态画出来（卡片、连线、镜头、光标、小地图）
   ========================================================= */
const live = () => HIST === null;
const nowView = () => (live() ? Date.now() : LOG[HIST].t);
const since = t => `<span data-since="${t}">${fmtDur(nowView() - t)}</span>`;
const fmtSpan = ms => ms < MIN ? '不到 1 分钟' : fmtDur(ms), span = t => `<span data-since="${t}" data-sp="1">${fmtSpan(nowView() - t)}</span>`;   // 说“用了多久”时，不写“刚刚”

/* ---------- 评论的几个小查询 ---------- */
let READ = {};   // 每条讨论你看到第几句了
const threadsOf = (s, id) => id ? (idxOf(s).threadsByCard.get(id) || []) : [];
const laneThreads = (s, k) => Object.values(s.threads).filter(t => t.lane === k && !t.gone);
const openOnly = a => a.filter(t => t.status === 'open');
const isUnread = t => last(t.msgs).by !== 'user' && t.msgs.length > (READ[t.id] || 0);
const msgCount = a => a.reduce((n, t) => n + t.msgs.length, 0);

/* 卡里的每一处（某一步、某个数、某个选项）都能单独评论 */
const pa = (key, label) => `data-p="${esc(key)}" data-pl="${esc(label)}"`;
const partThreads = (c, key) => (idxOf(V).openThreadsByCard.get(c.id) || []).filter(t => t.part === key);
function pin(c, key) {
  const a = partThreads(c, key);
  if (a.length) return `<button class="pin has${a.some(isUnread) ? ' new' : ''}" data-act="thread" data-id="${c.id}" title="查看评论">${msgCount(a)}</button>`;
  return live() ? `<button class="pin add" data-act="thread" data-id="${c.id}" title="评论">${icon('comment')}</button>` : '';
}

/* 新旧文字对比：只标出改动的那一段 */
function diffParts(a, b) {
  a = String(a || ''); b = String(b || '');
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return { a, i, j, del: a.slice(i, a.length - j), add: b.slice(i, b.length - j) };
}
const addedText = (a, b) => diffParts(a, b).add.replace(/^[；，、。\s]+/, '');
function diffHTML(x, y) {
  const { a, i, j, del, add } = diffParts(x, y);
  return esc(a.slice(0, i)) + (del ? `<del>${esc(del)}</del>` : '') + (add ? `<ins>${esc(add)}</ins>` : '') + esc(a.slice(a.length - j));
}

function barChart(c) {
  const ch = c.chart, W = 290, H = 112, pl = 22, pb = 17, pt = 13, n = ch.classes.length, m = ch.series.length;
  const gw = (W - pl) / n, bw = Math.min(18, (gw - 11) / m), y = v => pt + (H - pt - pb) * (1 - v);
  let g = '';
  for (const t of [0, 0.5, 1]) g += `<line class="gl" x1="${pl}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 5}" y="${y(t) + 3}" text-anchor="end">${t}</text>`;
  ch.classes.forEach((cl, i) => {
    const gx = pl + gw * i + (gw - bw * m - 2 * (m - 1)) / 2;
    ch.series.forEach((s, j) => {
      const v = s.values[i], x = gx + j * (bw + 2), key = `bar:${i}:${j}`, cx = (x + bw / 2).toFixed(1);
      g += `<rect class="bar" ${pa(key, `${cl} · ${s.name} ${v.toFixed(2)}`)} data-act="thread" data-id="${c.id}" x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - pb - y(v)).toFixed(1)}" rx="2" fill="${s.color}"><title>${cl} · ${esc(s.name)} ${v.toFixed(2)}（点击评论）</title></rect>`;
      if (m === 1) g += `<text class="vl" x="${cx}" y="${(y(v) - 3).toFixed(1)}" text-anchor="middle">${v.toFixed(2)}</text>`;
      if (partThreads(c, key).length) g += `<circle class="bdot" cx="${cx}" cy="${(y(v) + 1).toFixed(1)}" r="4.5"/>`;
    });
    g += `<text x="${(pl + gw * i + gw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${cl}</text>`;
  });
  const lg = m > 1 ? `<div class="chart-lg">${ch.series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return (ch.title ? `<div class="cap">${esc(ch.title)}</div>` : '') + `<svg viewBox="0 0 ${W} ${H}">${g}</svg>${lg}`;
}

/* 一个“小标签 + 内容”的字段；agent 对它有建议时，直接在原文上标出改动 */
const lbl = (f, label) => `<span class="lbl" title="${label}">${icon(f)}${word(label)}</span>`;   // 图标好找，名字讲明白；关掉注释就只剩图标
const okBtn = (a, v, id, i, t, on) => `<button class="btn${on ? ' ok' : ''}" data-act="${a}" data-v="${v}" data-id="${id}">${icon(i)}${t}</button>`;
function fld(c, f, label, cls = 'detail') {
  const g = c.suggest && c.suggest.field === f ? c.suggest : null;
  if (!c[f] && !g) return '';
  return `<div class="field ${g ? '' : cls}${!g && isLong(c[f]) ? ' long' : ''}" data-f="${f}" ${pa(f, label)}>${lbl(f, label)}<span class="v">${g ? diffHTML(c[f], g.value) : txt(c, f)}</span>${pin(c, f)}</div>`
    + (g ? `<div class="sg"><div class="sg-h">${av(g.by, true)}<span>${esc(g.why)}</span></div>${live() ? `<div class="acts">${okBtn('sg', 1, c.id, 'check', '采纳', 1)}${okBtn('sg', 0, c.id, 'x', '忽略')}</div>` : ''}</div>` : '');
}
/* 改动会牵动后面的卡：先问你要不要重做 */
function impactHTML(c) {
  if (!c.impact) return '';
  const cs = c.impact.ids.map(id => V.cards[id]).filter(Boolean);
  return `<div class="strip"><span title="影响 ${cs.length} 张">${icon('warn')}</span>${note('此项已修改，以下内容是否需要重做？')}${cs.map(x => `<button class="cc" data-focus="${x.id}">${icon(kindInfo(x)[0])}${esc(what(x))}</button>`).join('')}`
    + (live() ? `<span class="go">${okBtn('impact', 'redo', c.id, 'again', '重做')}${okBtn('impact', 'skip', c.id, 'x', '忽略')}</span>` : '') + '</div>';
}
/* 你改过的卡：哪个 agent 读到了，它的头像就亮起来 */
function footHTML(c) {
  if (!c.edited || c.kind === 'note') return '';
  const ok = c.ack && c.ack.for === c.edited.at ? c.ack.by : [], nw = c.edited.fields[0] === 'new';
  return `<div class="foot"><span title="${nw ? '新增' : '已修改'}">${icon(nw ? 'plus' : 'edit')}</span>${readersOf(c).map(a => av(a, true, ok.includes(a) ? '' : 'off')).join('')}</div>`;
}
const ownBox = c => live() ? `<div class="own detail"><label>${icon('edit')}<input data-own="${c.id}" placeholder="其他…" autocomplete="off"></label><button class="lnk" data-act="delegate" data-id="${c.id}" title="采用推荐">${icon('auto')}采用推荐</button></div><div class="qk detail"><button data-ask="通俗说明" data-id="${c.id}">${icon('plain')}通俗说明</button><button data-ask="" data-id="${c.id}">${icon('chat')}提问</button></div>` : '';
const FILE_IC = { pdf: 'FilePdf', zip: 'FileZip', md: 'FileText', tex: 'CodeFile', tsx: 'CodeFile', py: 'CodeFile', svg: 'Image', png: 'Image', html: 'BrowserCode', pptx: 'Presentation2' };
const fileIcon = f => icon(FILE_IC[f.split('.').pop().toLowerCase()] || 'File');

/* 类型图标：颜色加图标，不写字；已确认、已认可的在角上打个勾 */
const kd = (ik, label, ok) => `<span class="kd" title="${label}${ok ? ' · ' + ok : ''}">${icon(ik)}${ok ? `<i>${solid('done')}</i>` : ''}</span>`;
/* 离得远时小字看不清：字多的卡在标题下面留第一句 */
function farLead(c) { const t = c.kind === 'question' ? c.context : c.kind === 'result' ? c.look : c.kind === 'activity' ? c.status === 'done' ? c.doneLine : '' : c.why || c.sub || (c.kind === 'goal' ? c.body : ''), p = mdPlain(t || ''); return p.length > 44 ? shortT(firstSay(p)[0], 42) : ''; }
function cardHTML(c) {
  if (c.kind === 'note') return noteHTML(c);
  const off = agentOff(c), [ik, label] = off ? ['paused', '已暂停'] : kindInfo(c), on = live(), owner = c.owner || c.by;
  const ts = openOnly(threadsOf(V, c.id)), n = msgCount(ts), task = isTask(c);
  const ok = c.kind === 'assumption' && c.status === 'confirmed' ? '已确认' : c.kind === 'result' && c.review === 'ok' ? '已认可' : '';
  const src = graphOf(V).by[c.id], lead = farLead(c), far = `<div class="far-title">${icon(ik)}${esc(c.short || c.title || c.text)}</div>${lead ? `<p class="far-sub">${esc(lead)}</p>` : ''}${src && src.out.length ? `<span class="far-n">阻塞 ${src.out.length}</span>` : ''}<div class="far-ic">${ik === 'plan' || ik === 'activity' ? icon(ik) : solid(ik)}</div>`;
  const bar = '<div class="cbar">'
    + (n || on ? `<button class="cb${n ? ' has' : ''}${ts.some(isUnread) ? ' new' : ''}" data-act="thread" data-whole="1" data-id="${c.id}" title="评论">${icon('comment')}${n || ''}</button>` : '')
    + (on ? `<button class="cb" data-act="edit" data-id="${c.id}" title="编辑">${icon('edit')}</button>` : '') + '</div>'
    ;
  const rev = c.rev > 1 ? `<span class="rev" title="第 ${c.rev} 版">${icon('again')}${c.rev}</span>` : c.redo && c.kind !== 'result' ? `<span class="rev" title="重做">${icon('again')}</span>` : '';
  const hd = `<div class="card-hd">${kd(ik, label, ok)}${word(label)}${ok ? word(ok) : ''}${av(task ? agentOf(c) || owner : owner, true)}${rev}<span class="hd-r">${lkHTML(c)}<span class="when" title="${fmtWhen(c.at)}">${fmtShort(c.at)}</span></span></div>`;
  const T = `<div class="title" data-f="title">${esc(c.title)}</div>` + (c.mind ? `<div class="mind" data-f="mind" ${pa('mind', '注意')}>${icon('mind')}<span>${txt(c, 'mind')}</span>${on ? `<button class="mini" data-act="unmind" data-id="${c.id}" title="移除便签">${icon('x')}</button>` : ''}</div>` : '') + stripHTML(c);
  let b = '';
  switch (c.kind) {
    case 'goal':
      b = T + (c.body ? `<div class="sub" data-f="body">${txt(c, 'body')}</div>` : '') + critHTML(c); break;
    case 'constraint':
      b = T + fld(c, 'why', '理由') + dueHTML(c) + heardHTML(c, on); break;
    case 'decision': {
      const sup = c.status === 'superseded' && V.cards[c.supersededBy];
      b = T + fld(c, 'why', '理由')
        + (c.rejected && c.rejected.length ? `<div class="field detail" data-f="rejected" ${pa('rejected', '未选')}>${lbl('rejected', '未选')}<span class="v">${c.rejected.map(esc).join('、')}</span>${pin(c, 'rejected')}</div>` : '')
        + (sup ? `<div class="meta">${icon('取代')}${esc(what(sup))}</div>` : '')
        + (ownCall(c) && !c.okd ? `<div class="own1 detail">${icon('auto')}<span>由${esc(nameOf(agentOf(c) || c.by))}代为决策，待确认</span></div>${on ? `<div class="acts">${okBtn('okd', 1, c.id, 'check', '同意', 1)}${c.options ? okBtn('okd', 'swap', c.id, 'swap', '更换') : okBtn('okd', 'no', c.id, 'x', '不同意')}</div>` : ''}` : '') + heardHTML(c, on);
      break;
    }
    case 'question':
      if (c.need) { b = T + fld(c, 'context', '背景') + needHTML(c) + `<div class="meta"><span class="wait" title="提出至今">${icon('clock')}${since(c.at)}</span></div>`; break; }
      b = T + (c.context ? `<div class="field ctx detail${isLong(c.context) ? ' long' : ''}" data-f="context" ${pa('context', '背景')}>${lbl('context', '背景')}<span class="v">${txt(c, 'context')}</span>${pin(c, 'context')}</div>` : '')
        + (graphOf(V).held[c.id] ? '' : note('选择后将据此执行', 'detail')) + `<div class="opts">${optsShown(c).map(([o, i]) => `<div class="optw" ${pa('opt:' + i, o.label)}><button class="opt${o.label.length + (o.detail || '').length > 17 ? ' two' : ''}" data-act="answer" data-opt="${i}" data-id="${c.id}"><span class="ol">${esc(o.label)}${o.rec ? `<em class="rec" title="推荐">${solid('star')}</em>` : ''}${o.conflict ? `<em class="conf" title="${esc(o.conflict)}">${icon('warn')}</em>` : ''}</span><span class="od detail">${esc(o.detail || '')}</span></button>${pin(c, 'opt:' + i)}</div>`).join('')}${(c.options || []).length > 6 ? `<button class="lnk fx" data-fold="o:${c.id}">${B.open['o:' + c.id] ? icon('upc') + '收起' : `其余 ${c.options.length - 5} 个选项` + icon('down')}</button>` : ''}</div>`
        + ownBox(c) + `<div class="meta"><span class="wait" title="提出至今">${icon('clock')}${since(c.at)}</span>${(c.stuck || []).map(a => av(a, true)).join('')}</div>`;
      break;
    case 'assumption':
      b = T + fld(c, 'why', '理由')
        + (c.status === 'open' ? note('尚未确认，暂按此执行', 'detail') + (on ? `<div class="acts">${okBtn('assume', 1, c.id, 'check', '确认', 1)}${okBtn('assume', 0, c.id, 'x', '否决')}</div>` : '') : c.status === 'rejected' ? `<div class="resolved">${icon('ask')}如何调整？</div>` : '');
      break;
    case 'activity': {
      if (c.status === 'failed') { b = T + failHTML(c); break; }
      if (c.ext && c.status !== 'done') { b = T + extHTML(c); break; }
      if (c.status === 'done') { b = T + `<div class="donel${c.doneWarn ? ' warn' : ''}">${icon(c.doneWarn ? 'warn' : 'check')}<span>${esc(c.doneLine || '完成')}</span></div>`; break; }
      const pct = Math.round((c.progress || 0) * 100), wf = V.cards[c.waitFor], cur = (c.steps || []).find(s => s.s === 'run');
      const qt = c.quietAt && c.status === 'running' && !off;
      const st = qt ? `无进展` : c.status === 'waiting' ? (wf && wf.kind === 'question' ? what(wf) : '即将继续') : c.status === 'paused' || off ? (cur ? '暂停于：' + cur.t : '已暂停') : c.stepNote || '开始';
      const same1 = c.status === 'running' && !off && cur && st === cur.t;   // 步骤里已经写了，近景就不重复
      b = T + (qt ? `<div class="fail-t quiet">${icon('eta')}<span>${c.gone ? '会话已关闭' : fmtDur(nowView() - c.quietAt) + '无进展'}，当前步骤「${esc(cur ? cur.t : c.stepNote || '开始')}」</span></div>` : '') + (c.status === 'waiting' && isAsk(wf) ? '' : `<div class="statusline${same1 || qt ? ' alt' : ''}">${c.status === 'waiting' ? icon('question') : '<span class="live"></span>'}<span>${esc(st)}</span></div>`) + `<div class="prog"><i style="width:${pct}%"></i></div>`
        + `<div class="progtxt"><span>${pct}%</span><span class="sp" title="${esc(etaTip(c))}">${span(c.started || c.at)}${etaHTML(c)}</span>${on && !off ? (c.status === 'paused' ? `<button class="mini" data-act="resume" data-id="${c.id}" title="继续">${icon('play')}</button>` : `<button class="mini" data-act="pause" data-id="${c.id}" title="暂停">${icon('pause')}</button>`) : ''}</div>`
        + stepsFlow(c)
        + (qt && on && c.gone ? note('在项目文件夹中重新启动 agent 并输入“继续”，即可从此处继续', 'detail') : qt && on ? note('任务可能已阻塞，可催办或从此步骤重新执行', 'detail') + `<div class="acts">${okBtn('nudge', 1, c.id, 'play', '催办', 1)}${okBtn('nudge', 'again', c.id, 'again', '重新执行')}</div>` : '')
        + (c.metric ? `<div class="metric" ${pa('metric', c.metric)}>${icon('result')}<span class="mt2"${c.metric.length > 30 ? ` title="${esc(c.metric)}"` : ''}>${esc(c.metric)}</span>${pin(c, 'metric')}</div>` : '');
      break;
    }
    case 'plan': {
      const qn = queueNo(c);
      b = T + fld(c, 'sub', '备注') + stepsFlow(c)
        + (c.parked ? `<div class="meta"><span class="wait">${icon('park')}已搁置，暂不执行</span></div>${on ? `<div class="acts">${okBtn('unpark', 1, c.id, 'undo', '恢复')}</div>` : ''}` : c.ext ? extHTML(c) : graphOf(V).wait[c.id] ? '' : `<div class="meta"><span class="wait">${icon('clock')}${qn === 1 ? '下一项' : qn ? `第 ${qn} 项` : '排队中'}</span></div>`);
      break;
    }
    case 'result':
      b = T + (c.stale ? `<div class="strip">${icon('again')}待重做</div>` : '')
        + (c.metrics ? metricsHTML(c) : '')
        + (c.chart ? `<div class="chart detail">${barChart(c)}</div>` : '')
        + (c.look ? `<div class="look" data-f="look" ${pa('look', '重点')}><span class="lbl" title="重点">${solid('look')}</span><span class="v">${txt(c, 'look')}</span>${pin(c, 'look')}</div>` : '')
        + (c.out ? outHTML(c) : '')
        + (c.checked ? `<div class="ckd detail" data-f="checked" ${pa('checked', '核对')}>${icon('check2')}<span>${txt(c, 'checked')}</span>${pin(c, 'checked')}</div>` : '')
        + (c.doubt ? `<div class="ckd dbt detail" data-f="doubt" ${pa('doubt', '存疑')}>${icon('doubt')}<span>${txt(c, 'doubt')}</span>${pin(c, 'doubt')}</div>` : '')
        + (c.files ? `<div class="files detail">${filesHTML(c)}</div>` : '')
        + (c.review === 'pending' && on && !c.stale ? note('确认无误可认可，如有疑问可追问', 'detail') + `<div class="acts">${okBtn('review', 'ok', c.id, 'check', '认可', 1)}${okBtn('review', 'ask', c.id, 'ask', '追问')}</div>` : '');
      break;
  }
  return far + bar + hd + keptHTML(c) + b + impactHTML(c) + tellHTML(c) + waitRow(c) + footHTML(c);
}
const heardHTML = (c, on) => heard(c) ? `<div class="own1 detail">${icon('ask')}<span>${esc(nameOf(c.by))}将此记录为你的决定，请核实</span></div>${on ? `<div class="acts">${okBtn('okd', 1, c.id, 'check', '属实', 1)}${okBtn('heard', 'no', c.id, 'x', '不属实')}</div>` : ''}` : '';
/* 你离开以后变过的：写明上次看到的是什么样。还有：到时候要叫你的 */
const changed = id => !!BACK && !BACK.off && BACK.b === B.id && live() && !!BACK.by[id];
function keptHTML(c) {
  const x = changed(c.id) && BACK.by[c.id], k0 = live() ? idxOf(V).callsByCard.get(c.id) : null, k = k0 && !callDue(V, k0) ? k0 : null;
  return (x ? `<p class="cwas">${icon('history')}<span>${x.fresh ? '上次查看后新增' : `上次查看时：${esc(x.a)}`}</span></p>` : '') + (k ? `<p class="cwas">${icon(k.mine ? 'owe' : 'later')}<span>${callWhen(k)}提醒${k.text ? `：${esc(oneLine(k.text, 24))}` : ''}</span></p>` : '');
}
/* 目标的每条标准，后面写着有没有人在做 */
const CRIT_IC = { ok: 'done', run: 'activity', wait: 'plan', stop: 'wait', gap: 'warn', skip: 'later' };
function critHTML(c) {
  const L = critsOf(c), st = L.map(t => critState(V, t)); if (!st.some(Boolean) || (c.suggest && c.suggest.field === 'crit')) return fld(c, 'crit', '标准');
  return `<div class="field crits" data-f="crit" ${pa('crit', '标准')}>${lbl('crit', '标准')}<ul class="v">${L.map((t, i) => { const x = st[i]; return `<li class="${x ? 'cr-' + x.k : ''}"><span>${mdi(t)}</span>${x ? `<button data-crit="${i}" data-id="${c.id}" title="${x.t}" data-why="${x.k === 'gap' ? '点击分配任务' : x.ids.length ? '点击查看相关任务' : ''}">${icon(CRIT_IC[x.k])}${x.t}</button>` : ''}</li>`; }).join('')}</ul>${pin(c, 'crit')}</div>`;
}
/* 写了日期的约束：还剩几天，照现在这样来不来得及 */
function dueHTML(c) { const n = daysTo(c); if (n === null) return ''; const g = graphOf(V), k = g.stuck.size; return `<div class="meta due${n <= 7 && n >= 0 ? ' near' : ''}">${icon('today')}<span>${n < 0 ? `已超过 ${-n} 天` : n === 0 ? '今日到期' : `剩余 ${n} 天`}${k && n >= 0 ? `，当前 ${k} 项受阻` : ''}</span></div>`; }
function critMenu(b) {
  const c = S.cards[b.dataset.id], t = critsOf(c)[+b.dataset.crit], x = t && critState(S, t); if (!x || !live()) return; const a = nearAim(t), put = v => { const go = y => emit({ type: 'crit', by: 'user', k: t, v: y }); go(v); did(v ? '暂不处理' : '恢复处理', () => go(v ? null : 'skip'), () => go(v)); say(v ? '已标记为暂不处理' : '恢复处理', true); };
  openMenu(under(b), [{ h: t }, ...x.ids.slice(0, 8).map(id => ({ i: kindInfo(S.cards[id])[0], t: what(S.cards[id]), d: looked(S.cards[id]), f: () => focusCard(id) })), ...(x.ids.length ? [{ s: 1 }] : []), { a, t: '分配任务给' + nameOf(a), f: () => { const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind: 'plan', lane: a, agent: a, status: 'todo', title: '达成：' + shortT(t, 32), short: shortT(t, 12), aim: t, edited: { at: Date.now(), fields: ['new'] } } }); go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go); say('已分配给' + nameOf(a) + '', true); later(() => focusCard(id), 80); } }, x.k === 'skip' ? { i: 'undo', t: '恢复处理', f: () => put(null) } : { i: 'later', t: '暂不处理', f: () => put('skip') }], 'crit' + b.dataset.crit);
}
/* 和几张卡有关系：指着就亮出来，点开能看清是哪种关系 */
const lkHTML = c => { const n = relN(c); return n ? `<button class="lk" data-rel="${c.id}" title="${n} 个关联" data-why="悬停查看关联卡片，点击可添加或解除">${icon('rel')}${n}</button>` : ''; };
/* 要你给东西：写明要什么、放哪。这里不收密码，都是你自己弄好了，回来点一下 */
function needHTML(c, wide) {
  const N = c.need, on = live(), left = N.items.filter(x => !x.ok).length;
  return `<ul class="nd">${N.items.map((x, i) => `<li class="${x.ok ? 'on' : ''}"><button ${on ? `data-act="got" data-v="${i}" data-id="${c.id}"` : 'disabled'} title="${x.ok ? '标记为未提供' : '标记为已提供'}">${x.ok ? solid('done') : icon('plan')}</button><span><b>${esc(x.t)}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</span></li>`).join('')}</ul>${N.where ? `<p class="nd-w">${icon('project')}<span>${esc(N.where)}</span></p>` : ''}`
    + (on && !wide ? `<div class="acts">${okBtn('gave', 1, c.id, 'check', left && left < N.items.length ? '其余已提供' : '已全部提供', 1)}${okBtn('gave', 0, c.id, 'comment', '无法提供')}</div>` : '');
}
/* 等外面：审核、供货、排队的机器。写明等谁、等了多久、大概什么时候有结果 */
function extHTML(c) {
  const x = c.ext, over = x.eta && x.eta < nowView();
  return `<div class="exl${over ? ' over' : ''}">${icon('ext')}<span>${esc(extText(x))}</span></div>${x.note ? `<div class="field detail${isLong(x.note) ? ' long' : ''}"><span class="v">${para(x.note)}</span></div>` : ''}<div class="meta"><span class="wait" title="已等待">${icon('clock')}已等待 ${span(x.since || c.upd)}</span></div>`
    + (live() ? `<div class="acts">${okBtn('came', 1, c.id, 'check', '已就绪', 1)}${okBtn('came', 0, c.id, 'comment', '更换方案')}</div>` : '');
}
/* 为什么要问你：定了它，哪些活才能接着做 */
function whyAsk(c) { const x = graphOf(V).by[c.id], a = x ? x.out.map(o => what(V.cards[o.id])) : []; return a.length ? `${c.need ? '提供后' : '决策后'}，「${a[0]}」${a.length > 1 ? `等 ${a.length} 项` : ''}即可继续` : c.need ? '后续工作需要使用' : '选择后将据此执行'; }
/* 选项太多先露出 5 个，推荐的一定在里面 */
function optsShown(c) {
  const a = (c.options || []).map((o, i) => [o, i]); if (a.length <= 6 || B.open['o:' + c.id]) return a;
  const r = a.findIndex(([o]) => o.rec), h = a.slice(0, 5); if (r > 4) h[4] = a[r]; return h;
}
/* 数字：名字停一下有解释；有对比的写涨跌 */
/* 成品就是一小段话的：原文摆出来，一点就复制 */
const outHTML = (c, bid) => { const n = zi(c.out), k = capOf(V, `${c.title} ${c.short || ''}`), over = k ? n - k.n : 0; return `<div class="outt" data-f="out" ${pa('out', '原文')}><p>${esc(c.out)}</p><small${over > 0 ? ' class="ov"' : ''} title="${over > 0 ? esc('要求为「' + k.t + '」') : '含标点符号'}">${n} 字${over > 0 ? `，超出 ${over}` : ''}</small><button class="mini" data-copyout="${c.id}"${bid ? ` data-b="${bid}"` : ''} title="复制">${icon('copy')}</button></div>`; };
function metricsHTML(c, full) {
  const key = 'o:' + c.id, cut = c.metrics.length > 6 && !full, all = cut && !B.open[key] ? c.metrics.slice(0, 5) : c.metrics, m3 = c.metrics.length > 3, len = s => [...String(s || '')].reduce((n, x) => n + (x.codePointAt(0) > 255 ? 1.7 : 1), 0), wide1 = Math.max(...c.metrics.map(m => len(m.v) + (m.d ? 2 + len(m.d) * 0.7 : 0))), cols = full ? ' wrap' : c.metrics.length > 2 && wide1 > 6 ? wide1 > 12 ? ' c1' : ' c2' : c.metrics.length === 2 && wide1 > 12 ? ' c1' : '';   // 数字长就少摆几列，别切掉
  return `<div class="metrics${m3 && !cols ? ' many' : ''}${cols}">${all.map((m, i) => `<div ${pa('metric:' + i, `${m.k} ${m.v}`)}><b>${esc(m.v)}${m.d ? `<em class="${m.bad ? 'dn' : 'up'}">${icon(/^[-−]/.test(m.d) ? 'fall' : 'rise')}${esc(m.d)}</em>` : ''}</b><span title="${esc(m.k)}" data-why="${esc(m.note || TERM[m.k] || '')}">${esc(m.k)}</span>${pin(c, 'metric:' + i)}</div>`).join('')}`
    + (cut ? `<button class="mt-more" data-fold="${key}">${B.open[key] ? icon('upc') + '收起' : `其余 ${c.metrics.length - 5} 项`}</button>` : '') + '</div>';
}
/* 照现在的速度还要多久 */
const etaOf = c => { if (LIVE) return 0; const p = c.progress || 0; return c.kind === 'activity' && c.status === 'running' && !agentOff(c) && !c.quietAt && c.started && p > 0.08 ? (nowView() - c.started) / p * (1 - p) : 0; };
const etaTip = c => etaOf(c) ? `已用 ${fmtDur(nowView() - (c.started || c.at))}，按当前速度预计还需 ${fmtDur(etaOf(c))}` : '已用时间';
const etaHTML = c => { const t = etaOf(c); return t > MIN ? `<span class="kl eta"> · 剩余约 ${fmtDur(t)}</span>` : ''; };
/* 出错：说清哪一步、什么错、试了几次，然后让你选 */
function failHTML(c) {
  const cur = (c.steps || []).find(s => s.s === 'fail' || s.s === 'run');
  return `<div class="fbox"><div class="fail-t">${solid('failed')}<span>${esc(cur ? `失败步骤「${cur.t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</span></div>${c.error ? `<code class="detail">${esc(c.error)}</code>` : ''}</div>${stepsFlow(c)}`
    + (live() ? note('无法自行恢复，请选择处理方式', 'detail') + `<div class="acts">${okBtn('retry', 1, c.id, 'again', '重试', 1)}${okBtn('retry', 'skip', c.id, 'next', '跳过')}${okBtn('retry', 'tell', c.id, 'comment', '补充说明')}</div><div class="qk detail"><button data-ask="通俗说明" data-id="${c.id}">${icon('plain')}通俗说明</button></div>` : '');
}
/* 排在这个 agent 的第几个 */
function queueNo(c) { return idxOf(V).qNo.get(c.id) || 0; }

/* ---------- 卡片 DOM 同步 ---------- */
let EL = {}, VIS = {}, SLOW = {};
let SEL = null, READY = false, DRAG = null, FILTER = null, PRESS = 0;
let needSync = true, needLayout = false, edgesDirty = true, minimapDirty = true;
const scheduleRender = () => { needSync = true; if (typeof wake === 'function') wake(); };
LISTENERS.push(() => { if (live()) scheduleRender(); });
const legendKey = c => c.kind === 'activity' && c.status === 'done' ? 'done' : c.kind;
/* 看全部时只有这些卡写字：目标、正在做的、等你的。做完的和还没开始的只留色块 */
const nowish = c => c.kind === 'goal' || (c.kind === 'activity' && c.status !== 'done') || (['question', 'assumption'].includes(c.kind) && c.status === 'open') || (c.kind === 'result' && c.review === 'pending') || (c.kind === 'plan' && !!c.ext);
/* 新建中的卡还没进事件日志，先叠在画面上 */
function view() {
  if (!NEW) return V;
  const s = { ...V, cards: { ...V.cards, new: NEW.card }, lanes: { ...V.lanes } };
  if (!NEW.card.free) { s.lanes[NEW.card.lane] = V.lanes[NEW.card.lane].slice(); laneInsert(s, NEW.card.lane, 'new', NEW.pos); }
  return s;
}
/* 有些字取决于别的卡：排第几个、agent 是不是停着 */
const agentOff = c => c.kind === 'activity' && c.status === 'running' && !!(V.meta[agentOf(c)] || {}).paused;
/* 轻量脏检查签名：O(1) 标量比较，替代每帧每卡调用 around(c) 生成 throwaway HTML */
function cardSig(c, ix, g) {
  const id = c.id, w = g.wait[id], me = g.by[id], b = BACK && !BACK.off && BACK.b === B.id && live() && BACK.by[id];
  const ts = ix.openThreadsByCard.get(id), tl = ix.tellsByCard.get(id);
  let h = c.v * 1021 + (c.kind === 'plan' ? (ix.qNo.get(id) || 0) * 17 : 0) + (me ? me.out.length * 29 : 0) + (b ? 3 : 0) + (ix.callsByCard.has(id) ? 5 : 0) + (tl ? tl.length * 41 : 0) + (ts ? ts.length * 53 : 0) + (c.kind === 'activity' && c.status === 'running' && V.meta[agentOf(c)] && V.meta[agentOf(c)].paused ? 1 : 0);
  if (w) for (let i = 0; i < w.length; i++) { const wc = V.cards[w[i]]; h = (h * 31 + (wc ? wc.v : 0) + (g.ring.has(w[i]) ? 7 : 0)) | 0; }
  if (c.kind === 'goal') h = (h * 31 + (V._rev || 0)) | 0;
  return h | 0;
}
const around = c => cardSig(c, idxOf(V), graphOf(V));
const pseudo = id => id[0] === '§' || id[0] === '¤';   // 一叠、把手：和卡片一起摆放，但不是卡
/* 卡片用 transform 定位，所以缩放要加在它后面，不能用单独的 scale 属性，那样连位置也会被缩 */
const grow = (el, k, o) => { el.animate([{ opacity: 0 }, { opacity: 1 }], o); el.animate([{ transform: `scale(${k})` }, { transform: 'scale(1)' }], { ...o, composite: 'add' }); };
function syncCards(R, was) {
  const host = B.dom.cards, F = B.fl, anim = READY && !CALM && !BG && MODE === 'board', dirty = new Set(), ix = idxOf(V), g = graphOf(V), bk = `${HIST}|${NOTES ? 1 : 0}|${B._foldVer || 0}|${B._actorSig || ''}`; let nth = 0;
  const gone = id => { EL[id].remove(); delete EL[id]; delete VIS[id]; delete HGT[id]; delete HN[id]; };
  for (const id in R.cards) {
    if (F.by[id]) continue;
    const c = R.cards[id];
    let el = EL[id], fresh = false;
    if (!el) { el = document.createElement('div'); el.dataset.id = id; el._v = -1; host.appendChild(el); EL[id] = el; fresh = true; }
    if (el._tuck) { el._tuck = 0; el._cls = ''; }
    const ed = !!(EDIT && EDIT.id === id);
    const cls = `card k-${c.kind} s-${agentOff(c) ? 'paused' : c.status || 'none'}` + (SEL === id ? ' sel' : '') + ((TOUR && TOUR.id === id) || (FF && FF.b === B && FF.id === id) ? ' lit' : '') + (changed(id) ? ' chg' : '') + (ed ? ' editing' : '') + (DRAG && DRAG.moved && DRAG.id === id ? ' lifted' : '')
      + (nowish(c) ? ' now' : '') + (c.quietAt && c.status === 'running' ? ' quiet' : '') + (FILTER && legendKey(c) !== FILTER ? ' dim' : '') + (POP && POP.can && id !== POP.rel ? POP.can.has(id) ? ' pickme' : ' unpick' : '') + (c.parked ? ' parked' : '') + (c.ext && c.status !== 'done' ? ' ext' : '') + (c.need && c.status === 'open' ? ' need' : '') + (graphOf(V).roots[id] && openTask(c) ? ' held' : '') + (el._tight ? ' tight' : '') + (el._flash ? ' flash' : '');
    if (el._cls !== cls) { el.className = cls; el._cls = cls; el._tilt = c.kind === 'note'; }
    if (ed) { if (!el._ed) { el.innerHTML = editHTML(c); dropHTML(el); el._ed = true; el._v = -1; dirty.add(id); } }
    else {
      const sv = el._ed ? -1 : cardSig(c, ix, g);
      if (el._ed || el._v !== sv || el._bk !== bk) {
        const f = document.activeElement;
        if (el._ed || !(el.contains(f) && f.tagName === 'INPUT')) { if (setHTML(el, cardHTML(c))) dirty.add(id); el._ed = false; el._v = sv; el._bk = bk; el._hist = HIST; }
      }
    }
    const run = c.kind === 'activity' && c.status === 'running' && !ed ? (c.steps || []).length + '/' + (c.focus || 0) : null; if (el._run !== run) { el._run = run; if (el._hold) el.style.removeProperty('--mh'); el._hold = run === null ? undefined : 0; dirty.add(id); }
    const pg = c.kind === 'activity' && c.status !== 'done' ? Math.round((c.progress || 0) * 100) : 0; if (el._pg !== pg) { el.style.setProperty('--pg', pg + '%'); el._pg = pg; }
    const w = cardW(c); if (el._w !== w) { el.style.width = w + 'px'; el._w = w; dirty.add(id); }
    const z = noteZ(c); if ((el._z || '') !== z) { el.style.zIndex = z; el._z = z; }
    const from = fresh && was && was.by[id] && VIS[was.by[id]];
    if (from) { VIS[id] = { x: from.x, y: from.y }; if (anim) grow(el, 0.8, { duration: 300, delay: Math.min(nth++, 14) * 16, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }); }
    else if (fresh && READY && (live() || PLAY)) grow(el, 0.9, { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
  }
  for (const id in F.items) {
    const it = F.items[id], h = itemHTML(it), w = itemW(R, it); let el = EL[id];
    if (!el) {
      el = document.createElement('div'); el.className = 'fd fd-' + it.k + (it.lane === 'anchor' ? ' col' : ''); el.dataset.fid = id; host.appendChild(el); EL[id] = el; dirty.add(id);
      const p = VIS[(it.k === 'grip' ? '§' : '¤') + it.key] || (was && was.by[it.ids[0]] && VIS[was.by[it.ids[0]]]); if (p) VIS[id] = { x: p.x, y: p.y };
      if (anim) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    }
    const dim = !!(FILTER && !it.ids.some(x => R.cards[x] && legendKey(R.cards[x]) === FILTER)); if (el._dim !== dim) { el._dim = dim; el.classList.toggle('dim', dim); }
    if (el._h !== h) { const n = it.ids.length; if (anim && el._n && n > el._n) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }], { duration: 320, composite: 'add' }); el._n = n; setHTML(el, h); dirty.add(id); }
    if (el._w !== w) { el.style.width = w + 'px'; el._w = w; dirty.add(id); }
  }
  for (const id in EL) {
    const el = EL[id];
    if (pseudo(id)) { if (!F.items[id]) gone(id); continue; }
    if (!R.cards[id]) { gone(id); continue; }
    if (!F.by[id] || el._tuck) continue;
    if (!anim) { gone(id); continue; }
    el._tuck = 1; el.classList.add('tuck'); later(() => { if (EL[id] && EL[id]._tuck) { gone(id); edgesDirty = true; } }, 340);   // 滑进那一叠，然后撤掉
  }
  if (dirty.size) measure([...dirty].filter(id => EL[id] && !EL[id]._tuck));
}
const redraw = id => { if (EL[id]) EL[id]._v = -1; scheduleRender(); };
/* 量卡片高度，只量变了的那几张。布局用近景高度；远景下卡片保持同样大小，只换成大字标题。
   缩小着、或者看板没露面时，拿一份副本到旁边的量具里量，不去动整块看板的样式 */
function measure(ids) {
  const k = B.lod, far = k === 'zm' || k === 'zf';
  if (!k && B.shown) {
    for (const id of ids) HN[id] = EL[id].offsetHeight;
  } else {
    const g = $('#gauge'), a = ids.map(id => { const c = EL[id].cloneNode(true); c.style.transform = 'none'; g.append(c); return c; });
    ids.forEach((id, i) => { HN[id] = a[i].offsetHeight; }); g.textContent = '';
  }
  B.hnRev = (B.hnRev || 0) + 1;
  for (const id of ids) { const el = EL[id]; if (el._hold !== undefined && HN[id] > el._hold) { el._hold = HN[id]; el.style.setProperty('--mh', HN[id] + 'px'); } }   // 执行中的卡只长不缩：说明时长时短，周围不跟着上下跳
  for (const id of ids) if (EL[id]._nh !== HN[id]) { EL[id].style.setProperty('--nh', HN[id] + 'px'); EL[id]._nh = HN[id]; }
  for (const id of ids) if (EL[id]._tight) { EL[id]._tight = 0; EL[id].classList.remove('tight', 'tight1'); }
  if (far && B.shown) farFit(ids); else for (const id of ids) HGT[id] = HN[id];
}
/* 远景里字大，留的那一句可能比近看时还占地方：放不下就不留 */
function farFit(ids) {
  for (const id of ids) HGT[id] = EL[id].offsetHeight;
  const big = ids.filter(id => HGT[id] > HN[id] + 3 && !EL[id]._tight); if (!big.length) return;
  for (const id of big) { EL[id]._tight = 1; EL[id].classList.add('tight'); } for (const id of big) HGT[id] = EL[id].offsetHeight;
  const still = big.filter(id => HGT[id] > HN[id] + 3); for (const id of still) EL[id].classList.add('tight1'); for (const id of still) HGT[id] = EL[id].offsetHeight;   // 还是高：标题也只留一行，别压到下面那张
}
const regauge = () => { const a = Object.keys(EL); for (const id of a) if (EL[id]._tight) { EL[id]._tight = 0; EL[id].classList.remove('tight', 'tight1'); } if (B.shown && (B.lod === 'zm' || B.lod === 'zf')) farFit(a); else for (const id of a) HGT[id] = HN[id]; edgesDirty = B.moving = true; };   // 换了远近，或者刚露面
function flashCard(id) {
  const el = EL[id]; if (!el) return;
  el._flash = true; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  clearTimeout(el._ft); el._ft = setTimeout(() => { el._flash = false; el.classList.remove('flash'); el._cls = ''; scheduleRender(); }, 1700);
}

/* ---------- 工作线：框、标题、线尾的“＋” ---------- */
let FEL = {}, FV = {}, TV = {};
function headHTML(k) {
  const L = LANE_DEF[k], m = V.meta[k], on = live(), ts = openOnly(laneThreads(V, k)), n = msgCount(ts);
  let sub = '';
  if (L.agent) {
    const st = agentState(V, L.agent), [, t, ic] = ST[st.state], tx = { run: st.text + (st.more > 0 ? ` · 另有 ${st.more}` : ''), wait: st.text, blocked: st.text }[st.state] || '';
    sub = `<span class="frame-s fs-${st.state}" title="${t}">${st.state === 'run' ? '' : icon(ic)}${esc(tx)}</span>${tx || !ACTORS[k].job ? '' : `<span class="frame-n kl">${esc(ACTORS[k].job)}</span>`}`;
  }
  const stNow = L.agent ? agentState(V, L.agent) : null;
  return (L.agent ? `<button class="av-b" data-pick="a:${k}" title="${esc(nameOf(k))}" data-why="${esc((ACTORS[k].job ? '负责' + ACTORS[k].job + '。' : '') + '点击更换形象')}">${av(k, false, '', MOOD_OF[stNow.state]).replace(/ title="[^"]*"/, '')}</button>` : `<span class="fi">${icon(k === 'anchor' ? 'goal' : 'decision')}</span>`) + `<span class="frame-t" data-lt="${k}" title="双击重命名">${esc(m.title)}</span>${L.agent ? '' : `<span class="frame-n kl">${LANE_WHY[k]}</span>`}${sub}`
    + (on ? `<span class="frame-tools"><button class="ft${ts.some(isUnread) ? ' new' : ''}" data-lact="comment" data-lane="${k}" title="${L.agent ? '留言' : '评论'}">${icon('comment')}${n || ''}</button>`
      + (L.agent ? `<button class="ft${m.paused ? ' on' : ''}" data-lact="pause" data-lane="${k}" title="${m.paused ? '继续' : '暂停'}">${icon(m.paused ? 'play' : 'pause')}</button>` : '')
      + (k !== 'anchor' && V.lanes[k].length ? `<button class="ft fs" data-fold="row:${k}" title="${B.shut[k] ? '展开此工作线' : '收起此工作线'}">${icon(B.shut[k] ? 'down' : 'upc')}</button>` : '') + '</span>' : '');
}
function renderFrames() {
  const host = B.dom.frames, noGoal = !Object.values(V.cards).some(c => c.kind === 'goal');
  for (const k in FEL) if (k !== '+' && !ALL_LANES.includes(k)) { FEL[k].el.remove(); FEL[k].tile.remove(); delete FEL[k]; delete FV[k]; delete TV[k]; }
  for (const k of ALL_LANES) {
    let f = FEL[k];
    if (!f) {
      const el = document.createElement('div'); el.className = 'frame'; el.dataset.fr = k; el.innerHTML = '<div class="frame-hd"></div>';
      const tile = document.createElement('button'); tile.className = 'tile'; tile.dataset.lact = 'add'; tile.dataset.lane = k;
      host.append(el, tile);
      f = FEL[k] = { el, hd: el.firstChild, tile };
    }
    const h = headHTML(k);
    if (!f.renaming) setHTML(f.hd, h);
    const add = k === 'anchor' && noGoal ? ['goal', '目标'] : [LANE_DEF[k].kind === 'plan' ? 'task' : LANE_DEF[k].kind, LANE_DEF[k].add];
    setHTML(f.tile, icon('plus') + icon(add[0]) + word(add[1])); if (f.tile._t !== add[1]) { f.tile._t = add[1]; f.tile.title = '添加' + add[1]; }
    f.el.classList.toggle('off', !!V.meta[k].paused);
    const bar = !!(B.fl.flow[k][0] && B.fl.flow[k][0].k === 'bar'); if (f.bar !== bar) { f.bar = bar; f.el.classList.toggle('bar', bar); f.tile.hidden = bar; }
  }
  if (!FEL['+']) {
    const tile = document.createElement('button'); tile.className = 'tile plus'; tile.dataset.lact = 'agent'; tile.innerHTML = icon('plus') + icon('agent') + word('Agent'); tile.title = '添加 Agent'; tile.dataset.why = '为此看板添加一个 agent';
    host.append(tile); FEL['+'] = { tile };
  }
  // 打开的一叠：后面垫一块底，看得出哪些是一起的
  const on = new Set();
  for (const b of B.fl.bands) {
    const a = b.ids.map(id => POS[id]).filter(Boolean); if (!a.length || !POS[b.from]) continue; on.add(b.key);
    let el = B.bel[b.key]; if (!el) { el = B.bel[b.key] = document.createElement('i'); el.className = 'band' + (b.day ? ' day' : ''); host.prepend(el); }
    const col = b.lane === 'anchor', x0 = POS[b.from].x, y0 = POS[b.from].y, x1 = Math.max(...a.map(p => p.x + p.w)), y1 = Math.max(...b.ids.filter(id => POS[id]).map(id => POS[id].y + nh(id))), q = b.day ? 5 : 10, t = `left:${x0 - q}px;top:${y0 - q}px;width:${x1 - x0 + q * 2}px;height:${y1 - y0 + q * 2}px`;
    if (el._t !== t) { el.style.cssText = t; el._t = t; } el.classList.toggle('col', col);
  }
  for (const k in B.bel) if (!on.has(k)) { B.bel[k].remove(); delete B.bel[k]; }
}

/* ---------- 位置平滑移动 ---------- */
function easeTo(o, t, k, eps = 0.3) {
  let mv = false;
  for (const p in t) {
    if (o[p] === undefined || Math.abs(t[p] - o[p]) < eps) { if (o[p] !== t[p]) { o[p] = t[p]; mv = true; } }
    else { o[p] += (t[p] - o[p]) * k; mv = true; }
  }
  return mv;
}
function stepVis(dt, now) {
  let mv = false;
  const kf = 1 - Math.exp(-dt / 1000 * 9);
  for (const id in POS) {
    if (!EL[id]) continue;
    const p = POS[id], v = VIS[id] || (VIS[id] = {});
    if (easeTo(v, { x: p.x, y: p.y }, SLOW[id] > now ? 1 - Math.exp(-dt / 1000 * 2.6) : kf)) mv = true;
  }
  for (const k of ALL_LANES) {
    if (easeTo(FV[k] || (FV[k] = {}), frameBox(k), kf)) mv = true;
    if (easeTo(TV[k] || (TV[k] = {}), TILE[k], kf)) mv = true;
  }
  if (easeTo(TV['+'] || (TV['+'] = {}), TILE['+'], kf)) mv = true;
  if (mv) VIS_REV++;
  return mv;
}
function applyVis() {
  const put = (el, t) => { if (el._p !== t) { el.style.cssText = t; el._p = t; } };   // 没挪窝的不碰
  for (const id in EL) { const v = VIS[id], el = EL[id]; if (!v) continue; const t = `translate(${v.x.toFixed(1)}px,${v.y.toFixed(1)}px)${el._tilt ? ' rotate(var(--tilt))' : ''}`; if (el._p !== t) { el.style.transform = t; el._p = t; } }
  for (const k of ALL_LANES) {
    const f = FEL[k], b = FV[k], t = TV[k]; if (!f || !b || !t) continue;
    put(f.el, `left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px`);
    put(f.tile, `transform:translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px);width:${t.w}px;height:${t.h}px`);
  }
  const a = FEL['+'], t = TV['+']; if (a && t) put(a.tile, `transform:translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px);width:${t.w}px;height:${t.h}px`);
}

/* ---------- 连线 ---------- */
function box(id) { const i = rep(id), v = VIS[i], p = POS[i]; if (!v || !p || v.x === undefined) return null; return { x: v.x, y: v.y, w: p.w, h: HGT[i] || nh(i) }; }   // 收着的卡，位置就是那一叠
function bez(t, a, b, c, d) { const u = 1 - t, f = k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]; return { x: f('x'), y: f('y') }; }
const MIDS = [0.5, 0.32, 0.68];   // 标签可以放的几个位置，撞上别的标签就换一个
function curve(A, B, under) {
  const ac = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, bc = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
  const dx = bc.x - ac.x, dy = bc.y - ac.y, m = h => Math.min(24, h / 2), lo = Math.max(A.y, B.y), hi = Math.min(A.y + A.h, B.y + B.h);
  let p1, p2, c1, c2;
  if (under) {                                   // 同一行里隔着别的卡：先直着下到最高那张卡的底，再从下面绕过去
    const s = dx > 0 ? 1 : -1, h = 36, f = q => q.x.toFixed(1) + ',' + q.y.toFixed(1);
    p1 = { x: ac.x + s * A.w * 0.2, y: A.y + A.h }; p2 = { x: bc.x - s * B.w * 0.2, y: B.y + B.h };
    const u1 = { x: p1.x, y: under }, u2 = { x: p2.x, y: under }; c1 = { x: p1.x, y: under + h }; c2 = { x: p2.x, y: under + h };
    return { d: `M${f(p1)} L${f(u1)} C${f(c1)} ${f(c2)} ${f(u2)} L${f(p2)}`, p1, p2, c2: { x: p2.x, y: p2.y + 1 }, mids: MIDS.map(t => bez(t, u1, c1, c2, u2)) };
  }
  if (Math.abs(dx) > (A.w + B.w) / 2 + 8 && hi - lo > 34) {   // 左右并排：走直线
    const s = dx > 0 ? 1 : -1, y = clamp((ac.y + bc.y) / 2, lo + 16, hi - 16);
    p1 = { x: s > 0 ? A.x + A.w : A.x, y }; p2 = { x: s > 0 ? B.x : B.x + B.w, y };
    c1 = { x: p1.x + (p2.x - p1.x) / 3, y }; c2 = { x: p2.x - (p2.x - p1.x) / 3, y };
  } else if (Math.abs(dx) > (A.w + B.w) / 2 + 8) {
    const s = dx > 0 ? 1 : -1;
    p1 = { x: s > 0 ? A.x + A.w : A.x, y: clamp(bc.y, A.y + m(A.h), A.y + A.h - m(A.h)) };
    p2 = { x: s > 0 ? B.x : B.x + B.w, y: clamp(ac.y, B.y + m(B.h), B.y + B.h - m(B.h)) };
    const k = Math.max(36, Math.abs(p2.x - p1.x) * 0.45);
    c1 = { x: p1.x + s * k, y: p1.y }; c2 = { x: p2.x - s * k, y: p2.y };
  } else {
    const s = dy > 0 ? 1 : -1, q = w => Math.min(30, w / 2);
    p1 = { x: clamp(bc.x, A.x + q(A.w), A.x + A.w - q(A.w)), y: s > 0 ? A.y + A.h : A.y };
    p2 = { x: clamp(ac.x, B.x + q(B.w), B.x + B.w - q(B.w)), y: s > 0 ? B.y : B.y + B.h };
    const k = Math.max(36, Math.abs(p2.y - p1.y) * 0.45);
    c1 = { x: p1.x, y: p1.y + s * k }; c2 = { x: p2.x, y: p2.y - s * k };
  }
  const f = p => p.x.toFixed(1) + ',' + p.y.toFixed(1);
  return { d: `M${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)}`, p1, p2, c1, c2, mids: MIDS.map(t => bez(t, p1, c1, c2, p2)) };
}
let EMID = {};   // 每条线的中点，弹出菜单时用
/* 懒预计算：按 (B, B.fl, VIS_REV) 缓存；每条线的顺序、底边和竖缝仅在被跨线边用到时才算一次 */
let _RC = null;
function routeCtx() {
  if (_RC && _RC.b === B && _RC.fl === B.fl && _RC.vr === VIS_REV) { _RC.use = {}; return _RC; }
  const rowOf = {}; for (let i = 0; i < LANE_KEYS.length; i++) rowOf[LANE_KEYS[i]] = i;
  const rc = { b: B, fl: B.fl, vr: VIS_REV, rowOf, seq: {}, ends: {}, gaps: {}, pos: {}, boxes: {}, use: {} };
  rc.box = id => { const r = rep(id); return rc.boxes[r] !== undefined ? rc.boxes[r] : (rc.boxes[r] = box(r)); };
  rc.getSeq = k => rc.seq[k] || (rc.seq[k] = (B.fl && B.fl.flow[k] ? B.fl.flow[k].map(x => x.id) : []));
  rc.getPos = (k, r) => {
    let m = rc.pos[k];
    if (!m) { const s = rc.getSeq(k); m = rc.pos[k] = Object.create(null); for (let i = 0; i < s.length; i++) m[s[i]] = i; }
    return m[r] ?? -1;
  };
  rc.getEnd = k => {
    if (rc.ends[k] !== undefined) return rc.ends[k];
    const s = rc.getSeq(k); let mx = 0;
    for (let i = 0; i < s.length; i++) { const p = rc.box(s[i]); if (p && p.y + p.h > mx) mx = p.y + p.h; }
    return rc.ends[k] = mx;
  };
  rc.getGap = k => {
    if (rc.gaps[k]) return rc.gaps[k];
    const s = rc.getSeq(k), cs = [];
    for (let i = 0; i < s.length; i++) { const id = s[i]; if (id[0] === '¤') continue; const p = rc.box(id); if (p) cs.push(p); }
    cs.sort((p, q) => p.x - q.x);
    const gs = [LX + PAD / 2]; for (let i = 0; i < cs.length; i++) gs.push(cs[i].x + cs[i].w + GAP / 2);
    const end = TILE[k] ? TILE[k].x + TILE[k].w + GAP / 2 : LX; gs.push(end);
    return rc.gaps[k] = { gs, end };
  };
  return _RC = rc;
}
function slotFast(rc, k, x) {
  if (!rc) return slot(k, x);
  const info = rc.getGap(k);
  if (x >= info.end) return x;
  const gs = info.gs; let best = gs[0], bd = Math.abs(best - x);
  for (let i = 1; i < gs.length; i++) { const d = Math.abs(gs[i] - x); if (d < bd) { bd = d; best = gs[i]; } }
  return best;
}
function between(e, rc) {
  const a = V.cards[e.from], b = V.cards[e.to];
  if (a.free || b.free || a.lane !== b.lane || !(rc ? a.lane in rc.rowOf : LANE_KEYS.includes(a.lane))) return 0;
  const l = rc ? rc.getSeq(a.lane) : seqOf(a.lane), ra = rep(a.id), rb = rep(b.id);
  const i = rc ? rc.getPos(a.lane, ra) : l.indexOf(ra), j = rc ? rc.getPos(a.lane, rb) : l.indexOf(rb);
  if (i < 0 || j < 0 || Math.abs(i - j) < 2) return 0;
  let mx = 0; for (let k = Math.min(i, j), hi = Math.max(i, j); k <= hi; k++) { const x = rc ? rc.box(l[k]) : box(l[k]); if (x && x.y + x.h > mx) mx = x.y + x.h; }
  return mx;
}
function slot(k, x) {
  const cs = seqOf(k).filter(id => id[0] !== '¤').map(box).filter(Boolean).sort((p, q) => p.x - q.x), gaps = [LX + PAD / 2, ...cs.map(p => p.x + p.w + GAP / 2)], end = TILE[k].x + TILE[k].w + GAP / 2;
  return x >= end ? x : [...gaps, end].reduce((m, g) => Math.abs(g - x) < Math.abs(m - x) ? g : m);
}
const bandEnd = (k, rc) => rc ? rc.getEnd(k) : Math.max(0, ...seqOf(k).map(id => { const p = box(id); return p ? p.y + p.h : 0; }));
const SPREAD = [0, 5, -5, 9, -9], PORTS = [0, 17, -17, 34, -34, 51, -51];
function route(e, useOrRc = {}) {
  const rc = useOrRc && useOrRc.getGap ? useOrRc : null, use = rc ? rc.use : useOrRc;
  const rf = rep(e.from), rt = rep(e.to), P = rc ? rc.box(rf) : box(e.from), Q = rc ? rc.box(rt) : box(e.to); if (!P || !Q) return null;
  const nth = (k, a) => a[(use[k] = (use[k] ?? -1) + 1) % a.length];
  const a = V.cards[e.from], b = V.cards[e.to], row = c => c.free ? -1 : rc ? (c.lane in rc.rowOf ? rc.rowOf[c.lane] : -1) : LANE_KEYS.indexOf(c.lane), i = row(a), j = row(b), at = (K, x) => clamp(x, K.x + Math.min(30, K.w / 2), K.x + K.w - Math.min(30, K.w / 2));
  if (i >= 0 && j >= 0 && i !== j) {
    const s = j > i ? 1 : -1, cx = P.x + P.w / 2, dx = Q.x + Q.w / 2 - cx, pass = [];
    for (let r = i + s; r !== j; r += s) { const k = LANE_KEYS[r], shut = B.fl.flow[k][0] && B.fl.flow[k][0].k === 'bar', y0 = LB[k].y + (shut ? 0 : TOP), y1 = shut ? LB[k].y + LB[k].h : Math.max(y0, bandEnd(k, rc)), g = slotFast(rc, k, cx + dx * (r - i) / (j - i)); pass.push({ x: g + nth(k + Math.round(g), SPREAD), y0: s > 0 ? y0 : y1, y1: s > 0 ? y1 : y0 }); }
    const p1 = { x: at(P, at(P, pass.length ? pass[0].x : Q.x + Q.w / 2) + nth(rf + s, PORTS)), y: s > 0 ? P.y + P.h : P.y }, p2 = { x: at(Q, at(Q, pass.length ? last(pass).x : cx) + nth(rt + -s, PORTS)), y: s > 0 ? Q.y : Q.y + Q.h };
    const from = { x: p1.x, y: s > 0 ? Math.max(p1.y, bandEnd(a.lane, rc)) : p1.y }, to = { x: p2.x, y: s > 0 ? p2.y : Math.max(p2.y, bandEnd(b.lane, rc)) };
    let d = `M${p1.x.toFixed(1)},${p1.y.toFixed(1)} L${from.x.toFixed(1)},${from.y.toFixed(1)}`, c = from; const mids = [];
    for (const w of [...pass, { x: to.x, y0: to.y, y1: to.y }]) {
      const k = Math.abs(w.y0 - c.y) * 0.55, q1 = { x: c.x, y: c.y + s * k }, q2 = { x: w.x, y: w.y0 - s * k }, end = { x: w.x, y: w.y0 };
      d += ` C${q1.x.toFixed(1)},${q1.y.toFixed(1)} ${q2.x.toFixed(1)},${q2.y.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)} L${w.x.toFixed(1)},${w.y1.toFixed(1)}`;
      for (let n = 0; n < MIDS.length; n++) { const p = bez(MIDS[n], c, q1, q2, end); p.n = n; mids.push(p); }
      c = { x: w.x, y: w.y1 };
    }
    return { d: d + ` L${p2.x.toFixed(1)},${p2.y.toFixed(1)}`, p1, p2, c2: { x: p2.x, y: p2.y - s }, mids: mids.sort((x, y) => x.n - y.n) };
  }
  const col = c => !c.free && c.lane === 'anchor', inRow = i >= 0 ? a : b, k = inRow.lane;
  if (col(a) && col(b) && Math.abs((rc ? rc.getPos('anchor', rf) : seqOf('anchor').indexOf(rf)) - (rc ? rc.getPos('anchor', rt) : seqOf('anchor').indexOf(rt))) > 1) {
    const x = P.x + P.w, p1 = { x, y: P.y + P.h / 2 }, p2 = { x: Q.x + Q.w, y: Q.y + Q.h / 2 }, c1 = { x: x + 42, y: p1.y }, c2 = { x: x + 42, y: p2.y }, f = q => q.x.toFixed(1) + ',' + q.y.toFixed(1);
    return { d: `M${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)}`, p1, p2, c2: { x: p2.x + 1, y: p2.y }, mids: MIDS.map(t => bez(t, p1, c1, c2, p2)) };
  }
  if ((col(a) && j >= 0 || col(b) && i >= 0) && ((rc ? rc.getPos(k, rep(inRow.id)) : seqOf(k).indexOf(rep(inRow.id))) > 0 || POS[rep(inRow.id)].x > LX + PAD + 4)) {
    const K = col(a) ? P : Q, C = col(a) ? Q : P, x0 = K.x + K.w, y0 = K.y + K.h / 2, gx = (ANCHOR.x + ANCHOR.w + LX) / 2, up = LB[LANE_KEYS[LANE_KEYS.indexOf(k) - 1]], gy = up ? (up.y + up.h + LB[k].y) / 2 : LB[k].y - LGAP / 2, x1 = at(C, C.x), y1 = C.y, v = Math.sign(gy - y0) || 1, q = Math.min(16, Math.abs(gy - y0) / 2);
    const n = v => v.toFixed(1);
    const fwd = `M${n(x0)},${n(y0)} L${n(gx - 8)},${n(y0)} Q${n(gx)},${n(y0)} ${n(gx)},${n(y0 + v * q)} L${n(gx)},${n(gy - v * q)} Q${n(gx)},${n(gy)} ${n(gx + 16)},${n(gy)} L${n(x1 - 16)},${n(gy)} Q${n(x1)},${n(gy)} ${n(x1)},${n(gy + 16)} L${n(x1)},${n(y1)}`;
    const p = { x: x0, y: y0 }, r = { x: x1, y: y1 }, mids = MIDS.map(t => ({ x: gx + (x1 - gx) * t, y: gy }));
    return col(a) ? { d: fwd, p1: p, p2: r, c2: { x: x1, y: y1 - 1 }, mids } : { d: fwd, p1: r, p2: p, c2: { x: x0 + 1, y: y0 }, mids };
  }
  return curve(P, Q, between(e, rc));
}
/* 画哪些线。卡片是按“谁在做”摆的，不是按关系摆的，全画出来一定到处穿。所以平时只画两种：
   真卡住的（源头 → 被它卡住的），和挨着的“任务 → 结果”。
   指着或选中一张卡，才亮出它的；想看完整的来龙去脉，换成按关系排的摆法（06d） */
let LINES = false, HOV = null, HOVT = 0;    // 一直显示全部；正指着哪张
const LINE_ZH = { 依赖: '先完成', 卡住: '先决策', 影响: '遵循', 依据: '参考', 产出: '产出', 补充: '补充', 取代: '取代' };
const beside = (a, b) => { const x = V.cards[a], y = V.cards[b]; if (x.free || y.free || x.lane !== y.lane) return false; const l = seqOf(x.lane); return Math.abs(l.indexOf(a) - l.indexOf(b)) === 1; };
function linesNow() {
  const g = graphOf(V), base = [], hot = [], r = (HOV || SEL) && rep(HOV || SEL);
  for (const id in V.edges) {
    const e = V.edges[id], a = causeOf(e), b = fruitOf(e), x = rep(a), y = rep(b); if (x === y || !POS[x] || !POS[y]) continue;   // 两头都在同一叠里，不画
    const hold = (e.rel === '依赖' || e.rel === '卡住') && (g.by[a] || g.ring.has(a)) && (g.wait[b] || []).includes(a) ? g.by[a] ? g.by[a].k : 'loop' : '', o = { id, e, a, b, x, y, hold };
    if (r && (x === r || y === r)) hot.push(o);
    if (LINES || hold || (e.rel === '产出' && beside(a, b))) base.push(o);
  }
  return [base, hot];
}

function renderEdges() {
  const [base, hot] = linesNow(), G = B.dom.edges, H = B.dom.hot, rc = routeCtx();
  patchEdgeGroup(G, drawEdgeList(base, false, rc));
  rc.use = {};
  const hadH = H.childNodes && H.childNodes.length > 0;
  patchEdgeGroup(H, drawEdgeList(hot, true, rc));
  const hasH = hot.length > 0;
  G.parentNode.classList.toggle('lit', hasH && !LINES);
  if (!hadH && hasH && !CALM && !BG) H.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
}
/* 键值原地更新 SVG 连线：只修改端位/样式变化了的 <g>，不每帧重解析整层 SVG */
const EDGE_NS = 'http://www.w3.org/2000/svg';
function drawEdgeList(list, hot, rc) {
  const all = new Map(), out = [];
  for (let i = 0; i < list.length; i++) { const o = list[i], one = o.x === o.a && o.y === o.b, k = one ? o.id : `${o.x}>${o.y}:${o.e.rel}`, h = all.get(k); if (h) h.ids.push(o.id); else all.set(k, { ...o, ids: [o.id], one }); }
  const put = [], ah = B.lod === 'zf' ? 20 : B.lod === 'zm' ? 14 : 10, words = (hot || LINES) && NOTES && !B.lod && !BG, crowd = !hot && all.size > 10, now = id => { const c = V.cards[id]; return c && nowish(c) && c.kind !== 'goal'; };
  for (const { e, a, b, x, y, ids, one, hold } of all.values()) {
    const R = route({ from: a, to: b, rel: e.rel }, rc); if (!R) continue;
    const { d, p1, p2, c2, mids } = R, n1 = ids.length, short = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 60, col = hold === 'fail' ? 'var(--warn)' : hold ? 'var(--q)' : 'var(--ink3)', op = FILTER && !ids.some(id => [V.edges[id].from, V.edges[id].to].some(z => legendKey(V.cards[z]) === FILTER)) ? '.12' : '';
    const say = LINE_ZH[e.rel] || e.rel, t = (words && !short ? say : '') + (n1 > 1 ? (words && !short ? ' ' : '') + n1 : ''), tw = [...t].reduce((n, c) => n + (c > '~' ? 12 : c === ' ' ? 4 : 7.4), 0), lw = t ? 30 + tw + 6 : 26;
    const free = mids.find(m => !put.some(q => Math.abs(q.x - m.x) < (q.w + lw) / 2 + 6 && Math.abs(q.y - m.y) < 28)), mid = free || mids[0], tag = (hot || LINES || n1 > 1) && !short && free;
    if (tag) put.push({ ...mid, w: lw });
    for (const id of ids) EMID[id] = mid;
    const an = Math.atan2(p2.y - c2.y, p2.x - c2.x), ca = Math.cos(an), sa = Math.sin(an), bx = p2.x - ca * ah, by = p2.y - sa * ah, hw = ah / 2, n = v => v.toFixed(1), x0 = mid.x - lw / 2;
    const cls = (short ? 'short' : '') + (tag ? '' : ' notag') + (n1 > 1 ? ' many' : '') + (hold ? ' hold' : '') + (crowd && !hold && !ids.some(id => now(V.edges[id].from) || now(V.edges[id].to)) ? ' past' : '');
    const pts = `${n(p2.x)},${n(p2.y)} ${n(bx - sa * hw)},${n(by + ca * hw)} ${n(bx + sa * hw)},${n(by - ca * hw)}`;
    const lbl = short && !hot ? '' : `<g class="elabel" data-tip="${say}${n1 > 1 ? ' · ' + n1 + ' 条' : ''}"${one ? '' : ' data-why="连接到已收起的卡片，点击查看"'}>${t ? `<rect x="${n(x0)}" y="${n(mid.y - 13)}" width="${n(lw)}" height="26" rx="13"/>` : `<circle cx="${n(mid.x)}" cy="${n(mid.y)}" r="13"/>`}<use href="#r-${IC[e.rel] || 'Link'}" x="${n(t ? x0 + 8 : mid.x - 8)}" y="${n(mid.y - 8)}" width="16" height="16"/>${t ? `<text x="${n(x0 + 28)}" y="${n(mid.y + 4.2)}">${t}</text>` : ''}</g>`;
    out.push({ key: ids[0], es: one ? '' : ids.join(' '), x, y, cls, col, op, off: e.rel === '取代', d, pts, lbl });
  }
  return out;
}
function patchEdgeGroup(host, items) {
  const map = host._em || (host._em = new Map()), keep = new Set();
  for (let i = 0; i < items.length; i++) {
    const it = items[i]; keep.add(it.key);
    let rec = map.get(it.key);
    if (!rec) {
      const g = document.createElementNS(EDGE_NS, 'g');
      g.setAttribute('data-edge', it.key);
      g.innerHTML = `<path class="ln"/><polygon class="arrow"/><path class="hit"/>`;
      rec = { g, ln: g.childNodes[0], ar: g.childNodes[1], hit: g.childNodes[2], lb: null, d: '', pts: '', cls: '', col: '', op: '', lbl: '', es: '', off: false };
      map.set(it.key, rec); host.appendChild(g);
    }
    if (rec.cls !== it.cls) { rec.g.setAttribute('class', it.cls); rec.cls = it.cls; }
    if (rec.col !== it.col) { rec.g.style.color = it.col; rec.col = it.col; }
    if (rec.op !== it.op) { rec.g.style.opacity = it.op; rec.op = it.op; }
    if (rec.es !== it.es) { if (it.es) rec.g.setAttribute('data-es', it.es); else rec.g.removeAttribute('data-es'); rec.es = it.es; }
    if (rec.a !== it.x) { rec.g.setAttribute('data-a', it.x); rec.a = it.x; }
    if (rec.z !== it.y) { rec.g.setAttribute('data-z', it.y); rec.z = it.y; }
    if (rec.off !== it.off) { rec.ln.classList.toggle('off', it.off); rec.off = it.off; }
    if (rec.d !== it.d) { rec.ln.setAttribute('d', it.d); rec.hit.setAttribute('d', it.d); rec.d = it.d; }
    if (rec.pts !== it.pts) { rec.ar.setAttribute('points', it.pts); rec.pts = it.pts; }
    if (rec.lbl !== it.lbl) {
      if (rec.lb) { rec.lb.remove(); rec.lb = null; }
      if (it.lbl) { const tmp = document.createElementNS(EDGE_NS, 'g'); tmp.innerHTML = it.lbl; rec.lb = tmp.firstChild; if (rec.lb) rec.g.appendChild(rec.lb); }
      rec.lbl = it.lbl;
    }
  }
  for (const [k, rec] of map) if (!keep.has(k)) { rec.g.remove(); map.delete(k); }
}
/* 指着一张卡停一下，它的关系才亮出来；鼠标只是路过就不闪 */
function hoverRel(id) {
  clearTimeout(HOVT); if (id === HOV) return;
  HOVT = setTimeout(() => { if (DRAG && DRAG.moved) return; HOV = id; edgesDirty = true; if (typeof wake === 'function') wake(); }, id ? HOV ? 60 : 150 : 90);
}
function setLines(on) { LINES = on; put('agent-board/lines', on); for (const id in BOARDS) if (BOARDS[id] !== B) BOARDS[id].needSync = true; edgesDirty = true; WDIRTY = true; WAT = 0; say(on ? '始终显示全部关联' : '仅在悬停时显示关联'); renderPanel(); }

/* ---------- 镜头 ---------- */
/* CAM 是相对当前看板的镜头，卡片坐标直接拿来用；U 是整面大画布的镜头，两者在 11 里互换 */
const CAM = { x: 0, y: 0, z: 0.5 };
let camAnim = null, VPR = null;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // 系统设了“减少动态效果”就直接切过去
const vp = () => $('#viewport');
const vpRect = () => VPR || (VPR = vp().getBoundingClientRect());

/* 先拉远、再平移、再推近的最省眼路径（van Wijk & Nuij, 2003）：飞得再远也看得清是从哪到哪 */
function zoomPath(a, b, rho = 1.28) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r2 = rho * rho;
  if (d < 1e-3 * Math.min(a.w, b.w)) {
    const L = Math.log(b.w / a.w);
    return { len: Math.abs(L) / rho, at: t => ({ x: a.x + dx * t, y: a.y + dy * t, w: a.w * Math.exp(L * t) }) };
  }
  const b0 = (b.w * b.w - a.w * a.w + r2 * r2 * d * d) / (2 * a.w * r2 * d), b1 = (b.w * b.w - a.w * a.w - r2 * r2 * d * d) / (2 * b.w * r2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), len = (r1 - r0) / rho, ch = Math.cosh(r0), sh = Math.sinh(r0);
  return { len, at: t => { const s = t * len, u = a.w / (r2 * d) * (ch * Math.tanh(rho * s + r0) - sh); return { x: a.x + u * dx, y: a.y + u * dy, w: a.w * ch / Math.cosh(rho * s + r0) }; } };
}
/* 和 CSS cubic-bezier 一样的缓动：起步快，收尾慢 */
function bezEase(x1, y1, x2, y2) {
  const f = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t, g = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return x => { let t = x; for (let i = 0; i < 6; i++) { const s = g(x1, x2, t); if (Math.abs(s) < 1e-4) break; t -= (f(x1, x2, t) - x) / s; } return f(y1, y2, clamp(t, 0, 1)); };
}
const EASE = bezEase(0.4, 0, 0.12, 1), QUICK = t => 1 - (1 - t) ** 3;
/* 围着一个点缩放：那个点在屏幕上纹丝不动 */
const zoomLine = (a, b) => ({ len: 0, at: t => { const w = a.w * Math.exp(Math.log(b.w / a.w) * t), k = b.w === a.w ? t : (w - a.w) / (b.w - a.w); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w }; } });
/* o.wall：目标按大画布坐标给；o.hop：跨看板飞行；o.zoom：一档一档缩放，立刻就动 */
function flyTo(t, dur, o = {}) {
  if (BG) return;
  const r = vpRect(), K = o.wall ? U : CAM, q = c => ({ x: (r.width / 2 - c.x) / c.z, y: (r.height / 2 - c.y) / c.z, w: r.width / c.z });
  const p = (o.zoom ? zoomLine : zoomPath)(q(K), q(t));
  camAnim = { p, t, ease: o.zoom ? QUICK : EASE, wall: !!o.wall, hop: !!o.hop, zoom: !!o.zoom, done: o.done, t0: performance.now(), dur: CALM ? 0 : dur || clamp(p.len * 460, 360, o.hop ? 1300 : 950) };
  if (typeof wake === 'function') wake();
}
function stepCam(now) {
  const a = camAnim, K = a.wall ? U : CAM, k = a.dur ? clamp((now - a.t0) / a.dur, 0, 1) : 1;
  if (k >= 1) { K.x = a.t.x; K.y = a.t.y; K.z = a.t.z; camAnim = null; }
  else { const q = a.p.at(a.ease(k)), r = vpRect(); K.z = r.width / q.w; K.x = r.width / 2 - q.x * K.z; K.y = r.height / 2 - q.y * K.z; }
  if (a.wall) { camFromU(); paintCam(); } else applyCam(!a.zoom);
  if (k >= 1 && a.done) a.done();
}
function zoomAt(sx, sy, nz) {
  nz = clamp(nz, WALL.z * 0.86 * B.T.s, Math.max(2.2, CAM.z));   // 放得很大时平移到隔壁，比例可能已经超过上限，别往回跳
  const wx = (sx - CAM.x) / CAM.z, wy = (sy - CAM.y) / CAM.z;
  CAM.z = nz; CAM.x = sx - wx * nz; CAM.y = sy - wy * nz;
  camAnim = null; applyCam();
}
/* 把一块区域放进画面：左边让开新建栏，下面让开时间轴 */
function camForBox(b, maxZ = 1, pad = 50, left = 80) {
  const r = vpRect(), L = r.width > 620 ? Math.max(pad, left) : Math.min(pad, 16), W = r.width - L - Math.min(pad, L), H = r.height - pad * 2 - 44;
  const z = clamp(Math.min(W / b.w, H / b.h), 0.08, maxZ);
  return { z, x: L + W / 2 - (b.x + b.w / 2) * z, y: pad + H / 2 - (b.y + b.h / 2) * z };
}
function contentBox(tight) {   // tight：只算内容，给墙上的格子用
  let x0 = 0, y0 = tight ? 0 : -60, x1 = tight ? LX + FRAME_W : Math.max(...LANE_KEYS.map(k => TILE[k].x + TILE[k].w)) + 60, y1 = tight || !TILE['+'] ? ANCHOR_H : Math.max(ANCHOR_H, TILE['+'].y + 40);
  for (const id in V.cards) if (V.cards[id].free && POS[id]) { const p = POS[id]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.w); y1 = Math.max(y1, p.y + nh(id)); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/* 看板全貌：整张纸放得下就居中，放不下就靠左。每个看板的“目标”都停在同一处，切换时不左右跳。
   字小到看不清就不再缩了，右边的自己拖过去看；想看完整的有全部看板 */
function fitCam() {
  const b = contentBox(), c = camForBox(b, 1.2, 34, 112), r = vpRect(), wide = r.width > 620, L = wide ? 112 : 16, H = r.height - 112;
  c.z = Math.max(c.z, wide ? 0.3 : 0.34);
  const w = (Math.max(b.x + b.w, LX + FRAME_W) - b.x) * c.z;
  c.x = L + Math.max(0, r.width - L - Math.min(34, L) - w) / 2 - b.x * c.z;
  c.y = 34 + Math.max(0, H - b.h * c.z) / 2 - b.y * c.z;
  if (w > r.width * 1.5) {   // 做久了，一屏远远放不下：停在它正在做的、最近动过的那件，不停在最早那头
    const C = Object.values(V.cards).filter(x => POS[x.id] && isTask(x) || (POS[x.id] && x.kind === 'result')), hot = C.filter(x => x.kind === 'activity' && x.status === 'running').sort((p, q) => (q.focus || q.upd) - (p.focus || p.upd))[0] || C.sort((p, q) => q.upd - p.upd)[0];
    if (hot && (POS[hot.id].x + POS[hot.id].w) * c.z + c.x > r.width * 0.9) c.x = Math.max(r.width - 60 - (b.x + b.w) * c.z, r.width * 0.62 - POS[hot.id].x * c.z);
  }
  return c;
}
const isFit = () => { const f = fitCam(); return Math.abs(f.z / CAM.z - 1) < 0.04 && Math.hypot(f.x - CAM.x, f.y - CAM.y) < 16; };
const fitAll = dur => flyTo(fitCam(), dur);
/* 把一张卡移到画面中间；高卡片让它顶部对齐，别把标题挤出去 */
function camForCard(id, side = 0) {
  const p = POS[id], r = vpRect(), h = nh(id), z = clamp(MODE === 'wall' ? 0.92 : CAM.z, 0.92, 1.08), tall = h * z > r.height - 170;
  return { z, x: r.width / 2 - side - (p.x + p.w / 2) * z, y: tall ? 78 - p.y * z : (r.height - 40) / 2 - (p.y + h / 2) * z };
}
function focusCard(id, flash = true, side = 0) {
  if (BG || !POS[id]) return;
  if (LENS) closeLens(true);
  if (MODE === 'wall') { switchTo(B, { card: id, side }); return; }
  reveal(id);
  flyTo(camForCard(id, side));
  if (flash) later(() => flashCard(id), 380);
}
function flyLane(k) { const b = frameBox(k), z = clamp(CAM.z, 0.8, 1); flyTo({ z, x: 84 - b.x * z, y: 74 - b.y * z }); }
const inView = (id, m = 20) => { const b = box(id), r = vpRect(); if (!b || MODE === 'wall') return false; const x = b.x * CAM.z + CAM.x, y = b.y * CAM.z + CAM.y; return x > m && y > m && x + b.w * CAM.z < r.width - m && y + Math.min(b.h * CAM.z, r.height * 0.7) < r.height - m; };

/* ---------- 小地图 ---------- */
let MM = null, CSSV = {};
const cssv = n => CSSV[n] || (CSSV[n] = getComputedStyle(document.documentElement).getPropertyValue(n).trim());
function kindVar(c) {
  if (c.kind === 'decision') return c.status === 'superseded' ? '--line2' : '--dec';
  if (c.kind === 'activity') return { done: '--done', running: '--act', paused: '--con' }[c.status] || '--q';
  return { goal: '--goal', constraint: '--con', question: '--q', assumption: '--asm', result: '--res', note: '--note-line', plan: '--line2' }[c.kind] || '--ink3';
}
function drawMinimap() {
  const cv = $('#minimap'); if (vpRect().width <= 960 || innerWidth <= 1100) return;   // 画布窄的时候小地图是收着的
  const W = 220, H = 136, dpr = window.devicePixelRatio || 1;
  if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const b = contentBox(true), s = Math.min((W - 14) / b.w, (H - 14) / b.h), ox = (W - b.w * s) / 2 - b.x * s, oy = (H - b.h * s) / 2 - b.y * s;
  x.fillStyle = cssv('--frame-line'); x.globalAlpha = 0.6;
  for (const k of ALL_LANES) { const f = frameBox(k); x.fillRect(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s); }
  x.globalAlpha = 1;
  for (const id in V.cards) {
    const p = POS[id], v = VIS[id]; if (!p || !v || p.in) continue;
    x.fillStyle = cssv(V.cards[id].kind === 'note' ? toneVar(V.cards[id]) : kindVar(V.cards[id]));
    x.fillRect(ox + v.x * s, oy + v.y * s, Math.max(2, p.w * s), Math.max(2, nh(id) * s));
  }
  for (const id in B.fl.items) { const p = POS[id], v = VIS[id]; if (!p || !v || B.fl.items[id].k === 'grip') continue; x.fillStyle = cssv('--ink3'); x.globalAlpha = 0.55; x.fillRect(ox + v.x * s, oy + v.y * s, Math.max(3, p.w * s), Math.max(2, nh(id) * s)); x.globalAlpha = 1; }
  const r = vpRect();
  x.strokeStyle = cssv('--ink'); x.lineWidth = 1.4;
  x.strokeRect(ox - CAM.x / CAM.z * s, oy - CAM.y / CAM.z * s, r.width / CAM.z * s, r.height / CAM.z * s);
  MM = { s, ox, oy };
}

/* --- 05b-note.js --- */
/* =========================================================
   便签：随手贴的一张纸。图和文件在上，字在下，字按 Markdown 排版；只有图、没有字的，就是照片，不垫纸。
   图片和文件本身不进事件日志（日志要存好几份，还要回放），日志里只记一个引用：
   idb: 存在这个浏览器里，asset: 放在 magpie 的附件库，srv: 放在看板服务那边，demo: 示例自带、用代码画的
   ========================================================= */
const N_TONES = [['', '黄色'], ['white', '白色'], ['blue', '蓝色'], ['green', '绿色'], ['pink', '粉色']], toneCls = t => t && N_TONES.some(x => x[0] === t) ? ' to-' + t : '';
const M_ZH = { image: ['图片', '张'], video: ['视频', '个'], audio: ['音频', '段'], file: ['文件', '个'] }, M_IC = { image: 'Image', video: 'Video', audio: 'MusicNote' };
const M_EXT = { image: /^(png|jpe?g|jfif|gif|webp|avif|bmp|svg|ico|heic|heif|tiff?)$/, video: /^(mp4|m4v|mov|webm|ogv|mkv)$/, audio: /^(mp3|m4a|aac|wav|ogg|oga|opus|flac|aiff?)$/ };
const extOf = n => ((String(n || '').match(/\.([^./\\\s]{1,8})$/) || [])[1] || '').toLowerCase();
const mediaKind = (type, name) => { const t = String(type || '').split('/')[0]; return t !== 'file' && M_ZH[t] ? t : Object.keys(M_EXT).find(k => M_EXT[k].test(extOf(name))) || 'file'; };
const isPic = m => m.t === 'image' || m.t === 'video', notePics = c => (c.media || []).filter(isPic);
const fmtSize = n => !(n > 0) ? '' : n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
const fmtLen = s => !(s > 0) || !isFinite(s) ? '' : `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
const toneVar = c => ({ white: '--line2', blue: '--note-blue-l', green: '--note-green-l', pink: '--note-pink-l' })[c.tone] || '--note-line';   // 小地图上用的颜色
/* 只有附件的便签也要有个叫法：删除、撤销、搜索、关联里都用它 */
function mediaSay(A) {
  if (!A || !A.length) return ''; const zh = m => M_ZH[m.t] || M_ZH.file, k = new Set(A.map(m => m.t));
  return A.length === 1 ? (A[0].name || '').startsWith(zh(A[0])[0]) ? A[0].name : `${zh(A[0])[0]}：${A[0].name || '未命名'}` : k.size === 1 ? `${A.length} ${zh(A[0])[1]}${zh(A[0])[0]}` : `${A.length} 个附件`;
}
const noteNames = (text, A) => { const p = mdPlain(text || ''), t = p ? '' : mediaSay(A); return { title: t, short: shortT(p || t, 10) }; };
/* 摘要里写一句附了什么，agent 才知道还有图要看 */
const mediaTail = c => { const A = c.media || [], G = Object.keys(M_ZH).map(k => [k, A.filter(m => (M_ZH[m.t] ? m.t : 'file') === k)]).filter(x => x[1].length); return A.length ? `（附${G.map(([k, a]) => `${M_ZH[k][0]} ${a.length} ${M_ZH[k][1]}：${a.slice(0, 5).map(m => m.name).join('、')}${a.length > 5 ? ' 等' : ''}`).join('；')}）` : ''; };

/* ---------- 多宽 ---------- */
/* 你拉过的听你的；没拉过的，图按长宽比定，字按多少定。写字的时候宽度不变，写完也不变 */
const ratioOf = m => clamp((m.w || 4) / (m.h || 3), 0.5, 3), photoW = m => Math.round(clamp(Math.min(Math.sqrt(62000 * ratioOf(m)), m.w || 420), 144, 420));   // 小图不硬放大
const wideOf = s => [...s].reduce((a, x) => a + (x > '~' ? 13.2 : 7.4), 0);   // 13 号字大约多宽
function tableW(s) { const R = s.split('\n').filter(l => /^ {0,3}\|.*\|/.test(l) && !mdRule(l)).map(l => mdCells(l).map(x => wideOf(mdPlain(x)))); return R.length ? clamp(Math.round(R[0].reduce((a, _, j) => a + Math.max(28, ...R.map(r => r[j] || 0)) + 14, 34)), 240, 460) : 0; }
function noteW(c) {
  if (EDIT && EDIT.id === c.id && EDIT.w) return EDIT.w;
  if (c.lane === 'anchor' && !c.free) return 296;
  if (c.w) return clamp(Math.round(c.w), 140, 960);
  const P = notePics(c), s = c.text || '', n = s ? textLen(c) : 0;
  if (P.length) { const w = P.length > 1 ? 360 : photoW(P[0]); return s ? clamp(w, 248, 420) : w; }
  return Math.max(tableW(s), n > 130 ? 372 : n > 64 ? 324 : n > 30 || (c.media || []).length ? 268 : 240);
}

/* ---------- 平时的样子 ---------- */
const mediaBox = P => { const n = P.length, a = P.map(ratioOf); return n === 1 ? a[0] : n === 2 ? clamp(a[0] + a[1], 1.2, 4) : n === 3 ? 1.5 : 1.34; };
/* 头一次出现的淡入；见过的当场画出来，卡片重画时图不会闪 */
const picTag = m => { const ref = m.pre || (m.t === 'video' ? '' : m.src), u = refURL(ref); return ref ? `<img${u ? ` src="${esc(u)}"` : ''} data-ref="${esc(ref)}" alt="${esc(m.name || '')}" draggable="false"${MSEEN.has(ref) ? ' decoding="sync"' : ' class="wait"'}>` : ''; };
/* 一格：图，或者一段视频的封面。ed 是正在改，more 是后面还有几张没露出来 */
function tileHTML(c, m, ed, more) {
  const k = `${B.id}/${c.id}/${m.id}`, id = esc(c.id), mid = esc(m.id), u = refURL(m.pre || m.src); if (!ed && VID && VID.k === k) return `<div class="np-t on" data-act="none" data-vslot="${esc(k)}"></div>`;
  return `<div class="np-t${u === null ? ' gone' : ''}${m.t === 'video' ? ' vd' : ''}" data-mid="${mid}"${ed ? '' : ` data-f="media:${mid}" data-m="${mid}"`}>${picTag(m)}<span class="np-no">${icon(M_IC[m.t] || 'file')}附件不可用</span>`
    + (more ? `<button class="np-m" data-nz="${mid}" data-id="${id}" title="查看全部附图">+${more}</button>` : '')
    + (ed ? `<button class="np-x" data-nrm="${mid}" title="移除附件">${icon('x')}</button>`
      : more ? '' : m.t === 'video' ? `<button class="np-p" data-nv="${mid}" data-id="${id}" title="播放">${icon('play')}</button>${m.dur ? `<time>${fmtLen(m.dur)}</time>` : ''}` : '')
    + (ed || more ? '' : `<button class="np-z" data-nz="${mid}" data-id="${id}" title="查看大图" data-why="${esc(m.name || '')}">${icon('fit')}</button>`) + '</div>';
}
function picsHTML(c, P, ed) {
  const n = P.length, all = ed && n > 4, show = all ? P : P.slice(0, 4), st = all ? '' : `aspect-ratio:${mediaBox(P).toFixed(3)}${n === 2 ? `;grid-template-columns:${ratioOf(P[0]).toFixed(2)}fr ${ratioOf(P[1]).toFixed(2)}fr` : ''}`;
  return `<div class="np-g ${all ? 'n9' : 'n' + Math.min(n, 4)}"${st ? ` style="${st}"` : ''}>${show.map((m, i) => tileHTML(c, m, ed, !all && i === 3 && n > 4 ? n - 4 : 0)).join('')}</div>`;
}
/* 音频和其他文件：一个一行 */
function rowHTML2(c, m, ed) {
  const k = `${B.id}/${c.id}/${m.id}`, id = esc(c.id), mid = esc(m.id), name = esc(fileName(m.name || '未命名', 26)), x = ed ? `<button class="mini" data-nrm="${mid}" title="移除附件">${icon('x')}</button>` : `<button class="mini" data-ndl="${mid}" data-id="${id}" title="下载">${icon('dl')}</button>`;
  if (m.t === 'audio') { const on = AUD && AUD.k === k; return `<div class="np-f np-a${on && !AUD.el.paused ? ' on' : ''}" data-ak="${esc(k)}"><button class="np-pl" data-na="${mid}" data-id="${id}" title="播放、暂停">${icon(on && !AUD.el.paused ? 'pause' : 'play')}</button><span><b title="${esc(m.name || '')}">${name}</b><button class="np-bar" data-nseek="${mid}" data-id="${id}" title="调整播放位置"><i style="width:${on ? audAt() : 0}%"></i></button></span><time>${audTime(on, m)}</time>${x}</div>`; }
  return `<div class="np-f${ed ? '' : ' go'}"${ed ? '' : ` data-nf="${mid}" data-id="${id}" role="button" tabindex="0"`}>${fileIcon(m.name || '')}<span><b title="${esc(m.name || '')}" data-why="${ed ? '' : '点击打开'}">${name}</b><small>${[extOf(m.name).toUpperCase(), fmtSize(m.size)].filter(Boolean).join(' · ') || '文件'}</small></span>${x}</div>`;
}
const mediaHTML = (c, A, ed) => { const P = A.filter(isPic), R = A.filter(m => !isPic(m)); return (P.length ? picsHTML(c, P, ed) : '') + (R.length ? `<div class="np-fs">${R.map(m => rowHTML2(c, m, ed)).join('')}</div>` : ''); };
/* 清单的勾直接能点：第几个勾对着原文里的第几行，靠数出来 */
const CK = /^((?:\s|>)*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s+\S)/;
function ckLines(s) { const L = String(s || '').replace(/\r\n?/g, '\n').split('\n'), at = []; let f = ''; L.forEach((l, i) => { const m = l.match(/^[\s>]*(`{3,}|~{3,})/); if (f) { if (m && m[1].startsWith(f)) f = ''; return; } if (m) { f = m[1]; return; } if (CK.test(l)) at.push(i); }); return { L, at }; }
const tickable = (h, c) => { let n = 0; return h.replace(/<li class="ck( on)?"><svg[\s\S]*?<\/svg>/g, (_, on) => `<li class="ck${on || ''}"><button class="np-ck" data-ck="${n++}" data-id="${esc(c.id)}" role="checkbox" aria-checked="${!!on}"${live() ? '' : ' disabled'} title="${on ? '标记为未完成' : '标记为已完成'}">${on ? solid('done') : icon('plan')}</button>`); };
const noteRows = (s, w) => String(s || '').split('\n').reduce((n, l) => n + Math.max(l.trim() ? 1 : 0.4, Math.ceil([...mdPlain(l)].reduce((a, x) => a + (x > '~' ? 1 : 0.55), 0) * 14.5 / Math.max(90, w - 30))), 0);
function noteText(c) {
  const key = `t:${c.id}:text`, tall = noteRows(c.text, noteW(c)) > 18, open = !!B.open[key];
  return `<div class="np-tx" data-f="text"><div class="md${tall && !open ? ' np-cut' : ''}">${tickable(md(c.text), c)}</div>${tall ? `<button class="lnk fx" data-fold="${key}">${open ? icon('upc') + '收起' : '展开全文' + icon('down')}</button>` : ''}</div>`;
}
/* 谁会读到。读过的头像是彩色的，没读到的是灰的 */
const noteFoot = c => { const ok = c.ack ? c.ack.by : []; return `<div class="np-ft reads">${readersOf(c).map(a => av(a, true, ok.includes(a) ? '' : 'off')).join('')}${c.ack && c.ack.text ? `<span>${esc(c.ack.text)}</span>` : ''}<span class="hd-r">${lkHTML(c)}</span></div>`; };
function noteHTML(c) {
  const on = live(), A = c.media || [], P = notePics(c), s = (c.text || '').trim(), more = impactHTML(c) + tellHTML(c) + waitRow(c), kept = keptHTML(c), pic = P.length > 0 && P.length === A.length && !s && !more && !kept, ts = openOnly(threadsOf(V, c.id)), n = msgCount(ts), lead = mdPlain(s) || (P.length ? '' : c.title || '');
  if (VID) queueMicrotask(seatVideo);
  return `<div class="cbar">${n || on ? `<button class="cb${n ? ' has' : ''}${ts.some(isUnread) ? ' new' : ''}" data-act="thread" data-whole="1" data-id="${c.id}" title="评论">${icon('comment')}${n || ''}</button>` : ''}${on ? `<button class="cb" data-act="edit" data-id="${c.id}" title="编辑">${icon('edit')}</button>` : ''}</div>`
    + `<div class="np${pic ? ' pic' : ''}${P.length ? ' im' : ''}${toneCls(c.tone)}">${mediaHTML(c, A)}${lead ? `<p class="np-far">${esc(shortT(firstSay(lead)[0], 72))}</p>` : ''}${kept}${s ? noteText(c) : ''}${more}${noteFoot(c)}</div>` + (P.length ? '' : `<div class="far-ic">${solid('note')}</div>`);
}
/* 便签转成的任务、贴了便签的卡：附件缩成一条小图 */
const stripHTML = c => { const A = c.media || []; return A.length ? `<div class="np-s detail">${A.slice(0, 5).map((m, i) => i === 4 && A.length > 5 ? `<button data-nz="${esc(m.id)}" data-id="${c.id}" title="查看全部附件">+${A.length - 4}</button>` : isPic(m) ? `<button class="np-t" data-nz="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="查看大图">${picTag(m)}${m.t === 'video' ? icon('play') : ''}</button>` : `<button data-nf="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="打开文件">${m.t === 'audio' ? icon('MusicNote') : fileIcon(m.name || '')}</button>`).join('')}</div>` : ''; };

/* 右侧“详情”里的整张：附件全部列出，字不折叠 */
function noteFull(c) { const v = VID, A = c.media || []; VID = null; try { return (A.length ? `<div class="np-dt">${mediaHTML(c, A)}</div>` : '') + ((c.text || '').trim() ? `<div class="md">${md(c.text)}</div>` : ''); } finally { VID = v; } }

/* ---------- 改：就地写字，附件和颜色先攒着，写完一起存，撤销也是一次撤完 ---------- */
const NOTE_PH = '输入内容，支持 Markdown\n可粘贴或拖入图片、文件';
function noteEditHTML(c) {
  const E = EDIT, mod = /Mac|iP/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';
  return `<div class="np ed${toneCls(E.tone)}"><div class="np-med">${mediaHTML(c, E.media, true)}</div><label class="ef np-tx"><textarea rows="1" class="area" data-ef="text" placeholder="${E.media.length ? '添加说明，支持 Markdown' : NOTE_PH}" style="max-height:${noteTall()}">${esc(E.orig.text)}</textarea></label>${c.id === 'new' ? '<div class="np-ft reads"></div>' : noteFoot(c)}</div>`
    + `<div class="np-tb"><button data-ned="pick" title="添加图片或文件" data-why="也可直接粘贴或拖入">${icon('Image')}${word('图片')}</button><button data-ned="todo" title="清单" data-why="将所选行设为待办项">${icon('task')}${word('清单')}</button><span class="np-tn">${N_TONES.map(([k, t]) => `<button data-ned="tone" data-v="${k}" class="${toneCls(k).trim()}${(E.tone || '') === k ? ' on' : ''}" title="${t}"><i></i></button>`).join('')}</span><button class="ok" data-ed="save" title="完成 ${mod}↵">${icon('check')}${word('完成')}</button></div>`;
}
/* 写长了，便签下沿和工具条跑到屏幕外：镜头跟着往上让一点。字太多时在框里滚，工具条始终够得着 */
function seeEdit() {
  const id = EDIT && EDIT.kind === 'note' && EDIT.id, el = id && EL[id], tb = el && $('.np-tb', el), v = id && (VIS[id] || POS[id]); if (!tb || !v) return; const r = vpRect(), cam = camAnim && !camAnim.wall ? camAnim.t : CAM, z = cam.z, top = cam.y + v.y * z, low = top + (el.offsetHeight + 11) * z + tb.offsetHeight - (r.height - (NARROW() ? 74 : 86)), up = Math.min(low, top - 16);
  if (up > 0) { cam.y -= up; if (cam === CAM) applyCam(true); } const x = cam.x + v.x * z; tb.style.left = ((clamp(x, 8, Math.max(8, r.width - tb.offsetWidth - 8)) - x) / z).toFixed(1) + 'px';
}
const NARROW = () => vpRect().width < 640, noteTall = () => Math.max(230, Math.round((vpRect().height - 210) / Math.max(CAM.z, 0.85))) + 'px';
/* 正写着，图多了或少了：没定过宽度的，跟着图换宽度，写完就不用再变 */
function refitEdit() { const c = EDIT.id === 'new' ? NEW.card : S.cards[EDIT.id]; if (c && c.free && !c.w && EDIT.media.some(isPic)) { EDIT.w = noteW({ ...c, id: '', text: 'x', media: EDIT.media }); needSync = true; } }
/* 附件或颜色变了，只换那一块，正在写的字和光标不动 */
function paintNoteEdit() {
  const el = EDIT && EL[EDIT.id], c = EDIT && (EDIT.id === 'new' ? NEW && NEW.card : S.cards[EDIT.id]); if (!el || !c || !$('.np.ed', el)) return;
  $('.np-med', el).innerHTML = mediaHTML(c, EDIT.media, true); $('.np', el).className = 'np ed' + toneCls(EDIT.tone); $('textarea', el).placeholder = EDIT.media.length ? '添加说明，支持 Markdown' : NOTE_PH;
  $$('.np-tn button', el).forEach(b => b.classList.toggle('on', b.dataset.v === (EDIT.tone || ''))); sizeEdit(); seeEdit();
}
const NED = { pick: () => pickMedia({ id: EDIT.id }), todo: () => { const t = $('textarea', EL[EDIT.id]); t.focus({ preventScroll: true }); listLines(t); }, tone: b => { EDIT.tone = b.dataset.v; paintNoteEdit(); } };
function finishNote(E, c, text) {
  const A = E.media, tone = E.tone || null, empty = !text && !A.length, nm = noteNames(text, A);
  if (E.id === 'new') {
    if (empty) return; const { v, hist, title, ...base } = c, id = uid('u'), card = { ...base, id, text, ...nm, ...(A.length ? { media: A } : {}), ...(tone ? { tone } : {}), edited: { at: Date.now(), fields: ['new'] } }; if (card.free && !notePics(card).length && noteW({ ...card }) !== E.w) card.w = E.w;   // 刚才写的时候多宽，存下来还是多宽；有图的听图的
    for (const m of [EL, VIS, HGT, HN, POS]) if (m.new) { m[id] = m.new; delete m.new; } if (EL[id]) EL[id].dataset.id = id;   // 接着用写字的那张，不再冒一次
    emit({ type: 'place', by: 'user', card, pos: null }); let snap = null; E.done = id; SEL = id;
    did('新建便签', () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap })); return;
  }
  E.done = E.id; if (empty) { removeCard(E.id); return; } const p = {};
  if (text !== (c.text || '').trim()) p.text = text; if (!same(A, c.media || [])) p.media = A; if (tone !== (c.tone || null)) p.tone = tone; if (!Object.keys(p).length) return;
  if ((c.title || '') !== nm.title) p.title = nm.title; if ('text' in p || 'media' in p) p.short = nm.short; if (c.free && !c.w && !A.some(isPic) && noteW({ ...c, ...p, id: '' }) !== E.w) p.w = E.w;
  userEdit(E.id, p, 'text' in p ? '修改便签' : 'media' in p ? '修改附件' : '更改颜色');
}
function noteTone(id, tone) { const t = N_TONES.some(x => x[0] === tone) ? tone : ''; if (EDIT && EDIT.id === id) { EDIT.tone = t; paintNoteEdit(); return; } const c = S.cards[id]; if (!c || c.kind !== 'note' || !live() || (c.tone || '') === t) return; userEdit(id, { tone: t || null }, '更改颜色'); }
function noteCheck(id, n) {
  const c = S.cards[id]; if (!c || !live()) return; const { L, at } = ckLines(c.text), i = at[n]; if (i === undefined) return; let on;
  L[i] = L[i].replace(CK, (_, a, x, z) => { on = x === ' '; return a + (on ? 'x' : ' ') + z; }); userEdit(id, { text: L.join('\n') }, on ? '勾选清单' : '取消勾选');
}

/* ---------- 写字时的几个快捷键 ---------- */
const typeIn = (t, s) => { if (s ? !document.execCommand('insertText', false, s) : t.selectionStart < t.selectionEnd && !document.execCommand('delete')) { t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); } };   // 走系统的输入，⌘Z 才退得回去
function wrapSel(t, q) {
  const { value: v, selectionStart: a, selectionEnd: b } = t, n = q.length, s = v.slice(a, b), out = v.slice(a - n, a) === q && v.slice(b, b + n) === q && !(q === '*' && v[a - 2] === '*' && v[a - 3] !== '*');
  if (out) { t.setSelectionRange(a - n, b + n); typeIn(t, s); t.setSelectionRange(a - n, b - n); return; }
  if (!s && v.slice(b, b + n) === q && v.slice(v.lastIndexOf('\n', a - 1) + 1, a).split(q).length % 2 === 0) { t.setSelectionRange(b + n, b + n); return; }   // 光标就在收尾的记号前面：跳出去，接着写普通字
  if (s.length > 2 * n && s.startsWith(q) && s.endsWith(q) && !(q === '*' && s[1] === '*' && s[2] !== '*')) { typeIn(t, s.slice(n, -n)); t.setSelectionRange(a, b - 2 * n); return; }
  typeIn(t, q + s + q); t.setSelectionRange(a + n, b + n);
}
const LI = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/, lineAt = t => { const a = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1, z = t.value.indexOf('\n', t.selectionEnd); return [a, z < 0 ? t.value.length : z]; };
/* 选中的几行变成清单；已经都是清单就变回普通文字 */
function listLines(t) {
  const [a, z] = lineAt(t), L = t.value.slice(a, z).split('\n'), all = L.every(l => !l.trim() || CK.test(l + 'x')), to = L.map(l => all ? l.replace(LI, '$1') : !l.trim() && L.length > 1 ? l : CK.test(l + 'x') ? l : l.replace(LI, '$1').replace(/^(\s*)/, '$1- [ ] ')).join('\n');
  t.setSelectionRange(a, z); typeIn(t, to); t.setSelectionRange(a + to.length, a + to.length);
}
function noteKey(e) {
  const t = e.target, mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), hit = f => { e.preventDefault(); f(); return true; };
  if (k === 'escape') { e.stopPropagation(); return hit(commitEdit); }   // 写下的字留着；不想要就 ⌘Z
  if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i')) return hit(() => wrapSel(t, k === 'b' ? '**' : '*'));
  if (k === 'tab') { const [a] = lineAt(t), l = t.value.slice(a), p = t.selectionStart; if (!LI.test(l)) return false; return hit(() => { if (e.shiftKey) { const n = l.match(/^ {0,2}/)[0].length; if (!n) return; t.setSelectionRange(a, a + n); typeIn(t, ''); t.setSelectionRange(p - n, p - n); } else { t.setSelectionRange(a, a); typeIn(t, '  '); t.setSelectionRange(p + 2, p + 2); } }); }
  if (k === 'enter' && !mod && !e.shiftKey && t.selectionStart === t.selectionEnd) {
    const [a] = lineAt(t), p = t.selectionStart, l = t.value.slice(a, p), m = l.match(LI), q = !m && l.match(/^(\s*>\s?)+/); if (!m && !q) return false; const head = m ? m[0] : q[0];
    if (l.trim() === head.trim()) return hit(() => { t.setSelectionRange(a, p); typeIn(t, ''); });   // 空着的一项再回车：列表到此为止
    if (p < a + head.length) return false; return hit(() => typeIn(t, '\n' + (m ? m[1] + (m[2] || +m[3] + 1 + m[4]) + m[5] + (m[6] ? '[ ] ' : '') : head)));
  }
  return false;
}
/* 行首打“[] ”就是一条待办 */
document.addEventListener('input', e => { const t = e.target; if (!EDIT || EDIT.kind !== 'note' || t.tagName !== 'TEXTAREA' || !t.closest('.np')) return; const p = t.selectionStart, [a] = lineAt(t); if (e.data === ' ' && /^\s*\[ ?\] $/.test(t.value.slice(a, p))) { t.setSelectionRange(a, p); typeIn(t, '- [ ] '); return; } requestAnimationFrame(seeEdit); });
/* 字多到框里要滚的时候，滚轮先归它；滚到头了再动白板 */
addEventListener('wheel', e => { const t = !NV && !e.ctrlKey && !e.metaKey && e.target.closest && e.target.closest('.np.ed textarea'); if (t && t.scrollHeight > t.clientHeight + 2 && (e.deltaY < 0 ? t.scrollTop > 0 : t.scrollTop + t.clientHeight < t.scrollHeight - 1)) e.stopImmediatePropagation(); }, { capture: true, passive: true });

/* ---------- 附件存在哪 ---------- */
const MURL = new Map(), MGET = new Map(), MSEEN = new Set();   // 引用 → 能放进 src 的地址，'' 是正在取，null 是取不到；正在取的那些；已经画出来过的
let MDB = null;
const openMDB = () => MDB || (MDB = new Promise((ok, no) => { let r; try { r = indexedDB.open('agent-board-media', 1); } catch (e) { no(e); return; } r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); MDB = null; }; ok(r.result); }; r.onerror = () => no(r.error); }).catch(e => { MDB = null; throw e; }));
const mdb = (mode, fn) => openMDB().then(d => new Promise((ok, no) => { const t = d.transaction('m', mode), q = fn(t.objectStore('m')); t.oncomplete = () => ok(q && q.result); t.onabort = t.onerror = () => no(t.error || (q && q.error) || new Error('abort')); }));
function pullRef(ref, key) { MURL.set(ref, ''); const p = mdb('readonly', s => s.get(key)).then(x => x && x.b ? URL.createObjectURL(x.b) : null, () => null).then(u => { MURL.set(ref, u); MGET.delete(ref); fillRef(ref, u); return u; }); MGET.set(ref, p); return p; }
/* 引用换成地址。存在浏览器里的要等一下，取到了自己补进画面上的图 */
function refURL(ref) {
  const i = String(ref || '').indexOf(':'); if (i < 1) return null; const k = ref.slice(0, i), v = ref.slice(i + 1);
  if (k === 'asset') return '/_blob/' + encodeURIComponent(v); if (k === 'srv') return LIVE ? lvMediaURL(ref) : ranPic(ref); if (k === 'demo') return demoPic(v); if (k !== 'idb') return null;
  if (!MURL.has(ref)) pullRef(ref, v); return MURL.get(ref);
}
const urlOf = async ref => { const u = refURL(ref); return u === '' ? MGET.get(ref) : u; };
const mediaURL = (m, small) => refURL(small && m.pre || m.src) || '';
function fillRef(ref, u) { for (const im of document.querySelectorAll('[data-ref]')) if (im.dataset.ref === ref) { if (u) im.src = u; else { const t = im.closest('.np-t'); if (t) t.classList.add('gone'); } } }
document.addEventListener('load', e => { const t = e.target; if (t && t.dataset && t.dataset.ref) { MSEEN.add(t.dataset.ref); t.classList.remove('wait'); } }, true);
const dropURL = ref => { const u = MURL.get(ref); if (u) URL.revokeObjectURL(u); MURL.delete(ref); };
const ranPic = ref => { if (typeof RANS !== 'undefined') for (const k in RANS) { const u = (RANS[k].pics || {})[ref]; if (u) return u; } return null; };   // 导进演示页的真实记录，图是一起带过来的
const demoPic = n => { const k = 'demo:' + n; if (!MURL.has(k)) { const f = typeof DEMO_PIC !== 'undefined' && DEMO_PIC[n]; MURL.set(k, f ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f()) : null); } return MURL.get(k); };
const blobOf = async m => { if (/^idb:/.test(m.src)) { const x = await mdb('readonly', s => s.get(m.src.slice(4))); if (!x) throw new Error('none'); return x.b; } const r = await fetch(await urlOf(m.src)); if (!r.ok) throw new Error(r.status); return r.blob(); };
document.addEventListener('error', e => { const t = e.target; if (t && t.dataset && t.dataset.ref && t.getAttribute('src')) { const p = t.closest('.np-t'); if (p) p.classList.add('gone'); } }, true);
/* 真服务交给服务，magpie 交给附件库，其余存在浏览器里。附件库用不了就退一步，再不行就说明白 */
const ASSETS = 'agent-board/assets';
async function storeOne(blob, info) {
  let why = null; if (HOSTED) { const A = await claude.use('assets').catch(() => null); if (A) { try { if (blob.size > 20971520) throw nope('too_large'); const a = await A.upload(blob.type ? blob : new Blob([blob], { type: info.type })); if (!a || !a.id) throw nope('store_unavailable'); put(ASSETS, [...(get(ASSETS) || []), a.id]); return { src: 'asset:' + a.id }; } catch (e) { why = e; } } }
  const key = uid('f'); try { await mdb('readwrite', s => { s.put({ b: blob, t: Date.now(), n: info.name }, key); }); } catch (e) { throw why || (e && /Quota/.test(e.name || '') ? e : nope('nostore')); }
  MURL.set('idb:' + key, URL.createObjectURL(blob)); return { src: 'idb:' + key };
}
async function putMedia(blob, info = {}) {
  if (LIVE) return lvPutMedia(blob, { ...info, pre: info.pre || undefined });   // 没给预览的，服务那边自己看要不要
  const { pre, ...o } = info, r = await storeOne(blob, o); if (pre) { try { r.pre = (await storeOne(pre, { ...o, name: o.name.replace(/(\.[^.]*)?$/, '-预览.' + (extOf('.' + pre.type.split('/')[1]) || 'webp')), type: pre.type, w: pre.w, h: pre.h })).src; } catch (e) { /* 预览存不下，就用原图 */ } } return { src: r.src, ...(r.pre ? { pre: r.pre } : {}) };
}
/* 没有哪块看板还用着的附件，清掉。day 之内新加的先留着，另一个窗口可能刚放进来还没存 */
async function mediaSweep(day = 0) {
  if (LIVE) return; const used = new Set(), now = Date.now(), all = [...Object.values(BOARDS), ...Object.values(SHELF).map(x => x.b)]; for (const b of all) for (const m of JSON.stringify(b === B ? LOG : b.LOG).matchAll(/"(?:src|pre)":"((?:idb|asset):[^"]+)"/g)) used.add(m[1]);
  try { const gone = []; await mdb('readwrite', s => { const q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (!used.has('idb:' + c.key) && now - (c.value.t || 0) >= day) { gone.push('idb:' + c.key); c.delete(); } c.continue(); }; }); gone.forEach(dropURL); } catch (e) { /* 这里没有浏览器存储 */ }
  if (HOSTED && !day) { try { const mine = get(ASSETS) || [], A = mine.length && await claude.use('assets'); if (A) { const left = []; for (const id of mine) if (used.has('asset:' + id)) left.push(id); else await A.delete(id).catch(() => left.push(id)); put(ASSETS, left); } } catch (e) { /* 下次再清 */ } }
}

/* ---------- 放进来之前：认出是什么，量好大小，大图另备一张小的 ---------- */
const M_TOP = LIVE ? 200e6 : 100e6, M_FAT = 12e6, M_PRE = 1600, M_LONG = 4096;   // 单个文件上限；演示页里超过这么大先压一压；预览的最长边，压过以后的最长边
const loadURL = u => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok({ im, w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => no(new Error('decode')); im.src = u; });
const loadPic = async blob => { const u = URL.createObjectURL(blob), off = () => URL.revokeObjectURL(u); try { return { ...await loadURL(u), off }; } catch (e) { off(); throw e; } };
async function shrink(im, w, h, max, q) {
  const k = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  if (im.arrayBuffer) { try { im = await createImageBitmap(im, { resizeWidth: cv.width, resizeHeight: cv.height, resizeQuality: 'high' }); } catch (e) { im = (await loadPic(im)).im; } }   // 解码和缩小都在后台做，几千万像素的图也不卡住页面
  const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, cv.width, cv.height); if (im.close) im.close();
  /* Safari 不会写 webp；JPEG 没有透明，先垫白底 */
  let b = await new Promise(r => cv.toBlob(r, 'image/webp', q)); if (!b || b.type !== 'image/webp') { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); } if (b) { b.w = cv.width; b.h = cv.height; } return b;
}
/* 视频：量尺寸和时长，截一帧当封面。音频只量时长 */
const probeClip = (blob, kind) => new Promise(ok => {
  const u = URL.createObjectURL(blob), v = document.createElement(kind); let over = false; const end = r => { if (over) return; over = true; clearTimeout(tm); URL.revokeObjectURL(u); v.removeAttribute('src'); v.load(); ok(r); }, dur = () => isFinite(v.duration) ? +v.duration.toFixed(1) : 0, tm = setTimeout(() => end(v.readyState ? { w: v.videoWidth, h: v.videoHeight, dur: dur() } : null), 8000);
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onerror = () => end(null); if (kind === 'audio') v.onloadedmetadata = () => end({ dur: dur() });
  else { v.onloadeddata = () => { v.currentTime = Math.min(0.1, (dur() || 1) / 2); }; v.onseeked = async () => { let pre = null; try { pre = v.videoWidth ? await shrink(v, v.videoWidth, v.videoHeight, M_PRE, 0.82) : null; } catch (e) { /* 截不到就没有封面 */ } end({ w: v.videoWidth, h: v.videoHeight, dur: dur(), pre }); }; } v.src = u;
});
const nope = (code, more) => Object.assign(new Error(code), { code, more });
async function readyMedia(f) {
  const name = String(f.name || '').replace(/[\r\n\t]/g, ' ').trim().slice(-120) || '附件', type = f.type || '', m = { id: uid('m'), t: mediaKind(type, name), name, type, size: f.size }; let blob = f, pre = null;
  if (!f.size) throw nope('empty'); if (f.size > M_TOP) throw nope('big', fmtSize(f.size));
  if (m.t === 'image') {
    const p = await loadPic(f).catch(() => null); if (!p) { m.t = 'file'; m.odd = 1; } else {
      const line = /svg/.test(type) || extOf(name) === 'svg'; m.w = p.w || 640; m.h = p.h || 480; const L = Math.max(m.w, m.h);
      if (!line && !LIVE && f.size > M_FAT) { const s = await shrink(f, m.w, m.h, M_LONG, 0.9); if (s && s.size < f.size) { blob = s; m.w = s.w; m.h = s.h; m.size = s.size; m.type = s.type; m.name = name.replace(/(\.[^.]*)?$/, s.type === 'image/webp' ? '.webp' : '.jpg'); } }
      if (!line && L > M_PRE) pre = await shrink(blob, m.w, m.h, M_PRE, 0.82); p.off();
    }
  } else if (m.t === 'video' || m.t === 'audio') { const p = await probeClip(f, m.t); if (!p) { m.t = 'file'; m.odd = 1; } else { if (p.dur) m.dur = p.dur; if (p.w) { m.w = p.w; m.h = p.h; } pre = p.pre || null; } }
  return { m, blob, pre };
}
const WHY_NOT = { empty: '为空文件', folder: '为文件夹，暂不支持', big: `超过 ${M_TOP / 1e6} MB 上限`, too_large: '超过 20 MB 上限', unsupported_type: '的格式不受支持', quota_or_state: '无法保存，附件空间已满', store_unavailable: '无法保存，附件库暂不可用', QuotaExceededError: '无法保存，浏览器存储空间不足', nostore: '无法保存，当前环境不提供附件存储' };
const whyNot = (e, f) => { const w = WHY_NOT[e && e.code] || WHY_NOT[e && e.name]; return LIVE && !w && e && /[\u4e00-\u9fff]/.test(e.message || '') ? `“${fileName(f.name || '附件', 26)}”：${e.message}` : `“${fileName(f.name || '附件', 26)}”${w || '读取失败'}，未添加`; };

/* ---------- 放进来 ---------- */
const spotNow = () => { const r = vpRect(), p = PTR || { x: r.width / 2, y: r.height * 0.44 }; return { x: (p.x - CAM.x) / CAM.z, y: (p.y - CAM.y) / CAM.z }; };
/* 存大文件要一会儿，先在落点上占个位置 */
function holdSpot(b, o, n) {
  const el = document.createElement('div'); el.className = 'np-w'; el.innerHTML = `${icon('load', 'spin')}<span>正在添加${n > 1 ? ` ${n} 个附件` : ''}…</span>`; const card = o.id && b === B && EL[o.id];
  const tm = setTimeout(() => { if (card && card.isConnected) { el.classList.add('in'); card.append(el); } else if (o.x !== undefined) { el.style.transform = `translate(${o.x - 100}px,${o.y - 60}px)`; b.dom.cards.append(el); } }, 140); return () => { clearTimeout(tm); el.remove(); };
}
/* 新贴一张。at 是指针在看板上的位置，便签的中间落在那里 */
function stickNew(o, at, label) {
  const id = uid('u'), A = o.media || [], c = { kind: 'note', free: true, text: o.text || '', ...(A.length ? { media: A } : {}), ...(o.w ? { w: o.w } : {}), ...(o.tone ? { tone: o.tone } : {}) }, w = noteW({ ...c }), P = A.filter(isPic), h = P.length ? w / mediaBox(P) : 90, x = Math.round(at.x - w / 2), y = Math.round(at.y - Math.min(h / 2, 220)), a = readerAt(at.x, at.y);
  emit({ type: 'place', by: 'user', card: { id, ...c, x, y, z: Date.now(), ...noteNames(c.text, A), agent: a, edited: { at: Date.now(), fields: ['new'] } } }); let snap = null;
  did(label, () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap })); if (!BG) { SEL = id; scheduleRender(); } return id;
}
/* 把文件放进便签。给了 id 就加进那张；没给就在 x、y（指针在看板上的位置）新贴一张 */
async function addMedia(files, o = {}) {
  const b = o.b || B, F = [...files].slice(0, 30), E = EDIT && EDIT.kind === 'note' && o.id === EDIT.id && b === B ? EDIT : null; if (!F.length) return null; if (!E && HIST !== null) { say('回放期间无法编辑'); return null; }
  const at = o.x !== undefined ? { x: o.x, y: o.y } : spotNow(), done = holdSpot(b, o.id ? { id: o.id } : at, F.length), out = [], bad = []; let odd = '';
  for (const f of F) { try { if (f.folder) throw nope('folder'); const p = await readyMedia(f), r = await putMedia(p.blob, { name: p.m.name, type: p.m.type || 'application/octet-stream', w: p.m.w, h: p.m.h, pre: p.pre, b: b.id }); if (!r.pre) delete r.pre; if (p.m.odd) { const q = r.pre && await loadURL(refURL(r.pre)).catch(() => null); if (q) Object.assign(p.m, { t: 'image', w: q.w, h: q.h }); else odd = odd || `“${fileName(p.m.name, 26)}”无法预览，已作为文件添加`; delete p.m.odd; } out.push({ ...p.m, ...r }); } catch (e) { if (!(e && e.stop)) bad.push(whyNot(e, f)); } }
  done(); if (bad.length) say(bad[0] + (bad.length > 1 ? `。另有 ${bad.length - 1} 个附件未添加` : '')); else if (odd) say(odd); if (!out.length) return null;
  if (E && EDIT === E) { E.media = [...E.media, ...out]; refitEdit(); paintNoteEdit(); return E.id; }
  return inBoard(b, () => { const id = E ? E.done : o.id, c = id && S.cards[id]; if (!c || c.kind !== 'note') return stickNew({ media: out }, at, '添加附件'); const A = [...(c.media || []), ...out], nm = noteNames(c.text, A); userEdit(id, { media: A, ...((c.title || '') !== nm.title ? { title: nm.title } : {}), short: nm.short }, '添加附件'); return id; });
}
/* 从剪贴板认文件：截图没有像样的名字，按时间起一个 */
const shotName = f => { const d = new Date(), n = `图片 ${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}.${pad2(d.getMinutes())}.${pad2(d.getSeconds())}`; return /^(image|粘贴的图片)\.\w+$/i.test(f.name || 'image.png') && /^image\//.test(f.type) ? new File([f], `${n}.${f.type.split('/')[1].replace(/\+.*/, '').replace('jpeg', 'jpg')}`, { type: f.type }) : f; };
/* 表格软件和文档复制出来的，既有字又有一张截图：要的是字。网页上复制的图，那段 HTML 里只有一个 <img> */
function clipOf(dt) {
  const F = [...dt.files].map(shotName), html = dt.getData('text/html'), text = dt.getData('text/plain'), said = html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '';
  return F.length && !(said && text.trim()) ? { files: F } : { text: (html && htmlMd(html)) || tabMd(text) || text.replace(/\r\n?/g, '\n').trim() };
}
/* 选中一张便签 ⌘C 或 ⌘X，再 ⌘V 就是另一张，换一块看板也行。剪贴板里的东西可能是别处来的，只认得出的字段才收 */
const N_CLIP = 'application/x-board-note', refOk = r => typeof r === 'string' && /^(idb|asset|srv|demo):[\w.-]+$/.test(r);
const cleanMedia = A => (Array.isArray(A) ? A : []).slice(0, 60).filter(m => m && refOk(m.src)).map(m => ({ id: uid('m'), t: M_ZH[m.t] ? m.t : 'file', name: String(m.name || '附件').slice(0, 120), type: String(m.type || '').slice(0, 80), size: +m.size || 0, ...(+m.w > 0 && +m.h > 0 ? { w: +m.w, h: +m.h } : {}), ...(+m.dur > 0 ? { dur: +m.dur } : {}), src: m.src, ...(refOk(m.pre) ? { pre: m.pre } : {}) }));
function noteCopy(e) {
  const c = SEL && MODE === 'board' && !LENS && !NV && V.cards[SEL]; if (!c || c.kind !== 'note' || isTyping() || String(getSelection()) || !e.clipboardData) return;
  e.preventDefault(); e.clipboardData.setData(N_CLIP, JSON.stringify({ text: c.text, media: c.media, tone: c.tone, w: c.w })); e.clipboardData.setData('text/plain', c.text || mediaSay(c.media)); if (e.type === 'cut' && live()) removeCard(c.id); else say('已复制便签');
}
/* 白板上直接 ⌘V：有图就贴图，有字就贴字，都在鼠标那里。正在写便签，图加进这张；光标在别的输入框里，不抢 */
function notePaste(e) {
  if (e.defaultPrevented || !STARTED || NV || !e.clipboardData || !$('#intro').hidden) return; const t = document.activeElement, own = EDIT && EDIT.kind === 'note' && EL[EDIT.id] && EL[EDIT.id].contains(t); if (isTyping() && !own) return;
  const c = clipOf(e.clipboardData); if (!c.files && !c.text) return;
  if (own) { if (c.files) { e.preventDefault(); addMedia(c.files, { id: EDIT.id }); } else if (t.tagName === 'TEXTAREA' && c.text !== e.clipboardData.getData('text/plain').trim()) { e.preventDefault(); typeIn(t, c.text); } return; }
  if (HELP || LENS || SW) return; e.preventDefault(); if (MODE !== 'board') { say('请先打开一块看板，再粘贴'); return; } if (!live()) { say('回放期间无法编辑'); return; } if (EDIT) commitEdit(); closePop();
  const at = spotNow(); let n = null; try { n = JSON.parse(e.clipboardData.getData(N_CLIP) || 'null'); } catch (z) { /* 不是便签 */ }
  if (n && typeof n === 'object') { const A = cleanMedia(n.media), t = String(n.text || ''); if (A.length || t) { stickNew({ text: t, media: A, tone: toneCls(n.tone) ? n.tone : '', w: +n.w > 0 ? clamp(+n.w, 140, 960) : 0 }, at, '粘贴便签'); return; } }
  if (c.files) addMedia(c.files, at); else if (c.text.length > 8000) addMedia([new File([c.text], '粘贴的文字.txt', { type: 'text/plain' })], at).then(id => id && say('文字较长，已作为文件添加', true)); else { stickNew({ text: c.text }, at, '粘贴便签'); say('已粘贴为便签', true); }
}
/* 从网页、文档里复制的标题、列表、表格、链接，换成 Markdown；没有这些结构就用纯文字 */
function htmlMd(html) {
  const d = new DOMParser().parseFromString(html, 'text/html').body; d.querySelectorAll('style,script,meta,title,template').forEach(x => x.remove()); if (!d.querySelector('table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote,a[href^=http],strong,b,em,i,code')) return '';
  const BLK = /^(P|DIV|H[1-6]|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|HR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|FIGURE|FIGCAPTION|DL|DT|DD)$/, light = el => /font-weight:\s*(normal|[1-4]00)/.test(el.getAttribute('style') || '');
  const one = c => { if (c.nodeType === 3) return c.nodeValue.replace(/\s+/g, ' '); if (c.nodeType !== 1) return ''; const t = c.tagName, x = () => inl(c), put1 = q => { const v = x(), m = v.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] && !m[2].includes('\n') ? m[1] + q + m[2] + q + m[3] : v; };
    if (t === 'BR') return '\n'; if (t === 'IMG') return ''; if (/^(B|STRONG)$/.test(t) && !light(c)) return put1('**'); if (/^(I|EM)$/.test(t)) return put1('*'); if (/^(S|DEL|STRIKE)$/.test(t)) return put1('~~'); if (t === 'CODE') return '`' + c.textContent.trim() + '`';
    if (t === 'A' && /^https?:/i.test(c.getAttribute('href') || '')) { const u = c.getAttribute('href').replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29'), w = x().replace(/[[\]\n]/g, ' ').trim(); return w && w !== u ? `[${w}](${u})` : u; } return x(); };
  const inl = n => [...n.childNodes].map(one).join('');
  const blk = n => { const out = []; let run = ''; const flush = () => { const s = run.split('\n').map(l => l.trim()).join('\n').trim(); if (s) out.push(s); run = ''; };
    for (const c of n.childNodes) {
      const t = c.nodeType === 1 ? c.tagName : ''; if (!BLK.test(t)) { if (t && c.querySelector('p,div,ul,ol,table,h1,h2,h3,pre')) { flush(); out.push(...blk(c)); } else run += one(c); continue; } flush();
      if (/^H\d$/.test(t)) { const s = inl(c).replace(/\s*\n\s*/g, ' ').replace(/\*\*/g, '').trim(); if (s) out.push('#'.repeat(Math.min(4, +t[1])) + ' ' + s); } else if (t === 'HR') out.push('---'); else if (t === 'PRE') out.push('```\n' + c.textContent.replace(/\n+$/, '') + '\n```'); else if (t === 'BLOCKQUOTE') out.push(blk(c).join('\n\n').split('\n').map(l => '> ' + l).join('\n')); else if (t === 'TABLE') out.push(cells([...c.rows].map(r => [...r.cells].map(x => inl(x).replace(/\s*\n\s*/g, ' ').trim()))));
      else if (t === 'UL' || t === 'OL') { let i = +c.getAttribute('start') || 1; out.push([...c.children].filter(x => x.tagName === 'LI').map(li => { const box = li.querySelector('input[type=checkbox]'), p = (t === 'OL' ? i++ + '. ' : '- ') + (box ? `[${box.checked || box.hasAttribute('checked') ? 'x' : ' '}] ` : ''), s = blk(li).join('\n').split('\n'); return p + (s[0] || '') + s.slice(1).map(l => '\n' + ' '.repeat(t === 'OL' ? 3 : 2) + l).join(''); }).join('\n')); } else out.push(...blk(c));
    } flush(); return out; };
  return blk(d).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
const cells = R => { R = R.filter(r => r.some(x => x)); if (!R.length) return ''; const n = Math.max(...R.map(r => r.length)), row = r => '| ' + Array.from({ length: n }, (_, i) => String(r[i] || '').replace(/\|/g, '\\|')).join(' | ') + ' |'; return n < 2 ? R.map(r => r[0]).join('\n') : [row(R[0]), '|' + ' --- |'.repeat(n), ...R.slice(1).map(row)].join('\n'); };
const tabMd = t => { const L = String(t || '').replace(/\r\n?/g, '\n').trim().split('\n').map(l => l.split('\t')); return L.length > 1 && L[0].length > 1 && L.every(r => r.length === L[0].length) ? cells(L.map(r => r.map(x => x.trim()))) : ''; };

/* ---------- 从访达拖进来：先告诉你会放到哪 ---------- */
let NDROP = 0;
const hasFiles = e => { const T = e.dataTransfer ? [...e.dataTransfer.types] : []; return T.includes('Files') || (T.includes('text/uri-list') && !(e.target.closest && e.target.closest('input,textarea,[contenteditable=true]'))); };   // 文件，或者从别的网页拖来的链接
function dropAt(e) {
  if (!STARTED || NV || !$('#intro').hidden) return null; const el = document.elementFromPoint(e.clientX, e.clientY), v = el && el.closest('#viewport'); if (!v || HELP || LENS) return null; if (MODE !== 'board') return { no: '请先打开一块看板' }; if (!live()) return { no: '回放期间无法编辑' };
  if (el.closest('#zoombar, #timeline, #minimap, #palette, #away')) return null; const id = cardAt(e.clientX, e.clientY), c = id && (id === 'new' ? NEW && NEW.card : S.cards[id]); return c && c.kind === 'note' ? { id, t: '添加到此便签' } : { ...worldOf(e.clientX, e.clientY), t: '放置于此' };
}
function dropHint(a, e) {
  let h = $('#npd'); if (!a) { if (h) h.hidden = true; $$('.np-in').forEach(x => x.classList.remove('np-in')); return; } if (!h) { h = document.createElement('div'); h.id = 'npd'; document.body.append(h); }
  h.hidden = false; const n = e.dataTransfer.items ? e.dataTransfer.items.length : 0; setHTML(h, `<span>${icon(a.no ? 'info' : a.id ? 'note' : 'Image')}<b>${a.no || a.t}</b>${n > 1 && !a.no ? `<small>${n} 个附件</small>` : ''}</span>`); h.className = a.no ? 'no' : a.id ? 'in' : 'new'; h.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  const on = a.id && EL[a.id]; $$('.np-in').forEach(x => { if (x !== on) x.classList.remove('np-in'); }); if (on) on.classList.add('np-in');
}
for (const k of ['dragenter', 'dragover']) addEventListener(k, e => { if (!hasFiles(e)) return; e.preventDefault(); const a = dropAt(e); e.dataTransfer.dropEffect = a && !a.no ? 'copy' : 'none'; dropHint(a, e); clearTimeout(NDROP); NDROP = setTimeout(() => dropHint(null), 400); }, true);   // 网页任何地方都接住，不然浏览器会离开这一页去打开那个文件
addEventListener('drop', e => {
  if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); clearTimeout(NDROP); const a = dropAt(e); dropHint(null); if (!a) return; if (a.no) { say(a.no); return; }
  const it = [...(e.dataTransfer.items || [])], F = [...e.dataTransfer.files]; if (EDIT && a.id !== EDIT.id) commitEdit(); if (!F.length) { dropLink(e.dataTransfer, a); return; } const dir = it.filter(x => x.kind === 'file').map(x => { try { const y = x.webkitGetAsEntry(); return !!y && y.isDirectory; } catch (z) { return false; } }); window.focus(); addMedia(F.map((f, i) => dir[i] ? { folder: 1, name: f.name } : f), a.id ? { id: a.id } : { x: a.x, y: a.y });
}, true);
function dropLink(dt, a) {
  const u = (dt.getData('text/uri-list') || '').split(/\r?\n/).find(l => /^https?:/i.test(l)); if (!u) return; const x = new DOMParser().parseFromString(dt.getData('text/html') || '', 'text/html').querySelector('a'), t = x ? x.textContent.replace(/[[\]\s]+/g, ' ').trim() : '', s = t && t !== u && !/[()]/.test(u) ? `[${shortT(t, 60)}](${u})` : u;
  if (EDIT && a.id === EDIT.id) { const f = $('textarea', EL[a.id]); f.focus({ preventScroll: true }); typeIn(f, s); } else if (a.id) userEdit(a.id, { text: [(S.cards[a.id].text || '').trimEnd(), s].filter(Boolean).join('\n'), title: '' }, '添加链接'); else stickNew({ text: s }, a, '添加链接');
}
addEventListener('paste', notePaste); for (const k of ['copy', 'cut']) addEventListener(k, noteCopy);

/* ---------- 点：勾清单、放视频音频、看大图、开文件 ---------- */
const mediaIn = (id, mid) => { const c = V.cards[id]; return ((EDIT && EDIT.id === id && EDIT.media) || (c && c.media) || []).find(m => m.id === mid); };
let NDOWN = null; addEventListener('pointerdown', e => { NDOWN = { x: e.clientX, y: e.clientY }; }, true);
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.np-tb,.np-x')) e.preventDefault(); });   // 点工具时光标还留在字里
document.addEventListener('click', e => {
  const q = s => e.target.closest ? e.target.closest(s) : null, go = f => { e.stopImmediatePropagation(); f(); }; let b; if (e.target.closest && !q('.np,.np-tb,.np-s,.np-dt,#pane-file')) return;
  if ((b = q('[data-ned]')) && EDIT && EDIT.kind === 'note') return go(() => NED[b.dataset.ned](b)); if ((b = q('[data-nrm]')) && EDIT && EDIT.kind === 'note') return go(() => { EDIT.media = EDIT.media.filter(m => m.id !== b.dataset.nrm); refitEdit(); paintNoteEdit(); });
  if ((b = q('[data-ck]'))) return go(() => noteCheck(b.dataset.id, +b.dataset.ck)); if ((b = q('[data-nz]'))) return go(() => openMedia(b.dataset.id, b.dataset.nz)); if ((b = q('[data-nv]'))) return go(() => (b.closest('.np-dt') ? openMedia : playVideo)(b.dataset.id, b.dataset.nv)); if ((b = q('[data-na]'))) return go(() => playAudio(b.dataset.id, b.dataset.na));
  if ((b = q('[data-nseek]'))) return go(() => { const r = b.getBoundingClientRect(); playAudio(b.dataset.id, b.dataset.nseek, clamp((e.clientX - r.left) / r.width, 0, 1)); }); if ((b = q('[data-ndl]'))) return go(() => saveMedia(mediaIn(b.dataset.id, b.dataset.ndl)));
  if ((b = q('[data-nf]')) && !(NDOWN && e.detail && Math.hypot(e.clientX - NDOWN.x, e.clientY - NDOWN.y) > 5)) return go(() => openNoteFile(b.dataset.id, b.dataset.nf)); if (q('[data-vslot]')) e.stopImmediatePropagation();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('.np-f[data-nf]')) { e.preventDefault(); e.stopPropagation(); openNoteFile(e.target.dataset.id, e.target.dataset.nf); } });
/* 视频就在便签上放。便签重画时把原来那个播放器接回去，不会从头来 */
let VID = null, AUD = null;
function seatVideo() { if (!VID) return; for (const s of document.querySelectorAll('.board [data-vslot]')) if (s.dataset.vslot === VID.k && VID.el.parentNode !== s) s.append(VID.el); }
function stopVideo() { const v = VID; if (!v) return; VID = null; v.el.pause(); v.el.remove(); const b = BOARDS[v.b]; if (b) inBoard(b, () => redraw(v.id)); }
/* 不设 autoplay：量高度时会复制一份卡片，那一份不能跟着响 */
async function playVideo(id, mid) {
  const m = mediaIn(id, mid); if (!m) return; stopVideo(); if (AUD) AUD.el.pause(); const el = document.createElement('video'), k = `${B.id}/${id}/${mid}`; Object.assign(el, { controls: true, playsInline: true }); if (m.pre) el.poster = mediaURL(m, true); VID = { k, id, b: B.id, el }; el.onended = stopVideo;
  el.ontimeupdate = () => { if (!el.closest('.board.on') || MODE !== 'board' || LENS) el.pause(); }; redraw(id); const u = await urlOf(m.src); if (!VID || VID.el !== el) return; if (!u) { stopVideo(); say('视频不可用'); return; } el.src = u; el.play().catch(() => {});
}
const audAt = () => { const a = AUD && AUD.el; return a && a.duration && isFinite(a.duration) ? +(a.currentTime / a.duration * 100).toFixed(1) : 0; }, audTime = (on, m) => on && AUD.el.currentTime > 0 ? fmtLen(Math.max(1, AUD.el.currentTime)) : fmtLen(m.dur);
function paintAudio() { if (!AUD) return; for (const r of document.querySelectorAll('.np-a')) if (r.dataset.ak === AUD.k) { const on = !AUD.el.paused; if (r.classList.contains('on') !== on) { r.classList.toggle('on', on); $('.np-pl', r).innerHTML = icon(on ? 'pause' : 'play'); } $('.np-bar i', r).style.width = audAt() + '%'; $('time', r).textContent = audTime(true, AUD.m); } }
async function playAudio(id, mid, at) {
  const m = mediaIn(id, mid), k = `${B.id}/${id}/${mid}`; if (!m) return; if (AUD && AUD.k === k) { if (at !== undefined) { if (isFinite(AUD.el.duration)) AUD.el.currentTime = at * AUD.el.duration; if (AUD.el.paused) AUD.el.play().catch(() => {}); } else if (AUD.el.paused) AUD.el.play().catch(() => {}); else AUD.el.pause(); paintAudio(); return; }
  if (AUD) { const o = AUD; AUD.el.pause(); paintAudio(); AUD = null; o.el.removeAttribute('src'); } if (VID) VID.el.pause(); const el = new Audio(); AUD = { k, m, el }; for (const x of ['timeupdate', 'play', 'pause', 'ended']) el.addEventListener(x, () => { if (AUD && AUD.el === el) paintAudio(); });
  const u = await urlOf(m.src); if (!AUD || AUD.el !== el) return; if (!u) { AUD = null; say('音频不可用'); return; } el.src = u; if (at) el.addEventListener('loadedmetadata', () => { if (isFinite(el.duration)) el.currentTime = at * el.duration; }, { once: true }); el.play().catch(() => {}); paintAudio();
}
async function saveMedia(m) {
  if (!m) return; try {
    if (HOSTED) { const D = await claude.use('downloads').catch(() => null), u = await urlOf(m.src); if (D) { await D.save({ filename: m.name, data: await blobOf(m) }); return; } if (u) window.open(u, '_blank', 'noopener'); return; }
    const u = await urlOf(m.src); if (!u) throw new Error('none'); const a = document.createElement('a'); a.href = u; a.download = m.name || '附件'; document.body.append(a); a.click(); a.remove();
  } catch (e) { if (!e || e.code !== 'declined') say('下载失败，附件不可用'); }
}
/* 文件在右边打开，和结果里的文件用同一个面板 */
function openNoteFile(id, mid) { const m = mediaIn(id, mid); if (!m) return; if (isPic(m)) { openMedia(id, mid); return; } DOC = { b: B.id, id, mid }; openDrawer('file'); }
const NDOC = {}, READS = /^(md|markdown|txt|text|csv|tsv|json|ya?ml|log|xml|html?|css|m?[jt]sx?|py|rb|go|rs|java|c|h|cpp|sh|sql|toml|ini|tex|srt|vtt)$/;
function noteDoc(m) {
  const k = m.src; if (NDOC[k]) return NDOC[k]; const o = NDOC[k] = { wait: true }, ext = extOf(m.name), end = () => { o.wait = false; if (DOC && DOC.mid) renderFile(); }, pdf = !HOSTED && (ext === 'pdf' || m.type === 'application/pdf');
  if (!pdf && !READS.test(ext) && !/^text\//.test(m.type || '')) { o.wait = false; o.err = '此格式不支持预览，可下载后打开'; return o; } if (m.size > 6e6 && !pdf) { o.wait = false; o.err = `文件大小为 ${fmtSize(m.size)}，可下载后打开`; return o; }
  (pdf ? urlOf(m.src).then(u => { if (!u) throw 0; o.pdf = u; }) : blobOf(m).then(b => b.text()).then(t => { o.text = t; if (!t.trim()) o.err = '文件为空'; })).catch(() => { o.err = '附件不可用'; }).finally(end); return o;
}

/* ---------- 看大图：全屏，能放大、拖着看、左右翻 ---------- */
let NV = null;   // { id 便签, L 图和视频, i 第几个, w h 原来多大, s 放大倍数, x y 离正中多远 }
const nvBox = () => ({ w: innerWidth, h: innerHeight }), nvFit = () => { const v = nvBox(), slim = v.w < 700; return Math.min((v.w - (slim ? 0 : 140)) / NV.w, (v.h - (slim ? 150 : 128)) / NV.h, NV.line ? 6 : 1); };
const nvThumb = () => { const L = NV && $$(`.board.on .card[data-id="${NV.id}"] .np-t[data-mid], .board.on .card[data-id="${NV.id}"] .np-s [data-nz]`), k = x => x.dataset.mid || x.dataset.nz; if (!L || !L.length) return null; const el = L.find(x => k(x) === NV.L[NV.i].id) || last(L), r = el.getBoundingClientRect(); return r.width > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? { el, r } : null; };
function nvPaint() { const v = nvBox(), el = $('#nv .nv-c'), w = NV.w * NV.s, h = NV.h * NV.s, mx = Math.max(0, (w - v.w) / 2 + 40), my = Math.max(0, (h - v.h) / 2 + 40); NV.x = w <= v.w ? 0 : clamp(NV.x, -mx, mx); NV.y = h <= v.h - 60 ? 0 : clamp(NV.y, -my, my); el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.transform = `translate(${(v.w - w) / 2 + NV.x}px,${(v.h - h) / 2 + NV.y}px)`; $('#nv .nv-k').textContent = Math.round(NV.s * 100) + '%'; $('#nv').classList.toggle('far', NV.s > nvFit() * 1.01); }
function nvZoom(k, cx, cy) { if (!NV || NV.L[NV.i].t === 'video') return; const f = nvFit(), s = clamp(NV.s * k, Math.min(f, 1), Math.max(8, f * 4)), v = nvBox(), px = (cx ?? v.w / 2) - v.w / 2, py = (cy ?? v.h / 2) - v.h / 2, r = s / NV.s; NV.x = px - (px - NV.x) * r; NV.y = py - (py - NV.y) * r; NV.s = s; nvPaint(); }
function nvShow(i, dir = 0) {
  const n = NV.L.length; NV.i = (i + n) % n; const m = NV.L[NV.i], el = $('#nv'), box = $('.nv-c', el), at = NV.i; NV.w = m.w || 1200; NV.h = m.h || 800; NV.line = /svg/.test(m.type || '') || /^demo:/.test(m.src); NV.s = nvFit(); NV.x = NV.y = 0;
  $('.nv-n', el).textContent = m.name || ''; $('.nv-i', el).textContent = [n > 1 ? `${NV.i + 1} / ${n}` : '', m.w ? `${m.w} × ${m.h}` : '', fmtSize(m.size)].filter(Boolean).join(' · '); $$('.nv-a', el).forEach(b => { b.hidden = n < 2; }); $$('.nv-zs', el).forEach(b => { b.hidden = m.t === 'video'; });
  if (m.t === 'video') { box.innerHTML = `<video controls playsinline autoplay${m.pre ? ` poster="${esc(mediaURL(m, true))}"` : ''}></video>`; urlOf(m.src).then(u => { const v = $('video', box); if (NV && NV.i === at && v) { if (u) v.src = u; else nvGone(box); } }); }
  else { const u0 = mediaURL(m, true); box.innerHTML = `<img alt="${esc(m.name || '')}" draggable="false"${u0 ? ` src="${esc(u0)}"` : ''}>`; const im = $('img', box), sorry = () => { if (im.isConnected && (!m.pre || !u0)) nvGone(box); }; im.onerror = sorry; urlOf(m.src).then(async u => { if (!u) return sorry(); const big = new Image(); big.src = u; try { await big.decode(); } catch (e) { return sorry(); } if (im.isConnected) im.src = u; }); }   // 先用预览图垫着，原图好了再换；原图打不开（如 HEIC）就看预览
  nvPaint(); if (dir && !CALM) box.animate([{ opacity: 0, translate: `${dir * 40}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
const nvGone = box => { box.innerHTML = `<div class="nv-no">${icon('Image')}附件不可用</div>`; };
/* 从便签上那张图的位置放大出来，关掉时缩回去。缩略图是裁过的，边放大边把裁掉的露出来 */
function nvFly(t, back) {
  const box = $('#nv .nv-c'), a = box.getBoundingClientRect(), r = t.r, k = Math.max(r.width / a.width, r.height / a.height), ix = Math.max(0, (a.width - r.width / k) / 2), iy = Math.max(0, (a.height - r.height / k) / 2), from = { transform: `translate(${r.left + r.width / 2 - a.width * k / 2}px,${r.top + r.height / 2 - a.height * k / 2}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${12 / k}px)` }, to = { transform: box.style.transform + ' scale(1)', clipPath: 'inset(0px 0px round 0px)' };
  return box.animate(back ? [to, from] : [from, to], { duration: back ? 200 : 240, easing: 'cubic-bezier(.2,.8,.2,1)', fill: back ? 'forwards' : 'none' });
}
function openMedia(id, mid) {
  const c = V.cards[id], L = c ? notePics(c) : []; if (!L.length) { const m = c && (c.media || []).find(x => x.id === mid); if (m) openNoteFile(id, mid); return; } closePop(); tipHide(); stopVideo(); if (NV) closeMedia(true); let el = $('#nv');
  if (!el) { el = document.createElement('div'); el.id = 'nv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '查看大图'); const b = (k, i, t, cl = '') => `<button data-nvb="${k}" class="${cl}" title="${t}">${icon(i)}</button>`; el.innerHTML = `<div class="nv-bg"></div><div class="nv-c"></div><header><div><b class="nv-n"></b><small class="nv-i"></small></div>${b('out', 'minus', '缩小 −', 'nv-zs')}<button data-nvb="fit" class="nv-k nv-zs" title="适合窗口 0"></button>${b('in', 'plus', '放大 +', 'nv-zs')}${b('dl', 'dl', '下载')}${b('x', 'x', '关闭 Esc')}</header>${b('prev', 'left', '上一张 ←', 'nv-a l')}${b('next', 'right', '下一张 →', 'nv-a r')}`; document.body.append(el); nvBind(el); }
  NV = { id, L, i: 0 }; el.hidden = false; el.classList.remove('off'); $('#app').classList.add('nv-on'); nvShow(Math.max(0, L.findIndex(m => m.id === mid))); const t = nvThumb(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (CALM) return; $('.nv-bg', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); $$('header,.nv-a', el).forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, fill: 'backwards' })); if (t) { nvHide(t.el); nvFly(t); } else $('.nv-c', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
}
const nvHide = el => { if (NV.hid && NV.hid !== el) NV.hid.style.visibility = ''; NV.hid = el; if (el) el.style.visibility = 'hidden'; };
function closeMedia(now) {
  const v = NV, el = $('#nv'); if (!v) return; const t = now || CALM ? null : nvThumb(), end = () => { if (v.hid) v.hid.style.visibility = ''; if (NV && NV !== v) return; $('#app').classList.remove('nv-on'); el.hidden = true; $('.nv-c', el).textContent = ''; $('.nv-c', el).getAnimations().forEach(a => a.cancel()); for (const m of v.L) if (m.pre && /^idb:/.test(m.src)) dropURL(m.src); };   // 原图占地方，看完就放掉
  if (now || CALM) { NV = null; end(); return; } if (t) { nvHide(t.el); const a = nvFly(t, true); a.onfinish = end; } NV = null; el.classList.add('off'); if (!t) $('.nv-c', el).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = end; $$('.nv-bg,header,.nv-a', el).forEach(x => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = a => { setTimeout(() => a.target.cancel(), 40); });
}
const NVB = { x: () => closeMedia(), dl: () => saveMedia(NV.L[NV.i]), prev: () => nvShow(NV.i - 1, -1), next: () => nvShow(NV.i + 1, 1), in: () => nvZoom(1.4), out: () => nvZoom(1 / 1.4), fit: () => { NV.s = NV.s > nvFit() * 1.01 ? nvFit() : 1; NV.x = NV.y = 0; nvPaint(); } };
function nvBind(el) {
  const P = new Map(); let D = null, pin = null, tap = { t: 0 };
  el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-nvb]'); if (b && NV) NVB[b.dataset.nvb](); });
  el.addEventListener('contextmenu', e => e.stopPropagation());
  el.addEventListener('pointerdown', e => { if (!NV || e.button || e.target.closest('button,header,video')) return; e.preventDefault(); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); if (P.size === 2) { const [a, b] = [...P.values()]; pin = { d: Math.hypot(a.x - b.x, a.y - b.y) }; D = null; } else if (P.size === 1) D = { x: e.clientX, y: e.clientY, x0: NV.x, y0: NV.y, on: !!e.target.closest('.nv-c'), far: 0 }; });
  el.addEventListener('pointermove', e => { if (!NV || !P.has(e.pointerId)) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pin && P.size > 1) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y); nvZoom(d / pin.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pin.d = d; return; } if (!D) return; D.dx = e.clientX - D.x; D.dy = e.clientY - D.y; D.far = Math.max(D.far, Math.hypot(D.dx, D.dy)); if (el.classList.contains('far')) { NV.x = D.x0 + D.dx; NV.y = D.y0 + D.dy; nvPaint(); } });
  const up = e => {
    P.delete(e.pointerId); if (P.size < 2) pin = null; const d = D; if (!d || P.size) return; D = null; if (!NV || e.type === 'pointercancel') return;
    if (d.far > 6) { if (!el.classList.contains('far') && e.pointerType === 'touch') { if (Math.abs(d.dx) > 56 && Math.abs(d.dx) > Math.abs(d.dy) && NV.L.length > 1) nvShow(NV.i - Math.sign(d.dx), -Math.sign(d.dx)); else if (d.dy > 90) closeMedia(); } return; } if (!d.on) { closeMedia(); return; }
    const n = performance.now(); if (n - tap.t < 360) { tap.t = 0; const f = nvFit(); if (NV.s > f * 1.01) NVB.fit(); else nvZoom(Math.max(2, 1 / NV.s), e.clientX, e.clientY); } else tap.t = n;
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
/* 看大图时，滚轮和按键都归它；下面的白板不跟着动。这两个监听比白板自己的先登记，所以先到 */
addEventListener('wheel', e => { if (!NV) return; e.preventDefault(); e.stopImmediatePropagation(); nvZoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY); }, { passive: false, capture: true });
addEventListener('keydown', e => { if (!NV) return; const k = e.key, f = { Escape: 'x', ArrowLeft: 'prev', ArrowRight: 'next', '+': 'in', '=': 'in', '-': 'out', 0: 'fit', ' ': 'x' }[k]; if (!(e.metaKey || e.ctrlKey) || f === 'in' || f === 'out' || f === 'fit') { e.stopImmediatePropagation(); if (f && (NV.L.length > 1 || !/prev|next/.test(f))) { e.preventDefault(); NVB[f](); } } }, true);
addEventListener('resize', () => { if (NV) { NV.s = Math.max(nvFit(), NV.s > nvFit() * 1.01 ? NV.s : 0); nvPaint(); } });

/* --- 05c-tour.js --- */
/* =========================================================
   带看：镜头一站一站走，字幕说清这张是什么、现在怎样。
   刚接手、离开几天、问了原因想看清楚的时候用。随时能停，按左右键翻
   ========================================================= */
let TOUR = null;   // { stops: [{ id, say }], i, b 哪块看板, who 谁在讲 }
function startTour(stops, who) {
  stops = (stops || []).filter(x => S.cards[x.id]); if (!stops.length || MODE === 'wall') return;
  if (LENS) closeLens(true); if (EDIT) commitEdit(); closePop(); SEL = null; const t = $('#ch-q'); if (t && t === document.activeElement && !t.value.trim()) t.blur();   // 不然左右键都进了输入框
  if (innerWidth <= 760) closeDrawer();
  TOUR = { stops, i: 0, b: B.id, who: who || 'board' }; $('#app').classList.add('touring'); renderAway(); showStop();
}
function showStop() {
  const T = TOUR; if (!T) return; while (T.stops[T.i] && !S.cards[T.stops[T.i].id]) T.stops.splice(T.i, 1);
  const s = T.stops[T.i]; if (!s) { endTour(); return; }
  T.id = s.id; reveal(s.id); HOV = s.id; edgesDirty = true; scheduleRender();
  const p = POS[s.id], r = vpRect(), z = clamp(CAM.z, 0.8, 1), h = Math.min(nh(s.id) * z, r.height - 250);   // 字幕在底下，卡片放偏上一点
  if (p) flyTo({ z, x: r.width / 2 - (p.x + p.w / 2) * z, y: Math.max(64, (r.height - 170 - h) / 2) - p.y * z });
  const a = agentOf(S.cards[s.id]), n = T.stops.length, el = $('#tour'); if (a) cheer(a, 'excited', 1100, 1);
  el.hidden = false; el.innerHTML = `${av(a && S.cards[s.id].kind !== 'goal' ? a : T.who, false, '', 'excited')}<p>${mdi(s.say)}</p><div class="to-n"><span>${T.i + 1} / ${n}</span><button class="btn icon" data-tour="-1" title="上一张 ←" ${T.i ? '' : 'disabled'}>${icon('left')}</button><button class="btn on" data-tour="1">${T.i < n - 1 ? '下一张' : '完成'}${icon(T.i < n - 1 ? 'right' : 'check')}</button><button class="mini" data-tour="0" title="结束浏览 Esc">${icon('x')}</button></div>`;
  if (!CALM) $('p', el).animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function stepTour(d) { if (!TOUR) return; if (!d) return endTour(); if (TOUR.i + d < 0) return; if (TOUR.i + d >= TOUR.stops.length) return endTour(true); TOUR.i += d; showStop(); }
function endTour(fit) { if (!TOUR) return; TOUR = null; HOV = null; edgesDirty = true; $('#tour').hidden = true; $('#app').classList.remove('touring'); renderAway(); scheduleRender(); if (fit && MODE === 'board') fitAll(700); }
/* 指给你看：聊天里提到的卡，在白板上描个边 */
function peek(ids) {
  for (const x of $$('.peek', $('#world'))) x.classList.remove('peek');
  for (const id of ids || []) { const el = EL[rep(id)]; if (el) el.classList.add('peek'); }
}
