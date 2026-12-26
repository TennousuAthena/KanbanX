/* --- 09-interact.js --- */
/* =========================================================
   第 6 部分：鼠标、键盘、触屏，和主循环
   ========================================================= */
const isTyping = () => { const a = document.activeElement; return !!a && ((/^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'range') || a.isContentEditable); };
function relayout() { needLayout = false; POS = layout(view()); B.box = contentBox(true); seatPlus(); renderFrames(); edgesDirty = true; minimapDirty = true; }

function cardAct(b) {
  const { act: k, id, v } = b.dataset;
  if (!live() || !S.cards[id]) return;
  if (k === 'thread') {
    const p = b.dataset.whole ? null : b.closest('[data-p]');
    if (b.closest('#drawer') && !inView(id)) focusCard(id, false, 130);
    openThread({ card: id, part: p && p.dataset.p, label: p && p.dataset.pl, el: p });
  }
  if (k === 'edit') startEdit(id);
  if (k === 'answer') userAnswer(id, +b.dataset.opt);
  if (k === 'delegate') userAnswer(id, recOf(S.cards[id]));
  if (k === 'assume') userAssume(id, v === '1');
  if (k === 'review') userReview(id, v);
  if (k === 'sg') userSuggest(id, v === '1');
  if (k === 'impact') resolveImpact(id, v);
  if (k === 'pause') pauseTask(id);
  if (k === 'resume') resumeTask(id);
  if (k === 'nudge') nudgeTask(id, v);
  if (k === 'got') gotItem(id, +v);
  if (k === 'gave') { if (v === '1') gaveNeed(id); else openThread({ card: id, ph: '请说明无法提供的原因，或可行的替代方案' }); }
  if (k === 'came') { if (v === '1') cameTask(id); else openThread({ card: id, ph: '希望采用什么方案？' }); }
  if (k === 'unpark') parkTask(id, false);
  if (k === 'unmind') unmind(id);
  if (k === 'heard') { const c = S.cards[id], go = o => emit({ type: 'update', by: 'user', id, op: 'heard', patch: { owner: o, okd: null } }), who = c.by; go(who); did('更正来源', () => go('user'), () => go(who)); say(`已更正为由${nameOf(who)}决定`); return; }
  if (k === 'okd') { const was = S.cards[id].okd || null, go = x => emit({ type: 'okd', by: 'user', id, v: x }), t = Date.now(); if (v === 'swap') { rechooseMenu(id); return; } go(t); did('复核', () => go(was), () => go(t)); if (v === 'no') openThread({ card: id, ph: '如何调整？' }); else say('按此执行', true); }
  if (k === 'retry') { if (v === 'tell') openThread({ card: id, ph: '希望如何调整？' }); else retryTask(id, v); }
}
function laneAct(k, lane) {
  if (!live()) return;
  if (k === 'agent') addAgent();
  if (k === 'pause') pauseAgent(lane);
  if (k === 'add') newCard(lane === 'anchor' && !Object.values(S.cards).some(c => c.kind === 'goal') ? 'goal' : LANE_DEF[lane].kind, { lane });
  if (k === 'comment') {
    const h = FEL[lane].hd.getBoundingClientRect(), r = vpRect();
    if (h.left < r.left + 60 || h.top < r.top || h.left > r.right - 200 || h.top > r.bottom - 160) flyLane(lane);
    openThread({ lane });
  }
}
function switchAct(b) {
  const k = b.dataset.sw, t = BOARDS[b.dataset.swb], p = PROJECTS.find(x => x.id === b.dataset.p);
  if (k === 'go') switchTo(t);
  if (k === 'wall') goWall(); if (k === 'st') openStance();
  if (k === 'proj') addProj();
  if (k === 'tpl') { SW.tpl = SW.tpl === p.id ? null : p.id; renderSwitch(); }
  if (k === 'new') addBoard(p, b.dataset.t);
  if (k === 'ren') renameBoard(t, $('.sw-nm>span', b.closest('.sw-b')));
  if (k === 'del') delBoard(t);
}
let THEME = '';
function setTheme(t) { THEME = t; document.documentElement.dataset.theme = t; $('#btn-theme').innerHTML = icon(t === 'dark' ? 'sun' : 'moon'); CSSV = {}; minimapDirty = true; if (SW) renderSwitch(); }

/* ---------- 接住系统的缩放：⌘+ ⌘− ⌘0、触控板捏合。放大缩小的是白板，网页自己不动 ---------- */
let PTR = null;                 // 鼠标指着画布的哪里；不在画布上就是 null
let ZT = 0, ZFROM = '';         // 上一次缩放按键的时间，和按下时在墙上还是在看板里
/* 围着哪里放大：正在改或评论的卡、鼠标指着的地方、选中的卡，都没有就是正中 */
function zoomFocus() {
  const r = vpRect(), on = id => { const b = id && anchorRect({ card: id }); return b && b.x + b.w > 0 && b.y + b.h > 0 && b.x < r.width && b.y < r.height ? { x: clamp(b.x + b.w / 2, 0, r.width), y: clamp(b.y + b.h / 2, 0, r.height) } : null; };
  return on(EDIT ? EDIT.id : POP && POP.anchor.card) || PTR || on(SEL) || { x: r.width / 2, y: r.height / 2 };
}
/* 一档一停，每一档都对得齐：全部看板 ↔ 看板全貌 ↔ 100% ↔ 更近。held 是按住不放，不越过看板的边界 */
function zoomStep(d, held) {
  if (!STARTED) return;
  if (MODE === 'wall') {
    if (held) return;
    if (d > 0) switchTo(PTR && boardAt(toU(PTR.x, PTR.y)) || B, { fit: true }); else flyTo(wallCam(), 320, { wall: true, done: () => labelScale(WALL.z) });
    return;
  }
  const a = camAnim && !camAnim.wall ? camAnim.t : CAM, f = fitCam(), busy = !!EDIT || isTyping(), low = busy ? Math.max(f.z, 0.5) : f.z;
  if (d < 0 && a.z <= low * 1.04) { if (!held && !busy) goWall(); return; }          // 已经是全貌，再缩就是全部看板
  let z = d ? a.z * (d > 0 ? 1.25 : 0.8) : 1;
  if (d < 0 && z < f.z * 1.12 && !busy) { flyTo(f, 260); return; }
  if (d && Math.abs(Math.log(a.z)) > 0.02 && ((a.z - 1) * (z - 1) < 0 || Math.abs(Math.log(z)) < 0.12)) z = 1;   // 到 100% 附近就停在 100%
  z = d > 0 ? Math.max(a.z, Math.min(z, 2.2)) : d < 0 ? Math.max(z, low) : z;
  const p = zoomFocus(); flyTo({ z, x: p.x - (p.x - a.x) / a.z * z, y: p.y - (p.y - a.y) / a.z * z }, 220, { zoom: true });
}
function zoomKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.normalize('NFKC'), d = k === '+' || k === '=' ? 1 : k === '-' || k === '_' ? -1 : k === '0' ? 0 : null; if (d === null) return;
  // 网页自己被放大过（像素比不是整数）时，⌘0 也放行给浏览器，把网页一起恢复
  if (d || !(devicePixelRatio % 1 || devicePixelRatio > 2)) e.preventDefault();
  e.stopPropagation(); if (LENS || HELP) return;
  const n = performance.now(); if (!e.repeat) ZFROM = MODE;
  if (e.repeat && (!d || n - ZT < 130 || ZFROM === 'wall')) return;   // 从墙上按住不放：进了看板就停，不一路冲到底
  ZT = n; zoomStep(d, e.repeat);
}

