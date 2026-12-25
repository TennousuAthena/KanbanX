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
