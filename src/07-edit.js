/* --- 07-edit.js --- */
/* =========================================================
   第 4 部分：你对白板做的操作（改、建、删、挪、转交、改主意），全部能撤销
   ========================================================= */
let EDIT = null;   // 正在改的卡 { id, orig }
let NEW = null;    // 正在新建的卡 { card, pos }，保存后才写进事件日志

/* ---------- 撤销与重做：不删历史，只追加一条反向的事件 ---------- */
let UNDO = [], REDO = [];
function undoUI() {
  if (BG) return;
  if (MODE === 'wall') { $('#z-undo').disabled = !WUNDO.length && !allBoards().some(b => { const u = last(b === B ? UNDO : b.UNDO); return u && u.wall; }); $('#z-redo').disabled = !WREDO.length; return; }
  $('#z-undo').disabled = !UNDO.length; $('#z-undo').title = (UNDO.length ? '撤销 ' + last(UNDO).label : '撤销') + ' ⌘Z';
  $('#z-redo').disabled = !REDO.length; $('#z-redo').title = (REDO.length ? '重做 ' + last(REDO).label : '重做') + ' ⇧⌘Z';
}
function did(label, back, again) { sayStale(); UNDO.push({ label, back, again, t: performance.now(), wall: MODE === 'wall' }); if (UNDO.length > 80) UNDO.shift(); REDO.length = 0; undoUI(); }
function undoBoard() {
  if (!live()) return;
  if (EDIT) commitEdit();
  const u = UNDO.pop(); if (!u) { say('无可撤销'); return; }
  u.back(); REDO.push(u); undoUI(); say('已撤销：' + u.label);
}
function redoBoard() {
  if (!live()) return;
  const u = REDO.pop(); if (!u) return;
  u.again(); UNDO.push(u); undoUI(); say('已重做：' + u.label);
}
/* 看全部时，撤销的是你最近在墙上做的那件事，不管它属于墙还是某个看板 */
function undoLast() {
  if (MODE !== 'wall') { undoBoard(); return; }
  const w = last(WUNDO), b = allBoards().map(b => ({ b, u: last(b === B ? UNDO : b.UNDO) })).filter(x => x.u && x.u.wall).sort((x, y) => y.u.t - x.u.t)[0];
  if (b && (!w || b.u.t > w.t)) undoOn(b.b); else wUndo();
}
function redoLast() { if (MODE === 'wall') wRedo(); else redoBoard(); }
function undoOn(b) { const u = last(b === B ? UNDO : b.UNDO); inBoard(b, undoBoard); if (u) say('已撤销：' + u.label); }

