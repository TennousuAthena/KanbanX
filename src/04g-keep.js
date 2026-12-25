/* =========================================================
   替你记着。
   人会切来切去，会忘，放久了就管不住；看板不会。所以这里替你记四样东西：
   你停在哪、上次看到什么样、这块打算管多细、到时候要叫你的事。
   项目里的事都在事件里；“你看到哪了”是你这边的，跟着看板存，不进事件
   ========================================================= */

/* ---------- 管多细：每块看板一档，真的影响 agent 怎么做 ---------- */
const STANCE = {
  close: ['重点关注', 'seen', '每日查看', ['调整方案、增加费用前先行确认', '待查看的结果达到 3 项时暂停推进', '每日提示一次更新']],
  reg: ['常规关注', 'today', '每周复核', ['存在疑问时确认', '其他事项告知后继续执行', '每周提示一次更新']],
  free: ['自主推进', 'free', '必要时通知', ['不影响其他任务的事项按推荐方案执行，并记录待复核', '方案调整、额外发现仅作记录', '每月提示一次更新']],
};
const STANCE_POL = { close: { way: 'ask', cost: 'ask' }, reg: {}, free: { way: 'mute', found: 'mute' } }, LOOK = { close: 18 * 60 * MIN, reg: 7 * DAY, free: 30 * DAY }, LIMIT = 3;
const stanceOf = s => s && s.stance ? s.stance.v : 'reg';
function setStance(v) { const was = S.stance && S.stance.v || null; if ((was || 'reg') === v) return; const go = x => emit({ type: 'stance', by: 'user', v: x }); go(v); did('调整为' + STANCE[v][0], () => go(was), () => go(v)); WDIRTY = true; }
/* 盯着的看板：没看过的结果攒满 3 个，就先别往下做，不然你越落越远 */
const unread = s => Object.values(s.cards).filter(c => c.kind === 'result' && c.review === 'pending' && !c.stale).sort((a, b) => a.at - b.at), overLimit = s => stanceOf(s) === 'close' && unread(s).length >= LIMIT;