/* ---------- 绑定 ---------- */
function bindUI() {
  bindTips();
  const V_ = vp(), IGN = 'button, input, textarea, a, [data-act], [data-edge], [data-file], [contenteditable=true]';
  const chrome = t => t.closest && t.closest('#zoombar, #timeline, #minimap, #toasts, #history-banner, #ctb, #pop, #say, #palette, #lens, #start, #away, #tour, #nrz, #nsg');
  let PAN = null, GZ = null, SPACE = false, TAP = { k: '', t: 0, x: 0, y: 0 }, PINCH = null, HELD = 0;
  bindFree();
  const PTS = new Map();
  /* 隔多久按事件发生的时刻算，不按处理到它的时刻：页面正忙时，双击也不会被当成两次单击 */
  const tap = (k, e) => { const n = e.timeStamp, x = e.clientX, y = e.clientY, d = TAP.k === k && n - TAP.t < (e.pointerType === 'touch' ? 380 : 500) && Math.hypot(x - TAP.x, y - TAP.y) < 26; TAP = { k: d ? '' : k, t: n, x, y }; return d; };   // 返回 true 表示这是双击的第二下；两下离得远，是点了两处
  const pinch = () => { const [a, b] = [...PTS.values()], r = vpRect(); return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }; };
  new ResizeObserver(() => {
    const fit = VPR && STARTED && MODE === 'board' && !camAnim && !EDIT && !POP && isFit();   // 窗口变大小、右栏开合：原来看的是全貌，就还是全貌
    VPR = null; wallLayout(); minimapDirty = true; if (LENS) renderLens();
    if (MODE === 'wall') { labelScale(WALL.z); flyTo(wallCam(), 260, { wall: true }); } else if (fit) { Object.assign(CAM, fitCam()); applyCam(true); }
  }).observe(V_);

  // 松手后自己摆正：缩小到底就回到全部看板正中；从墙上一路放大进来的，停在看板全貌
  let SNAP = 0;
  const snap = () => { clearTimeout(SNAP); SNAP = setTimeout(() => {
    if (camAnim || TD) return;
    if (MODE === 'wall') { if (U.z < WALL.z * 1.15) flyTo(wallCam(), 420, { wall: true, done: () => labelScale(WALL.z) }); }
    else if (CAME) { const f = fitCam(); if (CAM.z < f.z * 1.3) flyTo(f, 420); }
    CAME = false;
  }, 170); };
  const mid = () => { const r = vpRect(); return { x: r.width / 2, y: r.height / 2 }; }, pinchBy = e => Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.009));
  addEventListener('keydown', zoomKey, true);   // 抢在输入框和别的快捷键前面
  // 触控板捏合在网页里是“按着 Ctrl 的滚轮”。在左栏、顶栏、弹层上捏合，缩放的也是白板
  addEventListener('wheel', e => {
    if (!e.ctrlKey) return; e.preventDefault();
    if (STARTED && !e.target.closest('#viewport')) { const p = mid(); zoomAt(p.x, p.y, CAM.z * pinchBy(e)); snap(); }
  }, { passive: false, capture: true });
  V_.addEventListener('wheel', e => {
    if (e.target.closest('#lens')) return;   // 视角里正常上下滚
    if (!e.ctrlKey && e.target.closest('.th-list, #pop textarea')) return;
    e.preventDefault();
    if (!e.ctrlKey && e.target.closest('#pop')) return;
    const r = vpRect(); tipOff();
    if (e.ctrlKey || e.metaKey) { if (GZ === null) zoomAt(e.clientX - r.left, e.clientY - r.top, CAM.z * pinchBy(e)); snap(); }
    else { camAnim = null; CAM.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; CAM.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY; applyCam(); }
  }, { passive: false });
  // Safari 的捏合是另一套事件，整个网页都接
  const gAt = e => { const r = vpRect(), x = e.clientX - r.left, y = e.clientY - r.top; return x >= 0 && y >= 0 && x <= r.width && y <= r.height ? { x, y } : mid(); };
  document.addEventListener('gesturestart', e => { e.preventDefault(); GZ = CAM.z; });
  document.addEventListener('gesturechange', e => { e.preventDefault(); if (!STARTED) return; const p = gAt(e), b = B; zoomAt(p.x, p.y, GZ * e.scale); if (B !== b) GZ = CAM.z / e.scale; });   // 缩放途中换了看板，基准也跟着换
  document.addEventListener('gestureend', e => { e.preventDefault(); GZ = null; snap(); });
  V_.addEventListener('scroll', () => { V_.scrollTop = 0; V_.scrollLeft = 0; });   // 输入时浏览器会想滚动画布，拦住

  V_.addEventListener('pointerdown', e => {
    const t = e.target;
    if (e.pointerType === 'touch' && !chrome(t)) {
      PTS.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (PTS.size === 2) { if (DRAG && DRAG.moved) endDrag(false); clearTimeout(HOLD); DRAG = PAN = null; if (TD) { const d = TD; TD = null; dropSheet(d, true); } PINCH = { ...pinch(), z: CAM.z, b: B }; return; }
    }
    if ((e.button !== 0 && e.button !== 1) || (e.ctrlKey && e.button === 0) || chrome(t)) return;
    const cardEl = t.closest('.card'), id = cardEl && cardEl.dataset.id, sh = t.closest('.sheet'), nm = t.closest('[data-nm]');
    if (DRAG && DRAG.moved) { endDrag(false); return; }
    if (POP && POP.can && id && id !== POP.rel) { e.preventDefault(); PRESS = performance.now(); PICKED = id; return; }   // 正在挑“和谁有关”：点哪张就是哪张
    if (POP) { POP_CLOSED = { key: POP.key, t: performance.now() }; closePop(); } flushNudge(); offerOff();
    if (EDIT) {
      if (id === EDIT.id) { const g = t.closest('.grip'); if (g) gripDown(e, g); return; }
      commitEdit();
    }
    PRESS = performance.now();
    // 便签上哪儿都能抓：按在链接、勾选框、图片上也一样，拖了就是拖，没拖才算点它
    const nt = !!cardEl && !!S.cards[id] && S.cards[id].kind === 'note', ctl = t.closest(IGN);
    if (!SPACE && e.button === 0 && ctl && !(nt && !t.closest('input:not([type=checkbox]), textarea, audio, [contenteditable=true]'))) return;
    if (MODE === 'wall' && sh && !nm && !SPACE && e.button === 0) { const b = BOARDS[sh.dataset.b]; TD = { b, sx: e.clientX, sy: e.clientY, px: b.P.x, py: b.P.y, moved: false, over: null }; return; }
    if (cardEl && !SPACE && e.button === 0 && VIS[id]) {
      const f = t.closest('[data-f]'), m = t.closest('[data-m]'), tapped = { id, field: f && f.dataset.f, m: m && m.dataset.m, ctl: !!ctl && !m }, touch = e.pointerType === 'touch' && !(nt && SEL === id), w = worldOf(e.clientX, e.clientY);   // 触屏上，选中的便签直接就能拖，不用再按住等
      if (nt && t.closest('video') && e.clientY > t.getBoundingClientRect().bottom - 44) return;   // 拖的是进度条，不是便签
      if (canDrag(S.cards[id])) {
        DRAG = { ...tapped, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, gx: w.x - VIS[id].x, gy: w.y - VIS[id].y, moved: false, touch, pid: e.pointerId, alt: e.altKey };
        clearTimeout(HOLD); if (touch) HOLD = setTimeout(() => { if (DRAG && DRAG.id === id && !DRAG.moved) startDrag(); }, 380);
        return;
      }
      PAN = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, card: tapped }; camAnim = null; return;   // 拖不动的卡（问题、假设、目标），拖它就是挪画布
    }
    const lt = t.closest('[data-lt]');
    PAN = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, lt: lt && lt.dataset.lt, nm: nm && nm.dataset.nm, sh: sh && sh.dataset.b };
    camAnim = null; V_.classList.add('panning');
    // 触屏没有右键：在空白处按住不动，出同一个菜单
    if (e.pointerType === 'touch' && MODE === 'board' && live() && !PAN.lt && !PAN.nm && (!PAN.sh || BOARDS[PAN.sh] === B)) { clearTimeout(HOLD); HOLD = setTimeout(() => { if (!PAN || PAN.moved || PTS.size > 1) return; PAN = null; V_.classList.remove('panning'); HELD = performance.now(); if (navigator.vibrate) navigator.vibrate(12); newMenu(worldOf(e.clientX, e.clientY)); }, 480); }
  });
  V_.addEventListener('pointermove', e => {
    { const r = vpRect(); PTR = e.pointerType === 'mouse' && !chrome(e.target) ? { x: e.clientX - r.left, y: e.clientY - r.top } : null; }
    if (PTS.has(e.pointerId)) PTS.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (PINCH) {
      if (PTS.size < 2) return;
      const p = pinch(); CAM.x += p.x - PINCH.x; CAM.y += p.y - PINCH.y; PINCH.x = p.x; PINCH.y = p.y;
      zoomAt(p.x, p.y, PINCH.z * p.d / PINCH.d); if (B !== PINCH.b) { PINCH.z = CAM.z * PINCH.d / p.d; PINCH.b = B; } return;
    }
    if (TD) {
      if (!TD.moved) { if (Math.hypot(e.clientX - TD.sx, e.clientY - TD.sy) < 6) return; TD.moved = true; tipOff(); V_.setPointerCapture(e.pointerId); for (const el of [TD.b.dom.el, TD.b.dom.sheet]) el.classList.add('drag'); }
      dragSheet(e); return;
    }
    if (DRAG) {
      DRAG.cx = e.clientX; DRAG.cy = e.clientY; DRAG.alt = e.altKey;
      if (!DRAG.moved) {
        const far = Math.hypot(e.clientX - DRAG.sx, e.clientY - DRAG.sy); if (far < (DRAG.touch ? 9 : 5)) return;
        if (!DRAG.touch) { startDrag(); return; }
        clearTimeout(HOLD); PAN = { sx: DRAG.sx, sy: DRAG.sy, lx: DRAG.sx, ly: DRAG.sy, moved: true }; DRAG = null; V_.setPointerCapture(e.pointerId);   // 手指一碰就滑：是想挪画布
      } else if (DRAG.free) { placeFree(); return; } else { placeDrag(); aimNow(); return; }
    }
    if (PAN) {
      if (!PAN.moved) { if (Math.hypot(e.clientX - PAN.sx, e.clientY - PAN.sy) < 4) return; PAN.moved = true; if (PAN.card && PAN.card.ctl) DRAGGED = true; V_.setPointerCapture(e.pointerId); }
      CAM.x += e.clientX - PAN.lx; CAM.y += e.clientY - PAN.ly; PAN.lx = e.clientX; PAN.ly = e.clientY; applyCam(); return;
    }
    if (MODE === 'wall' && e.pointerType === 'mouse' && !camAnim) tipAt(e);
  });
  V_.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch' || MODE === 'wall' || LENS || DRAG || PAN) return; if (e.target.closest('#nrz')) return;
    const c = e.target.closest('.card, .fd'), id = c ? c.dataset.id || c.dataset.fid : null; NHOV = c && c.classList.contains('k-note') ? [B, id] : []; hoverRel(id);
  });
  // 聊天里提到哪张，指着就在白板上描个边
  $('#pane-chat').addEventListener('pointerover', e => { const x = e.target.closest('[data-focus]'), id = x ? x.dataset.focus : null; if (CH.pk === id || TOUR) return; CH.pk = id; peek(id && MODE === 'board' && !LENS ? [id] : []); hoverRel(id && MODE === 'board' && !LENS ? id : null); });
  $('#pane-chat').addEventListener('pointerleave', () => { CH.pk = null; if (!TOUR) { peek([]); hoverRel(null); } });
  V_.addEventListener('pointerleave', () => { PTR = null; NHOV = []; tipOff(); hoverRel(null); });
  const up = e => {
    PTS.delete(e.pointerId); if (PTS.size < 2) { if (PINCH) snap(); PINCH = null; }
    setTimeout(() => { PRESS = 0; }, 0);   // 等 click 派发完再重画，不然按钮会在手底下被换掉
    clearTimeout(HOLD); if (PICKED) { const x = PICKED; PICKED = null; if (POP && POP.can && e.type !== 'pointercancel') relChoose(x); return; }
    if (TD) { const d = TD; TD = null; if (d.moved) dropSheet(d, e.type === 'pointercancel'); else enterAt(d.b, e); return; }
    if (DRAG) {
      const d = DRAG, ok = e.type !== 'pointercancel'; if (d.moved) { d.cx = ok ? e.clientX : d.cx; d.cy = ok ? e.clientY : d.cy; if (ok) d.free ? placeFree() : aimNow(); endDrag(ok); return; }
      DRAG = null; if (ok && !d.ctl) tapCard(d.id, d.field, d.m, e);
    }
    if (PAN) {
      const p = PAN; PAN = null; V_.classList.remove('panning');
      if (p.moved) return;
      if (p.card) { if (e.type !== 'pointercancel' && !p.card.ctl) tapCard(p.card.id, p.card.field, p.card.m, e); return; } if (e.type === 'pointercancel') return;
      if (p.nm) { if (tap('n' + p.nm, e)) { const [k, id] = [p.nm[0], p.nm.slice(2)]; if (k === 'b') renameBoard(BOARDS[id]); else renameProj(PROJECTS.find(x => x.id === id)); } return; }
      if (p.sh && BOARDS[p.sh] !== B) { switchTo(BOARDS[p.sh], { fit: true }); return; }
      if (MODE === 'wall') { if (tap('wall', e)) zoomInAt(e.clientX, e.clientY, e.altKey); return; }
      if (p.lt) { if (tap('l' + p.lt, e)) renameLane(p.lt); return; }
      if (tap('bg', e)) zoomInAt(e.clientX, e.clientY, e.altKey); else if (SEL) { SEL = null; scheduleRender(); }
    }
  };
  /* 双击一张卡：缩得小、看不清时，放大到这张；看得清就打开来改；点在图片上是看大图 */
  const tapCard = (id, f, m, e) => {
    if (!tap('c' + id, e)) SEL = id; else if (CAM.z < 0.7) focusCard(id, false); else if (m) openMedia(id, m); else if (live()) startEdit(id, f);
    needLayout = true; scheduleRender();
  };
  let PICKED = null;
  V_.addEventListener('pointerup', up);
  V_.addEventListener('pointercancel', up);
  addEventListener('blur', () => { PRESS = 0; });
  document.addEventListener('pointerdown', e => { if (SW && !e.target.closest('#switch, #btn-switch')) closeSwitch(); }, true);
  V_.addEventListener('contextmenu', e => {
    if (e.target.closest('textarea, input, [contenteditable=true], #lens')) return;
    e.preventDefault(); if (DRAG && DRAG.moved) { if (!DRAG.touch) endDrag(false); return; } if (chrome(e.target) || performance.now() - HELD < 1200) return;   // 安卓按住不动也会报一次右键，别和按住拖动、按住出菜单打架
    const c = e.target.closest('.card'), g = e.target.closest('[data-edge]'), hd = e.target.closest('.frame-hd'), sh = e.target.closest('.sheet'), pl = e.target.closest('.plabel [data-nm]'), mt = e.target.closest('.mate'), pt = worldOf(e.clientX, e.clientY);
    if (MODE === 'wall') {
      if (pl) projMenu(PROJECTS.find(p => 'p:' + p.id === pl.dataset.nm), pt); else if (sh || mt) sheetMenu(BOARDS[sh ? sh.dataset.b : mt.dataset.mb], pt); else openMenu(pt, [{ i: 'project', t: '新项目', f: addProj }], 'wall');
      return;
    }
    if (!live() || (c && EDIT && EDIT.id === c.dataset.id)) return;
    if (EDIT) commitEdit();
    if (c) { SEL = c.dataset.id; scheduleRender(); cardMenu(SEL, pt); } else if (g) edgeMenu(g.dataset.edge, pt); else if (mt && mt.dataset.mb === B.id) laneMenu(mt.dataset.mate, pt); else if (hd) laneMenu(hd.parentNode.dataset.fr, pt); else newMenu(pt);
  });

  document.addEventListener('click', e => {
    const q = s => e.target.closest(s); let b;
    if (e.target.isContentEditable) return;
    if (HELP && (q('[data-hp]') || !q('.hp'))) return closeHelp();
    if (!$('#chto').hidden && !q('#chto, [data-chto]')) $('#chto').hidden = true;
    if (q('#pane-chat, #chto') && chatClick(e)) return;
    if ((b = q('[data-tour]'))) return stepTour(+b.dataset.tour);
    if ((b = q('[data-ask]'))) return openChat({ b: b.dataset.b, ctx: b.dataset.id ? [b.dataset.id] : [], q: b.dataset.ask });
    if (q('[data-notes]')) { setNotes(!NOTES); if (HELP) { closeHelp(); openHelp(); } return; }
    if (q('#btn-help')) return openHelp();
    if ((b = q('[data-bk]'))) return backDo(b.dataset.bk, b.dataset.id);
    if (q('#bkto')) return backTo();
    if ((b = q('[data-br]'))) return briefDo(b.dataset.br, b.dataset.v);
    if (q('#brf')) return briefDo('open');
    if (q('#shelf')) { openSwitch(); const x = $('.sw-sh'); if (x) x.scrollIntoView({ block: 'end' }); return; }
    if ((b = q('[data-shelf]')) && !q('[data-kend]')) { closeSwitch(); return unshelve(b.dataset.shelf); }
    if (q('[data-mkx]')) { $('#mkc').hidden = true; return; }
    if ((b = q('[data-me]'))) { const k = b.dataset.me; if (k === 'brief') { if (LENS) closeLens(); return briefDo('open'); } if (k === 'st') return openStance(); return openLens('todo', { tab: 'check', side: -1 }); }
    if (q('#ib-hush')) return setQuiet(!QUIET);
    if ((b = q('[data-cont]')) && BOARDS[b.dataset.cont]) { const t = BOARDS[b.dataset.cont], id = t.mark && t.mark.id; return switchTo(t, id ? { card: inBoard(t, () => S.cards[id] ? id : null) } : {}); }
    if ((b = q('[data-kend]'))) { const t = boardOf(b.dataset.b) || B, [cid, st] = b.dataset.kend.split('/'); inBoard(t, () => endCall(cid, st)); say(st === 'done' ? '已完成' : '取消提醒', () => undoOn(t)); WAT = 0; return LENS ? renderLens() : undefined; }
    if ((b = q('[data-cid]')) && !q('.ib-q') && !(LENS && LENS.k === 'todo')) { if (b.dataset.b && BOARDS[b.dataset.b] !== B) activate(BOARDS[b.dataset.b]); return openLens('todo', { cur: b.dataset.key, side: -1 }); }
    if (HELP === 'stance' && (b = q('[data-stance]'))) { setStance(b.dataset.stance); paintStance(); return; }
    if (HELP === 'stance' && (b = q('[data-down]'))) { closeHelp(); return +b.dataset.down ? putDown(B, +b.dataset.down) : pickUp(B); }
    if ((b = q('[data-crit]'))) return critMenu(b);
    if ((b = q('[data-then]'))) return seeThen(B, b.dataset.then);
    if (q('#btn-scene')) return LIVE ? openLive() : sceneMenu(q('#btn-scene'));
    if ((b = q('[data-lvcopy]'))) return copyText(b.dataset.lvcopy);
    if ((b = q('[data-lvgo]')) && BOARDS[b.dataset.lvgo]) { closeHelp(); return switchTo(BOARDS[b.dataset.lvgo], { fit: true }); }
    if ((b = q('[data-lens]'))) { const k = b.dataset.lens; if (k === 'board') closeLens(); else if (LENS && LENS.k === k && b.closest('#pills')) $('#lens').scrollTo({ top: 0, behavior: 'smooth' }); else openLens(k, b.closest('#inbox') ? { side: -1 } : {}); return; }   // 已经在这个视图里，再点一下菜单只回到顶部，连点两下不会一开一关
    if (LENS && q('#lens')) { if (lensClick(e)) return; }
    if (LENS && LENS.k === 'todo' && (b = q('#inbox [data-key]')) && !q('.ib-q')) { LENS.dir = 1; LENS.cur = b.dataset.key; if (b.dataset.b && b.dataset.b !== B.id) LENS.all = true; return renderLens(); }
    if ((b = q('#tl-ticks [data-at]'))) { stopPlay(); return enterHistory(+b.dataset.at); }
    if (q('[data-start]')) return startWith($('#st-q').value);
    if ((b = q('[data-idea]'))) return startWith(b.textContent);
    if ((b = q('[data-fold]'))) return toggleFold(b.dataset.fold);
    if ((b = q('[data-file]')) && !q('.pin')) return openFile(b.dataset.id, +b.dataset.file);
    if ((b = q('[data-raw]'))) { RAW = b.dataset.raw === '1'; return renderSummary(); }
    if ((b = q('#pane-file [data-focus]')) && DOC && DOC.b !== B.id) return switchTo(BOARDS[DOC.b], { card: b.dataset.focus });
    // 看全部时，左栏里的条目属于别的看板：先换过去再处理
    if ((b = q('#inbox [data-b]')) && BOARDS[b.dataset.b]) { if (BOARDS[b.dataset.b] !== B) activate(BOARDS[b.dataset.b]); if (b.dataset.go) return switchTo(B, { fit: true }); }
    if ((b = q('[data-hit]'))) return goHit(b.dataset.hit);
    if ((b = q('[data-sw]'))) return switchAct(b);
    // 点小家伙：在墙上是去找它，在看板里是跟它说话
    if ((b = q('[data-mate]'))) { const bd = BOARDS[b.dataset.mb], a = b.dataset.mate, m = bd && bd.mates[a]; if (!m) return; if (MODE === 'wall' || bd !== B) return switchTo(bd, m.card ? { card: m.card } : { fit: true }); return live() ? openChat({ to: a, ctx: m.card && S.cards[m.card] ? [m.card] : [] }) : undefined; }
    if ((b = q('[data-look]'))) return POP && POP.look && setLook(POP.look, b.dataset.look, b.dataset.v);
    if (q('#btn-wall')) return MODE === 'wall' ? switchTo(B) : goWall();
    if (q('#btn-switch')) return openSwitch();
    if (q('#ib-more')) return goWall();
    if (q('#new-proj')) return addProj();
    if ((b = q('[data-addb]'))) { const p = PROJECTS.find(x => x.id === b.dataset.addb), r = b.getBoundingClientRect(); return tplMenu(p, worldOf(r.left, r.top + 40)); }
    if ((b = q('[data-ed]'))) return editClick(b);
    if ((b = q('[data-pop]'))) return popClick(b);
    if ((b = q('[data-ic]'))) { const set = POP && POP.pick; closePop(); if (set) set(b.dataset.ic); return; }
    if ((b = q('[data-pick]'))) { const r = b.getBoundingClientRect(); return live() ? pickFor(b.dataset.pick, worldOf(r.left, r.bottom)) : undefined; }
    if ((b = q('[data-mi]'))) { const m = POP && POP.items && POP.items[+b.dataset.mi]; closePop(); if (m && m.f) m.f(); return; }
    if ((b = q('[data-ntone]'))) { const id = POP && POP.key.startsWith('m:tone') ? POP.key.slice(6) : SEL; closePop(); return toneTo(id, b.dataset.ntone); }
    if ((b = q('[data-tb]'))) { if (SEL) cardOp(b.dataset.tb, SEL, b); return; }
    if (q('[data-undo]')) { $('#say').hidden = true; return SAY_UNDO && SAY_UNDO(); }
    if ((b = q('[data-relv]'))) return startPick(b.dataset.relv);
    if ((b = q('[data-relto]'))) return relChoose(b.dataset.relto);
    if ((b = q('[data-tale]'))) return openLens('tale', { id: b.dataset.tale });
    if ((b = q('[data-told]'))) { const m = tellDo(b.dataset.told, b.dataset.v); if (m) say(m, true); return; }
    if (q('[data-policy]')) return openPolicy();
    if ((b = q('[data-pol]'))) { setPolicy(b.dataset.pol, b.dataset.v); if (HELP === 'policy') paintPolicy(); return; }
    if ((b = q('[data-lines]'))) return setLines(!LINES);
    if ((b = q('.card [data-rel], #pop [data-rel]'))) return openRel(b.dataset.rel);
    if ((b = q('[data-stuck]')) && !q('#lens')) return openLens('stuck', { cur: b.dataset.stuck });
    if ((b = q('[data-new]'))) {
      const k = b.dataset.new, r = b.getBoundingClientRect();
      if (k === 'plan') openMenu(worldOf(r.right + 10, r.top - 7), AGENT_IDS.map(a => ({ a, t: nameOf(a), f: () => newCard('plan', { lane: a }) })), 'plan'); else if (k === 'note') newNoteAt(null); else newCard(k);
      return;
    }
    if ((b = q('[data-leg]'))) { FILTER = FILTER === b.dataset.leg ? null : b.dataset.leg; return scheduleRender(); }
    if ((b = q('[data-dr]'))) { if (b.closest('#topbar') && drawerOpen() && DTAB === b.dataset.dr) closeDrawer(); else openDrawer(b.dataset.dr); return; }
    if ((b = q('[data-copyout]'))) { const o = BOARDS[b.dataset.b] || B, c = (o === B ? S : o.S).cards[b.dataset.copyout]; if (c && navigator.clipboard) navigator.clipboard.writeText(c.out).then(() => say('已复制'), () => say('复制失败')); return; }
    if ((b = q('[data-copy]'))) return copyDoc(b.dataset.copy); if (LIVE && (b = q('[data-lvopen]'))) return lvOpen(b.dataset.lvopen);
    if ((b = q('[data-unlink]'))) return userUnlink(b.dataset.unlink);
    if ((b = q('[data-lact]'))) return laneAct(b.dataset.lact, b.dataset.lane);
    if ((b = q('[data-act]'))) return cardAct(b);
    if ((b = q('[data-open]'))) return live() ? openTid(b.dataset.open) : undefined;
    if ((b = q('.edges [data-edge]'))) { const pt = worldOf(e.clientX, e.clientY); if (b.dataset.es) edgeList(b.dataset.es.split(' '), pt); else if (live()) edgeMenu(b.dataset.edge, pt); return; }
    if ((b = q('[data-focus]'))) { const id = b.dataset.focus; if (!id || !V.cards[id]) return; if (b.closest('#pop')) closePop(); if (b.closest('#pane-detail')) SEL = id; focusCard(id); scheduleRender(); }
  });
  $('#btn-switch').addEventListener('contextmenu', e => { e.preventDefault(); if (MODE !== 'board') return; const r = e.currentTarget.getBoundingClientRect(); openMenu(worldOf(r.left, r.bottom), [{ i: 'edit', t: '重命名', f: () => renameBoard(B) }, { i: bIcon(B), t: '图标', f: () => pickFor('b:' + B.id, worldOf(r.left, r.bottom)) }, { i: 'wall', t: '全部看板', f: goWall }, { s: 1 }, { i: 'trash', t: '删除', danger: 1, f: () => { const b = B; goWall(); delBoard(b); } }], 'crumb'); });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'sw-q') { SW.q = t.value; renderSwitch(); return; }
    if (t.id === 'ch-q') { CH.q = t.value; autosize(t); return; }
    if (t.id === 'rl-q' && POP) { POP.q = t.value; renderRel(); placePop(); return; }
    if (t.tagName !== 'TEXTAREA') return;
    autosize(t);
    if (t.closest('.card')) sizeEdit(); else if (POP && POP.th) { DRAFTS[POP.th.key] = t.value; placePop(); }
  });
  document.addEventListener('focusout', () => scheduleRender());

  for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, stillHere, { capture: true, passive: true });
  addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;   // 中文输入法正在选字
    const t = e.target, k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey, hit = f => { e.preventDefault(); f(); };
    const ar = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (!$('#intro').hidden) { if (k === 'enter') hit(() => $('.intro-act .btn.on').click()); return; }
    if (HELP) { if (k === 'escape' || k === '?') hit(closeHelp); return; }
    TYPED = isTyping() ? performance.now() : TYPED;
    if (t.id === 'mk-q') { if (k === 'enter') hit(() => noteMark(t.value)); if (k === 'escape') hit(() => { $('#mkc').hidden = true; }); return; }
    if (t.id === 'keep-q') { if (k === 'enter') hit(() => { if (keepLine(t.value)) t.value = ''; }); if (k === 'escape') hit(() => t.blur()); return; }
    if (FF && k === 'escape') return hit(() => stopFF());
    if (t.id === 'ch-q') { if (k === 'enter' && !e.shiftKey) hit(() => ask(t.value)); if (k === 'escape') hit(() => { t.blur(); if (!t.value) closeDrawer(); }); return; }
    if (TOUR && !isTyping()) { if (k === 'arrowright' || k === 'enter' || k === ' ') return hit(() => stepTour(1)); if (k === 'arrowleft') return hit(() => stepTour(-1)); if (k === 'escape') return hit(() => endTour()); }
    if ((k === '/' || k === '／') && !isTyping() && !mod && !SW) return hit(() => openChat());
    if (LENS && !SW && !(t.closest && t.closest('#drawer')) && lensKey(e)) return;
    if (mod && k === 'k') return hit(() => openSwitch());
    if (SW && !t.isContentEditable) {
      if (k === 'escape') return hit(closeSwitch);
      if (k === 'enter') return hit(() => SW.cur && goHit(SW.cur));
      if (ar && !(ar[0] && t.value)) return hit(() => moveSwitch(...ar));
      return;
    }
    if (t.id === 'st-q') { if (k === 'enter') hit(() => startWith(t.value)); if (k === 'escape') t.blur(); return; }
    if (isTyping()) {
      const own = t.dataset && (t.dataset.own || t.dataset.re);
      if (own) { if (k === 'enter' && t.value.trim()) { e.preventDefault(); t.dataset.own ? userAnswer(own, -1, t.value.trim()) : rechoose(own, -1, t.value.trim()); } if (k === 'escape') { t.blur(); closePop(); } }
      else if (t.closest('.card')) editKey(e);
      else if (t.id === 'rl-q') { if (k === 'enter') { const x = $('#pop [data-relto]'); if (x) hit(() => relChoose(x.dataset.relto)); } if (k === 'escape') hit(closePop); }
      else if (t.closest('#pop')) { if (k === 'enter' && !e.shiftKey) { e.preventDefault(); sendComment(t.value); } if (k === 'escape') closePop(); }
      return;
    }
    const c = MODE === 'board' && SEL && live() ? S.cards[SEL] : null;
    if (NUDGE && !ar && k !== 'shift') flushNudge();
    if (mod && k === 'z') return hit(e.shiftKey ? redoLast : undoLast);
    if (mod && k === 'd' && c && !['question', 'result', 'goal'].includes(c.kind)) return hit(() => c.kind === 'note' ? copyNote(SEL) : copyCard(SEL));
    if (e.altKey && ar) return hit(() => hop(...ar));
    if (e.altKey && /^Digit[1-9]$/.test(e.code)) return hit(() => { const b = allBoards()[+e.code[5] - 1]; if (b) switchTo(b); });
    if (DRAG && DRAG.free && k === 'alt') { DRAG.alt = true; return; }
    if (mod || e.altKey) return;
    if (POP && POP.items && ar && ar[1]) return hit(() => { const m = $$('#pop .mi'), i = m.indexOf(document.activeElement); m[(i + ar[1] + m.length) % m.length].focus(); });
    if (k === 'enter' && t.closest && t.closest('button')) return;
    if (MODE === 'wall') {
      if (ar) return hit(() => hop(...ar));
      if (k === 'enter') return hit(() => switchTo(B, { fit: true }));
      if (k === 'escape') return hit(() => POP ? closePop() : BRIEF ? briefDo('x') : switchTo(B)); if (k === 'b') return hit(() => briefDo('open'));
    }
    if (k === ' ' && !(t.closest && t.closest('button'))) return hit(() => { SPACE = true; V_.style.cursor = 'grab'; });
    if (c && c.kind === 'note' && ar && !POP && !DRAG) return hit(() => nudgeNote(SEL, ar[0] * (e.shiftKey ? 40 : 8), ar[1] * (e.shiftKey ? 40 : 8)));
    if (k === 'escape') return hit(() => { if (DRAG && DRAG.moved) endDrag(false); else if (RZ) gripEnd(false); else if (POP) closePop(); else if (EDIT) cancelEdit(); else if (!live()) exitHistory(); else if (SEL || FILTER) { SEL = FILTER = null; scheduleRender(); } else if (drawerOpen()) closeDrawer(); else goWall(); });
    if (c) {
      if (k === 'e' || k === 'enter') return hit(() => startEdit(SEL));
      if (k === 'c') return hit(() => openThread({ card: SEL }));
      if (k === 'l') return hit(() => openRel(SEL));
      if (k === 'r') return hit(() => openLens('tale', { id: SEL }));
      if ((k === '[' || k === ']') && c.kind === 'plan') return hit(() => shiftTask(SEL, k === '[' ? -1 : 1));
      if (k === 'p' && c.kind === 'activity' && !['done', 'failed'].includes(c.status)) return hit(() => c.status === 'paused' ? resumeTask(SEL) : pauseTask(SEL));
      if (k === 'backspace' || k === 'delete') return hit(() => removeCard(SEL));
    }
    if (k === 'f') hit(stepOut);
    if (k === 'b' && (PREV || roundOn())) hit(backTo);
    if (k === 'n' && MODE === 'board') hit(() => newNoteAt(noteSpot()));
    if (k === '=' || k === '+') hit(() => zoomStep(1, e.repeat));
    if (k === '-') hit(() => zoomStep(-1, e.repeat));
    if (/^[1234]$/.test(k)) hit(() => openLens(LENS_KEYS[+k - 1]));
    if (k === 'g' && MODE === 'board') hit(() => setLines(!LINES));
    if (k === 't') hit(() => setNotes(!NOTES));
    if (k === '?') hit(openHelp);
  });
  addEventListener('keyup', e => { if (e.key === ' ') { SPACE = false; V_.style.cursor = ''; } if (e.key === 'Alt' && DRAG) DRAG.alt = false; });

  const mm = $('#minimap'); let MMD = false;
  const mmGo = e => {
    if (!MM) return;
    const a = mm.getBoundingClientRect(), r = vpRect(), wx = (e.clientX - a.left - MM.ox) / MM.s, wy = (e.clientY - a.top - MM.oy) / MM.s;
    camAnim = null; CAM.x = r.width / 2 - wx * CAM.z; CAM.y = r.height / 2 - wy * CAM.z; applyCam();
  };
  mm.addEventListener('pointerdown', e => { MMD = true; mm.setPointerCapture(e.pointerId); mmGo(e); });
  mm.addEventListener('pointermove', e => { if (MMD) mmGo(e); });
  mm.addEventListener('pointerup', () => { MMD = false; });

  $('#z-in').onclick = () => zoomStep(1);
  $('#z-out').onclick = () => zoomStep(-1);
  $('#zoom-val').onclick = () => zoomStep(0);
  $('#z-fit').onclick = stepOut;
  $('#z-undo').onclick = undoLast;
  $('#z-redo').onclick = redoLast;
  $('#btn-sim').onclick = () => setSpeed(SPEED ? 0 : 1);
  $('#dr-close').onclick = closeDrawer;
  $('#btn-theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#tl-range').addEventListener('input', e => { stopPlay(); enterHistory(+e.target.value); });
  $('#tl-play').onclick = togglePlay;
  $('#hb-back').onclick = exitHistory;
  for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { TOUCHED = Date.now(); }, true);
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) addEventListener(ev, wake, { capture: true, passive: true });
  setInterval(() => { if (!document.hidden && STARTED_LOOP && !RAF) { const n = performance.now(); markSeen(n); tickCalls(n); if (WDIRTY) refreshWall(n); } }, 1000);
  setInterval(() => { const n = nowView(); $$('[data-since]').forEach(s => { const t = (s.dataset.sp ? fmtSpan : fmtDur)(n - +s.dataset.since), x = s.firstChild; if (x && x.nodeType === 3) { if (x.data !== t) x.data = t; } else s.textContent = t; }); }, 1000);
}