/* ---------- 就地编辑：每类卡能改哪些字段 ---------- */
const FORM = {
  goal: [['title', '目标', 'line'], ['body', '说明', 'area'], ['crit', '标准', 'area']],
  constraint: [['title', '约束', 'line'], ['why', '理由', 'area']],
  decision: [['title', '决策', 'line'], ['why', '理由', 'area'], ['rejected', '未选', 'list']],
  question: [['title', '问题', 'line'], ['context', '背景', 'area'], ['options', '选项', 'opts']],
  assumption: [['title', '假设', 'line'], ['why', '理由', 'area']],
  activity: [['title', '任务', 'line'], ['steps', '步骤', 'steps']],
  plan: [['title', '任务', 'line'], ['sub', '备注', 'area'], ['steps', '步骤', 'steps']],
  result: [['title', '标题', 'line'], ['look', '重点', 'area']],   // 数字和图是 agent 量出来的，不能手改，只能评论
  note: [['text', '', 'area']],
};
const isText = t => t === 'line' || t === 'area';
function formValues(c) { const o = {}; for (const [f, , t] of FORM[c.kind]) o[f] = isText(t) ? c[f] || '' : clone(c[f] || []); return o; }
function rowHTML(type, v, i) {
  const x = `<button class="er-x" data-ed="rm" title="移除">${icon('x')}</button>`;
  if (type === 'steps') {
    const lock = v.s === 'done';
    return `<div class="er${lock ? ' locked' : ''}" data-k="${v.k}"><i class="grip"${lock ? '' : ' title="拖动排序"'}>${icon(lock ? 'check' : 'grip')}</i><textarea rows="1"${lock ? ' readonly tabindex="-1"' : ''} placeholder="步骤">${esc(v.t)}</textarea>${lock ? '' : x}</div>`;
  }
  if (type === 'opts') return `<div class="er" data-k="${i}"><div class="two"><textarea rows="1" placeholder="选项">${esc(v.label)}</textarea><textarea rows="1" placeholder="说明">${esc(v.detail || '')}</textarea></div>${x}</div>`;
  return `<div class="er"><textarea rows="1" placeholder="方案">${esc(v)}</textarea>${x}</div>`;
}
const ADD_ZH = { steps: '步骤', opts: '选项', list: '方案' };
function editHTML(c) {
  if (c.kind === 'note') return noteEditHTML(c);
  const [ik, label] = kindInfo(c), nw = c.id === 'new', v = EDIT.orig;
  const who = nw && c.kind === 'plan' ? AGENT_IDS.map(a => `<button class="to${c.lane === a ? ' on' : ''}" data-ed="who" data-v="${a}">${av(a, true)}</button>`).join('') : '';
  return `<div class="card-hd">${kd(ik, label)}${who}</div>`
    + FORM[EDIT.kind || c.kind].map(([f, lab, type]) => isText(type)
      ? `<label class="ef">${lab && type !== 'line' ? `<span class="lbl">${icon(f)}${lab}</span>` : ''}<textarea rows="1" class="${type}" data-ef="${f}" placeholder="${type === 'line' ? lab : ''}">${esc(v[f])}</textarea></label>`
      : `<div class="ef${type === 'steps' && v[f].filter(s => s.s === 'done').length > 4 ? ' hold' : ''}" data-el="${f}" data-type="${type}"><span class="lbl">${icon(f)}${lab}</span>${type === 'steps' && v[f].filter(s => s.s === 'done').length > 4 ? `<button class="er-more" data-ed="held">${icon('check')}已完成 ${v[f].filter(s => s.s === 'done').length} 步${icon('down')}</button>` : ''}${v[f].map((x, i) => rowHTML(type, x, i)).join('')}<button class="er-add" data-ed="add">${icon('plus')}${ADD_ZH[type]}</button></div>`).join('')
    + `<div class="ef-foot"><button class="btn icon" data-ed="cancel" title="取消 Esc">${icon('x')}</button><button class="btn on" data-ed="save" title="保存 ⌘↵">${icon(nw && c.kind === 'plan' ? 'up' : 'check')}${nw && c.kind === 'plan' ? '分配' : '保存'}</button></div>`;
}
const autosize = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
function sizeEdit() { const el = EDIT && EL[EDIT.id]; if (!el) return; HN[EDIT.id] = HGT[EDIT.id] = el.offsetHeight; needLayout = true; }
function focusField(el, f) {
  const t = (f && (el.querySelector(`[data-ef="${f}"]`) || el.querySelector(`[data-el="${f}"] .er:not(.locked) textarea`))) || el.querySelector('textarea:not([readonly])');
  if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); }
}
/* 字太小就放大来写。卡片尽量留在屏幕上原来的地方：在哪里点的，就在哪里写；只有贴着边放不下时才往里挪 */
function nearEdit(id) {
  if (BG || !POS[id]) return; const p = POS[id], r = vpRect(), { z } = camForCard(id), note = id === 'new' ? NEW && NEW.card.kind === 'note' : (S.cards[id] || {}).kind === 'note', wide = r.width > 620;
  const w = Math.max(p.w * z, note ? Math.min(380, r.width - 28) : 0), h = nh(id) * z + (note ? 66 : 0), L = wide ? 88 : 14, T = 64, R = r.width - 14 - w, D = r.height - (wide ? 76 : 70) - h; if (LENS || MODE === 'wall' || R < L || D < T) { focusCard(id, false); return; }
  const x = clamp((p.x + p.w / 2) * CAM.z + CAM.x - p.w * z / 2, L, R); let y = clamp((p.y + 30) * CAM.z + CAM.y - 30 * z, T, D);
  const m = $('#minimap'), mm = m && m.getBoundingClientRect(); if (mm && mm.width && x + w > mm.left - r.left - 12 && y + h > mm.top - r.top - 12) y = Math.max(T, mm.top - r.top - 12 - h);   // 右下角别压在小地图下面
  flyTo({ z, x: x - p.x * z, y: y - p.y * z }, 260, { zoom: true });
}
function startEdit(id, field) {
  if (/^media:/.test(field || '')) { openMedia(id, field.slice(6)); return; }   // 双击便签上的图：看大图
  if (!live()) { say('回放期间无法编辑'); return; }
  if (EDIT) { if (EDIT.id === id) return; commitEdit(); }
  const c = id === 'new' ? NEW && NEW.card : S.cards[id]; if (!c || !FORM[c.kind]) return;
  closePop(); sayStale(); if (id !== 'new') reveal(id);
  EDIT = { id, kind: c.kind, orig: formValues(c), ...(c.kind === 'note' ? { media: [...(c.media || [])], tone: c.tone || '', w: noteW(c) } : {}) };   // 附件和颜色先攒着，写完一起存
  SEL = id === 'new' ? null : id;
  renderAll();
  const el = EL[id];
  $$('textarea', el).forEach(autosize); sizeEdit(); relayout();
  if (id === 'new' && !VIS.new && POS.new) VIS.new = { x: POS.new.x, y: POS.new.y };
  if (CAM.z < 0.85 || !inView(id, 60)) nearEdit(id);
  focusField(el, field); if (c.kind === 'note') { const t = $('textarea', el); if (t) t.scrollTop = t.scrollHeight; seeEdit(); }
}
function readForm(el, c) {
  const out = {}, val = t => t.value.trim();
  for (const [f, , type] of FORM[EDIT && EDIT.kind] || FORM[c.kind]) {   // 改到一半，卡片可能被答掉、被开工，种类变了：照打开时的那张表收
    const box = el.querySelector(`[data-ef="${f}"],[data-el="${f}"]`); if (!box) continue;
    if (isText(type)) { out[f] = val(box); continue; }
    const rows = $$(`[data-el="${f}"] .er`, el);
    if (type === 'list') out[f] = rows.map(r => val($('textarea', r))).filter(Boolean);
    if (type === 'steps') out[f] = rows.map(r => ({ k: r.dataset.k, t: val($('textarea', r)) })).filter(s => s.t);
    if (type === 'opts') out[f] = rows.map(r => {
      const [a, b] = $$('textarea', r).map(val), o = r.dataset.k === '' ? null : EDIT.orig[f][+r.dataset.k];
      if (!a) return null;
      if (!o) return { label: a, detail: b };
      return o.label === a && (o.detail || '') === b ? o : { ...o, label: a, detail: b, ...(o.label === a ? {} : { decision: a, short: shortT(a, 12) }) };
    }).filter(Boolean);
  }
  return out;
}
const plainSteps = a => (a || []).map(s => ({ k: s.k, t: s.t }));
function formPatch(vals, orig) {
  const p = {};
  for (const f in vals) if (!same(vals[f], f === 'steps' ? plainSteps(orig.steps) : orig[f])) p[f] = vals[f];
  return p;
}
const formOn = el => !!el && !!el.querySelector('[data-ef],[data-el]');   // 编辑框还没画出来，或者卡片已经不在画面上：没有可存的，别卡在这里
function commitEdit() {
  if (!EDIT) return;
  const E = EDIT, { id, orig } = E, el = EL[id], n = NEW, c = id === 'new' ? n && n.card : S.cards[id];
  const vals = formOn(el) && c ? readForm(el, c) : null;
  EDIT = null; NEW = null; scheduleRender();
  if (document.activeElement && el && el.contains(document.activeElement)) document.activeElement.blur();
  if (!vals) return;
  if (E.kind === 'note') { if (c.kind === 'note') finishNote(E, c, vals.text); return; }
  const main = vals.title;
  if (id === 'new') { if (main) placeNew(n, vals); return; }
  if (!main) { say('请填写标题'); return; }
  const patch = formPatch(vals, orig);
  if (!Object.keys(patch).length) return;
  userEdit(id, patch); say('已保存', true);
}
/* Esc：没改就关；改过就问一句，再按一次才放弃 */
function cancelEdit(force) {
  if (!EDIT) return; if (EDIT.kind === 'note' && !force) { commitEdit(); return; }   // 便签没有“放弃”：写了就留着，不要可以撤销
  const { id, orig, asked } = EDIT, el = EL[id], c = id === 'new' ? NEW.card : S.cards[id];
  const dirty = formOn(el) && c && Object.keys(formPatch(readForm(el, c), orig)).length;
  if (dirty && !force && !asked) {
    EDIT.asked = true;
    $('.ef-foot', el).innerHTML = `<span class="ask">${icon('warn')}尚未保存</span><button class="btn" data-ed="drop">${icon('trash')}放弃</button><button class="btn on" data-ed="save">${icon('check')}保存</button>`;
    return;
  }
  EDIT = null; NEW = null; scheduleRender();
}
function addRow(list, after) {
  const type = list.dataset.type, tmp = document.createElement('div');
  tmp.innerHTML = rowHTML(type, type === 'steps' ? { k: uid('s'), t: '', s: 'todo' } : type === 'opts' ? { label: '', detail: '' } : '', '');
  const row = tmp.firstChild;
  list.insertBefore(row, after ? after.nextSibling : $('.er-add', list));
  $$('textarea', row).forEach(autosize); sizeEdit(); focusField(row);
}
function editClick(b) {
  const row = b.closest('.er'), k = b.dataset.ed;
  if (k === 'save') commitEdit();
  if (k === 'cancel' || k === 'drop') cancelEdit(true);
  if (k === 'held') { b.closest('.ef').classList.remove('hold'); b.remove(); $$('textarea', EL[EDIT.id]).forEach(autosize); sizeEdit(); }
  if (k === 'rm') { row.remove(); sizeEdit(); }
  if (k === 'add') addRow(b.closest('[data-el]'));
  if (k === 'who' && NEW) {   // 新任务换人做：卡片直接滑到那条线上
    NEW.card.lane = NEW.card.agent = b.dataset.v; NEW.pos = null;
    $$('[data-ed="who"]', EL.new).forEach(x => x.classList.toggle('on', x === b));
    relayout(); focusCard('new', false);
  }
}
function editKey(e) {
  const t = e.target;
  if (!EDIT || t.tagName !== 'TEXTAREA' || e.isComposing || e.keyCode === 229) return; if (EDIT.kind === 'note' && noteKey(e)) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); commitEdit(); return; }
  const row = t.closest('.er');
  if (e.key === 'Enter' && !e.shiftKey) {
    if (row) { e.preventDefault(); const two = $$('textarea', row); if (two.length === 2 && t === two[0]) two[1].focus({ preventScroll: true }); else addRow(row.parentElement, row); }
    else if (t.classList.contains('line')) { e.preventDefault(); commitEdit(); }
  } else if (e.key === 'Backspace' && row && $$('textarea', row).every(x => !x.value)) {
    e.preventDefault(); const p = row.previousElementSibling;
    row.remove(); sizeEdit(); focusField(p && p.classList.contains('er') && !p.classList.contains('locked') ? p : EL[EDIT.id]);
  }
}
/* 拖动步骤换顺序；做完的步骤锁在最前面 */
function gripDown(e, grip) {
  const row = grip.closest('.er'), list = row.parentElement;
  if (row.classList.contains('locked')) return;
  e.preventDefault(); row.classList.add('moving');
  const mv = ev => {
    for (const r of $$('.er:not(.locked)', list)) {
      if (r === row) continue;
      const b = r.getBoundingClientRect(), mid = b.top + b.height / 2, below = row.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (below && ev.clientY > mid) { list.insertBefore(row, r.nextSibling); }
      else if (!below && ev.clientY < mid) { list.insertBefore(row, r); break; }
    }
  };
  const up = () => { row.classList.remove('moving'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/* ---------- 保存修改 ---------- */
/* 步骤改动要和 agent 的进度合并：做完的保留，正在做的那步变了就从头做这一步 */
function stepPatch(c, next) {
  const old = {}; (c.steps || []).forEach(s => { old[s.k] = s; });
  const run = c.kind === 'activity' && c.status !== 'done';
  const all = (next || []).map(n => ({ k: n.k, t: n.t, s: old[n.k] ? old[n.k].s : n.s === 'done' ? 'done' : 'todo', ...(n.u || (old[n.k] ? old[n.k].u : n.s === undefined) ? { u: 1 } : {}) }));
  const dn = all.filter(s => s.s === 'done'), rest = all.filter(s => s.s !== 'done').map((s, i) => ({ ...s, s: run && i === 0 ? 'run' : 'todo' }));
  const cur = (c.steps || []).find(s => s.s === 'run'), frac = rest[0] && cur && rest[0].k === cur.k ? c.frac || 0 : 0, steps = dn.concat(rest);
  return { steps, frac, progress: steps.length ? +((dn.length + frac) / steps.length).toFixed(3) : 0, ...(run && rest[0] ? { stepNote: rest[0].t } : {}) };
}
function userEdit(id, patch, label) {
  const c = S.cards[id], nm = shortT(c.title || c.text, 8), before = {}, kind = c.kind;
  if (patch.title && !patch.short) patch.short = shortT(patch.title, 12);
  if (patch.text && !('short' in patch)) patch.short = shortT(mdPlain(patch.text), 10);
  for (const k in patch) before[k] = clone(c[k] ?? null);
  const go = (p, b) => {
    const cur = S.cards[id]; if (!cur) return;
    emit({ type: 'edit', by: 'user', id, patch: p.steps ? { ...p, ...stepPatch(cur, p.steps) } : p, before: b });
    syncSupersede(id);
  };
  go(patch, before);
  if (patch.title && ['decision', 'assumption', 'constraint'].includes(kind)) raiseImpact(id);
  did(label || `修改${nm}`, () => { go(before, patch); if (S.cards[id] && S.cards[id].impact) board.update('board', id, { impact: null }); }, () => go(patch, before));
}

/* ---------- 新建 ---------- */
const nearAgent = y => { if (!AGENT_IDS.length || y < LB[AGENT_IDS[0]].y - LGAP) return null; for (const a of AGENT_IDS) if (y < LB[a].y + LB[a].h + LGAP / 2) return a; return last(AGENT_IDS); };
function newCard(kind, w = {}) {
  if (!live() || MODE === 'wall') return;
  if (EDIT) commitEdit();
  closePop();
  const c = { id: 'new', kind, by: 'user', at: Date.now(), upd: Date.now(), v: 1, hist: [], title: '', text: '' }, r = vpRect();
  if (kind === 'note') {
    const z = CAM.z, x = w.x ?? (r.width / 2 - CAM.x) / z, y = w.y ?? (r.height * 0.42 - CAM.y) / z, into = (v, o, a, b) => b < a ? v : (clamp(v * z + o, a, b) - o) / z;   // 靠边时让便签往里挪一点，画布不动
    Object.assign(c, { free: true, x: Math.round(into(x - 113, CAM.x, 64, r.width - 66 - 300 * z)), y: Math.round(into(y - 30, CAM.y, 64, r.height - 66 - 170 * z)), z: Date.now(), agent: readerAt(x, y) });
  } else c.lane = w.lane || { constraint: 'anchor', goal: 'anchor', decision: 'decision' }[kind] || AGENT_IDS[0];
  if (kind === 'plan') { c.status = 'todo'; c.agent = c.lane; }
  if (kind === 'decision') c.status = 'active';
  NEW = { card: c, pos: w.pos || null }; if (EL.new) EL.new._ed = false;   // 上一张新卡的表单还在：换成这一张的
  startEdit('new');
}
function placeNew(n, vals) {
  const id = uid('u'), k = n.card.kind, main = vals.title || vals.text, { v, hist, ...base } = n.card;
  const card = { ...base, ...vals, id, short: shortT(main, 12), edited: { at: Date.now(), fields: ['new'] } };
  if (k === 'plan') { if ((vals.steps || []).length) card.steps = vals.steps.map(s => ({ ...s, s: 'todo' })); else delete card.steps; }
  if (k === 'decision') card.decidedAt = Date.now();
  if (VIS.new) VIS[id] = { ...VIS.new };
  emit({ type: 'place', by: 'user', card, pos: n.pos });
  let snap = null;
  did(`新建${shortT(main, 8)}`, () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap }));
  SEL = id;
  say(k === 'plan' ? '已分配给' + nameOf(card.agent) : '已添加', true);
}

/* ---------- 删、挪、转交、转类型 ---------- */
function removeCard(id) {
  const c = S.cards[id]; if (!c || !live()) return;
  const snap = snapshot(id), go = () => emit({ type: 'remove', by: 'user', id });
  if (SEL === id) SEL = null;
  closePop(); go();
  did(`删除${shortT(c.title || c.text, 8)}`, () => emit({ type: 'restore', by: 'user', ...snap }), go);
  say('已删除', true);
}
function placeNow(id) { const c = S.cards[id], p = laneOf(S, id); return p ? { lane: p.lane, before: S.lanes[p.lane][p.idx + 1] || null } : { x: c.x, y: c.y, agent: c.agent, w: c.w || null, z: c.z || null }; }
function goTo(id, p) { if (S.cards[id]) emit(p.lane ? { type: 'relane', by: 'user', id, lane: p.lane, pos: p.before ? { before: p.before } : p.after ? { after: p.after } : null } : { type: 'move', by: 'user', id, x: p.x, y: p.y, agent: p.agent || null, ...('w' in p ? { w: p.w } : {}), ...('z' in p ? { z: p.z } : {}) }); }
function moveCard(id, p, label = '移动') { const a = placeNow(id); goTo(id, p); const b = placeNow(id); did(label, () => goTo(id, a), () => goTo(id, b)); }
/* 换人做。正在做的先停下来排队，做完的步骤留着，新的人从这一步接着做 */
function giveTo(id, a, before) {
  const c = S.cards[id], s0 = snapshot(id), first = before === undefined ? (S.lanes[a].map(x => S.cards[x]).find(x => x.kind === 'plan' && !x.parked) || {}).id : before;
  emit({ type: 'relane', by: 'user', id, lane: a, pos: first ? { before: first } : null });
  if (c.kind === 'activity') act('requeue', id, requeue(S.cards[id]));
  const s1 = snapshot(id); did('转交任务', () => emit({ type: 'restore', by: 'user', ...s0 }), () => emit({ type: 'restore', by: 'user', ...s1 })); say('已分配给' + nameOf(a), true); later(() => { if (!inView(id)) focusCard(id); else flashCard(id); }, 60);
}
const requeue = c => ({ kind: 'plan', status: 'todo', started: null, waitFor: null, blockedText: null, quietAt: null, error: null, steps: (c.steps || []).map(s => ({ ...s, s: s.s === 'done' ? 'done' : 'todo' })) });
function doFirst(id) {
  const c = S.cards[id], a = agentOf(c), first = S.lanes[a].map(x => S.cards[x]).find(x => x.kind === 'plan' && !x.parked);
  if (first && first.id === id) { say('已在最前'); return; }
  moveCard(id, { lane: a, before: first && first.id }, '优先'); say('已排为下一项', true);
}
/* 在自己这一行里提前、推后一位 */
function shiftTask(id, d) {
  const c = S.cards[id], a = agentOf(c); if (c.kind !== 'plan' || c.parked) return;
  const q = S.lanes[a].filter(x => S.cards[x].kind === 'plan' && !S.cards[x].parked), i = q.indexOf(id), j = i + d; if (j < 0 || j >= q.length) { say(d < 0 ? '已在最前' : '已在最后'); return; }
  moveCard(id, { lane: a, before: d < 0 ? q[j] : q[j + 1] || null }, '调整顺序'); say(`已调整至第 ${j + 1} 位`, true);
}
/* 先放着：不删，也不会轮到它。正在做的先停下来，做完的步骤都留着 */
function parkTask(id, on = true) {
  const c = S.cards[id]; if (!c) return; const s0 = snapshot(id), go = () => act(on ? 'park' : 'unpark', id, on ? { ...(c.kind === 'activity' ? requeue(c) : { status: 'todo', blockedText: null }), parked: true } : { parked: null });
  if (SEL === id) SEL = null; closePop(); go(); did(on ? '搁置' : '恢复', () => emit({ type: 'restore', by: 'user', ...s0 }), go); say(on ? '已搁置' : '已恢复排队', true); if (!on) later(() => focusCard(id), 60);
}
/* 外面那件事有结果了，接着做 */
function cameTask(id) {
  const c = S.cards[id]; if (!c || !c.ext) return; const s0 = snapshot(id), go = () => act('came', id, { ext: null, ...(c.kind === 'activity' ? { status: 'running', focus: Date.now() } : {}) });
  go(); did('继续', () => emit({ type: 'restore', by: 'user', ...s0 }), go); say('已继续', true);
}
/* 贴到一张卡上：便签变成那张卡上的“注意” */
function stickNote(id, to) {
  const n = S.cards[id], c = S.cards[to], s0 = snapshot(id), A = n.media || [], t = (n.text || '').trim() || mediaSay(A), was = { mind: c.mind || null, ...(A.length ? { media: c.media || null } : {}) }, now = { mind: c.mind ? c.mind + '\n' + t : t, ...(A.length ? { media: [...(c.media || []), ...A.map(m => ({ ...m, mind: 1 }))] } : {}) };   // 附件跟着过去，标上是随便签来的，移除时一起走
  const put = (p, b) => emit({ type: 'edit', by: 'user', id: to, patch: p, before: b }), go = () => { put(now, was); emit({ type: 'remove', by: 'user', id }); }; go();
  did('附加便签', () => { put(was, now); emit({ type: 'restore', by: 'user', ...s0 }); }, go); say(`已附加至「${what(c)}」`, true); later(() => flashCard(to), 60);
}
function unmind(id) {
  const c = S.cards[id], A = c.media, was = { mind: c.mind, ...(A ? { media: A } : {}) }, now = { mind: null, ...(A ? { media: A.filter(m => !m.mind) } : {}) }, go = (p, b) => emit({ type: 'edit', by: 'user', id, patch: p, before: b }); go(now, was); did('移除便签', () => go(was, now), () => go(now, was)); say('已移除便签', true);
}
/* 要你给的东西：一项一项打勾，或者一次都给了 */
function gotItem(id, i) { const c = S.cards[id], go = v => act('tick', id, { need: { items: S.cards[id].need.items.map((x, j) => j === i ? { ...x, ok: v } : x) } }), was = !!c.need.items[i].ok; go(!was); did('更新清单', () => go(was), () => go(!was)); if (S.cards[id].need.items.every(x => x.ok)) gaveNeed(id); }
function gaveNeed(id) {
  const c = S.cards[id], s0 = snapshot(id), held = (graphOf(S).held[id] || []).slice();
  const go = () => { act('gave', id, { kind: 'activity', status: 'done', short: c.need.done || c.short, title: c.need.done || c.title, doneLine: '由你提供', finished: Date.now(), progress: 1, need: { items: c.need.items.map(x => ({ ...x, ok: true })) } }); for (const b of held) if (S.edges[eid(id, b)]) { board.unlink('board', id, b); board.link('board', id, b, '依据'); } };
  if (SEL === id) SEL = null; go(); did('提供材料', () => { emit({ type: 'restore', by: 'user', ...s0 }); for (const b of held) if (S.cards[b] && c.blocks && c.blocks.includes(b) && S.cards[b].status === 'running') board.update(c.by, b, { status: 'waiting', waitFor: id }); }, go); say(held.length ? `已提供，${held.length} 项任务可继续` : '已提供', true);
}
/* 便签的字拆成标题和其余：第一行是标题，太长就到第一个停顿。转成任务时，待办项就是步骤 */
function noteParts(c, kind) {
  const L = (c.text || '').trim().split('\n'), at = kind === 'plan' ? ckLines(L.join('\n')).at : [], steps = at.map(i => ({ k: uid('s'), t: mdPlain(L[i].trim()), s: /\[[xX]\]/.test(L[i]) ? 'done' : 'todo' })), M = L.filter((_, i) => !at.includes(i)), i0 = M.findIndex(l => mdPlain(l)), h = i0 < 0 ? '' : mdPlain(M[i0]);
  if (!h) return { head: steps.length > 1 ? `${shortT(steps[0].t, 20)}等 ${steps.length} 项` : steps.length ? steps[0].t : mediaSay(c.media) || '未命名', rest: '', steps: steps.length > 1 ? steps : [] };
  const cut = h.search(/[。；，,;]/), long = h.length > 16 && cut > 3; return { head: long ? h.slice(0, cut) : h, rest: [long ? h.slice(cut + 1).trim() : '', M.slice(i0 + 1).join('\n').trim()].filter(Boolean).join('\n'), steps };
}
function convertNote(id, kind, to) {
  const c = S.cards[id], s0 = snapshot(id), lane = to || (kind === 'constraint' ? 'anchor' : kind === 'decision' ? 'decision' : agentOf(c) || AGENT_IDS[0]), { head, rest, steps } = noteParts(c, kind);
  const patch = { kind, title: head, short: shortT(head, 12), text: '', [kind === 'plan' ? 'sub' : 'why']: rest, ...(steps.length ? { steps } : {}), status: { plan: 'todo', decision: 'active' }[kind] || null, ack: null, tone: null, w: null };
  emit({ type: 'edit', by: 'user', id, patch, before: { title: null } });
  emit({ type: 'relane', by: 'user', id, lane });
  const s1 = snapshot(id);
  did('转换类型', () => emit({ type: 'restore', by: 'user', ...s0 }), () => emit({ type: 'restore', by: 'user', ...s1 }));
  say('已转为' + kindInfo(S.cards[id])[1], true); later(() => inView(id) ? flashCard(id) : focusCard(id), 60);
}
function copyCard(id) {
  const c = S.cards[id], n = uid('u'), task = isTask(c), p = laneOf(S, id);
  const card = { id: n, kind: task ? 'plan' : c.kind, title: c.title, text: c.text, why: c.why, sub: c.sub, short: c.short, status: task ? 'todo' : c.status, agent: c.agent, edited: { at: Date.now(), fields: ['new'] }, ...(c.media ? { media: clone(c.media) } : {}), ...(c.tone ? { tone: c.tone } : {}), ...(c.w ? { w: c.w } : {}), ...(c.steps ? { steps: c.steps.map(s => ({ k: uid('s'), t: s.t, s: 'todo' })) } : {}), ...(p ? { lane: p.lane } : { free: true, x: c.x + 36, y: c.y + 36 }) };
  emit({ type: 'place', by: 'user', card, pos: { after: id } });
  let snap = null;
  did('复制', () => { snap = snapshot(n); emit({ type: 'remove', by: 'user', id: n }); }, () => emit({ type: 'restore', by: 'user', ...snap }));
  SEL = n; say('已复制', true);
}

/* ---------- 暂停、继续、重做 ---------- */
function pauseTask(id) { const was = S.cards[id].status, go = () => act('pause', id, { status: 'paused', was }); go(); did('暂停', () => act('resume', id, { status: was }), go); say('已暂停', true); }
function resumeTask(id) { const was = S.cards[id].was || 'running', go = () => act('resume', id, { status: was, focus: Date.now() }); go(); did('继续', () => act('pause', id, { status: 'paused', was }), go); }
function pauseAgent(k) {
  const to = !S.meta[k].paused, go = v => emit({ type: 'lane', by: 'user', lane: k, patch: { paused: v } });
  go(to); did((to ? '暂停' : '继续') + nameOf(k), () => go(!to), () => go(to)); say(nameOf(k) + (to ? '已暂停' : '已继续'), true);
}
/* 出错的任务：再试、跳过卡住的那一步，或者告诉它换个做法 */
function retryTask(id, v) {
  const c = S.cards[id]; if (!c || c.status !== 'failed') return;
  const s0 = snapshot(id), steps = clone(c.steps || []), i = steps.findIndex(s => s.s === 'fail' || s.s === 'run');
  if (i >= 0) { if (v === 'skip') { steps[i].s = 'done'; steps[i].skip = 1; const n = steps.find(s => s.s === 'todo'); if (n) n.s = 'run'; } else steps[i].s = 'run'; }
  const cur = steps.find(s => s.s === 'run'), go = () => act('retry', id, { status: 'running', steps, frac: 0, error: null, again: (c.again || 0) + 1, focus: Date.now(), ...(cur ? { stepNote: cur.t } : {}) });
  go(); did(v === 'skip' ? '跳过' : '重试', () => emit({ type: 'restore', by: 'user', ...s0 }), go); say(v === 'skip' ? '已跳过' : '已安排重试', true);
}
/* 半天没动静的任务：催一下接着做，或者从这一步重来 */
function nudgeTask(id, v) {
  const c = S.cards[id]; if (!c || !c.quietAt) return;
  const s0 = snapshot(id), go = () => act('nudge', id, { quietAt: null, focus: Date.now(), ...(v === 'again' ? { frac: 0 } : {}) });
  go(); did('催办', () => emit({ type: 'restore', by: 'user', ...s0 }), go); say(v === 'again' ? '已从此步骤重新执行' : '已催办', true);
}
function redoCards(ids) {
  ids = ids.filter(id => S.cards[id]);
  const snaps = ids.map(snapshot);
  const go = () => {
    for (const id of ids) {
      const c = S.cards[id]; if (!c) continue;
      if (c.kind === 'result') act('stale', id, { stale: true, review: null });
      else if (isTask(c)) act('redo', id, { kind: 'plan', status: 'todo', redo: (c.redo || 0) + 1, frac: 0, progress: 0, doneLine: null, doneWarn: false, started: null, finished: null, blockedText: null, waitFor: null, metric: null, ...remake(c) });
    }
  };
  go(); did('重做', () => snaps.forEach(s => emit({ type: 'restore', by: 'user', ...s })), go); say('已安排重做', true);
}
const redoTask = id => redoCards([id, ...Object.values(S.edges).filter(e => e.from === id && e.rel === '产出').map(e => e.to)]);

/* ---------- 拍板与改主意 ---------- */
/* 回答问题：问题卡就地变成决策卡，白板再把它归进“决策”那条线 */
function answerQ(qid, i, t, text) {
  const q = S.cards[qid], o = i >= 0 ? q.options[i] : { label: text, why: '自行填写' };
  act('answer', qid, {
    kind: 'decision', status: 'active', answer: i, owner: 'user', ask: q.title, title: o.decision || o.label, short: o.short || shortT(o.decision || o.label, 12), why: o.why || o.detail || '',
    rejected: q.options.filter((_, j) => j !== i).map(x => x.label), origin: nameOf(q.by) + '提问', decidedAt: t || Date.now(),
  }, t);
}
function fileQ(qid, t) {
  const q = S.cards[qid];
  for (const b of q.blocks || []) { board.unlink('board', qid, b, t); board.link('board', qid, b, '影响', t); }
  board.file('board', qid, 'decision', null, t);
  syncSupersede(qid, t);
}
/* 选项里写明会推翻哪条旧决策：选中就划掉旧的，改主意就恢复 */
function syncSupersede(id, t) {
  const c = S.cards[id]; if (!c || c.kind !== 'decision' || !c.options) return;
  const ch = c.options[c.answer];
  for (const o of new Set(c.options.map(x => x.supersedes).filter(Boolean))) {
    const x = S.cards[o]; if (!x) continue;
    const want = ch ? ch.supersedes === o : c.options.every(y => y.supersedes === o), is = x.status === 'superseded' && x.supersededBy === id;
    if (want && !is) { board.update('board', o, { status: 'superseded', supersededBy: id }, t); board.link('board', id, o, '取代', t); }
    if (!want && is) { board.update('board', o, { status: 'active', supersededBy: null }, t); board.unlink('board', id, o, t); }
  }
}
function userAnswer(qid, i, text) {
  const q = S.cards[qid]; if (!q || q.kind !== 'question') return;
  const s0 = snapshot(qid), olds = [...new Set(q.options.map(o => o.supersedes).filter(o => o && S.cards[o]))].map(snapshot), other = (q.blocks || [])[0];
  if (document.activeElement) document.activeElement.blur();
  closePop(); SEL = null;
  answerQ(qid, i, null, text);
  const file = () => { const c = S.cards[qid]; if (c && c.kind === 'decision' && c.lane !== 'decision') { SLOW[qid] = performance.now() + 2400; fileQ(qid); return true; } };
  later(() => {
    if (!file()) return;
    // 镜头跟一下：同时看到归档的决策和被它放行的那张卡
    later(() => {
      const a = POS[qid], b = POS[other] || a; if (!a || EDIT || POP || BG || MODE === 'wall') return;
      const x0 = Math.min(a.x, b.x) - 40, y0 = Math.min(a.y, b.y) - 66, x1 = Math.max(a.x + a.w, b.x + b.w) + 40, y1 = Math.max(a.y + nh(qid), b.y + (b === a ? 0 : nh(other))) + 30;
      flyTo(camForBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, Math.max(CAM.z, 0.8), 30), 1000);
      later(() => flashCard(qid), 850);
    }, 120);
  }, 800);
  did('决策', () => {
    // 因为这个决定才冒出来的任务一起收回
    for (const e of Object.values(S.edges).filter(e => e.from === qid && e.rel === '影响')) if (!(q.blocks || []).includes(e.to)) emit({ type: 'remove', by: 'board', id: e.to, forget: true });
    emit({ type: 'restore', by: 'user', ...s0 });
    olds.forEach(s => emit({ type: 'restore', by: 'user', ...s }));
    for (const b of q.blocks || []) if (S.cards[b] && S.cards[b].status === 'running') board.update(q.by, b, { status: 'waiting', waitFor: qid });
  }, () => { answerQ(qid, i, null, text); file(); });
}
const recOf = c => Math.max(0, c.options.findIndex(o => o.rec));
function rechoose(id, i, text) {
  const c = S.cards[id]; closePop();
  if (i >= 0 && i === c.answer) return;
  const o = i >= 0 ? c.options[i] : { label: text, why: '自行填写' };
  userEdit(id, { title: o.decision || o.label, short: o.short || shortT(o.decision || o.label, 12), why: o.why || o.detail || '', rejected: c.options.filter((_, j) => j !== i).map(x => x.label), answer: i }, '更改决定');
  say('已修改', true);
}
/* 前提变了：找出后面受影响的卡，放到这张卡上问你要不要重做 */
function raiseImpact(id) { const ids = downstream(S, id); if (ids.length) board.update('board', id, { impact: { ids, at: Date.now() } }); }
function resolveImpact(id, v) {
  const ids = S.cards[id].impact.ids;
  act(v === 'redo' ? 'redo' : 'skip', id, { impact: null });
  if (v === 'redo') redoCards(ids);
}

