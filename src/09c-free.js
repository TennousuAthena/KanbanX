/* =========================================================
   便签：想放哪就放哪。
   别的卡位置有含义，拖动等于下指令；便签只是贴在那里，所以不归位、不吸附，也不猜你的意思。
   跟着指针走的时候只写这张便签自己的位置，不等整页重画；松手才记一条事件
   ========================================================= */
const NOTE_W = [140, 960], tenth = v => Math.round(v * 10) / 10;
/* 叠放次序：最后动过的在上面。换算成 z-index，每十分之一秒一档，从 2026-12-01 数起 */
const noteZ = c => c.kind === 'note' && c.free ? String(10 + clamp(Math.floor(((c.z || c.at || 0) - 17960832e5) / 100), 0, 2e9)) : '';
/* 贴在哪条工作线的范围里，就由那个 agent 读；目标列、决策行和纸外面的，所有 agent 都读 */
const readerAt = (x, y) => { const k = last(AGENT_IDS); return !k || x < LX - 20 || y > LB[k].y + LB[k].h + LGAP * 2 ? null : nearAgent(y); };
const readerZh = a => a ? `将由「${nameOf(a)}」读取` : '所有 agent 均将读取';

/* 直接写位置。S 里也一起改：拖到一半别处要重新排版时，它不会被拉回去；松手或取消时再还原，由事件说了算 */
function putNote(id, x, y, w) {
  const c = S.cards[id], el = EL[id]; if (!c || !el) return; x = tenth(x); y = tenth(y);
  c.free = true; c.x = x; c.y = y; if (w) c.w = w;
  const p = POS[id] || (POS[id] = { w: w || cardW(c) }), v = VIS[id] || (VIS[id] = {}); p.x = v.x = x; p.y = v.y = y; delete p.in;
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${el._tilt ? ' rotate(var(--tilt))' : ''}`; if (el._p !== t) { el.style.transform = t; el._p = t; }
}
const unput = (id, was) => { const c = S.cards[id]; if (!c) return; for (const k of ['free', 'x', 'y', 'w']) if (was[k] === undefined) delete c[k]; else c[k] = was[k]; };
const putWas = c => ({ free: c.free, x: c.x, y: c.y, w: c.w });

/* ---------- 拖动 ---------- */
let DRAGGED = false;   // 这一下是拖，不是点：松手时手底下可能正好是个链接，别打开它
function startFree() {
  const d = DRAG, c = S.cards[d.id], el = EL[d.id]; if (!c || !el) { DRAG = null; return; }
  flushNudge(); offerOff(); tipHide(); closePop(); clearTimeout(HOLD); clearTimeout(HOVT); HOV = null; camAnim = null;
  d.moved = d.free = DRAGGED = true; d.t = performance.now(); d.was = putWas(c); d.at = { x: VIS[d.id].x, y: VIS[d.id].y, tf: el.style.transform }; d.w = c.free ? 0 : POS[d.id].w;   // 从目标列里拖出来，宽度照旧
  d.tied = Object.values(S.edges).some(x => x.from === d.id || x.to === d.id);
  try { vp().setPointerCapture(d.pid); } catch (e) { /* 手指已经抬起来了 */ }
  if (d.touch && navigator.vibrate) navigator.vibrate(12);
  el.classList.add('lifted'); el._cls = ''; $('#app').classList.add('moving'); renderToolbar(); placeFree();
}
function placeFree() {
  const d = DRAG, p = worldOf(d.cx, d.cy); if (!!d.alt !== !!d.twin) twinOn(d, d.alt);
  putNote(d.id, p.x - d.gx, p.y - d.gy, d.w); if (d.tied) edgesDirty = true;
}
/* 按着 ⌥ 拖是复制：原来那张在原处留个样子 */
function twinOn(d, on) {
  if (!on) { d.twin.remove(); d.twin = null; return; }
  const g = d.twin = EL[d.id].cloneNode(true); g.classList.remove('lifted', 'sel'); delete g.dataset.id; g.style.transform = d.at.tf; g.style.pointerEvents = 'none'; g.style.zIndex = noteZ(S.cards[d.id]); EL[d.id].before(g);
}
function endFree(d, ok) {
  const id = d.id, c = S.cards[id], el = EL[id], copy = !!d.twin; $('#app').classList.remove('moving'); if (copy) { d.twin.remove(); d.twin = null; }
  if (el) { el.classList.remove('lifted'); el._cls = ''; } scheduleRender(); if (!c || !el) return;
  const to = { x: c.x, y: c.y }, far = Math.hypot(to.x - d.at.x, to.y - d.at.y) * CAM.z; unput(id, d.was);
  if (!ok || far < 1) { relayout(); return; }   // 取消：自己滑回原处
  if (copy) { relayout(); el.style.transform = d.at.tf; el._p = d.at.tf; VIS[id] = { x: d.at.x, y: d.at.y }; copyNote(id, to); return; }
  const a0 = c.agent || null, a = readerAt(to.x + POS[id].w / 2, to.y + nh(id) / 2);
  moveCard(id, { ...to, agent: a, z: Date.now(), ...(d.w ? { w: d.w } : {}) }, '移动便签'); SEL = id;
  if (a !== a0 && AGENT_IDS.length > 1) say(readerZh(a), true); offer(id);
}
/* 复制一张。给了位置就放在那里，没给就错开一点 */
function copyNote(id, at) {
  const c = S.cards[id], n = uid('u'), p = POS[id] || c, x = at ? at.x : tenth(p.x + 28), y = at ? at.y : tenth(p.y + 28), { v, hist, ack, by, upd, lane, suggest, ...rest } = clone(c), w = c.free ? c.w : p.w;
  const card = { ...rest, id: n, free: true, x, y, z: Date.now(), agent: readerAt(x + p.w / 2, y + nh(id) / 2), edited: { at: Date.now(), fields: ['new'] } }; if (w) card.w = w; else delete card.w;
  emit({ type: 'place', by: 'user', card }); let snap = null;
  did('复制便签', () => { snap = snapshot(n); emit({ type: 'remove', by: 'user', id: n }); }, () => emit({ type: 'restore', by: 'user', ...snap }));
  SEL = n; renderAll(); if (at && EL[n]) EL[n].getAnimations().forEach(x => x.finish()); say('已复制', true); return n;   // 是拖出来的那张，已经在手底下了，不再冒一次
}
function noteTop(id) { const c = S.cards[id]; if (!c || !c.free) return; moveCard(id, { ...placeNow(id), z: Date.now() }, '置于顶层'); say('已置于顶层', true); }

/* ---------- 方向键微调：一口气按的几下，算一次 ---------- */
let NUDGE = null;
function nudgeNote(id, dx, dy) {
  const c = S.cards[id], p = POS[id]; if (!c || !p) return; if (NUDGE && NUDGE.id !== id) flushNudge(); offerOff();
  const n = NUDGE || (NUDGE = { id, b: B, was: putWas(c), w: c.free ? 0 : p.w, x: p.x, y: p.y }); n.x = tenth(n.x + dx); n.y = tenth(n.y + dy); putNote(id, n.x, n.y, n.w); if (LINES || HOV) edgesDirty = true;
  clearTimeout(n.tm); n.tm = setTimeout(flushNudge, 700);
}
function flushNudge() {
  const n = NUDGE; if (!n) return; NUDGE = null; clearTimeout(n.tm); if (BOARDS[n.b.id] !== n.b) return;
  inBoard(n.b, () => { if (!S.cards[n.id]) return; unput(n.id, n.was); moveCard(n.id, { x: n.x, y: n.y, agent: readerAt(n.x + POS[n.id].w / 2, n.y + nh(n.id) / 2), ...(n.w ? { w: n.w } : {}) }, '移动便签'); });
}

/* ---------- 改宽：右下角的手柄。高度跟着内容走 ---------- */
let RZ = null, NHOV = [];   // 正在改宽的；鼠标指着哪块看板的哪张便签
function placeGrip() {
  const g = $('#nrz'), fit = id => { const c = id && S.cards[id]; return c && c.kind === 'note' && c.free ? id : null; }, on = live() && MODE === 'board' && !LENS && !EDIT && !TOUR && !(DRAG && DRAG.moved) && CAM.z >= 0.45, id = on ? RZ ? RZ.id : NHOV[0] === B && fit(NHOV[1]) || fit(SEL) : null, b = id && anchorRect({ card: id });
  if (g.hidden !== !b) g.hidden = !b; if (!b) return; g._id = id;
  const t = `translate(${(b.x + b.w).toFixed(1)}px,${(b.y + b.h).toFixed(1)}px)`; if (g._t !== t) { g.style.transform = t; g._t = t; }
}
function widen(id, w) {
  const c = S.cards[id], el = EL[id]; if (!c || !el) return; if (w) c.w = w; else delete c.w; w = cardW(c);
  if (el._w !== w) { el.style.width = w + 'px'; el._w = w; POS[id].w = w; measure([id]); edgesDirty = true; }
}
function gripStart(e) {
  const id = $('#nrz')._id, c = S.cards[id]; if (!c || e.button) return; e.preventDefault(); e.stopPropagation(); flushNudge(); offerOff(); closePop(); tipHide();
  RZ = { id, sx: e.clientX, w0: POS[id].w, was: putWas(c), t: performance.now() }; PRESS = performance.now(); e.currentTarget.setPointerCapture(e.pointerId); $('#app').classList.add('sizing');
}
function gripMove(e) { if (!RZ) return; const w = clamp(Math.round(RZ.w0 + (e.clientX - RZ.sx) / CAM.z), ...NOTE_W); if (w !== RZ.w) { RZ.w = w; widen(RZ.id, w); } }
function gripEnd(ok) {
  const z = RZ; if (!z) return; RZ = null; $('#app').classList.remove('sizing'); setTimeout(() => { PRESS = 0; }, 0); if (!S.cards[z.id]) return;
  unput(z.id, z.was); if (!ok || !z.w || z.w === z.w0) { widen(z.id, z.was.w); relayout(); return; }
  moveCard(z.id, { ...placeNow(z.id), w: z.w }, '调整宽度'); SEL = z.id;
}
function gripAuto() { const id = $('#nrz')._id, c = S.cards[id]; if (!c || !c.w) return; moveCard(id, { ...placeNow(id), w: null }, '恢复宽度'); say('已恢复自动宽度', true); }

/* ---------- 松手后的建议：压在一张卡或一个“＋”上，可能是想附加、想转成任务。只问一句，不替你做 ---------- */
let OFFER = null;
function offer(id) {
  offerOff(); const c = S.cards[id], n = box(id); if (!c || !n || !(c.text || (c.media || []).length)) return;
  const lap = b => Math.max(0, Math.min(n.x + n.w, b.x + b.w) - Math.max(n.x, b.x)) * Math.max(0, Math.min(n.y + n.h, b.y + b.h) - Math.max(n.y, b.y)) / Math.min(n.w * n.h, b.w * b.h), L = [];
  for (const x in V.cards) { if (x === id || V.cards[x].kind === 'note' || !EL[x] || B.fl.by[x]) continue; const b = box(x), k = b ? lap(b) : 0; if (k >= 0.5) L.push({ k, to: x }); }
  if (c.text) for (const a of ALL_LANES) if (!FEL[a].tile.hidden) { const k = lap(TILE[a]); if (k >= 0.5) L.push({ k, lane: a, kind: LANE_DEF[a].kind }); }
  const near = boardAt(toU((n.x + n.w / 2) * CAM.z + CAM.x, (n.y + n.h / 2) * CAM.z + CAM.y)), o = near && near !== B ? { away: near } : L.sort((p, q) => q.k - p.k)[0]; if (!o) return; const T = o.to && S.cards[o.to], who = T && agentOf(T);   // 整张都到旁边那块看板上了，问的是要不要归过去
  const t = o.away ? `移动到「${near.name}」` : T ? `附加到「${what(T)}」` : { plan: `转为「${nameOf(o.lane)}」的任务`, decision: '转为决策', constraint: '转为约束' }[o.kind], why = o.away ? '便签将归入该看板' : T ? who ? `${nameOf(who)}执行时将读取` : '显示在该卡片中' : '便签将移入该工作线';
  OFFER = { ...o, id, b: B }; const el = $('#nsg'); el.innerHTML = `<button title="${esc(t)}" data-why="${esc(why)}">${icon(o.away ? 'send' : T ? 'mind' : { plan: 'task', decision: 'decision', constraint: 'constraint' }[o.kind])}<span>${esc(t)}</span></button>`; el.hidden = false; el._t = ''; placeOffer();
  if (!CALM) el.animate([{ opacity: 0, translate: '0 -4px' }, { opacity: 1, translate: '0 0' }], { duration: 160, easing: 'ease-out' }); offerWait(5200);
}
const offerWait = ms => { if (!OFFER) return; clearTimeout(OFFER.tm); if (ms) OFFER.tm = setTimeout(() => offerOff(true), ms); };
function offerOff(slow) {
  const o = OFFER, el = $('#nsg'); if (!o) return; OFFER = null; clearTimeout(o.tm); if (!slow || CALM) { el.hidden = true; return; }
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); setTimeout(() => { el.getAnimations().forEach(x => x.cancel()); if (!OFFER) el.hidden = true; }, 180);
}
function offerDo() { const o = OFFER; offerOff(); if (!o || !S.cards[o.id] || !live()) return; if (SEL === o.id) SEL = null; if (o.away) sendCard(o.id, o.away); else if (o.to) { if (S.cards[o.to]) stickNote(o.id, o.to); } else convertNote(o.id, o.kind, o.lane); }
function placeOffer() {
  if (!OFFER) return; const b = box(OFFER.id), el = $('#nsg'); if (!b || OFFER.b !== B || LENS || MODE !== 'board' || (DRAG && DRAG.moved)) { offerOff(); return; }
  const r = vpRect(), w = el.offsetWidth, h = el.offsetHeight, x = clamp((b.x + b.w / 2) * CAM.z + CAM.x - w / 2, 8, Math.max(8, r.width - w - 8)); let y = (b.y + b.h) * CAM.z + CAM.y + 12; if (y + h > r.height - 72) y = clamp(b.y * CAM.z + CAM.y - h - 68, 8, r.height - h - 72);
  const t = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (el._t !== t) { el.style.transform = t; el._t = t; }
}

/* ---------- 双击：以指针为中心放大 ---------- */
/* 比 ⌘+ 走得远：全貌 → 看得清 → 看得细，再双击回到全貌。指针下面的那一点不动 */
const ZSTOP = [1, 2];
function zoomInAt(cx, cy, out) {
  if (!STARTED || LENS) return; const r = vpRect(), px = cx - r.left, py = cy - r.top;
  if (MODE === 'wall') { const p = toU(px, py); if (!out) switchTo(boardAt(p) || nearest(p), { fit: true }); return; }
  const a = camAnim && !camAnim.wall ? camAnim.t : CAM, f = fitCam(), z = out ? ZSTOP.filter(s => s < a.z / 1.15).pop() : ZSTOP.find(s => s > a.z * 1.15);
  if (out && a.z <= f.z * 1.04) { goWall(); return; } if (!z || (out && z < f.z * 1.12)) { flyTo(f, 320); return; }
  flyTo({ z, x: px - (px - a.x) / a.z * z, y: py - (py - a.y) / a.z * z }, 240, { zoom: true });
}

/* ---------- 新建：右键、按 N、从左边拖出来 ---------- */
/* pt 是看板坐标，不给就在视野中间。带了文字就直接贴上，不带就打开来写 */
function newNoteAt(pt, text) {
  if (!live() || MODE === 'wall') return null; if (!text) { newCard('note', pt || {}); return null; }
  const id = uid('u'), r = vpRect(), x = tenth((pt ? pt.x : (r.width / 2 - CAM.x) / CAM.z) - 113), y = tenth((pt ? pt.y : (r.height * 0.42 - CAM.y) / CAM.z) - 30); let snap = null;
  emit({ type: 'place', by: 'user', card: { id, kind: 'note', free: true, x, y, z: Date.now(), text, short: shortT(mdPlain(text), 12), agent: readerAt(x + 113, y + 30), edited: { at: Date.now(), fields: ['new'] } } });
  did('新建便签', () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap })); SEL = id; say('已添加', true); return id;
}
const noteSpot = () => PTR && MODE === 'board' ? { x: (PTR.x - CAM.x) / CAM.z, y: (PTR.y - CAM.y) / CAM.z } : null;
/* 选文件。o 是 { id } 加进这张，或 { x, y } 在那里新建 */
function pickMedia(o) {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => { if (i.files.length) addMedia([...i.files], o); }; i.click();
}
/* 菜单里的“粘贴”。网页自己读剪贴板要先得到允许；读不到就请用户按 ⌘V，那条路一直通 */
async function pasteAt(pt) {
  const files = []; let text = '';
  try {
    if (HOSTED) { const p = await claude.use('paste'); if (!p) throw 0; const r = await p.read(); if (r.image) files.push(new File([r.image], '粘贴的图片.png', { type: r.image.type || 'image/png' })); else text = r.text || ''; }
    else for (const it of await navigator.clipboard.read()) { const m = it.types.find(t => t.startsWith('image/')); if (m) files.push(new File([await it.getType(m)], '粘贴的图片.' + m.slice(6).replace(/\+.*/, ''), { type: m })); else if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text(); }
  } catch (e) { say(e && e.code === 'empty' ? '剪贴板为空' : `无法读取剪贴板，请使用 ${/Mac|iP/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'} 粘贴`); return; }
  if (files.length) addMedia(files, { x: pt.x, y: pt.y }); else if (text.trim()) newNoteAt(pt, text.trim()); else say('剪贴板为空');
}
/* 左边的“便签”按住拖出来：手里先拿着一张空的，放下就在那里写 */
function bindFree() {
  const b = $('#palette [data-new=note]'), g = $('#nrz'), s = $('#nsg'); let last1 = 0;
  b.addEventListener('pointerdown', e => {
    if (e.button || !live()) return; const sx = e.clientX, sy = e.clientY, id = e.pointerId; let el = null;
    const mv = ev => { if (!el) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; tipHide(); closePop(); el = document.createElement('i'); el.className = 'nt-ghost'; el.style.cssText = `width:${226 * CAM.z}px;height:${92 * CAM.z}px;border-radius:${13 * CAM.z}px`; document.body.append(el); $('#app').classList.add('moving'); } el.style.transform = `translate(${ev.clientX - 113 * CAM.z}px,${ev.clientY - 30 * CAM.z}px)`; };
    const up = ev => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); removeEventListener('keydown', esc1, true); if (!el) return; el.remove(); last1 = performance.now(); $('#app').classList.remove('moving'); const t = document.elementFromPoint(ev.clientX, ev.clientY); if (ev.type === 'pointerup' && t && t.closest('#viewport') && !t.closest('#palette, #zoombar, #timeline, #minimap')) newNoteAt(worldOf(ev.clientX, ev.clientY)); };
    const esc1 = ev => { if (ev.key === 'Escape' && el) { ev.preventDefault(); ev.stopPropagation(); up({ type: 'cancel', clientX: 0, clientY: 0 }); } };
    b.setPointerCapture(id); b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); addEventListener('keydown', esc1, true);
  });
  b.addEventListener('click', e => { if (performance.now() - last1 < 400) { e.stopPropagation(); e.preventDefault(); } }, true);   // 刚拖完，松手那一下不算点击
  g.addEventListener('pointerdown', gripStart); g.addEventListener('pointermove', gripMove); g.addEventListener('pointerup', () => gripEnd(true)); g.addEventListener('pointercancel', () => gripEnd(false)); g.addEventListener('dblclick', gripAuto);
  addEventListener('pointerdown', () => { DRAGGED = false; }, true);
  addEventListener('click', e => { if (DRAGGED && e.detail && e.target.closest && e.target.closest('#viewport')) { e.stopPropagation(); e.preventDefault(); } DRAGGED = false; }, true);   // 键盘按出来的 detail 是 0，照常放行
  vp().addEventListener('dragstart', e => e.preventDefault());   // 图片和链接自带的那种拖动会把指针抢走
  addEventListener('pagehide', flushNudge, true);
  s.addEventListener('click', offerDo); s.addEventListener('pointerenter', () => offerWait(0)); s.addEventListener('pointerleave', () => offerWait(1800));
}

/* ---------- 颜色 ---------- */
const tonesHTML = c => `<div class="nt-tones">${N_TONES.map(([k, t]) => `<button data-ntone="${k}" class="${(c.tone || '') === k ? 'on' : ''}" title="${t}" aria-label="${t}"></button>`).join('')}</div>`;
const toneTo = (id, k) => { if (S.cards[id]) noteTone(id, k || ''); };