/* ---------- 图标的名字：鼠标停一下就出现，比浏览器自带的快；连着看几个时马上出 ---------- */
const HT = { el: null, t: 0, off: 0 };
function tipHide() { clearTimeout(HT.t); if (!$('#ht').hidden) { $('#ht').hidden = true; HT.off = performance.now(); } HT.el = null; }
function tipShow() {
  const el = HT.el, box = $('#ht'); if (!el || !el.isConnected) return;
  const [, t, k] = el.dataset.tip.match(/^(.*?)(?:\s+([⌘⇧⌥⌫↵←→]+[\w+−]?|[A-Z]|Esc|\?))?$/);
  const why = el.dataset.why || whyOf(t) || TERM[t] || '';
  box.innerHTML = `<div>${esc(t)}${k ? `<kbd>${k}</kbd>` : ''}</div>${why && why !== t ? `<small>${esc(why)}</small>` : ''}`; box.hidden = false;
  const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, y = r.bottom + 8 + h > innerHeight - 8 ? r.top - h - 8 : r.bottom + 8;
  box.style.transform = `translate(${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8).toFixed(1)}px,${Math.max(8, y).toFixed(1)}px)`;
}
function bindTips() {
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest && e.target.closest('[title],[data-tip]'); if (el === HT.el) return;
    tipHide(); if (!el || PRESS) return;
    const t = el.getAttribute('title'); if (t !== null) { el.dataset.tip = t; el.removeAttribute('title'); if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', t); }   // 换成自己的，浏览器那个就不再出来
    if (!el.dataset.tip) return;
    HT.el = el; HT.t = setTimeout(tipShow, performance.now() - HT.off < 400 ? 30 : 280);
  }, true);
  for (const k of ['pointerdown', 'wheel', 'keydown', 'blur']) addEventListener(k, tipHide, { capture: true, passive: true });
}

