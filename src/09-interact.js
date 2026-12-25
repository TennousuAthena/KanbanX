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
let LAST = performance.now(), MMAT = 0;
function frame(now) {
  const dt = Math.min(80, now - LAST); LAST = now;
  tickSim(dt, now);
  const still = MODE === 'board' && isRan(B);
  let budget = 1;   // 每帧最多重画一个后台看板，别挤掉动画
  for (const id in BOARDS) {
    const b = BOARDS[id]; if (b === B) continue;
    b.acc += dt;
    if (b.acc > 150) { const d = b.acc; b.acc = 0; if (!still) inBoard(b, () => tickSim(d, now)); }
    if (b.shown && (b.moving || (b.needSync && budget-- > 0 && !(camAnim && camAnim.hop)))) inBoard(b, () => paintBack(dt, now));
  }
  stepDrag(dt, now);
  if (camAnim) stepCam(now); else if (LAB.length) landLabels();   // 飞到一半被你打断，标题也要回来
  if (stepTiles(dt)) { if (MODE === 'wall') camFromU(); else uFromCam(); paintCam(); }
  if (EDIT && CAM.z < 0.45 && !camAnim) commitEdit();
  if (needSync && !PRESS && !(camAnim && camAnim.hop)) renderAll();
  if (needLayout && !needSync) relayout();   // 卡片有增减时等 renderAll 一起排
  // 正在改或正在评论的卡，别的卡再怎么变高变矮，它在屏幕上都不动
  const hid = EDIT ? EDIT.id : POP && POP.anchor.card, h0 = hid && VIS[hid] ? { ...VIS[hid] } : null;
  if (stepVis(dt, now) || edgesDirty) {
    if (h0 && VIS[hid] && !camAnim && !DRAG && (VIS[hid].x !== h0.x || VIS[hid].y !== h0.y)) { CAM.x -= (VIS[hid].x - h0.x) * CAM.z; CAM.y -= (VIS[hid].y - h0.y) * CAM.z; applyCam(true); }
    applyVis(); renderEdges(); edgesDirty = false; minimapDirty = true;
  }
  refreshWall(now); markSeen(now); tickCalls(now);
  stepMates(now);
  if (HT.el && !HT.el.isConnected) tipHide();
  if (POP) placePop();
  placeToolbar();
  if (minimapDirty && MODE === 'board' && !LENS && now - MMAT > 70) { minimapDirty = false; MMAT = now; drawMinimap(); }
  requestAnimationFrame(frame);
}