/* ---------- 说时间 ---------- */
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], HOUR = 60 * MIN;
const weekNo = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return Math.floor((d.getTime() / DAY + 3) / 7 - d.getTimezoneOffset() / 1440 / 7); };
const clock1 = t => { const d = new Date(t); return d.getHours() + ':' + pad2(d.getMinutes()); };
/* 往后说：今天 20:00、明天 9:00、周五 9:00、下周一 9:00、1 月 8 日 */
function fmtThen(t, short) { const k = -dayDiff(t), d = new Date(t), w = weekNo(t) - weekNo(Date.now()), c = short ? '' : ' ' + clock1(t); return k < 0 ? fmtWhen(t) : k === 0 ? '今天' + c : k === 1 ? '明天' + c : k === 2 && short ? '后天' : w === 0 ? WEEK[d.getDay()] + c : w === 1 ? '下' + WEEK[d.getDay()] + c : `${d.getMonth() + 1} 月 ${d.getDate()} 日`; }
const agoZh = t => { const x = fmtDur(Date.now() - t); return x === '刚刚' ? x : x + '前'; };
/* “周五上午问财务”：听出什么时候，剩下的就是要做的事 */
const CN = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12, 半: 0.5 }, cn = x => CN[x] ?? +x;
function parseWhen(q, now = Date.now()) {
  let t = String(q || ''), day = null, h = null, mi = 0, m, got = false, night = false; const d0 = new Date(now), N = '(\\d+|十[一二]|[一两二三四五六七八九十半])', cut = x => { t = t.replace(x, ' '); got = true; }, at = (off, hh = 9, mm = 0) => { const d = new Date(now); d.setDate(d.getDate() + off); d.setHours(hh, mm, 0, 0); return d.getTime(); };
  if ((m = t.match(new RegExp(`(?:再?过)?${N}\\s*个?\\s*(分钟|小时|钟头|天|星期|礼拜|周|月)(?:以后|之后|后)`)))) { const n = cn(m[1]), u = m[2]; cut(m[0]); if (/分钟|小时|钟头/.test(u)) return { at: now + n * (u === '分钟' ? MIN : HOUR), rest: tidyWhen(t) }; day = Math.round(n * (u === '天' ? 1 : u === '月' ? 30 : 7)); }
  if (day === null && (m = t.match(/大后天|后天|明天|明早|明晚|今天|今晚/))) { day = { 大后天: 3, 后天: 2, 明天: 1, 明早: 1, 明晚: 1, 今天: 0, 今晚: 0 }[m[0]]; if (/晚/.test(m[0])) { h = 20; night = true; } if (/早/.test(m[0])) h = 9; cut(m[0]); }
  if (day === null && (m = t.match(/(下下|下|这|本)?个?(?:周|星期|礼拜)([一二三四五六日天末])/))) { const w = '一二三四五六日'.indexOf(m[2] === '天' ? '日' : m[2] === '末' ? '六' : m[2]), cur = (d0.getDay() + 6) % 7, k = { 下下: 14, 下: 7 }[m[1]] || 0; day = w - cur + k; if (!m[1] && day <= 0) day += 7; if (day < 0) day += 7; cut(m[0]); }
  if (day === null && (m = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/))) { const d = new Date(d0.getFullYear(), m[1] - 1, +m[2], 9); if (d < now - DAY) d.setFullYear(d.getFullYear() + 1); day = Math.round((d - at(0)) / DAY); cut(m[0]); }
  if (day === null && (m = t.match(/(?:^|[^\d])(\d{1,2})\s*[日号]/))) { const d = new Date(d0.getFullYear(), d0.getMonth(), +m[1], 9); if (d < now) d.setMonth(d.getMonth() + 1); day = Math.round((d - at(0)) / DAY); cut(m[0].replace(/^[^\d]/, '')); }
  if (day === null && (m = t.match(/月底|年底|下个?月初?|下周/))) { const d = m[0] === '月底' ? new Date(d0.getFullYear(), d0.getMonth() + 1, 0, 9) : m[0] === '年底' ? new Date(d0.getFullYear(), 11, 30, 9) : m[0] === '下周' ? new Date(at(7 - (d0.getDay() + 6) % 7)) : new Date(d0.getFullYear(), d0.getMonth() + 1, 1, 9); day = Math.max(0, Math.round((d - at(0)) / DAY)); cut(m[0]); }
  if ((m = t.match(new RegExp(`(早上|上午|中午|下午|傍晚|晚上|晚)?\\s*${N}\\s*(?:点|[:：])\\s*(半|\\d{1,2})?\\s*分?`))) && (day !== null || m[1] || /[:：]/.test(m[0]))) { h = cn(m[2]); mi = m[3] === '半' ? 30 : +m[3] || 0; if ((night || /下午|傍晚|晚/.test(m[1] || '')) && h < 12) h += 12; if (m[1] === '中午' && h < 3) h += 12; cut(m[0]); }
  else if ((m = t.match(/早上|上午|中午|下午|傍晚|晚上/))) { h = { 早上: 9, 上午: 10, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20 }[m[0]]; cut(m[0]); }
  t = t.replace(/^(\s*)(之前|以前|前)/, '$1'); if (!got) return null; let r = at(day ?? 0, h ?? 9, mi); if (r <= now) r = day === null || day === 0 ? (h === null ? now + HOUR : r + DAY) : r + 7 * DAY; return { at: r, rest: tidyWhen(t) };
}
const tidyWhen = t => t.replace(/(请|麻烦)?(你|帮我|记得|到时候|到时)*再?(提醒|叫|喊|通知)(一下|一声|我|下)*/g, ' ').replace(/^[\s，,。、：:的]+|[\s，,。、：:！!]+$/g, '').replace(/^(我)?\s*(记得|需要|打算|要|得|想|该|就)*\s*/, '').replace(/\s+/g, ' ').trim();