/* ---------- 主循环 ---------- */
function renderAll() {
  renderBoard();
  if (BG) return;
  renderPanel(); renderTimeline(); renderDrawer(); renderToolbar(); renderThread(); renderRel(); minimapDirty = true;
}
/* 后台看板：看得见的才重画，慢慢滑到位 */
function paintBack(dt, now) {
  if (needSync) renderBoard();
  B.moving = stepVis(dt, now);
  if (B.moving || edgesDirty) { applyVis(); renderEdges(); edgesDirty = false; }
}
let LAST = performance.now(), MMAT = 0, RAF = 0, STARTED_LOOP = false;
let AWAKE = 0;   // 至少醒到什么时候：刚发生的事，要等下一轮才知道有没有后续
function wake() { if (!STARTED_LOOP) return; const n = performance.now(); AWAKE = n + 300; if (!RAF) { LAST = n; RAF = requestAnimationFrame(frame); } }
function matesBusy(now) {
  if (now < AWAKE || (SPEED > 0 && !LIVE)) return true;   // 模拟在走，就不能睡
  for (const id in BOARDS) { const A = BOARDS[id] === B ? ARM : BOARDS[id].ARM; for (const k in A) if (A[k].r) return true; }   // 演示暂停了，评论也照样要回
  for (const id in BOARDS) { const b = BOARDS[id]; if (!b.shown) continue; for (const a in b.mates) { const m = b.mates[a]; if (m.hop || (m.react && m.react.until > now) || (m.st === 'run' && SPEED > 0)) return true; } }
  return false;
}
function frame(now) {
  RAF = 0; STARTED_LOOP = true;
  const dt = Math.min(80, now - LAST); LAST = now;
  tickSim(dt, now);
  const still = MODE === 'board' && isRan(B);
  let budget = 1, backBusy = false;
  for (const id in BOARDS) {
    const b = BOARDS[id]; if (b === B) continue;
    b.acc += dt;
    if (b.acc > 150) { const d = b.acc; b.acc = 0; if (!still) inBoard(b, () => tickSim(d, now)); }
    if (b.shown && (b.moving || (b.needSync && budget-- > 0 && !(camAnim && camAnim.hop)))) { inBoard(b, () => paintBack(dt, now)); if (b.moving || b.needSync) backBusy = true; }
  }
  stepDrag(dt, now);
  if (camAnim) stepCam(now); else if (LAB.length) landLabels();
  const tilesMv = stepTiles(dt);
  if (tilesMv) { if (MODE === 'wall') camFromU(); else uFromCam(); paintCam(); }
  if (EDIT && CAM.z < 0.45 && !camAnim) commitEdit();
  if (needSync && !PRESS && !(camAnim && camAnim.hop)) renderAll();
  if (needLayout && !needSync) relayout();
  const hid = EDIT ? EDIT.id : POP && POP.anchor.card, h0 = hid && VIS[hid] ? { x: VIS[hid].x, y: VIS[hid].y } : null;
  const visMv = stepVis(dt, now);
  if (visMv || edgesDirty) {
    if (h0 && VIS[hid] && !camAnim && !DRAG && (VIS[hid].x !== h0.x || VIS[hid].y !== h0.y)) { CAM.x -= (VIS[hid].x - h0.x) * CAM.z; CAM.y -= (VIS[hid].y - h0.y) * CAM.z; applyCam(true); }
    applyVis(); renderEdges(); edgesDirty = false; minimapDirty = true;
  }
  refreshWall(now); markSeen(now); tickCalls(now);
  stepMates(now);
  if (HT.el && !HT.el.isConnected) tipHide();
  if (POP) placePop();
  placeToolbar();
  if (minimapDirty && MODE === 'board' && !LENS && now - MMAT > 70) { minimapDirty = false; MMAT = now; drawMinimap(); }
  // 智能休眠：无动画、无拖拽、无待处理重画且模拟暂停时停止 60fps 空转
  if (!READY || camAnim || backBusy || tilesMv || visMv || DRAG || TD || needSync || needLayout || edgesDirty || WDIRTY || minimapDirty || LAB.length || matesBusy(now)) {
    if (!RAF) RAF = requestAnimationFrame(frame);   // 这一帧里可能已经有人唤醒过了，只排一次
  }
}

