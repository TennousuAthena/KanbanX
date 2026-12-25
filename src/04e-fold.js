/* =========================================================
   收起和展开。
   做完、看过、没有新动静的旧卡片自动归成一叠，点开散回原位；一叠太多就先按天分。
   连到旧卡片的线先并到这一叠上，展开后各归各位。
   收没收只是怎么看，不写进事件日志；每个看板记自己的（B.open、B.shut）
   ========================================================= */
const KEEP = { task: 2, decision: 5, plan: 3, constraint: 4, note: 3 }, FOLD_MIN = 3, DAY_OVER = 8;   // 各留几张在外面；凑不够 3 张不收；超过 8 张按天分
const doneAt = c => c.finished || c.decidedAt || c.at;
/* 一叠太多时按时间再分：先按天，太散就按周，再散就按月 */
const UNIT = [t => dayKey(t), t => { const d = new Date(t); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return 'w' + dayKey(d); }, t => 'm' + dayKey(t).slice(0, 7)];
function splitTime(ids, at) {
  let best = null;
  for (const u of UNIT) { const g = new Map(); ids.forEach(id => { const k = u(at(id)); g.has(k) ? g.get(k).push(id) : g.set(k, [id]); }); const big = [...g.values()].filter(a => a.length >= FOLD_MIN).reduce((n, a) => n + a.length, 0); best = g; if (big >= ids.length * 0.6 && g.size <= 9) break; }
  return best;
}
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
/* 每条线从左到右摆什么：card 一张卡，stack 收着的一叠，grip 打开后左边的把手，bar 整行收起 */
function foldsOf(s) {
  const open = B.open, by = {}, items = {}, flow = {}, bands = [];
  const hot = new Set(Object.values(s.threads).filter(t => t.card && t.status === 'open' && !t.gone && isUnread(t)).map(t => t.card));
  // 正在动的、有新消息的卡不收；但已经在打开的那一叠里的，就留在原处，免得选中一张就把一叠拆成两半
  const held = new Set((B.fl ? B.fl.bands : []).filter(b => open[b.key]).flatMap(b => b.ids));
  const busy = id => id === 'new' || SEL === id || hot.has(id) || (EDIT && EDIT.id === id) || (DRAG && DRAG.moved && DRAG.id === id) || (POP && POP.anchor && POP.anchor.card === id);
  const quiet = c => held.has(c.id) || (!c.impact && !c.suggest && !busy(c.id)), one = id => ({ id, k: 'card' });
  const settled = c => c.kind === 'decision' || (c.kind === 'activity' && c.status === 'done') || (c.kind === 'result' && c.review !== 'pending' && !c.stale) || (c.kind === 'assumption' && c.status === 'confirmed');
  const pack = (out, lane, ids, type) => {
    const put = (key, ids, day) => {
      const it = { id: (open[key] ? '¤' : '§') + key, k: open[key] ? 'grip' : 'stack', key, ids, type, lane, day }; items[it.id] = it; out.push(it);
      if (it.k === 'stack') { ids.forEach(id => { by[id] = it.id; }); return; }
      const at = out.length;
      if (!day && type === 'h' && ids.length > DAY_OVER) {
        const g = splitTime(ids, id => doneAt(s.cards[id]));
        if (g.size > 1) for (const [d, a] of g) { if (a.length >= FOLD_MIN) put(key + '/' + d, a, d); else out.push(...a.map(one)); } else out.push(...ids.map(one));
      } else out.push(...ids.map(one));
      bands.push({ key, lane, day, from: it.id, ids: out.slice(at - 1).map(x => x.id) });
    };
    put(`${lane}:${type}:${ids[0]}`, ids);
  };
  for (const k of ALL_LANES) {
    const all = (s.lanes[k] || []).filter(id => s.cards[id]), aside = all.filter(id => s.cards[id].parked), ids = aside.length ? all.filter(id => !s.cards[id].parked) : all, out = flow[k] = [], C = id => s.cards[id];
    if (B.shut[k] && all.length && !all.some(busy)) { const it = { id: '§row:' + k, k: 'bar', key: 'row:' + k, ids: all, lane: k }; items[it.id] = it; all.forEach(id => { by[id] = it.id; }); out.push(it); continue; }
    // 把该收的连成一段一段，够 3 张的收成一叠，其余照常摆着
    const lay = (list, hide, type) => { let run = []; const flush = () => { if (run.length >= FOLD_MIN) pack(out, k, run, type); else out.push(...run.map(one)); run = []; }; for (const id of list) { if (hide.has(id) && quiet(C(id))) run.push(id); else { flush(); out.push(one(id)); } } flush(); };
    if (k === 'anchor') {   // 目标列：目标都留着，约束和便签各留几条，其余放到最下面
      const cs = ids.filter(id => C(id).kind === 'constraint'), ns = ids.filter(id => C(id).kind === 'note'), rest = new Set([...cs.slice(KEEP.constraint), ...ns.slice(0, Math.max(0, ns.length - KEEP.note))].filter(id => quiet(C(id))));
      if (rest.size < FOLD_MIN) out.push(...ids.map(one)); else lay([...ids.filter(id => !rest.has(id)), ...ids.filter(id => rest.has(id))], rest, 'a');
      continue;
    }
    // 排在最后还没开始的任务：留几个，其余收成“后面排着”
    let q = ids.length; while (q > 0 && C(ids[q - 1]).kind === 'plan') q--;
    const head = ids.slice(0, q), plans = ids.slice(q), olds = head.filter(id => settled(C(id)));
    const keep = new Set(k === 'decision' ? olds.filter(id => C(id).status !== 'superseded').slice(-KEEP.decision) : olds.slice(-KEEP.task));
    for (const e of Object.values(s.edges)) if (e.rel === '产出' && keep.has(e.to) && olds.includes(e.from)) keep.add(e.from);   // 结果留在外面，做出它的任务也一起留
    lay(head, new Set(olds.filter(id => !keep.has(id))), k === 'decision' ? 'd' : 'h');
    lay(plans, new Set(plans.slice(KEEP.plan)), 'q');
    if (aside.length) pack(out, k, aside, 'z');   // 你说先放着的，哪怕一张也单独放一叠
  }
  return { by, items, flow, bands };
}
const itemW = (s, it) => it.k === 'card' ? cardW(s.cards[it.id]) : it.lane === 'anchor' && it.k !== 'bar' ? 296 : it.k === 'grip' ? 34 : it.k === 'bar' ? clamp(it.ids.length * 17 + 24, 90, 900) : it.day ? 140 : 172;
const rep = id => (POS[id] && POS[id].in) || id;                       // 这张卡现在由谁代表：没收起就是它自己
const seqOf = k => ((B.fl && B.fl.flow[k]) || []).map(x => x.id);      // 这条线上现在看得见的东西，按顺序
/* 要看的卡被收着：一层层打开，直到它露出来 */
function reveal(id) {
  if (!B.fl || !B.fl.by[id]) return false;
  const was = B.fl; let n = 0;
  while (B.fl.by[id] && n++ < 5) { const it = B.fl.items[B.fl.by[id]]; if (it.k === 'bar') delete B.shut[it.lane]; else B.open[it.key] = 1; B.fl = foldsOf(view()); }
  renderBoard(was); if (BG || MODE === 'wall') settle();
  return true;
}
function toggleFold(key) {
  const [t, id] = key.split(':');
  if (t.length === 1 && 'sto'.includes(t)) { if (B.open[key]) delete B.open[key]; else B.open[key] = 1; redraw(id); saveSoon(); return; }   // 卡片里面的：步骤、长文字、选项
  if (EDIT) commitEdit(); closePop();
  const g0 = B.fl && B.fl.bands.find(x => x.key === key); if (SEL && ((g0 && g0.ids.includes(SEL)) || (t === 'row' && S.cards[SEL] && S.cards[SEL].lane === id))) SEL = null;   // 选中的那张也一起收
  if (t === 'row') { if (B.shut[id]) delete B.shut[id]; else B.shut[id] = 1; }
  else if (B.open[key]) { for (const k in B.open) if (k === key || k.startsWith(key + '/')) delete B.open[k]; }
  else B.open[key] = 1;
  renderAll(); if (SEL && B.fl.by[SEL]) { SEL = null; renderToolbar(); }
  // 打开后右边放不下：镜头跟过去，把手不出画面
  const g = B.fl.bands.find(x => x.key === key);
  if (g && !DRAG && MODE === 'board') {
    const a = POS[g.from], z = POS[last(g.ids)], r = vpRect(), over = (z.x + z.w) * CAM.z + CAM.x - (r.width - 40), dx = Math.min(over, a.x * CAM.z + CAM.x - 110);
    if (over > 0 && dx > 4) flyTo({ z: CAM.z, x: CAM.x - dx, y: CAM.y }, 420);
  }
  saveSoon();
}
const foldAll = on => { B.open = {}; if (on) { let n = 0; for (let g = 0; g < 4; g++) { const f = foldsOf(V), s = Object.values(f.items).filter(x => x.k === 'stack'); if (!s.length) break; s.forEach(x => { B.open[x.key] = 1; n++; }); } } renderAll(); saveSoon(); };
let SAVE_T = 0; const saveSoon = () => { clearTimeout(SAVE_T); SAVE_T = setTimeout(() => { if (B) saveIndex(); }, 600); };