/* ---------- 假设、结果、建议 ---------- */
function userAssume(id, ok) {
  const c = S.cards[id]; if (!c || c.status !== 'open') return;
  const go = () => act(ok ? 'confirm' : 'reject', id, { status: ok ? 'confirmed' : 'rejected' });
  go(); did(ok ? '确认' : '否决', () => act('reopen', id, { status: 'open' }), go);
  if (ok) say('已确认', true); else { if (!inView(id)) focusCard(id, false, 120); openThread({ card: id, ph: '如何调整？' }); }
}
function userReview(id, v) {
  const c = S.cards[id]; if (!c) return;
  if (v === 'ask') { openChat({ ctx: [id] }); return; }
  const go = () => act('ok', id, { review: 'ok' });
  go(); did('认可', () => act('reopen', id, { review: 'pending' }), go); say('已认可', true);
}
function userSuggest(id, ok) {
  const s0 = snapshot(id), go = () => emit({ type: 'suggestion', by: 'user', id, ok });
  go(); const s1 = snapshot(id);
  did(ok ? '采纳' : '忽略', () => emit({ type: 'restore', by: 'user', ...s0 }), () => emit({ type: 'restore', by: 'user', ...s1 })); say(ok ? '已采纳' : '已忽略', true);
}

/* ---------- 关系 ---------- */
const RELS = [['依赖', '依赖'], ['影响', '遵循'], ['依据', '参考'], ['产出', '产出'], ['补充', '补充'], ['取代', '取代']];
function userLink(a, b, rel) {
  const id = eid(a, b), old = S.edges[id] && S.edges[id].rel; if (old === rel) return id;
  const go = () => emit({ type: 'link', by: 'user', id, from: a, to: b, rel });
  go(); did('添加关联', () => old ? emit({ type: 'link', by: 'user', id, from: a, to: b, rel: old }) : emit({ type: 'unlink', by: 'user', id, from: a, to: b }), go);
  return id;
}
function userUnlink(id) { const x = clone(S.edges[id]); if (!x) return; const go = () => emit({ type: 'unlink', by: 'user', id, from: x.from, to: x.to }); go(); did('解除关联', () => emit({ type: 'link', by: 'user', id, from: x.from, to: x.to, rel: x.rel }), go); say('已解除关联', true); }