/* ---------- 到时候叫我 ---------- */
function callDue(s, x, now = Date.now()) {
  if (!x || x.st !== 'wait') return 0; const c = x.card && s.cards[x.card]; if ((x.card || x.on) && !c) return 0;
  if (x.on === 'done') return !openTask(c) && !isAsk(c) ? c.finished || c.decidedAt || c.upd : 0;
  if (x.on === 'change') { const i = c.hist.find(i => i > x.n0 && LOG[i] && LOG[i].by !== 'user'); return i === undefined ? 0 : LOG[i].t; }
  return x.at && x.at <= now ? x.at : 0;
}
const callsOf = s => Object.values(s.calls || {}).filter(x => x.st === 'wait' && (!x.card || s.cards[x.card])), callWhen = x => x.on === 'done' ? '完成后' : x.on === 'change' ? '有更新时' : fmtThen(x.at), downOf = s => callsOf(s).find(x => x.whole && !callDue(s, x));
const callName = (s, x) => x.text || (x.whole ? `查看「${B.name}」` : x.card ? what(s.cards[x.card]) : '再次查看');
function addCall(o) { const cid = uid('k'), go = () => emit({ type: 'call', by: 'user', cid, ...o }); go(); did('设置提醒', () => emit({ type: 'called', by: 'user', cid, st: 'drop' }), () => emit({ type: 'called', by: 'user', cid, st: 'wait' })); WDIRTY = true; return cid; }
function endCall(cid, st = 'done', at) { const x = S.calls[cid]; if (!x) return; const was = { st: x.st, at: x.at }; emit({ type: 'called', by: 'user', cid, st, at }); did(st === 'wait' ? '延后提醒' : st === 'drop' ? '取消提醒' : '已完成', () => emit({ type: 'called', by: 'user', cid, st: was.st, at: was.at }), () => emit({ type: 'called', by: 'user', cid, st, at })); WDIRTY = true; }
const whenPicks = () => { const n = Date.now(), d = new Date(n), at = (off, h) => { const x = new Date(n); x.setDate(x.getDate() + off); x.setHours(h, 0, 0, 0); return x.getTime(); }; return [['一小时后', n + HOUR], ...(d.getHours() < 18 ? [['今天晚上', at(0, 20)]] : []), ['明天早上', at(1, 9)], ['下周一', at(7 - (d.getDay() + 6) % 7, 9)], ['一个月后', at(30, 9)]]; };
function callMenu(id, anchor) {
  const c = S.cards[id], set = o => { addCall({ id, ...o }); say(o.at ? `${fmtThen(o.at)} 提醒` : o.on === 'done' ? '完成后提醒' : '有更新时提醒', true); };
  openMenu(anchor, [{ h: '设置提醒' }, ...whenPicks().map(([t, at]) => ({ i: 'later', t, d: /后/.test(t) || /晚上/.test(t) ? clock1(at) : fmtThen(at), f: () => set({ at }) })), { s: 1 }, ...(openTask(c) ? [{ i: 'done', t: '完成后', f: () => set({ on: 'done' }) }] : []), { i: 'history', t: '有更新时', f: () => set({ on: 'change' }) }], 'call' + id);
}
/* 整块先放下：到时候再叫你，这期间它的事不来打扰 */
function putDown(b, at) { inBoard(b, () => { const o = callsOf(S).find(x => x.whole); if (o) endCall(o.id, 'drop'); addCall({ whole: true, at }); }); WDIRTY = true; WAT = 0; say(`「${b.name}」已搁置，${fmtThen(at)} 提醒`, () => undoOn(b)); }
function pickUp(b) { inBoard(b, () => { const o = callsOf(S).find(x => x.whole); if (o) endCall(o.id, 'done'); }); WDIRTY = true; WAT = 0; }