/* ---------- 一叠长什么样 ---------- */
const FOLD_ZH = { h: '较早', d: '较早的决策', q: '后续排队', a: '其余', z: '已搁置' };
const spanOf = C => { const t = C.map(doneAt), a = mmdd(Math.min(...t)), b = mmdd(Math.max(...t)); return a === b ? a : a + ' – ' + b; };
function itemHTML(it) {
  const C = it.ids.map(id => V.cards[id]).filter(Boolean), n = C.length;
  if (it.k === 'grip') return `<button class="gr" data-fold="${it.key}" title="收起 ${n} 张">${icon(it.lane === 'anchor' ? 'upc' : 'left')}<span>${it.day ? spanOf(C) : '收起'}</span></button>`;
  const dots = C.slice(-60).map(c => `<i style="--c:var(${kindVar(c)})"></i>`).join('');
  if (it.k === 'bar') return `<button class="br" data-fold="${it.key}" title="展开此工作线">${dots}</button>`;
  const names = C.slice(-4).reverse().map(what).join('、'), tip = `title="展开 ${n} 张" data-why="${esc(it.type === 'q' ? '后续：' + C.slice(0, 4).map(what).join('、') : '最近：' + names)}"`;
  if (it.lane === 'anchor') return `<button class="sk row" data-fold="${it.key}" ${tip}>${icon('fold')}<span class="sk-t">其余 ${n} 条</span>${icon('down')}</button>`;
  const k = x => C.filter(c => c.kind === x).length, nr = k('result');
  return `<button class="sk${it.day ? ' day' : ''}${it.type === 'z' ? ' aside' : ''}" data-fold="${it.key}" ${tip}><span class="sk-h">${it.day ? '' : icon('fold')}<b>${n}</b>${icon('right', 'go')}</span><span class="sk-t">${it.day ? spanOf(C) : FOLD_ZH[it.type]}</span>`
    + (it.day ? '' : `<span class="sk-d">${it.type === 'q' ? `下一项：${esc(what(C[0]))}` : it.type === 'z' ? esc(what(C[0])) : spanOf(C)}${it.type === 'h' && nr ? ` · ${nr} 个结果` : ''}</span>`) + `<span class="sk-m">${dots}</span></button>`;
}