/* ---------- 工作线改名 ---------- */
function renameLane(k) {
  const f = FEL[k], el = f && $('[data-lt]', f.hd); if (!el || f.renaming || !live() || BG || MODE === 'wall') return;
  const old = S.meta[k].title; f.renaming = true; el.contentEditable = 'true'; el.focus({ preventScroll: true });
  getSelection().selectAllChildren(el);
  const end = ok => {
    if (!f.renaming) return;
    f.renaming = false; dropHTML(f.hd); el.contentEditable = 'false';
    const v = el.textContent.trim().slice(0, 16);
    if (ok && v && v !== old) { const go = x => emit({ type: 'lane', by: 'user', lane: k, patch: { title: x } }); go(v); did('重命名', () => go(old), () => go(v)); }
    scheduleRender();
  };
  el.onkeydown = e => { e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') end(false); };
  el.onblur = () => end(true);
}

/* --- 08-comments.js --- */
/* =========================================================
   第 5 部分：评论、菜单、工具条
   ========================================================= */
let POP = null, POP_CLOSED = { key: '', t: 0 };   // 同一时间只有一个弹层
let DRAFTS = {};                                 // 没发出去的评论先留着

/* ---------- 弹层跟着卡片走 ---------- */
function openPop(o) {
  if (BG) return null;
  if (POP_CLOSED.key === o.key && performance.now() - POP_CLOSED.t < 350) { POP_CLOSED.key = ''; return null; }   // 再点一次就是关
  closePop();
  const el = $('#pop');
  el.className = o.cls; el.innerHTML = o.html; el.hidden = false;
  POP = o; placePop();
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130 });
  return el;
}
function closePop() { if (!POP) return; POP = null; const el = $('#pop'); if (el.contains(document.activeElement)) document.activeElement.blur(); el.hidden = true; el.innerHTML = ''; }
function anchorRect(a) {
  if (a.card) { const b = box(a.card); return b && { x: b.x * CAM.z + CAM.x, y: b.y * CAM.z + CAM.y, w: b.w * CAM.z, h: b.h * CAM.z }; }
  if (a.lane) { const h = FEL[a.lane].hd.getBoundingClientRect(), r = vpRect(); return { x: h.left - r.left, y: h.top - r.top, w: h.width, h: h.height }; }
  return { x: a.x * CAM.z + CAM.x, y: a.y * CAM.z + CAM.y, w: 0, h: 0 };
}
function placePop() {
  const b = anchorRect(POP.anchor); if (!b) { closePop(); return; }
  const el = $('#pop'), r = vpRect(), w = el.offsetWidth, h = el.offsetHeight, m = 8;
  let x, y;
  if (POP.side === 'side') {
    x = b.x + b.w + 14; if (x + w > r.width - m) x = b.x - w - 14;
    if (x < m) x = clamp(b.x + b.w - w * 0.5, m, r.width - w - m);
    y = b.y + (POP.dy || 0) * CAM.z;
  } else { x = b.x; y = b.y + b.h + 7; if (y + h > r.height - m) y = b.y - h - 7; }
  x = clamp(x, m, Math.max(m, r.width - w - m)); y = clamp(y, m, Math.max(m, r.height - h - m));
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (el._t !== t) { el.style.transform = t; el._t = t; }
}

