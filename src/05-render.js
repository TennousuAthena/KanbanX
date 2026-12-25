/* =========================================================
   第 2 部分：把状态画出来（卡片、连线、镜头、光标、小地图）
   ========================================================= */
const live = () => HIST === null;
const nowView = () => (live() ? Date.now() : LOG[HIST].t);
const since = t => `<span data-since="${t}">${fmtDur(nowView() - t)}</span>`;
const fmtSpan = ms => ms < MIN ? '不到 1 分钟' : fmtDur(ms), span = t => `<span data-since="${t}" data-sp="1">${fmtSpan(nowView() - t)}</span>`;   // 说“用了多久”时，不写“刚刚”

/* ---------- 评论的几个小查询 ---------- */
let READ = {};   // 每条讨论你看到第几句了
const threadsOf = (s, id) => Object.values(s.threads).filter(t => t.card === id && !t.gone && !t.cardGone);
const laneThreads = (s, k) => Object.values(s.threads).filter(t => t.lane === k && !t.gone);
const openOnly = a => a.filter(t => t.status === 'open');
const isUnread = t => last(t.msgs).by !== 'user' && t.msgs.length > (READ[t.id] || 0);
const msgCount = a => a.reduce((n, t) => n + t.msgs.length, 0);

/* 卡里的每一处（某一步、某个数、某个选项）都能单独评论 */
const pa = (key, label) => `data-p="${esc(key)}" data-pl="${esc(label)}"`;
const partThreads = (c, key) => openOnly(threadsOf(V, c.id)).filter(t => t.part === key);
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
        + (graphOf(V).held[c.id] ? '' : note('选择后将据此执行', 'detail')) + `<div class="opts">${optsShown(c).map(([o, i]) => `<div class="optw" ${pa('opt:' + i, o.label)}><button class="opt${o.label.length + (o.detail || '').length > 17 ? ' two' : ''}" data-act="answer" data-opt="${i}" data-id="${c.id}"><span class="ol">${esc(o.label)}${o.rec ? `<em class="rec" title="推荐">${solid('star')}</em>` : ''}${o.conflict ? `<em class="conf" title="${esc(o.conflict)}">${icon('warn')}</em>` : ''}</span><span class="od detail">${esc(o.detail || '')}</span></button>${pin(c, 'opt:' + i)}</div>`).join('')}${c.options.length > 6 ? `<button class="lnk fx" data-fold="o:${c.id}">${B.open['o:' + c.id] ? icon('upc') + '收起' : `其余 ${c.options.length - 5} 个选项` + icon('down')}</button>` : ''}</div>`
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
  const x = changed(c.id) && BACK.by[c.id], k = live() ? callsOf(V).find(y => y.card === c.id && !callDue(V, y)) : null;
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
  const a = c.options.map((o, i) => [o, i]); if (a.length <= 6 || B.open['o:' + c.id]) return a;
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
function queueNo(c) {
  const a = agentOf(c); if (!a) return 0;
  return V.lanes[a] ? V.lanes[a].map(id => V.cards[id]).filter(x => x && x.kind === 'plan' && !x.parked && !x.ext).indexOf(c) + 1 : 0;
}

