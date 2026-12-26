/* --- 04c-md.js --- */
/* =========================================================
   Markdown：摘要、便签、评论、说明、结果文件都用它排版。
   只认常用写法，先转义再排版，内容里的 HTML 一律当普通文字。
   [文字](#卡片编号) 会变成能点过去的卡片链接，agent 和人读的是同一份
   ========================================================= */
const MDC = s => /[`*_~=[\]#>|\\]|https?:|^\s*(?:[-+]|\d+[.)])\s/m.test(s);   // 有没有可能是 Markdown；纯文字就不折腾
/* 一行之内：代码、粗体、斜体、删除线、标记、链接 */
function mdi(src) {
  let s = String(src ?? '').replace(/\u0000/g, ''); if (!MDC(s)) return esc(s);
  const keep = [], hold = h => `\u0000${keep.push(h) - 1}\u0000`;
  s = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, q, c) => hold(`<code>${esc(c.replace(/^ (.+) $/, '$1'))}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~=<>])/g, (_, c) => hold(esc(c)));
  s = esc(s)
    .replace(/!?\[([^[\]\n]*)\]\(([^()\s]+)(?:\s+&quot;.*?&quot;)?\)/g, (m, t, u) => {
      if (u[0] === '#' && u.includes('/')) { const [b, i] = u.slice(1).split('/'), c = BOARDS[b] && (BOARDS[b] === B ? V : BOARDS[b].V).cards[i]; return c ? hold(`<a class="mref" role="button" tabindex="0" data-chb="${b}/${i}" title="${esc(BOARDS[b].name)}">`) + (t || esc(c.title || '')) + hold('</a>') : t; }   // 别的看板上的卡
      if (u[0] === '#') { const id = u.slice(1), c = (V || S).cards[id]; return c ? hold(`<a class="mref" role="button" tabindex="0" data-focus="${id}" title="查看此卡片">`) + (t || esc(c.title || c.text || '')) + hold('</a>') : t; }
      return /^(https?:\/\/|mailto:)/i.test(u) ? hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">`) + (t || u) + hold('</a>') : t;
    })
    .replace(/(^|[\s（(：，。])(https?:\/\/[^\s<>（）()，。；]+)/g, (m, a, u) => a + hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</a>`))
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>').replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>');
  for (let n = 0; n < 3 && s.includes('\u0000'); n++) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  return s;
}
const MD_LI = /^( *)([-*+]|\d{1,9}[.)])( +)(.*)$/, MD_FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/, MD_HR = /^ {0,3}([-*_])( *\1){2,} *$/;
const mdCells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '\u0001').split('|').map(x => x.trim().replace(/\u0001/g, '|'));
const mdRule = l => /^ {0,3}\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/.test(l || '') && /\|/.test(l);
/* 一段一段：标题、列表（能嵌套、能打勾）、表格、引用、代码块、分隔线 */
function mdBlocks(L) {
  const out = []; let i = 0, m;
  const starts = k => MD_LI.test(L[k]) || MD_FENCE.test(L[k]) || /^ {0,3}(#{1,6} |>)/.test(L[k]) || MD_HR.test(L[k]) || (L[k].includes('|') && mdRule(L[k + 1]));
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(MD_FENCE))) {
      const end = m[1], a = []; i++;
      while (i < L.length && !(L[i].trim().startsWith(end) && !L[i].trim().slice(end.length).replace(/[`~]/g, '').trim())) a.push(L[i++]);
      i++; out.push(`<pre class="mc"${m[2] ? ` data-lang="${esc(m[2])}"` : ''}><code>${esc(a.join('\n'))}</code></pre>`); continue;
    }
    if ((m = l.match(/^ {0,3}(#{1,6}) +(.*?)(?: +#+)? *$/))) { const n = Math.min(m[1].length, 4); out.push(`<h${n}>${mdi(m[2])}</h${n}>`); i++; continue; }
    if (MD_HR.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^ {0,3}>/.test(l)) { const a = []; while (i < L.length && /^ {0,3}>/.test(L[i])) a.push(L[i++].replace(/^ {0,3}> ?/, '')); out.push(`<blockquote>${mdBlocks(a)}</blockquote>`); continue; }
    if (l.includes('|') && mdRule(L[i + 1])) {
      const hd = mdCells(l), al = mdCells(L[i + 1]).map(x => (/^:.*:$/.test(x) ? 'center' : /:$/.test(x) ? 'right' : '')), row = (r, t) => `<tr>${hd.map((_, k) => `<${t}${al[k] ? ` style="text-align:${al[k]}"` : ''}>${mdi(r[k] || '')}</${t}>`).join('')}</tr>`, b = []; i += 2;
      while (i < L.length && L[i].trim() && L[i].includes('|')) b.push(row(mdCells(L[i++]), 'td'));
      out.push(`<div class="mt-w"><table><thead>${row(hd, 'th')}</thead><tbody>${b.join('')}</tbody></table></div>`); continue;
    }
    if ((m = l.match(MD_LI))) {
      const base = m[1].length, num = /\d/.test(m[2]), first = parseInt(m[2], 10), items = [];
      while (i < L.length && (m = L[i].match(MD_LI)) && m[1].length >= base && m[1].length < base + 2 && /\d/.test(m[2]) === num) {
        const pad = m[1].length + m[2].length + Math.min(m[3].length, 4), a = [m[4]]; i++;
        while (i < L.length) {
          if (!L[i].trim()) { if (i + 1 < L.length && /^ +/.test(L[i + 1]) && L[i + 1].search(/\S/) >= base + 2) { a.push(''); i++; continue; } break; }
          const ind = L[i].search(/\S/); if (ind >= Math.min(pad, base + 2)) a.push(L[i++].slice(Math.min(ind, pad))); else if (!starts(i)) a.push(L[i++].trim()); else break;
        }
        const k = a[0].match(/^\[([ xX])\] +(.*)$/); if (k) a[0] = k[2];
        const p = a.findIndex((x, n) => n && (!x.trim() || MD_LI.test(x) || MD_FENCE.test(x) || /^ {0,3}(#{1,6} |>)/.test(x))), h = (p < 0 ? a : a.slice(0, p)).map(mdi).join('<br>'), r = p < 0 ? '' : mdBlocks(a.slice(p));
        items.push(k ? `<li class="ck${k[1] === ' ' ? '' : ' on'}">${icon(k[1] === ' ' ? 'plan' : 'done')}<div>${h}${r}</div></li>` : `<li>${h}${r}</li>`);
        while (i < L.length && !L[i].trim() && i + 1 < L.length && (m = L[i + 1].match(MD_LI)) && m[1].length >= base && m[1].length < base + 2 && /\d/.test(m[2]) === num) i++;
      }
      out.push(num ? `<ol${first > 1 ? ` start="${first}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
    }
    const a = [l]; i++; while (i < L.length && L[i].trim() && !starts(i)) a.push(L[i++]);
    out.push(`<p>${a.map(x => mdi(x.trim())).join('<br>')}</p>`);
  }
  return out.join('');
}
const md = src => mdBlocks(String(src ?? '').replace(/[\u0000\u0001]/g, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'));
/* 去掉记号，只留文字：卡片上放不下整篇时用 */
const mdPlain = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^ {0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/gm, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|==|`)/g, '').replace(/^\|?[\s:|-]+\|?$/gm, '').replace(/\|/g, ' ').replace(/\s*\n\s*/g, ' ').trim();

/* --- 04d-notes.js --- */
/* =========================================================
   注释：图标负责好找，文字负责讲明白。
   名字写在图标旁边，一句话的解释放在悬停提示里；需要你动手的地方，解释直接写出来。
   熟了可以一键关掉（快捷键 T），只剩图标
   ========================================================= */
let NOTES = true;
const note = (t, cls = '') => `<p class="nt${cls && ' ' + cls}">${esc(t)}</p>`;
const word = t => `<b class="kl">${esc(t)}</b>`;   // 图标旁边的名字
/* 悬停时名字下面的那一句 */
const WHY = {
  目标: '项目需要达成的结果', 约束: '执行过程中须遵守的限制', 决策: '已确定的事项，agent 据此执行', 待决策: '需要从若干选项中作出选择', 待提供: '需要由你提供材料或信息', 等待外部: '等待审核、供货等外部环节的结果', 已搁置: '暂不执行，可随时恢复', 循环依赖: '任务相互等待，均无法开始', 注意: '附加在卡片上的提醒，执行时将读取', 假设: 'agent 暂按此执行，尚未确认；如不成立，可否决',
  进行中: 'agent 正在执行的任务', 结果: '任务提交的产出，待查看', 待重做: '前提已发生变化，此结果暂不适用', 已完成: '任务已完成，可在详情中查看过程', 待开始: '已排队，前置任务完成后开始', 等待中: '需等待其他任务完成', 等待决策: '任务已暂停，决策后继续',
  已暂停: '任务已手动暂停，可随时继续', 空闲: '当前没有任务，可分配新任务', 便签: '可写文字、放图片与文件，位置不限；相关 agent 均会读取', 已否决: '该假设不成立，需说明调整方式', 已取代: '已由后续决策取代', 出错: '多次尝试后仍未成功，需要处理', 无进展: '任务处于进行状态，但较长时间没有更新',
  理由: '作出这一决定的原因', 标准: '判断目标是否达成的依据', 未选: '考虑过但未采用的方案', 背景: '作出选择前需要了解的信息', 备注: '补充说明', 重点: '最值得关注的结论', 推荐: 'agent 建议采用的选项', 核对: 'agent 核对结果的方式', 存疑: 'agent 认为最可能出错的部分', 原文: '可直接使用的成品内容',
  依赖: '前者完成后，后者才能开始', 影响: '后者遵循前者；前者修改后，后者需相应调整', 依据: '后者参考前者', 产出: '由任务产生的结果', 补充: '附加的说明', 取代: '替换先前的决策', 阻塞: '受阻的任务，以及造成阻塞的源头',
  知会: '无需处理，供了解', 上下游: '以此卡片为中心，查看来源与影响范围', 关联: '与其他卡片的关系，可添加或解除', 通知规则: '按类别设定：事先确认、事后告知、仅作记录', 源头: '造成阻塞的根本原因',
  今日结果: '今日提交的结果、完成的任务与作出的决策', 待处理: '需要决策或确认的事项，可逐项处理', 全部看板: '查看所有项目与看板', 摘要: 'agent 开始工作前读取的内容', 评论: '针对卡片的意见或要求，agent 将回复并据此执行', 记录: 'agent 与你的每一步操作',
  回放: '拖动可查看白板的历史状态', 注释: '显示或隐藏文字说明', 帮助: '卡片类型、状态说明与快捷键', 切换主题: '深色或浅色', 重新演示: '清除所有改动并重新开始', 停止演示: '暂停模拟，便于查看',
  更新概览: '上次查看后的更新、当前状态与建议优先处理的事项', 最近查看: '最近查看的位置，点击可返回', 提醒事项: '输入内容与时间，到期时提醒', 复核: '尚未确认的决策，以及需要再次确认的事项', 关注级别: '设定查看频率，以及 agent 何时需要确认', 快速回放: '按时间顺序播放上次查看后的更新', 归档: '不再显示，仍可搜索和恢复', 搁置: '在设定的时间提醒，期间不发送通知',
  代为决策: '由 agent 决定，尚未确认', 未安排: '目标包含此标准，但没有对应的任务', 历史决策: '较早作出的决策，请确认是否仍然有效', 搁置事项: '已搁置一段时间的任务', 过程抽查: '抽取一项已完成的任务，查看执行过程', 看板更新: '自上次查看以来有新的内容', 全部完成: '所有任务均已完成，可归档',
  认可: '确认结果无误', 追问: '就此结果提问', 确认: '按当前假设执行', 否决: '说明应如何调整', 采纳: '按建议内容修改', 忽略: '暂不处理', 重做: '按新的前提重新执行', 优先: '排到该 agent 的下一项', 采用推荐: '按 agent 推荐的方案决定',
};
/* 工作线标题旁边的那一句 */
const LANE_WHY = { anchor: '项目目标与须遵守的约束', decision: '已确定的事项，agent 据此执行' };
const whyOf = t => WHY[t] || WHY[String(t || '').split(' · ')[0]] || '';
function setNotes(on, quiet) {
  NOTES = on; $('#app').classList.toggle('notes', on); $('#btn-notes').classList.toggle('on', on);
  put('agent-board/notes', on);
  for (const id in BOARDS) { const b = BOARDS[id], E = b === B ? EL : b.EL; for (const k in E) E[k]._v = -1; b.needSync = true; }   // 高度会变，重新量
  for (const el of $$('#inbox [id], #pane-agent, #pane-detail')) el._h = null;
  needSync = true; WDIRTY = true; WAT = 0; if (LENS) renderLens();
  if (!quiet) say(on ? '已显示注释' : '已隐藏注释');
}

/* ---------- 说明：每种卡、每种线是什么，和快捷键 ---------- */
const KEYS = [
  ['查看', [['双击', '以指针为中心放大，最大时返回全貌'], ['⌥ 双击', '缩小'], ['/', '打开对话，就选中的卡片提问'], ['F', '逐级缩小：局部、全貌、全部看板'], ['⌘ + / −', '放大、缩小'], ['⌘0', '恢复至 100%'], ['1 2 3 4', '进行中、阻塞、待处理、今日结果'], ['R', '上下游：以选中的卡片为中心'], ['G', '始终显示全部关联'], ['⌘K', '搜索看板与卡片'], ['← →', '引导浏览时切换上一张、下一张'], ['T', '显示或隐藏注释'], ['Esc', '退出、取消']]],
  ['编辑', [['右键', '新建便签、粘贴、添加图片等'], ['双击卡片', '放大到该卡片；已看清时进入编辑'], ['E', '编辑选中的卡片'], ['C', '评论'], ['L', '查看、添加、解除关联'], ['[  ]', '前移、后移一位'], ['P', '暂停、继续'], ['⌫', '删除'], ['⌘Z', '撤销']]],
  ['便签', [['N', '在指针处新建'], ['⌘V', '粘贴图片、文字或文件'], ['⌘C', '复制选中的便签'], ['拖动', '放到任意位置'], ['⌥ 拖动', '复制一张'], ['↑ ↓ ← →', '微调位置，按住 ⇧ 幅度更大'], ['右下角', '拖动调整宽度，双击恢复自动'], ['⌘B ⌘I', '书写时加粗、斜体']]],
  ['切换看板', [['B', '返回上一个看板；依次查看时进入下一个'], ['⌥ ← →', '切换相邻看板'], ['⌥ ↑ ↓', '切换项目'], ['⌥ 1–9', '打开第 1 至 9 个看板']]],
];
function openHelp() {
  if (HELP) { closeHelp(); return; }
  if (EDIT) commitEdit(); closePop(); closeSwitch(); HELP = true;
  const row = (i, t, d, c) => `<div class="hp-r"><span style="color:${c}">${icon(i)}</span><b>${t}</b><span>${d}</span></div>`;
  $('#help').innerHTML = `<div class="hp"><header><h2>帮助</h2><button class="sw-t${NOTES ? ' on' : ''}" data-notes="1" role="switch" aria-checked="${NOTES}">显示注释<i></i></button><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><div class="hp-b">`
    + `<section><h3>卡片</h3>${LEGEND.map(([k, t, c]) => row(k, t, WHY[t], `var(${c})`)).join('')}${row('failed', '出错', WHY.出错, 'var(--warn)')}<h3>拖动操作</h3>${[['flip', '左右拖动', '调整执行顺序'], ['send', '拖到其他工作线', '转交任务，保留已完成的步骤'], ['rel', '停留在卡片上', '设为前置任务或参考'], ['note', '便签', '可放在任意位置，松开即停留']].map(([i, t, d]) => row(i, t, d, 'var(--ink3)')).join('')}</section>`
    + `<section><h3>跟进与提醒</h3>${[['history', '更新概览', '上次位置、期间更新、建议优先处理的事项'], ['tour', '优先事项', '多个看板的建议查看顺序及原因'], ['check2', '复核', '尚未确认的决策与需再次确认的事项'], ['today', '关注级别', '查看频率，以及何时需要确认'], ['later', '设置提醒', '指定时间、任务完成或内容更新时提醒'], ['park', '搁置、归档', '期间不发送通知，可随时恢复']].map(([i, t, d]) => row(i, t, d, 'var(--ink3)')).join('')}<h3>关联</h3>${RELS.map(([r, t]) => row(r, t, WHY[r], 'var(--ink3)')).join('')}<h3>受阻原因</h3>${['ask', 'need', 'fail', 'quiet', 'loop', 'ext', 'paused'].map(k => row(SRC[k][0], SRC[k][1], { ask: '存在疑问，需要作出选择', need: '缺少需由你提供的材料', fail: '多次尝试后仍未成功', quiet: '较长时间没有更新', loop: '任务相互等待，解除任意一处即可', ext: '等待审核、供货等外部环节', paused: '任务已手动暂停' }[k], SRC_RANK[k] > 1 ? 'var(--ink3)' : 'var(--q)')).join('')}<h3>Agent 形象</h3>${[['activity', '跳动', '进行中'], ['question', '带问号', '等待决策'], ['wait', '半闭眼', '等待其他任务'], ['idle', '手持咖啡', '空闲'], ['paused', '闭眼', '已暂停']].map(([i, t, d]) => row(i, t, d, 'var(--ink3)')).join('')}</section>`
    + `<section>${KEYS.map(([h, a]) => `<h3>${h}</h3>${a.map(([k, d]) => `<div class="hp-k"><kbd>${k}</kbd><span>${d}</span></div>`).join('')}`).join('')}</section></div></div>`;
  $('#help').hidden = false;
}
let HELP = false;
function closeHelp() { HELP = false; $('#help').hidden = true; $('#help').innerHTML = ''; }

/* --- 04h-patch.js --- */
/* =========================================================
   原地更新：照着新的 HTML 和上一次写的比，只把不一样的地方改到页面上。
   整块重建会让转圈、跳动、图片、视频、悬停、光标全部从头来，agent 一直在动，看着就是在闪。
   比的是“上次写的”和“这次写的”，不看页面上现在的样子，所以运行中加的类名、换过的提示文字不会被抹掉
   ========================================================= */
const ptSig = n => n.nodeType !== 1 ? '#' : n.dataset && n.dataset.ref ? n.nodeName + ' @' + n.dataset.ref : n.nodeName + ' ' + (n.getAttribute('data-k') || n.id || n.getAttribute('data-key') || n.getAttribute('data-id') || '') + ' ' + (n.getAttribute('class') || '').split(' ', 1)[0];   // 图片按自己的编号认：加载完会少一个类名，不能因此当成另一张换掉
/* 把一段 HTML 变成一棵不上屏的树。放在惰性文档里，图片不会因此多加载一次；SVG 里的要在 SVG 里解析 */
function ptTree(el, html) {
  if (el.namespaceURI && el.namespaceURI !== 'http://www.w3.org/1999/xhtml') { const s = el.cloneNode(false); s.innerHTML = html; return s; }
  const t = document.createElement('template'); t.innerHTML = html; return t.content;
}
const ptTie = (t, n) => { t._n = n; for (let a = t.firstChild, b = n.firstChild; a && b; a = a.nextSibling, b = b.nextSibling) ptTie(a, b); };   // 树上每个节点记着自己对应页面上的哪个
const ptMake = t => { const n = document.importNode(t, true); ptTie(t, n); return n; };
const ptFill = (el, tree) => { const L = [...tree.childNodes].map(ptMake); el.replaceChildren(...L); };
/* 属性：只动变了的。类名按一个个词比，样式按一条条比，别的代码加上去的不碰 */
function ptAttr(o, n, el) {
  for (const { name, value } of n.attributes) {
    const was = o.getAttribute(name); if (was === value) continue;
    if (name === 'class') { const A = new Set((was || '').split(/\s+/)), Z = new Set(value.split(/\s+/)); for (const k of A) if (k && !Z.has(k)) el.classList.remove(k); for (const k of Z) if (k && !A.has(k)) el.classList.add(k); }
    else if (name === 'style') { if ((el.getAttribute('style') || '') === (was || '')) el.setAttribute('style', value); else { for (const k of [...o.style]) if (!n.style.getPropertyValue(k)) el.style.removeProperty(k); for (const k of [...n.style]) el.style.setProperty(k, n.style.getPropertyValue(k), n.style.getPropertyPriority(k)); } }
    else if (name === 'title' && el.dataset && el.dataset.tip !== undefined && !el.hasAttribute('title')) { el.dataset.tip = value; el.setAttribute('aria-label', value); }   // 提示已经换成自己的那种，跟着改
    else if (name === 'value' && 'value' in el) { if (document.activeElement !== el) el.value = value; el.setAttribute(name, value); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);   // 图片的地址是取到以后才填上的，已经一样就别再写一遍
  }
  for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) { if (name === 'class') for (const k of o.classList) el.classList.remove(k); else if (name === 'title') { el.removeAttribute('title'); delete el.dataset.tip; } else el.removeAttribute(name); }
}
/* 一对节点：字变了改字，元素先对属性再对里面 */
function ptPair(o, n) {
  const el = n._n = o._n; if (n.nodeType !== 1) { if (o.data !== n.data) el.data = n.data; return; }
  ptAttr(o, n, el); ptKids(o, n, el);
}
/* 一串子节点：两头一样的跳过，中间按 O(M+Q) 键/签名桶对齐，不丢任意长度列表的状态 */
function ptKey(n) {
  if (n.nodeType !== 1) return '';
  return (n.dataset && n.dataset.ref) || n.getAttribute('data-k') || n.getAttribute('data-id') || n.getAttribute('data-key') || n.getAttribute('data-edge') || n.id || '';
}
function ptKids(o, n, el) {
  const A = [...o.childNodes], Z = [...n.childNodes];
  if (A.some(x => !x._n || x._n.parentNode !== el)) { ptFill(el, n); return; }
  const keep = (x, z) => { z.replaceWith(x); };
  let i = 0, a = A.length, z = Z.length;
  while (i < a && i < z && A[i].isEqualNode(Z[i])) { keep(A[i], Z[i]); i++; }
  while (a > i && z > i && A[a - 1].isEqualNode(Z[z - 1])) { a--; z--; keep(A[a], Z[z]); }
  if (i === a && i === z) return;
  const M = A.slice(i, a), Q = Z.slice(i, z), to = new Array(Q.length).fill(-1), taken = new Uint8Array(M.length);
  const kMap = new Map(), sMap = new Map();
  for (let p = 0; p < M.length; p++) {
    const k = ptKey(M[p]);
    if (k) { const tag = M[p].nodeName + '#' + k; if (!kMap.has(tag)) kMap.set(tag, p); }
    const s = ptSig(M[p]); let b = sMap.get(s); if (!b) sMap.set(s, b = []); b.push(p);
  }
  const sCur = new Map();
  for (let q = 0; q < Q.length; q++) {
    const k = ptKey(Q[q]);
    if (k) { const p = kMap.get(Q[q].nodeName + '#' + k); if (p !== undefined && !taken[p]) { to[q] = p; taken[p] = 1; continue; } }
    const s = ptSig(Q[q]), b = sMap.get(s); if (!b) continue;
    let j = sCur.get(s) || 0;
    while (j < b.length && taken[b[j]]) j++;
    if (j < b.length) { to[q] = b[j]; taken[b[j]] = 1; j++; }
    sCur.set(s, j);
  }
  for (let p = 0; p < M.length; p++) if (!taken[p]) M[p]._n.remove();
  let next = a < A.length ? A[a]._n : null;
  for (let q = Q.length - 1; q >= 0; q--) {
    if (to[q] >= 0) { const m = M[to[q]]; if (m._n.nextSibling !== next) putBefore(el, m._n, next); ptPair(m, Q[q]); next = Q[q]._n; }
    else { const x = ptMake(Q[q]); el.insertBefore(x, next); next = x; }
  }
}
/* 全站都用这一个写内容。返回有没有真的变 */
function setHTML(el, h) {
  if (el._h === h) return false; const n = ptTree(el, h);
  if (el._tree && el._h) ptKids(el._tree, n, el); else ptFill(el, n);
  el._h = h; el._tree = n; return true;
}
/* 直接换成别的东西之前（比如进编辑），把记着的那棵树丢掉 */
const dropHTML = el => { el._h = el._tree = null; };
/* 换次序时不拆不装：新浏览器有 moveBefore，动画和播放进度都不断 */
const putBefore = (host, el, next) => { if (el.parentNode === host && host.moveBefore) host.moveBefore(el, next); else host.insertBefore(el, next); };
const setText = (el, t) => { t = String(t); if (el.textContent !== t) el.textContent = t; };