/* ---------- 评论：可以落在整张卡、卡里某一处、整条工作线 ---------- */
function toOf(o) { if (o.lane) return LANE_DEF[o.lane].agent || AGENT_IDS[0]; const r = readersOf(S.cards[o.card], S); return r.length === 1 ? r[0] : AGENT_IDS[0]; }
function openThread(o) {
  if (!live() || BG) return;
  if (MODE === 'wall') { switchTo(B, { card: o.card, side: 130, done: () => openThread(o) }); return; }
  if (EDIT) commitEdit(); if (o.card) reveal(o.card);
  const open = openOnly(o.card ? threadsOf(S, o.card) : laneThreads(S, o.lane));
  const own = open.filter(t => (t.part || null) === (o.part || null));
  const tid = o.tid || (!o.ph && own.length ? last(own).id : null);
  const key = `th:${o.card || o.lane}:${o.part || ''}`;
  let dy = 0;
  if (o.el && o.card && EL[o.card]) dy = (o.el.getBoundingClientRect().top - EL[o.card].getBoundingClientRect().top) / CAM.z - 20;
  const el = openPop({
    key, cls: 'thread', side: o.card ? 'side' : 'below', dy, anchor: o.card ? { card: o.card } : { lane: o.lane },
    th: { card: o.card || null, lane: o.lane || null, part: o.part || null, label: o.label || null, to: tid ? S.threads[tid].to : toOf(o), tid, ph: o.ph || null, all: !o.part, key },
    html: `<div class="pop-hd"><span class="pop-t"></span>${o.card ? `<button class="mini" data-ask="" data-id="${o.card}" title="打开对话" data-why="在右侧对话中进一步了解">${icon('chat')}</button>` : ''}<button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div><div class="th-list"></div><div class="th-new"><div class="th-top"></div><textarea rows="1"></textarea><div class="th-bar"></div></div>`,
  });
  if (!el) return;
  if (o.card) { SEL = o.card; scheduleRender(); }
  const ta = $('textarea', el); ta.value = DRAFTS[key] || '';
  renderThread(); autosize(ta); placePop(); ta.focus({ preventScroll: true });
}
const threadShown = t => !!(POP && POP.th && (t.card ? POP.th.card === t.card : POP.th.lane === t.lane) && (POP.th.all || POP.th.part === t.part));
function openTid(tid) {
  const t = S.threads[tid]; if (!t) return;
  if (t.card) { if (!S.cards[t.card]) return; if (!inView(t.card, 30) || CAM.z < 0.7) focusCard(t.card, false, 130); openThread({ card: t.card, part: t.part, label: t.label, tid }); }
  else { flyLane(t.lane); openThread({ lane: t.lane, tid }); }
}
function markRead(t) { if ((READ[t.id] || 0) === t.msgs.length) return; setRead(t.id, t.msgs.length); if (t.card) redraw(t.card); else scheduleRender(); }
function threadHTML(t) {
  const wait = last(t.msgs).by === 'user' && AGENT_IDS.includes(t.to) && t.status === 'open';
  return `<div class="th${t.status === 'open' ? '' : ' closed'}"><div class="th-hd">${t.label ? `<span class="at" title="${esc(t.label)}">${esc(t.label)}</span>` : ''}<button class="mini" data-pop="solve" data-tid="${t.id}" title="${t.status === 'open' ? '解决' : '重新打开'}">${icon(t.status === 'open' ? 'done' : 'undo')}</button><button class="mini" data-pop="del" data-tid="${t.id}" title="删除">${icon('trash')}</button></div>`
    + t.msgs.map(m => { const c = m.ref && S.cards[m.ref]; return msgHTML(m).replace(/<\/div>$/, '') + (c ? `<button class="ref" data-focus="${c.id}">${icon(kindInfo(c)[0])}${esc(what(c))}${icon('go')}</button>` : '') + '</div>'; }).join('')
    + (wait ? `<div class="msg">${av(t.to, true)}${S.meta[t.to].paused ? '<div class="mt">已暂停，恢复后回复</div>' : LIVE && !lvOn(t.to) ? '<div class="mt">当前离线，上线后将查看</div>' : '<div class="dots" title="正在查看"><i></i><i></i><i></i></div>'}</div>` : '') + '</div>';
}
function quickOf(h) {
  const t = h.tid && S.threads[h.tid]; if (t && last(t.msgs).by === 'user') return [];
  const c = h.card && S.cards[h.card];
  if (!c) return LANE_DEF[h.lane].agent ? [S.meta[h.lane].paused ? '继续' : '暂停'] : [];
  const asked = threadsOf(S, c.id).filter(x => !h.part || x.part === h.part).flatMap(x => x.msgs.map(m => m.text)), fresh = a => a.filter(x => !asked.includes(x)).slice(0, 3);
  if (h.part) return fresh(h.part.startsWith('step:') ? ['执行原因是什么？', '跳过此步骤'] : /^(bar|metric)/.test(h.part) ? ['此数值的依据是什么？'] : []);
  if (c.kind === 'assumption' && c.status === 'rejected') return ['按晚划分', '再按年龄分层'];
  return fresh([...(QA[c.id] || []).map(x => x[0]), ...({ activity: c.status === 'done' ? ['重做'] : c.status === 'paused' ? ['继续'] : ['暂停'], plan: ['优先处理'], result: ['重做'], decision: ['理由是什么？'], assumption: ['理由是什么？'] }[c.kind] || [])]);
}
function renderThread() {
  if (!POP || !POP.th) return;
  const h = POP.th, el = $('#pop'), c = h.card && S.cards[h.card];
  if ((h.card && !c) || (h.lane && !LANE_DEF[h.lane])) { closePop(); return; }   // 卡删了，或者这条线撤掉了
  const scope = (h.card ? threadsOf(S, h.card) : laneThreads(S, h.lane)).sort((a, b) => a.at - b.at), shown = scope.filter(t => h.all || t.part === h.part), rest = scope.length - shown.length;
  if (h.tid && (!S.threads[h.tid] || S.threads[h.tid].gone || S.threads[h.tid].status !== 'open')) h.tid = null;
  setHTML($('.pop-t', el), (c ? icon(kindInfo(c)[0]) : LANE_DEF[h.lane].agent ? av(h.lane, true) : icon('comment')) + esc(c ? c.title || c.text : S.meta[h.lane].title));
  const list = $('.th-list', el), html = shown.map(threadHTML).join('') + (rest > 0 ? `<button class="lnk" data-pop="all">另有 ${rest} 条</button>` : '');
  if (setHTML(list, html)) list.scrollTop = list.scrollHeight;
  shown.forEach(markRead);
  const t = h.tid && S.threads[h.tid], many = shown.filter(x => x.status === 'open').length;
  const ctx = t ? (many ? `<div class="th-ctx"><span class="at">${t.label ? '回复 ' + esc(t.label) : '回复'}</span><button class="mini" data-pop="new" title="新建评论">${icon('plus')}</button></div>` : '')
    : h.label ? `<div class="th-ctx"><span class="at">${esc(h.label)}</span><button class="mini" data-pop="unpart" title="改为评论整张卡片">${icon('x')}</button></div>` : '';
  const q = quickOf(h);
  setHTML($('.th-top', el), ctx + (q.length ? `<div class="chips">${q.map(x => `<button data-pop="quick">${esc(x)}</button>`).join('')}</div>` : ''));
  $('textarea', el).placeholder = h.ph || (t ? '回复…' : h.lane ? '留言…' : '评论…');
  setHTML($('.th-bar', el), (t ? av(t.to || 'board', true) : AGENT_IDS.map(a => `<button class="to${h.to === a ? ' on' : ''}" data-pop="to" data-v="${a}" title="发给${nameOf(a)}">${av(a, true)}</button>`).join('') + `<button class="to-none${h.to ? '' : ' on'}" data-pop="to" data-v="" title="仅记录，无需回复">${icon('mark')}</button>`) + `<button class="btn on icon send" data-pop="send" title="发送 ↵">${icon('up')}</button>`);
}
function sendComment(text) {
  const h = POP && POP.th; text = String(text || '').trim(); if (!h || !text) return;
  if (!h.tid) h.tid = uid('t');
  const fresh = !S.threads[h.tid];
  emit({ type: 'comment', by: 'user', tid: h.tid, text, ...(fresh ? { card: h.card, lane: h.lane, part: h.part, label: h.label, to: h.to } : {}) });
  h.ph = null; delete DRAFTS[h.key];
  const ta = $('#pop textarea'); ta.value = ''; autosize(ta); renderThread(); ta.focus({ preventScroll: true });
}
function popClick(b) {
  const h = POP && POP.th, k = b.dataset.pop, tid = b.dataset.tid;
  if (k === 'close') closePop();
  if (!h) return;
  if (k === 'send') sendComment($('#pop textarea').value);
  if (k === 'quick') sendComment(b.textContent);
  if (k === 'new') { h.tid = null; renderThread(); $('#pop textarea').focus({ preventScroll: true }); }
  if (k === 'unpart') { h.part = h.label = null; h.all = true; renderThread(); }
  if (k === 'all') { h.all = true; renderThread(); }
  if (k === 'to') { h.to = b.dataset.v || null; renderThread(); }
  if (k === 'solve') { const to = S.threads[tid].status === 'open' ? 'resolved' : 'open', go = v => emit({ type: 'thread', by: 'user', tid, patch: { status: v } }); go(to); did(to === 'open' ? '重新打开' : '解决', () => go(to === 'open' ? 'resolved' : 'open'), () => go(to)); renderThread(); }
  if (k === 'del') { const go = v => emit({ type: 'thread', by: 'user', tid, patch: { gone: v } }); go(true); did('删除评论', () => go(false), () => go(true)); say('已删除', true); renderThread(); }
}