/* ---------- 卡片里面：步骤、长文字 ---------- */
/* 一段话怎么放：第一句是结论，写深一点；后面是理由，浅一点。
   两百字以内整段写出来，不逼你点“展开”；再长就在句号那里收住，不从半句话中间切断 */
const TXT_MAX = 200, isLong = s => mdPlain(s || '').length > 32 || /\n/.test(String(s || '').trim());
function para(s) { const [h, r] = mdPlain(s).length > 44 ? firstSay(s) : [s, '']; return r ? `<b class="ld">${mdi(h)}</b><span class="rst">${mdi(r)}</span>` : mdi(s); }
function cutAt(p, n) { const i = Math.max(...['。', '；', '！', '？'].map(x => p.lastIndexOf(x, n))); return i > n * 0.45 ? p.slice(0, i + 1) : p.slice(0, n) + '…'; }
function txt(c, f, n = TXT_MAX) {
  const s = c[f] || '', p = mdPlain(s), key = `t:${c.id}:${f}`, rich = /\n/.test(s.trim());
  if (p.length <= n && !rich) return para(s);
  if (B.open[key]) return `<div class="md">${md(s)}</div><button class="lnk fx" data-fold="${key}">${icon('upc')}收起</button>`;
  if (rich) return p.length <= n && s.trim().split('\n').length <= 9 ? `<div class="md">${md(s)}</div>` : `<div class="md clip">${md(s)}</div><button class="lnk fx" data-fold="${key}">展开${icon('down')}</button>`;
  return `${para(cutAt(p, n))}<button class="lnk fx" data-fold="${key}">展开${icon('down')}</button>`;
}
/* 文件名太长：中间省略，留住开头和扩展名 */
const fileName = (f, n = 24) => { const w = s => [...s].reduce((m, c) => m + (c > '~' ? 1.7 : 1), 0); if (w(f) <= n) return f; const a = [...f], tail = a.slice(-9).join(''); let head = ''; for (const c of a) { if (w(head + c) > n - 10) break; head += c; } return head + '…' + tail; };
function filesHTML(c, bid, max = 4) {
  const key = 'o:' + c.id + ':f', a = c.files || [], cut = a.length > max && !B.open[key];
  return a.map((f, i) => cut && i >= max - 1 ? '' : `<span class="file"${bid ? ` data-b="${bid}"` : ''} data-file="${i}" data-id="${c.id}" ${bid ? '' : pa('file:' + i, f)} title="${esc(f)}" data-why="打开文件">${fileIcon(f)}<span>${esc(fileName(f))}</span>${bid ? '' : pin(c, 'file:' + i)}</span>`).join('') + (a.length > max && !bid ? `<button class="file more" data-fold="${key}">${cut ? `其余 ${a.length - max + 1} 个` : '收起'}</button>` : '');
}
const stepIc = s => s.s === 'done' ? icon('check') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? icon('x') : '';
const stepIn = c => c.kind === 'activity' && c.status !== 'done';   // 执行中的卡：还没轮到的步骤也留出图标的位置，换步时宽度不变、不重新折行
const stepChip = (c, s, i) => `<span class="s ${s.s}${s.u ? ' u' : ''}" ${pa('step:' + s.k, `第 ${i + 1} 步 · ${s.t}`)}>${stepIc(s) || (stepIn(c) ? icon('plan') : '')}${esc(shortT(s.t, 16))}${pin(c, 'step:' + s.k)}</span>`;
const stepRow = (c, s, i) => `<li class="${s.s}" ${pa('step:' + s.k, `第 ${i + 1} 步 · ${s.t}`)}><span class="si">${s.s === 'done' ? solid('done') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? solid('failed') : icon('plan')}</span><span>${esc(s.t)}</span>${s.d ? `<time>${fmtDur(s.d)}</time>` : ''}${pin(c, 'step:' + s.k)}</li>`;
/* 步骤多的时候：做完的合成一个数，只露出正在做的前后几步；分了阶段的，一个阶段一行 */
function stepsFlow(c) {
  const a = c.steps; if (!a || !a.length) return '';
  const key = 's:' + c.id, open = B.open[key], shown = s => partThreads(c, 'step:' + s.k).length;
  if (a.some(s => s.g)) {
    const G = []; a.forEach((s, i) => { const g = s.g || '其他'; if (!G.length || last(G).g !== g) G.push({ g, a: [] }); last(G).a.push([s, i]); });
    return `<div class="phs detail" data-f="steps">${G.map(({ g, a }, n) => {
      const d = a.filter(([s]) => s.s === 'done').length, run = a.some(([s]) => s.s === 'run' || s.s === 'fail'), gk = `s:${c.id}:${n}`, on = !!B.open[gk], st = d === a.length ? 'done' : run ? 'run' : 'todo', cur = a.find(([s]) => s.s === 'run' || s.s === 'fail');
      return `<div class="ph ${st}"><button data-fold="${gk}" title="${on ? '收起' : '展开'} ${a.length} 个步骤"><span class="si">${st === 'done' ? solid('done') : st === 'run' ? icon('load', 'spin') : icon('plan')}</span><b>${esc(g)}</b>${cur && !on ? `<span class="ph-c">${esc(shortT(cur[0].t, 12))}</span>` : ''}<em>${d}/${a.length}</em>${icon(on ? 'upc' : 'down')}</button>${on ? `<ol class="sl">${a.map(([s, i]) => stepRow(c, s, i)).join('')}</ol>` : `<i class="pb"><i style="width:${(d / a.length * 100).toFixed(0)}%"></i></i>`}</div>`;
    }).join('')}</div>`;
  }
  if (a.length <= 8) return `<div class="flow detail" data-f="steps">${a.map((s, i) => stepChip(c, s, i)).join('')}</div>`;
  if (open) return `<div class="detail" data-f="steps"><ol class="sl">${a.map((s, i) => stepRow(c, s, i)).join('')}</ol><button class="lnk fx" data-fold="${key}">${icon('upc')}收起</button></div>`;
  const k = a.findIndex(s => s.s !== 'done'), at = k < 0 ? a.length : k, lo = Math.max(0, at - 1), hi = Math.min(a.length, at + 3), out = [];
  a.forEach((s, i) => { if ((i >= lo && i < hi) || shown(s)) out.push(stepChip(c, s, i)); });
  const nd = a.slice(0, lo).filter(s => !shown(s)).length, nr = a.slice(hi).filter(s => !shown(s)).length;
  return `<div class="flow detail" data-f="steps">${nd ? `<button class="s more done" data-fold="${key}" title="展开全部 ${a.length} 个步骤">${icon('check')}已完成 ${nd} 步</button>` : ''}${out.join('')}${nr ? `<button class="s more" data-fold="${key}" title="展开全部 ${a.length} 个步骤">其余 ${nr} 步${icon('down')}</button>` : ''}</div>`;
}