/* ---------- 卡片 DOM 同步 ---------- */
let EL = {}, VIS = {}, SLOW = {};
let SEL = null, READY = false, DRAG = null, FILTER = null, PRESS = 0;
let needSync = true, needLayout = false, edgesDirty = true, minimapDirty = true;
const scheduleRender = () => { needSync = true; };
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
const around = c => '/' + (c.kind === 'plan' ? queueNo(c) : '') + (agentOff(c) ? 'off' : '') + relN(c) + waitRow(c) + keptHTML(c) + (c.kind === 'goal' ? critHTML(c) : '') + AGENT_IDS.map(a => V.meta[a].title + ACTORS[a].shape + ACTORS[a].c).join();
const pseudo = id => id[0] === '§' || id[0] === '¤';   // 一叠、把手：和卡片一起摆放，但不是卡
/* 卡片用 transform 定位，所以缩放要加在它后面，不能用单独的 scale 属性，那样连位置也会被缩 */
const grow = (el, k, o) => { el.animate([{ opacity: 0 }, { opacity: 1 }], o); el.animate([{ transform: `scale(${k})` }, { transform: 'scale(1)' }], { ...o, composite: 'add' }); };
function syncCards(R, was) {
  const host = B.dom.cards, F = B.fl, anim = READY && !CALM && !BG && MODE === 'board', dirty = new Set(); let nth = 0;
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
    else if (el._ed || el._v !== c.v + around(c) || el._hist !== HIST) {
      const f = document.activeElement;
      if (el._ed || !(el.contains(f) && f.tagName === 'INPUT')) { if (setHTML(el, cardHTML(c))) dirty.add(id); el._ed = false; el._v = c.v + around(c); el._hist = HIST; }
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
  if (!k && B.shown) for (const id of ids) HN[id] = EL[id].offsetHeight;
  else {
    const g = $('#gauge'), a = ids.map(id => { const c = EL[id].cloneNode(true); c.style.transform = 'none'; g.append(c); return c; });
    ids.forEach((id, i) => { HN[id] = a[i].offsetHeight; }); g.textContent = '';
  }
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
  return (L.agent ? `<button class="av-b" data-pick="a:${k}" title="${esc(nameOf(k))}" data-why="${esc((ACTORS[k].job ? '负责' + ACTORS[k].job + '。' : '') + '点击更换形象')}">${av(k, false, '', MOOD_OF[agentState(V, k).state]).replace(/ title="[^"]*"/, '')}</button>` : `<span class="fi">${icon(k === 'anchor' ? 'goal' : 'decision')}</span>`) + `<span class="frame-t" data-lt="${k}" title="双击重命名">${esc(m.title)}</span>${L.agent ? '' : `<span class="frame-n kl">${LANE_WHY[k]}</span>`}${sub}`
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
/* 两张卡在同一条线上、中间还隔着别的卡：返回中间这段的最低处 */
function between(e) {
  const a = V.cards[e.from], b = V.cards[e.to];
  if (a.free || b.free || a.lane !== b.lane || !LANE_KEYS.includes(a.lane)) return 0;
  const l = seqOf(a.lane), i = l.indexOf(rep(a.id)), j = l.indexOf(rep(b.id));
  if (i < 0 || j < 0 || Math.abs(i - j) < 2) return 0;
  return Math.max(...l.slice(Math.min(i, j), Math.max(i, j) + 1).map(id => { const x = box(id); return x ? x.y + x.h : 0; }));
}
/* 某一行里离 x 最近的竖缝：两张卡之间，或者整行卡片的右边 */
function slot(k, x) {
  const cs = seqOf(k).filter(id => id[0] !== '¤').map(box).filter(Boolean).sort((p, q) => p.x - q.x), gaps = [LX + PAD / 2, ...cs.map(p => p.x + p.w + GAP / 2)], end = TILE[k].x + TILE[k].w + GAP / 2;
  return x >= end ? x : [...gaps, end].reduce((m, g) => Math.abs(g - x) < Math.abs(m - x) ? g : m);
}
const bandEnd = k => Math.max(0, ...seqOf(k).map(id => { const p = box(id); return p ? p.y + p.h : 0; }));   // 这一行最高的卡到哪为止
/* 一条线怎么走。同一行直接连；跨行从上下边进出，在行间的空当里转弯；中间隔着的行从卡片缝里穿过去，不压在别的卡底下 */
const SPREAD = [0, 5, -5, 9, -9], PORTS = [0, 17, -17, 34, -34, 51, -51];   // 同一条缝里的线错开几像素；接到同一张卡同一边的，箭头也错开
function route(e, use = {}) {
  const P = box(e.from), Q = box(e.to); if (!P || !Q) return null;
  const nth = (k, a) => a[(use[k] = (use[k] ?? -1) + 1) % a.length];
  const a = V.cards[e.from], b = V.cards[e.to], row = c => c.free ? -1 : LANE_KEYS.indexOf(c.lane), i = row(a), j = row(b), at = (K, x) => clamp(x, K.x + Math.min(30, K.w / 2), K.x + K.w - Math.min(30, K.w / 2));
  if (i >= 0 && j >= 0 && i !== j) {
    const s = j > i ? 1 : -1, cx = P.x + P.w / 2, dx = Q.x + Q.w / 2 - cx, pass = [];
    for (let r = i + s; r !== j; r += s) { const k = LANE_KEYS[r], shut = B.fl.flow[k][0] && B.fl.flow[k][0].k === 'bar', y0 = LB[k].y + (shut ? 0 : TOP), y1 = shut ? LB[k].y + LB[k].h : Math.max(y0, bandEnd(k)), g = slot(k, cx + dx * (r - i) / (j - i)); pass.push({ x: g + nth(k + Math.round(g), SPREAD), y0: s > 0 ? y0 : y1, y1: s > 0 ? y1 : y0 }); }
    const p1 = { x: at(P, at(P, pass.length ? pass[0].x : Q.x + Q.w / 2) + nth(rep(e.from) + s, PORTS)), y: s > 0 ? P.y + P.h : P.y }, p2 = { x: at(Q, at(Q, pass.length ? last(pass).x : cx) + nth(rep(e.to) + -s, PORTS)), y: s > 0 ? Q.y : Q.y + Q.h };
    // 先直着走出这一行（旁边的卡可能更高），再转弯
    const from = { x: p1.x, y: s > 0 ? Math.max(p1.y, bandEnd(a.lane)) : p1.y }, to = { x: p2.x, y: s > 0 ? p2.y : Math.max(p2.y, bandEnd(b.lane)) };
    let d = `M${p1.x.toFixed(1)},${p1.y.toFixed(1)} L${from.x.toFixed(1)},${from.y.toFixed(1)}`, c = from; const mids = [];
    for (const w of [...pass, { x: to.x, y0: to.y, y1: to.y }]) {
      const k = Math.abs(w.y0 - c.y) * 0.55, q1 = { x: c.x, y: c.y + s * k }, q2 = { x: w.x, y: w.y0 - s * k }, end = { x: w.x, y: w.y0 };
      d += ` C${q1.x.toFixed(1)},${q1.y.toFixed(1)} ${q2.x.toFixed(1)},${q2.y.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)} L${w.x.toFixed(1)},${w.y1.toFixed(1)}`;
      mids.push(...MIDS.map((t, n) => ({ ...bez(t, c, q1, q2, end), n })));
      c = { x: w.x, y: w.y1 };
    }
    return { d: d + ` L${p2.x.toFixed(1)},${p2.y.toFixed(1)}`, p1, p2, c2: { x: p2.x, y: p2.y - s }, mids: mids.sort((x, y) => x.n - y.n) };
  }
  // 左边“目标”列的卡连到某一行中间：沿着列和行之间的空当走，从上面进去
  const col = c => !c.free && c.lane === 'anchor', inRow = i >= 0 ? a : b, k = inRow.lane;
  if (col(a) && col(b) && Math.abs(seqOf('anchor').indexOf(rep(a.id)) - seqOf('anchor').indexOf(rep(b.id))) > 1) {   // 同在“目标”列、中间隔着卡：从右边绕
    const x = P.x + P.w, p1 = { x, y: P.y + P.h / 2 }, p2 = { x: Q.x + Q.w, y: Q.y + Q.h / 2 }, c1 = { x: x + 42, y: p1.y }, c2 = { x: x + 42, y: p2.y }, f = q => q.x.toFixed(1) + ',' + q.y.toFixed(1);
    return { d: `M${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)}`, p1, p2, c2: { x: p2.x + 1, y: p2.y }, mids: MIDS.map(t => bez(t, p1, c1, c2, p2)) };
  }
  if ((col(a) && j >= 0 || col(b) && i >= 0) && (seqOf(k).indexOf(rep(inRow.id)) > 0 || POS[rep(inRow.id)].x > LX + PAD + 4)) {
    const K = col(a) ? P : Q, C = col(a) ? Q : P, x0 = K.x + K.w, y0 = K.y + K.h / 2, gx = (ANCHOR.x + ANCHOR.w + LX) / 2, up = LB[LANE_KEYS[LANE_KEYS.indexOf(k) - 1]], gy = up ? (up.y + up.h + LB[k].y) / 2 : LB[k].y - LGAP / 2, x1 = at(C, C.x), y1 = C.y, v = Math.sign(gy - y0) || 1, q = Math.min(16, Math.abs(gy - y0) / 2);
    const n = v => v.toFixed(1);
    const fwd = `M${n(x0)},${n(y0)} L${n(gx - 8)},${n(y0)} Q${n(gx)},${n(y0)} ${n(gx)},${n(y0 + v * q)} L${n(gx)},${n(gy - v * q)} Q${n(gx)},${n(gy)} ${n(gx + 16)},${n(gy)} L${n(x1 - 16)},${n(gy)} Q${n(x1)},${n(gy)} ${n(x1)},${n(gy + 16)} L${n(x1)},${n(y1)}`;
    const p = { x: x0, y: y0 }, r = { x: x1, y: y1 }, mids = MIDS.map(t => ({ x: gx + (x1 - gx) * t, y: gy }));
    return col(a) ? { d: fwd, p1: p, p2: r, c2: { x: x1, y: y1 - 1 }, mids } : { d: fwd, p1: r, p2: p, c2: { x: x0 + 1, y: y0 }, mids };
  }
  return curve(P, Q, between(e));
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
function drawLines(list, hot) {
  const all = new Map(); let g = '';
  for (const o of list) { const one = o.x === o.a && o.y === o.b, k = one ? o.id : `${o.x}>${o.y}:${o.e.rel}`, h = all.get(k); if (h) h.ids.push(o.id); else all.set(k, { ...o, ids: [o.id], one }); }
  const use = {}, put = [], ah = B.lod === 'zf' ? 20 : B.lod === 'zm' ? 14 : 10, words = (hot || LINES) && NOTES && !B.lod && !BG, crowd = !hot && all.size > 10, now = id => { const c = V.cards[id]; return c && nowish(c) && c.kind !== 'goal'; };
  for (const { e, a, b, x, y, ids, one, hold } of all.values()) {
    const R = route({ from: a, to: b, rel: e.rel }, use); if (!R) continue;
    const { d, p1, p2, c2, mids } = R, n1 = ids.length, short = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 60, col = hold === 'fail' ? 'var(--warn)' : hold ? 'var(--q)' : 'var(--ink3)', dim = FILTER && !ids.some(id => [V.edges[id].from, V.edges[id].to].some(z => legendKey(V.cards[z]) === FILTER)) ? ' style="opacity:.12"' : '';
    const say = LINE_ZH[e.rel] || e.rel, t = (words && !short ? say : '') + (n1 > 1 ? (words && !short ? ' ' : '') + n1 : ''), tw = [...t].reduce((n, c) => n + (c > '~' ? 12 : c === ' ' ? 4 : 7.4), 0), lw = t ? 30 + tw + 6 : 26;
    const free = mids.find(m => !put.some(q => Math.abs(q.x - m.x) < (q.w + lw) / 2 + 6 && Math.abs(q.y - m.y) < 28)), mid = free || mids[0], tag = (hot || LINES || n1 > 1) && !short && free;
    if (tag) put.push({ ...mid, w: lw });   // 标签撞上别的标签就先不写，指着这条线时再出现
    for (const id of ids) EMID[id] = mid;
    const an = Math.atan2(p2.y - c2.y, p2.x - c2.x), ca = Math.cos(an), sa = Math.sin(an), bx = p2.x - ca * ah, by = p2.y - sa * ah, hw = ah / 2, n = v => v.toFixed(1), x0 = mid.x - lw / 2;
    g += `<g data-edge="${ids[0]}"${one ? '' : ` data-es="${ids.join(' ')}"`}${dim} data-a="${x}" data-z="${y}" class="${short ? 'short' : ''}${tag ? '' : ' notag'}${n1 > 1 ? ' many' : ''}${hold ? ' hold' : ''}${crowd && !hold && !ids.some(id => now(V.edges[id].from) || now(V.edges[id].to)) ? ' past' : ''}" style="color:${col}"><path class="ln${e.rel === '取代' ? ' off' : ''}" d="${d}"/><polygon class="arrow" points="${n(p2.x)},${n(p2.y)} ${n(bx - sa * hw)},${n(by + ca * hw)} ${n(bx + sa * hw)},${n(by - ca * hw)}"/><path class="hit" d="${d}"/>`
      + (short && !hot ? '' : `<g class="elabel" data-tip="${say}${n1 > 1 ? ' · ' + n1 + ' 条' : ''}"${one ? '' : ' data-why="连接到已收起的卡片，点击查看"'}>${t ? `<rect x="${n(x0)}" y="${n(mid.y - 13)}" width="${n(lw)}" height="26" rx="13"/>` : `<circle cx="${n(mid.x)}" cy="${n(mid.y)}" r="13"/>`}<use href="#r-${IC[e.rel] || 'Link'}" x="${n(t ? x0 + 8 : mid.x - 8)}" y="${n(mid.y - 8)}" width="16" height="16"/>${t ? `<text x="${n(x0 + 28)}" y="${n(mid.y + 4.2)}">${t}</text>` : ''}</g>`) + '</g>';
  }
  return g;
}
function renderEdges() {
  const [base, hot] = linesNow(), G = B.dom.edges, H = B.dom.hot;
  setHTML(G, drawLines(base)); const was = H._h; setHTML(H, drawLines(hot, true));
  G.parentNode.classList.toggle('lit', hot.length > 0 && !LINES); if (!was && H._h && !CALM && !BG) H.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
}
/* 指着一张卡停一下，它的关系才亮出来；鼠标只是路过就不闪 */
function hoverRel(id) {
  clearTimeout(HOVT); if (id === HOV) return;
  HOVT = setTimeout(() => { if (DRAG && DRAG.moved) return; HOV = id; edgesDirty = true; }, id ? HOV ? 60 : 150 : 90);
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