/* ---------- 菜单 ---------- */
function openMenu(anchor, items, key, extra = '') {
  return openPop({
    key: 'm:' + key, cls: 'menu', side: anchor.card ? 'side' : 'below', anchor, items,
    html: items.map((m, i) => m.h ? `<div class="mi-h">${esc(m.h)}</div>` : m.s ? '<div class="mi-s"></div>'
      : `<button class="mi${m.danger ? ' danger' : ''}${m.on ? ' on' : ''}" data-mi="${i}">${m.sw ? `<i class="sw" style="--c:${m.sw}"></i>` : m.a ? av(m.a, true) : m.i ? (m.c ? `<span style="color:${m.c}">${icon(m.i)}</span>` : icon(m.i)) : ''}${esc(m.t)}${m.k ? `<kbd>${m.k}</kbd>` : m.d ? `<small>${esc(m.d)}</small>` : ''}</button>`).join('') + extra,
  });
}
const worldOf = (cx, cy) => { const r = vpRect(); return { x: (cx - r.left - CAM.x) / CAM.z, y: (cy - r.top - CAM.y) / CAM.z }; };
const under = el => { const b = el.getBoundingClientRect(); return worldOf(b.left, b.bottom); };
function cardMenu(id, anchor) {
  const c = S.cards[id], a = agentOf(c), k = c.kind, it = [];
  if (k === 'note') it.push(...(notePics(c).length ? [{ i: 'fit', t: '查看大图', d: '双击图片', f: () => openMedia(id) }] : []), { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) }, { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ id }) }, { i: 'look2', t: '颜色', f: () => openMenu(anchor, [], 'tone' + id, tonesHTML(c)) }, { i: 'copy', t: '复制一张', k: '⌘D', f: () => copyNote(id) }, ...(c.free ? [{ i: 'first', t: '置于顶层', f: () => noteTop(id) }] : []), { s: 1 }, { i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) });
  else it.push({ i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) }, { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) });
  it.push({ i: 'comment', t: '评论', k: 'C', f: () => openThread({ card: id }) }, { i: 'rel', t: '关联', k: 'L', f: () => openRel(id) }, { i: 'rel', t: '上下游', k: 'R', f: () => openLens('tale', { id }) }, { s: 1 });
  if (c.parked) it.push({ i: 'undo', t: '恢复', f: () => parkTask(id, false) });
  if (c.ext && openTask(c)) it.push({ i: 'check', t: '已就绪', f: () => cameTask(id) });
  if (k === 'activity' && c.status === 'failed') it.push({ i: 'again', t: '重试', f: () => retryTask(id, 1) }, { i: 'next', t: '跳过此步骤', f: () => retryTask(id, 'skip') });
  else if (k === 'activity' && !c.ext) it.push(c.status === 'done' ? { i: 'again', t: '重做', f: () => redoTask(id) } : c.status === 'paused' ? { i: 'play', t: '继续', k: 'P', f: () => resumeTask(id) } : { i: 'pause', t: '暂停', k: 'P', f: () => pauseTask(id) });
  if (k === 'plan' && !c.parked) it.push({ i: 'first', t: '优先', f: () => doFirst(id) });
  if (openTask(c) && !c.parked) it.push({ i: 'park', t: '搁置', f: () => parkTask(id) });
  if (k === 'result') { const src = Object.values(S.edges).find(e => e.to === id && e.rel === '产出'); if (src) it.push({ i: 'again', t: '重做', f: () => redoTask(src.from) }); }
  if (k === 'decision' && c.options) it.push({ i: 'swap', t: '更改决定', f: () => rechooseMenu(id) });
  { const x = callsOf(S).find(y => y.card === id && !callDue(S, y)); it.push(x ? { i: 'later', t: '取消提醒', d: callWhen(x), f: () => { endCall(x.id, 'drop'); say('取消提醒', true); } } : { i: 'later', t: '设置提醒…', f: () => callMenu(id, anchor) }); }
  if (k === 'decision' || k === 'constraint') it.push({ i: 'history', t: '查看决策时的状态', f: () => seeThen(B, id) });
  if (isTask(c) && c.status !== 'done') AGENT_IDS.filter(x => x !== a).slice(0, 4).forEach(x => it.push({ a: x, t: '转交给' + nameOf(x), f: () => giveTo(id, x) }));
  if (k === 'note') it.push({ i: 'task', t: '转为任务', f: () => convertNote(id, 'plan') }, { i: 'decision', t: '转为决策', f: () => convertNote(id, 'decision') }, { i: 'constraint', t: '转为约束', f: () => convertNote(id, 'constraint') });
  if (k !== 'question' && Object.keys(BOARDS).length > 1) it.push({ i: 'send', t: '移动到…', f: () => sendMenu(id, anchor) });
  if (!['question', 'result', 'goal', 'note'].includes(k)) it.push({ i: 'copy', t: '复制', k: '⌘D', f: () => copyCard(id) });
  it.push({ i: 'info', t: '详情', f: () => { SEL = id; scheduleRender(); openDrawer('detail'); } }, { s: 1 }, { i: 'trash', t: '删除', k: '⌫', danger: 1, f: () => removeCard(id) });
  openMenu(anchor, it, 'card' + id);
}
function newMenu(pt) {
  const it = [{ i: 'note', t: '新建便签', k: 'N', f: () => newNoteAt(pt) }, { i: 'Clipboard', t: '粘贴', k: '⌘V', f: () => pasteAt(pt) }, { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ x: pt.x, y: pt.y }) }, { s: 1 }];
  AGENT_IDS.forEach(a => it.push({ a, t: '新建任务', d: nameOf(a), f: () => newCard('plan', { lane: a }) }));
  it.push({ i: 'decision', t: '新建决策', f: () => newCard('decision') }, { i: 'constraint', t: '新建约束', f: () => newCard('constraint') });
  const st = Object.values(B.fl.items); it.push({ s: 1 }, ...(st.some(x => x.k === 'stack') ? [{ i: 'fold', t: '全部展开', f: () => foldAll(true) }] : []), ...(st.some(x => x.k === 'grip') ? [{ i: 'fold', t: '全部收起', f: () => foldAll(false) }] : []), { i: 'rel', t: LINES ? '隐藏连线' : '显示连线', k: 'G', f: () => setLines(!LINES) }, { s: 1 }, { i: 'SearchZoomIn', t: '放大到此处', d: '双击', f: () => { const r = vpRect(); zoomInAt(r.left + pt.x * CAM.z + CAM.x, r.top + pt.y * CAM.z + CAM.y); } }, { i: 'fit', t: '查看全貌', k: 'F', f: () => fitAll(600) });
  openMenu(pt, it, 'new');
}
function edgeMenu(id, pt) {
  const e = S.edges[id]; if (!e) return; const a = causeOf(e), b = fruitOf(e), task = openTask(S.cards[b]) && openTask(S.cards[a]);
  openMenu(pt || EMID[id], [{ h: relLine(S, e) }, { i: kindInfo(S.cards[a])[0], t: what(S.cards[a]), f: () => focusCard(a) }, { i: kindInfo(S.cards[b])[0], t: what(S.cards[b]), f: () => focusCard(b) }, { s: 1 }, { i: 'rel', t: '上下游', f: () => openLens('tale', { id: b }) },
    ...(task && e.rel !== '依赖' ? [{ i: 'wait', t: '改为依赖关系', f: () => { userUnlink(id); userLink(b, a, '依赖'); } }] : task ? [{ i: '依据', t: '改为仅供参考', f: () => { userUnlink(id); userLink(a, b, '依据'); } }] : []), { i: 'unlink', t: '解除关联', danger: 1, f: () => userUnlink(id) }], 'edge' + id);
}
/* 收着的卡之间的连线：点开看是哪几张，点一条就去看 */
function edgeList(ids, pt) {
  const es = ids.map(id => V.edges[id]).filter(Boolean); if (!es.length) return;
  openMenu(pt, [{ h: `${es.length} 个关联` }, ...es.slice(0, 12).map(e => { const hid = rep(e.from) !== e.from ? e.from : e.to, o = V.cards[hid]; return { i: kindInfo(o)[0], t: relLine(V, e), f: () => focusCard(hid) }; }), { s: 1 }, { i: 'fold', t: '展开此组', f: () => { es.forEach(e => { reveal(e.from); reveal(e.to); }); saveSoon(); } }], 'es' + ids[0]);
}
function rechooseMenu(id) {
  const c = S.cards[id];
  const el = openMenu({ card: id }, [{ h: c.ask || c.title }, ...c.options.map((o, i) => ({ i: i === c.answer ? 'done' : 'plan', on: i === c.answer, t: o.label, d: shortT(o.detail, 12), f: () => rechoose(id, i) }))], 're' + id, `<div class="own" style="padding:4px 5px 5px;margin:2px 0 0"><label>${icon('edit')}<input data-re="${id}" placeholder="其他…" autocomplete="off"></label></div>`);
  if (el) el.style.setProperty('--q', 'var(--dec)');
}

