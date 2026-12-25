/* =========================================================
   右侧抽屉里“读”的部分：摘要和文件
   摘要是一页 Markdown，agent 开工先读它；人看的是同一份，只是排好了版，提到的卡片能点过去
   ========================================================= */
const mdLink = (c, t) => `[${String(t || c.title || mdPlain(c.text) || '未命名').replace(/[[\]\n]/g, ' ').trim()}](#${c.id})`;
const oneLine = (t, n = 160) => shortT(mdPlain(t), n);
function agentSummary(s) {
  const C = Object.values(s.cards), L = [], H = t => L.push('', '## ' + t, ''), tail = t => (t ? '：' + oneLine(t) : ''), nm = id => (s.cards[id] ? mdLink(s.cards[id], shortT(s.names[id], 18)) : shortT(s.names[id] || '已删除', 18));
  const goal = C.find(c => c.kind === 'goal'), upto = live() ? LOG.length - 1 : HIST, by = k => C.filter(c => c.kind === k), cell = t => String(t || '').replace(/\|/g, '/');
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
  return L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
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