/* ---------- 目标的每条标准，有没有人在做 ---------- */
/* 他定过“不超过 100 个字”的，看板自己数，不听 agent 报的。跟 Word 一样数：标点算一个，一串英文或数字算一个 */
const zi = s => (String(s || '').match(/[A-Za-z0-9][\w.,%:/-]*|[^\sA-Za-z0-9]/g) || []).length;
const CAP = /(?:不(?:要|能|可以?|得)?超过|别超过|最多|控制在|少于|小于|压到)\s*(\d{2,5})\s*个?字|(\d{2,5})\s*个?字\s*(?:以内|之内|以下)/;
function capOf(v, name) {   // 哪条约束或标准管着这段原文；说的是标题、每一条这种局部的，不拿来卡整段
  const L = [...Object.values(v.cards).filter(x => x.kind === 'constraint' && x.status !== 'superseded').map(x => x.title), ...critsOf(Object.values(v.cards).find(x => x.kind === 'goal'))];
  for (const t of L) { const m = String(t).match(CAP), part = m && (t.match(/标题|题目|名字|提示词|摘要|开头|结尾|每一?(?:条|段|页|句|行|个)|一行/) || [])[0]; if (m && (!part || String(name).includes(part))) return { n: +(m[1] || m[2]), t }; }
  return null;
}
const critsOf = g => String(g && g.crit || '').split(/[；;\n]+/).map(x => x.trim()).filter(Boolean), serves = (c, t) => !!c.aim && (t.includes(c.aim) || c.aim.includes(t));
/* 只有卡片写了自己是为哪条标准做的，才敢说“没人管”；没写就不下结论 */
function critState(s, t) {
  if (s.crit[t]) return { k: 'skip', t: '暂不处理', ids: [] }; const C = Object.values(s.cards), a = C.filter(c => serves(c, t)), open = a.filter(openTask), ids = a.map(c => c.id), g = graphOf(s);
  const pf = C.find(c => c.kind === 'result' && !c.stale && (c.meets || []).includes(t));
  const m = C.filter(c => c.kind === 'result' && c.metrics && !c.stale).sort((x, y) => y.at - x.at).flatMap(c => c.metrics.filter(x => t.includes(x.k)).map(x => ({ x, c })))[0], goal = m && (targetOf(m.x.k) || critNum(t));
  if (goal && isFinite(critVal(m.x.v, t))) { const v = critVal(m.x.v, t), ok = goal.up ? v >= goal.v : v <= goal.v, I = [...new Set([m.c.id, ...ids])]; return goal.up ? { k: ok ? 'ok' : open.length ? 'run' : 'gap', t: ok ? `已达成，${m.x.v}` : `当前 ${m.x.v}${open.length ? '' : '，未安排'}`, ids: I } : { k: ok ? 'ok' : 'gap', t: ok ? `当前 ${m.x.v}，未超出` : `已超出，当前 ${m.x.v}`, ids: I }; }
  if (pf && !open.length) return { k: 'ok', t: '已达成', ids: [...new Set([pf.id, ...ids])] };
  if (open.length) { const run = open.filter(c => c.kind === 'activity' && c.status === 'running').length, st = open.filter(c => g.stuck.has(c.id)).length; return st === open.length ? { k: 'stop', t: `${st} 项受阻`, ids } : { k: run ? 'run' : 'wait', t: run ? `${run} 项进行中` : `${open.length} 项待开始`, ids }; }
  if (a.some(c => c.kind === 'activity' && c.status === 'done')) return { k: 'ok', t: '已完成', ids };
  return C.some(c => c.aim || c.meets) ? { k: 'gap', t: '未安排', ids } : null;
}
const critNum = t => { const a = t.match(/(?:≤|<=|不超过|不高于|最多)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*(?:以内|以下|之内)/), b = t.match(/(?:≥|>=|至少|不少于|不低于|达到)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*以上/); return a ? { v: +(a[1] || a[2]), up: false } : b ? { v: +(b[1] || b[2]), up: true } : null; };
/* “77/80”这种，标准写的是百分比，就按百分比算 */
const critVal = (v, t) => { const m = String(v).match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/); return m && /[%％]/.test(t) && +m[2] ? +(m[1] / m[2] * 100).toFixed(2) : parseFloat(String(v).replace(/^[^\d-]*/, '').replace(/,/g, '')); };
/* 约束里写了几月几日的，还剩几天 */
function daysTo(c) { const m = c.kind === 'constraint' && String(c.title).match(/(\d{1,2}) ?月 ?(\d{1,2}) ?[日号]/); if (!m) return null; const n = new Date(), d = new Date(n.getFullYear(), m[1] - 1, +m[2]); if (d < n - DAY * 30) d.setFullYear(n.getFullYear() + 1); return Math.ceil((d - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / DAY); }

/* ---------- 你做过什么，说成一句人话 ---------- */
function mineSay(e) {
  if (e.by !== 'user') return null; const n = id => { const c = S.cards[id]; return `「${c ? what(c) : shortT(S.names[id] || '', 12)}」`; }, p = e.patch || {}, id = e.id || (e.card && e.card.id); let t = '';
  if (e.type === 'place') { const c = e.card, x = `「${shortT(c.short || c.title || mdPlain(c.text), 14)}」`; t = { goal: '设定目标', constraint: '新增约束', decision: '决定', note: '新增便签', plan: c.agent && AGENT_IDS.includes(c.agent) ? `向${nameOf(c.agent)}分配` : '新增任务' }[c.kind]; if (!t) return null; t += c.kind === 'goal' ? '' : x; }
  else if (e.type === 'update') { const k = { answer: '决定', confirm: '确认', reject: '否决', ok: '认可', pause: '暂停', resume: '继续', redo: '要求重做', retry: '重试', nudge: '催办', park: '搁置', unpark: '恢复', gave: '提供' }[e.op]; if (!k) return null; t = k + (e.op === 'answer' && p.title ? `「${shortT(p.title, 16)}」` : n(id)); }
  else if (e.type === 'edit') t = '修改' + n(id); else if (e.type === 'comment') { const x = S.threads[e.tid]; t = `评论“${shortT(oneLine(e.text, 40), 18)}”`; return { t, at: e.t, id: x && x.card }; }
  else if (e.type === 'lane' && 'paused' in p) t = (p.paused ? '暂停' : '恢复') + nameOf(e.lane); else if (e.type === 'relane') t = `将${n(id)}转交给${nameOf(e.lane)}`; else if (e.type === 'stance' && e.v) t = `关注级别调整为${STANCE[e.v][0]}`;
  return t ? { t, at: e.t, id } : null;
}
function myLast(n, from = 0, upto = LOG.length - 1) { const out = [], seen = new Set(); for (let i = upto; i >= 0 && out.length < n; i--) { const e = LOG[i]; if (e.t < from) break; const x = mineSay(e); if (!x || seen.has(x.t)) continue; seen.add(x.t); out.push(x); } return out; }

/* ---------- 你走后变了什么：拿走的那一刻和现在比 ---------- */
function looked(c) {   // 这张卡在你眼里是什么样，三四个字
  if (c.kind === 'activity') return c.status === 'done' ? `已完成${c.doneLine ? '，' + oneLine(c.doneLine, 18) : ''}` : c.status === 'failed' ? '出错' : c.ext ? '等待外部' : c.status === 'waiting' ? '等待决策' : c.status === 'paused' ? '已暂停' : c.quietAt ? '无进展' : `进行中 ${Math.round((c.progress || 0) * 100)}%`;
  if (c.kind === 'plan') return c.parked ? '已搁置' : '待开始'; if (c.kind === 'question') return c.need ? '待提供' : '待决策';
  if (c.kind === 'decision') return c.status === 'superseded' ? '已作废' : '已决定'; if (c.kind === 'assumption') return c.status === 'open' ? '暂按假设执行' : c.status === 'rejected' ? '已否决' : '已确认'; if (c.kind === 'result') return c.stale ? '待重做' : c.review === 'ok' ? '已认可' : '新结果'; return '';
}
/* agent 替你记的“你说过”：你没点头之前，标出来问一声 */
const heard = c => ['decision', 'constraint'].includes(c.kind) && c.owner === 'user' && AGENT_IDS.includes(c.by) && !c.ask && c.answer === undefined && !c.okd && c.status !== 'superseded';   // 你在页面上亲自选的不算，那是你点的
const byAgent = c => AGENT_IDS.includes(c.owner || c.by), ownCall = c => c.kind === 'decision' && c.status !== 'superseded' && byAgent(c);   // 它自己定的，没经过你
function diffSince(k) {
  const was = project(k), rows = [], by = {}, told = Object.values(S.tells).filter(n => n.at > (LOG[k] ? LOG[k].t : 0) && n.st !== 'mute');
  for (const id in S.cards) {
    const c = S.cards[id], o = was.cards[id]; if (!c.hist.some(i => i > k && LOG[i] && LOG[i].by !== 'user')) continue;
    const a = o ? looked(o) : '', z = looked(c), t = c.kind === 'activity' && c.status === 'done' ? c.finished || c.upd : o ? c.upd : c.at; let w = 0, bad = 0;
    if (ownCall(c) && !(o && ownCall(o))) { w = 95; bad = 1; } else if (o && c.kind === 'decision' && c.status === 'superseded' && o.status !== 'superseded') w = 92;
    else if (c.status === 'failed' && !(o && o.status === 'failed')) { w = 90; bad = 1; } else if (isAsk(c) && !o) { w = 86; bad = 1; } else if (c.quietAt && !(o && o.quietAt)) { w = 80; bad = 1; }
    else if (c.kind === 'result' && c.stale && !(o && o.stale)) w = 74; else if (c.kind === 'assumption' && !o) w = 72; else if (c.kind === 'result' && (!o || (c.rev || 1) > (o.rev || 1))) w = 70;
    else if (c.kind === 'activity' && c.status === 'done' && !(o && o.status === 'done')) w = 55; else if (o && o.kind !== c.kind) w = 34; else if (o && o.status !== c.status) w = 30; else if (!o) w = 24; else if (o.kind === 'activity' && a !== z) w = 12;
    const n = told.filter(x => x.card === id).sort((x, y) => y.at - x.at)[0], loud = n && ['cost', 'late', 'odd', 'gone', 'clash'].includes(n.k); if (n) { w = Math.max(w, loud ? 88 : 66); bad = bad || (loud && w === 88 ? 1 : 0); } if (w < 12) continue;
    rows.push({ id, a, z: ownCall(c) && !o ? '代为决策' : isAsk(c) && !o ? '新问题，' + z : n && (w === 88 || w === 66) ? `${TELL[n.k][0]}：${oneLine(firstSay(mdPlain(n.text))[0].replace(/。$/, ''), 22)}` : z || (o ? '已修改' : c.kind === 'note' ? '新增便签' : '新增'), w, t, bad, fresh: !o }); if (w >= 20) by[id] = { a, z, fresh: !o };
  }
  rows.sort((x, y) => y.w - x.w || y.t - x.t); return { was, rows, by, n: rows.filter(r => r.w >= 20).length };
}

/* ---------- 离开时自动留的书签 ---------- */
/* 停在哪张：选中的、正在处理的、刚动过的；都没有就是画面正中那张 */
function markCard(from) {
  if (SEL && S.cards[SEL]) return SEL; if (LENS && LENS.k === 'todo' && LENS.cur && LENS.cur.startsWith(B.id + '/') && S.cards[LENS.cur.split('/')[1]]) return LENS.cur.split('/')[1];
  const m = myLast(1, from).find(x => x.id && S.cards[x.id]); if (m) return m.id; if (CAM.z < 0.45) return null;
  const r = vpRect(), x = (r.width / 2 - CAM.x) / CAM.z, y = (r.height / 2 - CAM.y) / CAM.z; let best = null, d = 1e9; for (const id in S.cards) { const p = POS[id]; if (!p || p.in) continue; const e = Math.hypot(p.x + p.w / 2 - x, p.y + nh(id) / 2 - y); if (e < d) { d = e; best = id; } } return d < 420 ? best : null;
}
function markHere() {
  if (!STARTED || BG || !B || MODE !== 'board' || !live() || !Object.keys(S.cards).length) return null;
  const t = Date.now(), from = B.came || t, stay = t - from, did = myLast(3, from).length, q = CH.q.trim(); B.hq = CH.q;
  if (B.mark && !did && !q && (stay < 8000 || (BACK && BACK.b === B.id && BACK.open && stay < 20000))) return null;   // 只是路过，或者还没补上课：原来的书签不动
  const id = markCard(from), dr = Object.values(DRAFTS).map(v => String(v || '').trim()).find(Boolean), c = S.cards[id], half = q || dr || '';
  B.mark = { t, k: LOG.length - 1, id, half, note: '' }; B.seen = t; saveSoon();
  return { b: B, m: B.mark, open: !!half || did > 0 || (!!c && !!SEL && (isAsk(c) || c.status === 'failed')), stay };
}
/* 你和这块看板现在是什么关系：多久没看、变了几处、该不该看了 */
function relOf(b) {
  const key = b.LOG && b !== B ? b.LOG.length : LOG.length, min = Math.floor(Date.now() / 30000), c = b.rl; if (c && c.key === key && c.min === min && c.m === b.mark) return c;
  return b.rl = inBoard(b, () => { const m = b.mark, t = m ? m.t : b.seen || 0, gone = t ? Date.now() - t : 0, dn = downOf(S), k = m ? Math.min(m.k, LOG.length - 1) : t ? LOG.reduce((a, e, i) => e.t <= t ? i : a, 0) : -1, here = b === B && !BG && MODE === 'board'; return { key, min, m, t, gone: here ? 0 : gone, n: t && !here && gone > 5 * MIN ? diffSince(k).n : 0, k, st: stanceOf(S), down: dn || null, late: !here && !!t && !dn && gone > LOOK[stanceOf(S)] }; });
}
/* 有什么更新、上次什么时候看的：只陈述，不评价。人很忙，隔多久看都正常 */
const updZh = (r, sep = ' · ') => [r.n ? `${r.n} 处更新` : '', `上次查看 ${fmtSpan(r.gone)}前`].filter(Boolean).join(sep), remindZh = w => w + (/\d$/.test(w) ? ' ' : '') + '提醒', zhPad = s => (/^[\dA-Za-z]/.test(s) ? ' ' : '') + s + (/[\dA-Za-z]$/.test(s) ? ' ' : '');   // 夹在汉字里的数字和字母，两边空一格
/* 墙上看板名字下面那一行 */
function relLine1(b) {
  const r = relOf(b), nm = r.m && r.m.id && inBoard(b, () => S.cards[r.m.id] ? what(S.cards[r.m.id]) : '');
  if (r.down) return ['dn', 'park', `已搁置，${remindZh(fmtThen(r.down.at, true))}`]; if ((r.late || r.gone > HOUR) && r.n) return [r.late ? 'late' : '', 'history', updZh(r)];
  if (nm) return ['', 'here', `上次位置：「${nm}」`]; return r.late ? ['', 'history', updZh(r)] : null;
}

/* 你还没去看过的看板，写一句它现在怎么样 */
const nowLine = b => inBoard(b, () => { const T = Object.values(S.cards).filter(isTask), run = T.filter(c => c.kind === 'activity' && c.status === 'running' && !c.quietAt && !agentOff(c)), open = T.filter(openTask); return run.length ? ['', 'activity', `进行中：「${what(run[0])}」${run.length > 1 ? `等 ${run.length} 项` : ''}`, 1] : !T.length ? null : open.length ? ['', 'plan', `${open.length} 项未完成`, 1] : ['', 'done', `${T.length} 项已全部完成`, 1]; });

/* ---------- 盘一盘：你可能忘了的，和没经过你的 ---------- */
const SPAN = { old: 14 * DAY, park: 7 * DAY };
function checkItems(all) {
  const C = Object.values(S.cards), now = Date.now(), out = [], g = graphOf(S), add = (k, id, w, at, t) => out.push({ k, id, w, at, t, ic: { ruled: 'auto', gap: 'aim', old: 'history', parked: 'park', spot: 'spot', gone: 'seen', fin: 'done' }[k], label: CK_ZH[k], pr: w, who: id && S.cards[id] ? [agentOf(S.cards[id]) || S.cards[id].by] : [] });
  if (all && B !== ALLB) { const r = relOf(B); if (r.late && r.n) add('gone', null, 0.5, r.t, B.name); }
  for (const c of C) if (ownCall(c) && !c.okd) add('ruled', c.id, 1, c.decidedAt || c.at, c.title);
  const goal = C.find(c => c.kind === 'goal'); if (goal) critsOf(goal).forEach((t, i) => { const x = critState(S, t); if (x && x.k === 'gap') out.push({ k: 'gap', id: goal.id, tid: 'c' + i, crit: t, w: 2, pr: 2, at: goal.at, t, ic: 'aim', label: CK_ZH.gap, who: [] }); });
  const age = c => Math.max(c.okd || 0, c.decidedAt || c.at, c.edited ? c.edited.at : 0); C.filter(c => ['constraint', 'decision'].includes(c.kind) && c.status !== 'superseded' && !byAgent(c) && now - age(c) > SPAN.old && daysTo(c) === null).sort((a, b) => age(a) - age(b)).slice(0, ckLeft('old', 2)).forEach(c => add('old', c.id, 3, age(c), c.title));
  for (const c of C) if (c.parked && now - Math.max(c.upd, c.okd || 0) > SPAN.park) add('parked', c.id, 4, c.upd, c.title);
  const s = C.filter(c => c.kind === 'activity' && c.status === 'done' && !c.okd && now - (c.finished || c.upd) < 14 * DAY && !c.hist.some(i => LOG[i] && LOG[i].by === 'user') && !(g.down[c.id] || []).some(x => S.cards[x.id].kind === 'result' && S.cards[x.id].review === 'ok')).sort((a, b) => (g.down[b.id] || []).length - (g.down[a.id] || []).length || (b.finished || 0) - (a.finished || 0))[0]; if (s && ckLeft('spot', 1) && Object.values(S.cards).filter(isTask).length > 5) add('spot', s.id, 5, s.finished || s.upd, s.title);
  { const T = C.filter(isTask), t = Math.max(0, ...T.map(c => c.finished || c.upd)); if (goal && T.length > 2 && !T.some(openTask) && !C.some(isAsk) && now - t > 2 * DAY && now - (goal.okd || 0) > 7 * DAY) add('fin', goal.id, 0.8, t, B.name); }
  return out.sort((a, b) => a.w - b.w || a.at - b.at);
}
/* 旧的一天最多问两件，抽查一天一件：盘一次两分钟，不能越盘越多 */
const ckDay = () => mmdd(Date.now()), ckLeft = (k, max) => Math.max(0, max - (B.ckq && B.ckq.d === ckDay() ? B.ckq[k] || 0 : 0)), ckUse = (k, n) => { if (!B.ckq || B.ckq.d !== ckDay()) B.ckq = { d: ckDay() }; B.ckq[k] = Math.max(0, (B.ckq[k] || 0) + n); saveSoon(); };
const CK_ZH = { ruled: '代为决策', gap: '未安排', old: '历史决策', parked: '搁置事项', spot: '过程抽查', gone: '看板更新', fin: '全部完成' };
let ALLB = null;   // 看全部看板时，当前这块不用提醒你去看