/* ---------- 选中一张卡：上方出工具条 ---------- */
function toolbarHTML(c) {
  const b = (k, i, t, key) => `<button data-tb="${k}" title="${t}${key ? ' ' + key : ''}">${icon(i)}</button>`, k = c.kind;
  if (k === 'note') return b('edit', 'edit', '编辑', 'E') + b('img', 'Image', '添加图片或文件') + b('tone', 'look2', '颜色') + '<i class="sep"></i>' + b('comment', 'comment', '评论', 'C') + b('conv', 'convert', '转换类型') + b('rel', 'rel', '关联', 'L') + `<i class="sep"></i><button data-tb="more" title="更多">${icon('more')}</button>`;
  return b('chat', 'chat', '提问', '/') + b('comment', 'comment', '评论', 'C') + b('edit', 'edit', '编辑', 'E')
    + (c.parked ? b('unpark', 'undo', '恢复') : c.ext && openTask(c) ? b('came', 'check', '已就绪') : k === 'activity' ? (c.status === 'failed' ? b('retry', 'again', '重试') : c.status === 'done' ? b('redo', 'again', '重做') : c.status === 'paused' ? b('resume', 'play', '继续', 'P') : b('pause', 'pause', '暂停', 'P')) : '')
    + (k === 'plan' && !c.parked ? b('first', 'first', '优先') : '') + (k === 'decision' && c.options ? b('re', 'swap', '更改决定') : '')
    + b('rel', 'rel', '关联', 'L') + `<i class="sep"></i><button data-tb="more" title="更多">${icon('more')}</button>`;
}
function renderToolbar() {
  const tb = $('#ctb'), c = SEL && live() && !EDIT && !(POP && POP.rel) && !(DRAG && DRAG.moved) ? S.cards[SEL] : null;
  tb.hidden = !c; if (c) setHTML(tb, toolbarHTML(c));
}
function placeToolbar() {
  placeGrip(); placeOffer();
  const tb = $('#ctb'); if (tb.hidden) return;
  const b = SEL && anchorRect({ card: SEL }); if (!b) { tb.hidden = true; return; }
  const r = vpRect(), out = b.x + b.w < 0 || b.y + b.h < 0 || b.x > r.width || b.y > r.height;
  if (tb._out !== out) { tb.style.visibility = out ? 'hidden' : ''; tb._out = out; }
  const w = tb.offsetWidth, h = tb.offsetHeight, x = clamp(b.x + b.w / 2 - w / 2, 8, Math.max(8, r.width - w - 8));
  let y = b.y - h - 12; if (y < 8) y = b.y + b.h + 12 < r.height - 70 ? b.y + b.h + 12 : 8;
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (tb._t !== t) { tb.style.transform = t; tb._t = t; }
}
function cardOp(k, id, el) {
  const c = S.cards[id]; if (!c || !live()) return;
  if (k === 'chat') openChat({ ctx: [id] });
  if (k === 'comment') openThread({ card: id });
  if (k === 'edit') startEdit(id);
  if (k === 'pause') pauseTask(id);
  if (k === 'resume') resumeTask(id);
  if (k === 'redo') redoTask(id);
  if (k === 'retry') retryTask(id, 1);
  if (k === 'first') doFirst(id);
  if (k === 're') rechooseMenu(id);
  if (k === 'rel') openRel(id);
  if (k === 'img') pickMedia({ id });
  if (k === 'tone') openMenu(under(el), [], 'tone' + id, tonesHTML(c));
  if (k === 'unpark') parkTask(id, false);
  if (k === 'came') cameTask(id);
  if (k === 'conv') openMenu(under(el), [{ i: 'task', t: '任务', f: () => convertNote(id, 'plan') }, { i: 'decision', t: '决策', f: () => convertNote(id, 'decision') }, { i: 'constraint', t: '约束', f: () => convertNote(id, 'constraint') }], 'conv' + id);
  if (k === 'more') cardMenu(id, under(el));
}