/* --- 09b-drag.js --- */
/* =========================================================
   拖动：拖一张卡，就是下一句指令。便签不算，它想放哪就放哪，见 09c。
   位置本身对 agent 没有意义，所以不能随手乱放：能放的地方会亮，手边写着放下会怎样，放不下就回到原处。
   一张卡在自己那行里是改先后，拖到别人那行是换人；在另一张卡上停一下，是让两张卡有关系。
   拖得出来的事，菜单和键盘也都能做
   ========================================================= */
const canDrag = c => !!c && live() && !locked(c.id) && (['note', 'constraint', 'result'].includes(c.kind) || isTask(c) || (c.kind === 'decision' && c.status !== 'superseded'));
const DWELL = 460;                                    // 在一张卡上停这么久，才当成是要和它建立关系
const TRAY = { park: ['park', '搁置'], send: ['send', '其他看板'], del: ['trash', '删除'] };
let HOLD = 0;                                         // 触屏：按住不动才拿起来，不然就是在滑动画布
const inkVar = c => c.kind === 'plan' ? '--con' : kindVar(c);

function startDrag() {
  const d = DRAG, c = S.cards[d.id], el = EL[d.id]; if (!c || !el) { DRAG = null; return; } if (c.kind === 'note') return startFree();
  d.moved = true; d.t = performance.now(); SEL = null; HOV = null; clearTimeout(HOVT); clearTimeout(HOLD); tipHide(); closePop(); renderToolbar(); edgesDirty = true;
  try { vp().setPointerCapture(d.pid); } catch (e) { /* 手指已经抬起来了 */ }
  if (d.touch && navigator.vibrate) navigator.vibrate(12);
  el.classList.add('lifted'); el._cls = '';
  const G = $('#dragger'), T = $('#tray'), r = el.getBoundingClientRect(), many = Object.keys(BOARDS).length > 1;
  G.innerHTML = `<div class="dg-c" style="--acc:var(${inkVar(c)})">${icon(kindInfo(c)[0])}<b>${esc(shortT(c.title || oneLine(c.text, 24), 18))}</b></div><div class="dg-s" hidden><b></b><small></small></div>`; G.hidden = false; placeDrag();
  T.innerHTML = [openTask(c) && !c.parked && 'park', many && 'send', 'del'].filter(Boolean).map(k => `<div data-tray="${k}">${icon(TRAY[k][0])}<span>${TRAY[k][1]}</span></div>`).join(''); T.hidden = false;
  $('#app').classList.add('dragging'); $('#app').classList.toggle('to-card', !openTask(c));
  // 哪里能放，先亮出来
  if (openTask(c)) for (const a of AGENT_IDS) FEL[a].el.classList.add('can');
  if (!openTask(c)) for (const id in EL) if (V.cards[id] && openTask(V.cards[id])) EL[id].classList.add('can');
  if (!CALM) $('.dg-c', G).animate([{ transform: `translate(${(r.left - d.cx).toFixed(0)}px,${(r.top - d.cy).toFixed(0)}px) scale(${clamp(r.width / 180, 0.6, 1.8).toFixed(2)})`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.2,.9,.3,1)' });
  aimNow();
}
const placeDrag = () => { const d = DRAG, w = innerWidth, G = $('#dragger'); G.style.transform = `translate(${d.cx}px,${d.cy}px)`; G.classList.toggle('flip', d.cx > w - 300); G.classList.toggle('up', d.cy > innerHeight - 170); };

/* ---------- 放在这里会怎样 ---------- */
function aimAt(cx, cy) {
  const d = DRAG, c = S.cards[d.id], hit = document.elementsFromPoint(cx, cy).filter(x => !x.closest('.mate')), on = s => hit.map(x => x.closest(s)).find(Boolean), tr = on('[data-tray]');
  if (tr) { const k = tr.dataset.tray; return { k, el: tr, t: { park: '搁置，暂不执行', send: '移动到其他看板', del: '删除此卡片' }[k], d: k === 'park' && (c.steps || []).some(s => s.s === 'done') ? '保留已完成的步骤' : k === 'del' ? '可撤销' : '' }; }
  if (on('#drawer')) return DTAB === 'chat' ? { k: 'chat', t: '就此卡片提问', d: '添加到对话' } : { k: 'no', t: '松开后返回原位' };
  const back = { k: 'no', t: '松开后返回原位' }; if (!hit[0] || !hit[0].closest('#viewport') || hit[0].closest('#palette, #zoombar, #timeline, #minimap, #tray')) return back;
  const p = worldOf(cx, cy), el = hit.map(x => x.closest('.card')).find(x => x && !x.classList.contains('lifted')), T = el && S.cards[el.dataset.id];
  if (c.kind === 'constraint' && p.x > ANCHOR.x && p.x < ANCHOR.x + ANCHOR.w && p.y > 0 && p.y < ANCHOR_H) return ruleAim(c, p.y) || back;
  if (!openTask(c)) return T ? relAim(c, T) || back : { ...back, d: ['decision', 'constraint'].includes(c.kind) ? '拖到任务上，可设为执行依据' : '拖到任务上，可设为参考' };
  const k = p.x >= LX && p.x <= LX + FRAME_W ? AGENT_IDS.find(a => p.y >= LB[a].y && p.y <= LB[a].y + LB[a].h) : null, line = k && orderAim(c, k, p.x), rel = T && relAim(c, T);
  if (!line || !rel) return rel || line || back;
  if (!d.over || d.over.id !== T.id) d.over = { id: T.id, t: performance.now() };
  return performance.now() - d.over.t > DWELL ? rel : { ...line, wait: T.id };
}
/* 排进某一行：只在还没开始的任务之间排，前面做完的、正在做的不动 */
function orderAim(c, k, x) {
  const own = agentOf(c) === k, q = S.lanes[k].filter(y => y !== c.id && S.cards[y].kind === 'plan' && !S.cards[y].parked), F = B.fl.flow[k], z = F.find(it => it.type === 'z'); let before = null, bx = z && POS[z.id] ? POS[z.id].x - GAP / 2 : TILE[k].x - GAP / 2;
  for (const it of F) { const ids = it.k === 'card' ? [it.id] : it.ids; if (it.id === c.id || it.k === 'grip' || !q.includes(ids[0])) continue; const P = POS[it.id]; if (x < P.x + P.w / 2) { before = ids[0]; bx = P.x - GAP / 2; break; } }
  const n = before ? q.indexOf(before) + 1 : q.length + 1, w = (graphOf(S).wait[c.id] || []).find(y => q.indexOf(y) >= n - 1), bar = { x: bx, y: LB[k].y + TOP, h: clamp(LB[k].h - TOP - 34, 70, 200) };
  const hint = w ? `需先完成「${what(S.cards[w])}」` : S.meta[k].paused ? `${nameOf(k)}已暂停，暂不执行` : !own && (c.steps || []).some(s => s.s === 'done') ? '将从中断的步骤继续' : '';
  if (own && c.kind === 'activity') return { k: 'no', lane: k, t: c.status === 'running' ? '正在执行，无需排序' : '松开后返回原位', d: '拖到其他 agent 的工作线可转交' };
  if (own && !c.parked) { const i = S.lanes[k].filter(y => S.cards[y].kind === 'plan' && !S.cards[y].parked).indexOf(c.id); if (i === n - 1) return { k: 'no', lane: k, t: '位置未变' }; }
  return own ? { k: 'order', lane: k, before, bar, t: c.parked ? `恢复，排在第 ${n} 位` : n === 1 ? '排为下一项' : `排至第 ${n} 位`, d: hint } : { k: 'give', lane: k, before, bar, t: `转交给${nameOf(k)}，${n === 1 ? '排为下一项' : `排在第 ${n} 位`}`, d: hint };
}
/* 约束排前后：靠前的 agent 先看 */
function ruleAim(c, y) {
  const q = S.lanes.anchor.filter(x => x !== c.id && S.cards[x].kind === 'constraint'), all = S.lanes.anchor.filter(x => S.cards[x].kind === 'constraint'); if (!q.length) return null;
  const vis = B.fl.flow.anchor.filter(it => it.k === 'card' && q.includes(it.id)), hit = vis.find(it => y < POS[it.id].y + nh(it.id) / 2), n = hit ? q.indexOf(hit.id) : vis.length ? q.indexOf(last(vis).id) + 1 : 0, P = hit ? POS[hit.id] : vis.length ? POS[last(vis).id] : null;
  if (!P || all.indexOf(c.id) === n) return { k: 'no', t: '位置未变' };
  return { k: 'order', lane: 'anchor', before: hit ? hit.id : null, after: hit ? null : last(vis).id, bar: { x: P.x, y: hit ? P.y - ANCHOR.gap / 2 : P.y + nh(last(vis).id) + ANCHOR.gap / 2, w: P.w }, t: `排至第 ${n + 1} 条`, d: '靠前的优先读取' };
}
/* 放到一张卡上：两张卡从此有关系 */
function relAim(c, T) {
  const g = graphOf(S), near = [...(g.up[c.id] || []), ...(g.down[c.id] || [])].some(x => x.id === T.id);
  if (openTask(c)) {
    if (openTask(T) || isAsk(T)) {
      if ((g.wait[c.id] || []).includes(T.id)) return { k: 'no', to: T.id, t: '已设为前置' };
      if (reaches(S, T.id, c.id)) return { k: 'no', bad: 1, to: T.id, t: '无法关联：将形成循环依赖', d: `「${what(T)}」依赖此卡片` };
      return { k: 'wait', to: T.id, t: `待「${what(T)}」${isAsk(T) ? '决策' : '完成'}后执行` };
    }
    if (['goal', 'assumption'].includes(T.kind) || T.status === 'superseded') return null;
    return near ? { k: 'no', to: T.id, t: '已设为参考' } : { k: 'use', to: T.id, t: `执行时参考「${what(T)}」` };
  }
  if (!openTask(T)) return null;
  const law = ['decision', 'constraint'].includes(c.kind);
  return near ? { k: 'no', to: T.id, t: law ? '已设为执行依据' : '已设为参考' } : { k: 'ref', to: T.id, t: `「${what(T)}」将${law ? '据此执行' : '参考此项'}`, d: agentOf(T) ? `${nameOf(agentOf(T))}将读取` : '' };
}
/* 把“会怎样”画出来：手边一句话，落点亮起来 */
function aimNow() {
  const d = DRAG; if (!d || !d.moved) return; const a = aimAt(d.cx, d.cy), was = d.aim; d.aim = a;
  const key = a.k + (a.to || '') + (a.lane || '') + (a.before || '') + (a.after || '') + a.t + (a.d || '') + (a.wait || ''); if (d.key === key) return; d.key = key;
  for (const s of ['aim', 'near', 'nope']) for (const x of $$('.' + s, B.dom.el).concat($$('#tray .aim'))) x.classList.remove(s);
  if (a.to && EL[a.to]) EL[a.to].classList.add(a.k === 'no' ? 'nope' : 'aim'); if (a.wait && EL[a.wait]) EL[a.wait].classList.add('near'); if (a.el) a.el.classList.add('aim');
  for (const k of ALL_LANES) FEL[k].el.classList.toggle('over', a.lane === k && a.k !== 'no' && a.k !== 'turn');
  let ins = B.dom.ins; if (!ins) { ins = B.dom.ins = document.createElement('i'); ins.className = 'ins'; B.dom.cards.append(ins); } ins.hidden = !a.bar;
  if (a.bar) ins.style.cssText = a.bar.w ? `left:${a.bar.x}px;top:${a.bar.y - 3}px;width:${a.bar.w}px;height:6px` : `left:${a.bar.x - 3}px;top:${a.bar.y}px;width:6px;height:${a.bar.h}px`;
  const G = $('#dragger'), s = $('.dg-s', G); s.hidden = false; $('b', s).textContent = a.t; $('small', s).textContent = a.d || ''; G.className = (G.className.replace(/ ?is-\w+/g, '') + ' is-' + (a.bad ? 'bad' : a.k)).trim();
  if (was && was.k === 'no' && a.k !== 'no' && !CALM) s.animate([{ scale: '.94' }, { scale: '1' }], { duration: 140, easing: 'ease-out' });
}
/* 每一帧：靠近边缘自动滚；停在卡上够久了，换成“建立关系” */
function stepDrag(dt, now) {
  const d = DRAG; if (!d || !d.moved) return;
  const r = vpRect(), v = (p, a, b) => p < a + 54 ? (a + 54 - p) / 54 : p > b - 54 ? (b - 54 - p) / 54 : 0, tray = d.aim && TRAY[d.aim.k], vx = tray ? 0 : clamp(v(d.cx, r.left, r.right), -1.4, 1.4), vy = tray ? 0 : clamp(v(d.cy, r.top, r.bottom), -1.4, 1.4);
  if ((vx || vy) && now - d.t > 350) { CAM.x += vx * dt * 0.7; CAM.y += vy * dt * 0.7; camAnim = null; applyCam(); if (!d.free) aimNow(); }
  if (d.free) { placeFree(); return; }   // 画布自己滚、滚轮滚，便签都还在手底下
  if (d.aim && d.aim.wait && now - d.over.t > DWELL) aimNow();
}
function endDrag(ok) {
  const d = DRAG; DRAG = null; clearTimeout(HOLD); if (!d || !d.moved) return; if (d.free) return endFree(d, ok);
  const el = EL[d.id], G = $('#dragger'), chip = $('.dg-c', G), a = d.aim;
  $('#app').classList.remove('dragging', 'to-card'); $('#tray').hidden = true; $('#tray').textContent = ''; if (B.dom.ins) B.dom.ins.hidden = true;
  for (const s of ['can', 'over', 'aim', 'near', 'nope']) for (const x of $$('.' + s, B.dom.el)) x.classList.remove(s);
  if (el) { el.classList.remove('lifted'); el._cls = ''; }
  const good = ok && a && a.k !== 'no' && S.cards[d.id];
  if (chip && !CALM) {   // 放成了就地消失；没放成，回到原来那张卡
    const r = el && el.getBoundingClientRect(); $('.dg-s', G).hidden = true;
    chip.animate(good || !r ? [{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.8' }] : [{ transform: 'none', opacity: 1 }, { transform: `translate(${(r.left - d.cx).toFixed(0)}px,${(r.top - d.cy).toFixed(0)}px)`, opacity: 0 }], { duration: good ? 130 : 200, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).onfinish = () => { if (!DRAG) G.hidden = true; };
  } else G.hidden = true;
  if (good) dropIt(d.id, a);
  scheduleRender();
}
function dropIt(id, a) {
  const c = S.cards[id], link = (x, y, rel) => { const e = userLink(x, y, rel); say(relLine(S, S.edges[e]), true); later(() => { flashCard(a.to); flashCard(id); }, 60); };
  if (a.k === 'order') { if (c.parked) { const s0 = snapshot(id); act('unpark', id, { parked: null }); goTo(id, a); const s1 = snapshot(id); did('恢复', () => emit({ type: 'restore', by: 'user', ...s0 }), () => emit({ type: 'restore', by: 'user', ...s1 })); } else moveCard(id, a, '调整顺序'); say(a.t, true); }
  if (a.k === 'give') giveTo(id, a.lane, a.before);
  if (a.k === 'wait') link(id, a.to, '依赖');
  if (a.k === 'use') link(a.to, id, relFor(S.cards[a.to]));
  if (a.k === 'ref') link(id, a.to, relFor(c));
  if (a.k === 'park') parkTask(id);
  if (a.k === 'del') removeCard(id);
  if (a.k === 'send') sendMenu(id, { card: id });
  if (a.k === 'chat') { CH.ctx = [...CH.ctx.filter(x => x !== id), id].slice(-3); openChat({ ctx: CH.ctx }); }
}

/* --- 09c-free.js --- */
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