const cardAt = (x, y) => { const el = document.elementsFromPoint(x, y).find(q => !q.closest('.mate')), c = el && el.closest('.card'); return c ? c.dataset.id : null; };   // 小家伙可能正坐在卡片角上，透过它看

/* ---------- 换图标：项目、看板都能自己挑 ---------- */
const PICK = 'Folder Kanban Flask TestTube BookOpen DocumentText PenNib PresentationPlay Presentation2 Microphone Database Pie Chart2 Cpu CodeSquare Window Server Bug Rocket Verified ShieldCheck Sparkles Image Palette2 Camera Video MusicNote Gamepad Wallet Coins ShoppingBag Ticket Airplane Map MapPoint Bed Compass Globe Calendar Checklist CommentDots Users GraduationCap LanguageCircle HeartPulse Heart Home2 Coffee MoonSleep Leaf Fire Star Crown Flag'.split(' ');
function pickIcon(anchor, cur, set) {
  openPop({ key: 'icons', cls: 'icons', side: 'below', anchor, pick: set, html: PICK.map(n => `<button data-ic="${n}"${n === cur ? ' class="on"' : ''}>${icon(n)}</button>`).join('') });
}

/* --- 08b-rel.js --- */
/* =========================================================
   关系：一张卡和谁有关，用话说清楚，不用画线。
   要加一条：选“等它做完 / 参考它 / 让它等这张”，再从列表里挑，或者直接点白板上的那张卡
   ========================================================= */
/* 一句话说清一条关系 */
const relText = (rel, a, b) => ({ 依赖: `${b}依赖${a}`, 卡住: `${b}取决于${a}`, 影响: `${b}遵循${a}`, 依据: `${b}参考${a}`, 产出: `${a}产出${b}`, 补充: `${a}补充${b}`, 取代: `${b}取代${a}` }[rel] || `${a}与${b}相关`);   // a 在前，b 在后
const relLine = (s, e) => relText(e.rel, `「${what(s.cards[causeOf(e)])}」`, `「${what(s.cards[fruitOf(e)])}」`);
/* 分四组：它在等谁、谁在等它、它从哪来、它牵动谁 */
function relGroups(s, id) {
  const g = graphOf(s), w = (g.wait[id] || []).filter(x => x[0] !== '@'), h = g.held[id] || [], out = { wait: [], hold: [], up: [], down: [] }, had = new Set();
  const put = (k, x, e) => { if (had.has(k + x)) return; had.add(k + x); out[k].push({ id: x, e }); };
  for (const { e, id: x } of g.up[id] || []) put(w.includes(x) ? 'wait' : 'up', x, e);
  for (const x of w) if (!had.has('wait' + x)) put('wait', x, null);
  for (const { e, id: x } of g.down[id] || []) put(h.includes(x) ? 'hold' : 'down', x, e);
  return out;
}
const REL_H = { wait: '前置', hold: '后续', up: '来源', down: '影响' };
const relDesc = (s, k, r) => { const c = s.cards[r.id]; return k === 'wait' || k === 'hold' ? stateOf(s, r.id) : (r.e ? SAY_REL[r.e.rel][k === 'up' ? 0 : 1] : '') + (openTask(c) || c.look || c.doneLine || c.why ? ' · ' + (openTask(c) ? stateOf(s, r.id) : oneLine(firstSay(mdPlain(c.doneLine || c.look || c.why))[0], 28)) : ''); };
function relRows(s, id, on, cut = 99) {
  const G = relGroups(s, id);
  return Object.keys(REL_H).filter(k => G[k].length).map(k => `<h4>${REL_H[k]}<em>${G[k].length}</em></h4>${G[k].slice(0, cut).map(r => { const c = s.cards[r.id], bad = (k === 'wait') && troubleOf(s, c); return `<div class="rr${bad ? ' bad' : ''}${r.e && POP && POP.fresh === r.e.id ? ' fresh' : ''}" data-focus="${r.id}"><span class="rr-i" style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(c.title || oneLine(c.text, 40))}</b><small>${esc(relDesc(s, k, r))}</small></span>${on && r.e && !['产出', '取代'].includes(r.e.rel) ? `<button class="mini" data-unlink="${r.e.id}" title="解除关联">${icon('unlink')}</button>` : ''}</div>`; }).join('')}${G[k].length > cut ? `<p class="nt">其余 ${G[k].length - cut} 张</p>` : ''}`).join('');
}
/* 这张卡能加哪几种关系 */
const relVerbs = c => openTask(c) ? [['wait', '设为前置', '对方完成后执行此项'], ['ref', '设为参考', '执行此项时参考对方'], ['front', '设为后续', '此项完成后执行对方']] : [['give', ['decision', 'constraint', 'goal'].includes(c.kind) ? '作为依据' : '供其参考', '对方执行时将读取此卡片']];
const relFor = c => ['decision', 'constraint', 'goal'].includes(c.kind) ? '影响' : c.kind === 'note' ? '补充' : '依据';
function relCan(id, v) {
  const C = Object.values(S.cards), g = graphOf(S), had = new Set([...(g.up[id] || []), ...(g.down[id] || [])].map(x => x.id)), me = S.cards[id], a = agentOf(me);
  return C.filter(c => c.id !== id && !had.has(c.id) && (v === 'wait' ? (openTask(c) || isAsk(c)) && !reaches(S, c.id, id) : v === 'front' ? openTask(c) && c.status !== 'running' && !reaches(S, id, c.id) : v === 'ref' ? !openTask(c) && !isAsk(c) && c.kind !== 'goal' && c.kind !== 'assumption' && c.status !== 'superseded' : openTask(c)))
    .sort((x, y) => (v === 'ref' ? (y.kind === 'result') - (x.kind === 'result') || y.upd - x.upd : (y.status === 'running') - (x.status === 'running') || (agentOf(y) === a) - (agentOf(x) === a) || x.at - y.at));
}
function openRel(id, pick) {
  if (!V.cards[id] || BG) return;
  if (EDIT) commitEdit(); if (MODE === 'wall') { switchTo(B, { card: id, side: 130, done: () => openRel(id, pick) }); return; } reveal(id); if (!inView(id, 24)) focusCard(id, false, vpRect().width > 760 ? 150 : 0);
  if (!openPop({ key: 'rel' + id, cls: 'rels', side: 'side', anchor: { card: id }, rel: id, html: '<div class="rl"></div>' })) return;
  SEL = id; scheduleRender(); if (pick || (live() && !relN(V.cards[id]))) startPick(); else renderRel();
}
function startPick(v) { const c = S.cards[POP.rel]; if (!c || !live()) return renderRel(); POP.pick = v || relVerbs(c)[0][0]; POP.q = POP.q || ''; POP.can = new Set(relCan(c.id, POP.pick).map(x => x.id)); scheduleRender(); renderRel(); const i = $('#pop input'); if (i) i.focus({ preventScroll: true }); }
function renderRel() {
  if (!POP || !POP.rel) return; const id = POP.rel, c = V.cards[id], host = $('#pop .rl'); if (!c) return closePop(); if (!host) return;
  const hd = `<div class="pop-hd"><span class="pop-t">${icon(kindInfo(c)[0])}${esc(what(c))}</span><button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div>`;
  if (!POP.pick || !live()) {
    setHTML(host, `${hd}<div class="rl-b">${relRows(V, id, live(), 12) || none('rel', '暂无关联')}</div><div class="rl-ft">${live() ? `<button class="btn" data-relv="">${icon('plus')}添加关联</button>` : ''}<button class="btn" data-tale="${id}">${icon('rel')}上下游</button></div>`);
    return;
  }
  const vs = relVerbs(c), v = POP.pick, q = POP.q.trim().toLowerCase(), a = relCan(id, v).filter(x => !q || (x.title || x.text || '').toLowerCase().includes(q));
  if (!$('.rl-l', host)) { host._h = null; host.innerHTML = `${hd}<div class="rl-v"></div><label class="rl-q">${icon('find')}<input id="rl-q" placeholder="搜索，或直接点击白板中的卡片" autocomplete="off"></label><div class="rl-b rl-l"></div>`; $('#rl-q').value = POP.q; }
  setHTML($('.rl-v', host), `<div class="seg2">${vs.map(([k, t]) => `<button data-relv="${k}" class="${k === v ? 'on' : ''}">${t}</button>`).join('')}</div>${note(vs.find(x => x[0] === v)[2])}`);
  setHTML($('.rl-l', host), a.slice(0, 40).map(x => `<div class="rr" data-relto="${x.id}"><span class="rr-i" style="color:var(${kindVar(x)})">${icon(kindInfo(x)[0])}</span><span><b>${esc(x.title || oneLine(x.text, 40))}</b><small>${agentOf(x) ? esc(nameOf(agentOf(x))) + ' · ' : ''}${stateOf(S, x.id)}</small></span></div>`).join('') || none('find', q ? '未找到' : '没有可选的卡片'));
}
function relChoose(x) {
  const id = POP.rel, v = POP.pick, c = S.cards[id], y = S.cards[x]; if (!POP.can.has(x)) { say(y && ((v === 'wait' && reaches(S, x, id)) || (v === 'front' && reaches(S, id, x))) ? '无法添加：将形成循环依赖' : '此卡片不可选'); return; }
  const [a, b, rel] = v === 'wait' ? [id, x, '依赖'] : v === 'front' ? [x, id, '依赖'] : v === 'ref' ? [x, id, relFor(y)] : [id, x, relFor(c)];
  userLink(a, b, rel); Object.assign(POP, { pick: null, can: null, q: '', fresh: eid(a, b) }); scheduleRender(); renderRel(); say(relLine(S, S.edges[eid(a, b)]), true);
}
