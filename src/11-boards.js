/* =========================================================
   第 8 部分：多项目、多看板
   所有看板摆在同一张大画布上：一行一个项目，一格一个看板。
   切换看板就是镜头飞过去；一直缩小能看到全部，放大就走进某一个。
   同一时间只有一个看板能操作（B），别的在后台照常干活。
   ========================================================= */
const TW = 1600, TH = 900, SPAD = 44;      // 墙上一格的大小，看板四周的留白
const GX = 120;                            // 格子间距
let PROJECTS = [], BOARDS = {};            // 项目 [{id,name,color,boards:[看板 id]}]，看板 id → 看板
let B = null, BG = 0, MODE = 'board';      // B 当前看板；BG>0 表示正在替后台看板干活；MODE：wall 看全部，board 在看板里
let TD = null;                             // 正在拖动的看板
const U = { x: 0, y: 0, z: 0.2 };          // 大画布的镜头
const WALL = { z: 0.2, w: TW, h: TH };     // 全部看板摆好后的总大小，和正好看全时的缩放

/* ---------- 每个看板一整套状态，切换时整套换上 ---------- */
const grab = () => ({ LOG, S, V, HIST, AS, POS, HGT, HN, LB, TILE, FRAME_W, ANCHOR_H, ACTORS, AGENT_IDS, LANE_KEYS, ALL_LANES, LANE_DEF, READ, EL, VIS, SLOW, SEL, DRAG, FILTER, FEL, FV, TV, EMID, needSync, needLayout, edgesDirty, EDIT, NEW, UNDO, REDO, POP, DRAFTS, CLK, RCLK, ARM, VISIT, PASS, LASTR, SCRIPT, BEATS, QA });
function bind(b) {
  ({ LOG, S, V, HIST, AS, POS, HGT, HN, LB, TILE, FRAME_W, ANCHOR_H, ACTORS, AGENT_IDS, LANE_KEYS, ALL_LANES, LANE_DEF, READ, EL, VIS, SLOW, SEL, DRAG, FILTER, FEL, FV, TV, EMID, needSync, needLayout, edgesDirty, EDIT, NEW, UNDO, REDO, POP, DRAFTS, CLK, RCLK, ARM, VISIT, PASS, LASTR, SCRIPT, BEATS, QA } = b);
  B = b; READ_VER++;
}
/* 临时换到某个看板里做一件事，做完换回来 */
function inBoard(b, fn) {
  if (b === B) return fn();
  const prev = B; if (prev) Object.assign(prev, grab());
  bind(b); BG++;
  try { return fn(); } finally { Object.assign(b, grab()); BG--; if (prev) bind(prev); }
}
/* 过一会儿再做的事，要回到当初那个看板里做 */
const later = (fn, ms) => { const b = B; return setTimeout(() => { if (BOARDS[b.id] === b) inBoard(b, fn); }, ms); };

function makeBoard({ id, name, agents, story = 'free', log, read, chat, cam, icon: ic, open, shut, seen, mark, ckq }) {
  const looks = shapesFor(agents); agents = agents.map(a => ({ ...a, shape: looks[a.id] }));   // 造型定下来就不再变
  const clk = () => Object.fromEntries(agents.map(a => [a.id, 0]));
  const b = {
    id, name, agents, story, icon: ic || null, cam: cam || null, P: {}, PT: { x: 0, y: 0 }, F: {}, T: { x: 0, y: 0, s: 0.6 }, box: { x: 0, y: -60, w: 1900, h: 1100 }, lod: '', shown: true, acc: 0, moving: false, open: open || {}, shut: shut || {}, fl: null, bel: {}, seen: seen || 0, mark: mark || null, ckq: ckq || null, chat: chat || [],
    ...laneSetup(agents), ...(STORIES[story] || STORIES.free),
    LOG: [], S: null, V: null, HIST: null, AS: { n: -1, m: {} }, POS: {}, HGT: {}, HN: {}, LB: {}, TILE: {}, FRAME_W: 1500, ANCHOR_H: 900, READ: read || {}, EL: {}, VIS: {}, SLOW: {}, SEL: null, DRAG: null, FILTER: null,
    FEL: {}, FV: {}, TV: {}, EMID: {}, mates: {}, mateKey: '', needSync: true, needLayout: false, edgesDirty: true, EDIT: null, NEW: null, UNDO: [], REDO: [], POP: null, DRAFTS: {}, CLK: clk(), RCLK: clk(), ARM: {}, VISIT: {}, PASS: 0, LASTR: 0,
  };
  const el = document.createElement('div'), sh = document.createElement('div');
  el.className = 'board'; sh.className = 'sheet'; el.dataset.bd = sh.dataset.b = id;
  el.innerHTML = '<div class="frames"></div><svg class="edges"><g></g><g class="hots"></g></svg><div class="cards"></div>';
  sh.innerHTML = '<div class="sheet-hd"></div><i class="ring"></i>';
  b.dom = { el, frames: el.children[0], edges: $('.edges g', el), hot: $('.edges .hots', el), cards: el.children[2], sheet: sh, hd: sh.firstChild };
  $('#world').append(el); $('#sheets').append(sh);
  BOARDS[id] = b;
  inBoard(b, () => { S = V = emptyState(); if (log) { LOG = log; S = V = cloneState(project(LOG.length - 1)); } });
  return b;
}
const projOf = b => PROJECTS.find(p => p.boards.includes(b.id));
const allBoards = () => PROJECTS.flatMap(p => p.boards.map(id => BOARDS[id]));

/* ---------- 画一个看板（当前的、后台的都用它） ---------- */
function renderBoard(was = B.fl) {
  const R = view(); B.fl = foldsOf(R); syncCards(R, was); POS = layout(R); needSync = needLayout = false; renderFrames(); edgesDirty = true;
  B.box = contentBox(true); seatPlus(); B.moving = true;
}
/* “＋Agent”骑在这张纸的下边线上 */
function seatPlus() { const f = tileFit(B), t = TILE['+']; t.y = (TH - f.dy) / f.s - t.h / 2; }
function settle() { stepVis(9e3, performance.now()); applyVis(); renderEdges(); edgesDirty = false; B.moving = false; }
/* 后台攒着没画的，在需要看到它们之前一次画好，飞行途中就不会卡 */
function freshen() { for (const id in BOARDS) { const b = BOARDS[id]; if (b !== B && b.needSync) inBoard(b, () => { renderBoard(); settle(); }); } }

/* ---------- 墙：每个看板摆在哪 ---------- */
const PLT = {}, PLV = {}, PSPAN = {}, PDOM = {};   // 项目名的目标位置、当前位置、这个项目占的高度、DOM
const NPT = { x: 0, y: 0 }, NPV = {};              // “＋项目”
const tileFit = b => { const c = b.box, s = Math.min((TW - SPAD * 2) / c.w, (TH - SPAD * 2) / c.h); return { s, dx: (TW - c.w * s) / 2 - c.x * s, dy: (TH - c.h * s) / 2 - c.y * s }; };
function wallLayout() {
  // 屏幕够宽时项目名放在行首；窄屏放在每行上面
  const r = vpRect(), wide = r.width >= 700, cols = r.width < 560 ? 2 : wide ? 4 : 3, side = wide ? 128 : 0, lines = [], mvd = TD && TD.moved, idsOf = p => { const ids = p.boards.filter(id => !(mvd && TD.b.id === id)); if (mvd && TD.over && TD.over.p === p) ids.splice(TD.over.i, 0, TD.b.id); return ids; };
  for (const p of PROJECTS) { const ids = idsOf(p); for (let i = 0; i === 0 || i < ids.length; i += cols) lines.push({ p, first: i === 0, ids: ids.slice(i, i + cols) }); }
  const W = Math.max(TW, ...lines.map(l => l.ids.length * (TW + GX) - GX));
  // 标题按屏幕像素定高，先从可用高度里扣掉，剩下的给看板分
  const hd = l => wide ? (l.first ? 66 : 58) : l.first ? 98 : 58, px = lines.reduce((a, l) => a + hd(l), 0) + 50;
  const zw = (r.width - (wide ? 56 : 28) - side) / W, least = Math.min(zw, (wide ? 200 : 150) / TW), top = 0.56 * Math.min(r.width / TW, r.height / TH) + (wide ? 0 : 1);   // 格子最小也要看得清；看板太多一屏放不下，就上下滚
  const z1 = clamp(Math.max(least, Math.min(zw, (r.height - 74 - px) / (lines.length * TH))), 0.045, top), long = lines.length * TH * z1 + px > r.height - 60, was = WALL.z + ':' + WALL.w + ':' + WALL.h; let y = 0;
  /* 项目多、每个只有一两块：几个项目并排，不拉成一长条 */
  const fl = mvd ? WALL.fl : long && PROJECTS.length > 3 && r.width >= 340 ? wallFlow(r, top, wide) : null;
  if (fl) {
    const z = mvd ? WALL.z : fl.z; let line = null, x = 0, rows = 1; const C = fl.C, next = () => { if (line) y += (rows * TH) + (98 + (rows - 1) * 58) / z; line = 1; x = 0; rows = 1; };
    for (const p of PROJECTS) {
      const ids = idsOf(p), n = Math.max(1, Math.min(C, ids.length)), k = Math.max(1, Math.ceil(ids.length / C)); if (!line || x + n > C || k > 1) next(); rows = Math.max(rows, k); const X = x * (TW + GX);
      PLT[p.id] = { x: X, y: y + 16 / z }; PSPAN[p.id] = { y0: y, x0: X - GX / 2, x1: X + n * (TW + GX) - GX / 2 }; ids.forEach((id, i) => { BOARDS[id].PT = { x: X + (i % C) * (TW + GX), y: y + 98 / z + Math.floor(i / C) * (TH + 58 / z) }; }); PSPAN[p.id].y1 = y + 98 / z + k * TH + (k - 1) * 58 / z; x += k > 1 ? C : n;
    }
    next(); NPT.y = y + 20 / z; Object.assign(WALL, { z, w: C * (TW + GX) - GX, h: y + 50 / z, fl });
  } else {
    const z = mvd ? WALL.z : z1, x0 = side / z;
    for (const l of lines) {
      if (l.first) { PLT[l.p.id] = { x: 0, y: y + (wide ? hd(l) : 18) / z }; PSPAN[l.p.id] = { y0: y }; }
      y += hd(l) / z;
      l.ids.forEach((id, k) => { BOARDS[id].PT = { x: x0 + k * (TW + GX), y }; });
      y += TH; PSPAN[l.p.id].y1 = y;
    }
    NPT.y = y + 20 / z; Object.assign(WALL, { z, w: x0 + W, h: y + 50 / z, fl: null });
  }
  $('#sheets').classList.toggle('side', wide && !fl); $('#sheets').classList.toggle('flow', !!fl); $('#sheets').style.setProperty('--tw', Math.round(WALL.z * TW) + 'px');
  if (MODE === 'wall' && STARTED && !mvd && !(camAnim && camAnim.hop) && was !== WALL.z + ':' + WALL.w + ':' + WALL.h) { labelScale(WALL.z); flyTo(wallCam(), 420, { wall: true }); }
  for (const p of PROJECTS) if (!PDOM[p.id]) { const el = document.createElement('div'); el.className = 'plabel'; $('#sheets').append(el); PDOM[p.id] = el; }
  for (const id in PDOM) if (!PROJECTS.some(p => p.id === id)) { PDOM[id].remove(); delete PDOM[id]; delete PLV[id]; }
}
/* 一行并排摆几块最合适：一屏放得下就选看得最大的；放不下就保证每块看得清，上下滚 */
function wallFlow(r, top, wide) {
  let best = null; const N = PROJECTS.map(p => Math.max(1, p.boards.length));
  for (let C = 2; C <= 8; C++) {
    let x = 0, rows = [], cur = 0; for (const n of N) { const w = Math.min(n, C), k = Math.ceil(n / C); if (!rows.length || x + w > C || k > 1) { rows.push(k); x = 0; } else rows[rows.length - 1] = Math.max(rows[rows.length - 1], k); x += k > 1 ? C : w; }
    const nr = rows.reduce((a, k) => a + k, 0), px = rows.reduce((a, k) => a + 98 + (k - 1) * 58, 0) + 50, zw = (r.width - (wide ? 72 : 28)) / (C * (TW + GX) - GX), zh = (r.height - 74 - px) / (nr * TH), z = Math.min(zw, zh, top), low = wide ? 180 : 140, fit = z * TW >= low, zz = fit ? z : Math.min(zw, top), s = fit ? 1e3 + z : zz * TW >= (wide ? 210 : 140) ? 100 - nr : zz; if (zz * TW < (wide ? 150 : 130)) continue; if (!best || s > best.s) best = { C, z: Math.max(zz, 0.045), s };
  }
  return best;
}
const wallCam = () => { const r = vpRect(), z = WALL.z; return { z, x: (r.width - WALL.w * z) / 2, y: Math.max(-6, (r.height - 62 - WALL.h * z) / 2) }; };
/* --k 只有墙上的色块用得到；近看时不更新，免得每一帧都重算整块看板的样式 */
const setK = b => { const kv = (1 / b.T.s).toFixed(2); if (b.kv !== kv) { b.kv = kv; b.dom.el.style.setProperty('--k', kv); } };
/* 看板在墙上挪动、缩放都是平滑的；返回这一帧有没有动 */
function stepTiles(dt) {
  const k = 1 - Math.exp(-dt / 1000 * 9); let mv = false;
  for (const id in BOARDS) {
    const b = BOARDS[id];
    let ch = TD && TD.moved && TD.b === b ? true : easeTo(b.P, b.PT, k);
    if (easeTo(b.F, tileFit(b), k, 0.0004)) ch = true;
    if (!ch) continue;
    mv = true; b.T = { x: b.P.x + b.F.dx, y: b.P.y + b.F.dy, s: b.F.s };
    b.dom.el.style.transform = `translate(${b.T.x.toFixed(2)}px,${b.T.y.toFixed(2)}px) scale(${b.T.s.toFixed(5)})`;
    if (b.lod === 'zw') setK(b);
    b.dom.sheet.style.transform = `translate(${b.P.x.toFixed(1)}px,${b.P.y.toFixed(1)}px)`;
  }
  const put = (el, v) => { el.style.transform = `translate(${v.x.toFixed(1)}px,${v.y.toFixed(1)}px)`; };
  for (const id in PDOM) if (easeTo(PLV[id] || (PLV[id] = {}), PLT[id], k)) { put(PDOM[id], PLV[id]); mv = true; }
  if (easeTo(NPV, NPT, k)) { put($('#new-proj'), NPV); mv = true; }
  return mv;
}

/* ---------- 镜头：当前看板的坐标和大画布的坐标互换 ---------- */
const uFromCam = () => { const T = B.T; U.z = CAM.z / T.s; U.x = CAM.x - U.z * T.x; U.y = CAM.y - U.z * T.y; };
const camFromU = () => { const T = B.T; CAM.z = U.z * T.s; CAM.x = U.x + U.z * T.x; CAM.y = U.y + U.z * T.y; };
let UZ = '';
/* still：不是你在动画布（右栏开合、镜头自己飞到位），这时候不跟着视野换看板 */
function applyCam(still) { uFromCam(); paintCam(); if (!camAnim) { if (!still) followView(); if (MODE === 'board' && cover() > 0.8) { const r = vpRect(); B.cam = { ...CAM, w: r.width, h: r.height, fit: isFit() }; } } }
/* 上次离开时的位置。上次看的是全貌，或者窗口大小差太多，就重新看全貌 */
function lastCam(b) {
  const c = b.cam, r = vpRect(), far = (p, q) => !(Math.abs(Math.log(p / q)) < 0.5);
  return !c || c.fit || far(r.width, c.w) || far(r.height, c.h) ? null : { z: c.z, x: c.x + (r.width - c.w) / 2, y: c.y + (r.height - c.h) / 2 };
}
function paintCam() {
  const tf = `translate(${U.x.toFixed(2)}px,${U.y.toFixed(2)}px) scale(${U.z.toFixed(6)})`, sheets = $('#sheets'), r = vpRect(), v = vp();
  $('#world').style.transform = tf; sheets.style.transform = tf;
  const fly = camAnim && camAnim.hop ? camAnim : null;
  if (!fly) { labelScale(U.z); wallText(U.z); }
  for (const id in BOARDS) {
    const b = BOARDS[id], x = U.x + b.P.x * U.z, y = U.y + b.P.y * U.z;
    const on = b === B || (x < r.width + 60 && x + TW * U.z > -60 && y < r.height + 90 && y + TH * U.z > -60);
    if (on !== b.shown) { b.shown = on; b.dom.el.style.display = on ? '' : 'none'; if (on) inBoard(b, regauge); }
    if (!on) continue;
    // 飞行途中只动镜头，不改内容，这样每一帧都不用重画；飞到一半时一次换成到达后的样子
    if (!fly) detail(b, U.z);
    else if (fly.wall ? U.z < WALL.z * 1.7 : U.z > fly.t.z / B.T.s * 0.5 && staysAt(b, fly.t)) detail(b, fly.wall ? WALL.z : fly.t.z / B.T.s);
  }
  let s = 17 * U.z; while (s < 14) s *= 3;
  v.style.backgroundSize = `${s}px ${s}px`; v.style.backgroundPosition = `${U.x}px ${U.y}px`;
  setText($('#zoom-val'), Math.round((MODE === 'wall' ? U.z : CAM.z) * 100) + '%');
  minimapDirty = true;
}
const labelScale = z => { const uz = z.toFixed(4); if (uz !== UZ) { UZ = uz; $('#sheets').style.setProperty('--uz', uz); } };
/* 镜头停在 t 时，这个看板还在不在画面里 */
function staysAt(b, t) { const r = vpRect(), T = B.T, z = t.z / T.s, x = t.x - z * T.x + b.P.x * z, y = t.y - z * T.y + b.P.y * z; return b === B || (x < r.width && x + TW * z > 0 && y < r.height && y + TH * z > 0); }
/* 格子够大，墙上的色块才写得下字 */
const wallText = uz => { const c = $('#world').classList; c.toggle('tiny', uz < 0.31); c.toggle('dots', uz < 0.15); };   // 再小就连图标也不画，只剩色块
/* 离得越远，卡片画得越简单：zm 收起细节，zf 只剩大字标题，zw 是墙上的色块。
   看全部时所有看板按同一个标准换，免得有的是色块、有的是卡片。
   标题在屏幕上大小不变，但小于 0.34 就跟着一起缩，不然会撑破卡片 */
function detail(b, uz) {
  const z = uz * b.T.s, q = MODE === 'wall' ? uz * 0.62 : z, k = q < 0.28 ? 'zw' : q < 0.45 ? 'zf' : q < 0.7 ? 'zm' : '', cl = b.dom.el.classList;
  if (k !== 'zw') { const v = Math.max(z, 0.34).toFixed(2); if (b.zv !== v) { b.dom.el.style.setProperty('--z', v); b.zv = v; } }
  if (b.lod === k) return;
  if (k === 'zw') setK(b);
  if (b.lod) cl.remove(b.lod); if (k) cl.add(k); b.lod = k;
  // 卡片高度跟着变了，连线的端点也要跟上；没在操作的看板也一样
  inBoard(b, regauge);
}
const redress = () => { for (const id in BOARDS) if (BOARDS[id].shown) detail(BOARDS[id], U.z); };
const cover = () => { const r = vpRect(); return Math.max(TW * U.z / r.width, TH * U.z / r.height); };   // 一格看板占画面多大
const toU = (sx, sy) => ({ x: (sx - U.x) / U.z, y: (sy - U.y) / U.z });
function boardAt(p) { for (const id in BOARDS) { const b = BOARDS[id]; if (p.x >= b.P.x && p.x <= b.P.x + TW && p.y >= b.P.y && p.y <= b.P.y + TH) return b; } return null; }
const nearest = p => allBoards().reduce((m, b) => { const d = Math.hypot(b.P.x + TW / 2 - p.x, b.P.y + TH / 2 - p.y); return !m || d < m.d ? { b, d } : m; }, null).b;
/* 你自己缩放、平移时：缩得够小就是看全部，放大到哪个看板就进哪个，平移过去也算切换 */
let CAME = false;   // 刚从墙上一路放大进来，松手后要摆正
function followView() {
  if (!STARTED || EDIT || DRAG || TD) return;
  const c = cover(), r = vpRect(), m = toU(r.width / 2, r.height / 2);
  if (MODE === 'board') {
    if (c < 0.6 && !PLAY && live()) { setMode('wall'); redress(); return; }   // 回放刚开始时卡片少、纸也小，别当成你在缩小
    const b = boardAt(m); if (b && b !== B) activate(b);
  } else if (c > 0.74) { activate(boardAt(m) || nearest(m)); setMode('board'); redress(); CAME = true; }
}

/* ---------- 切换 ---------- */
let LAB = [];
/* 飞行时标题跟着镜头缩放会忽大忽小：飞向墙时后半程才浮现，飞进看板时先淡出，落定再出来 */
function fadeLabels(out, dur) {
  LAB.forEach(a => a.cancel()); LAB = []; if (CALM) return;
  LAB = $$('.sheet-hd, .plabel, #new-proj, .on>.ring', $('#sheets')).map(el => el.animate(out ? [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }] : [{ opacity: MODE === 'wall' ? 1 : 0 }, { opacity: 0, offset: 0.22 }, { opacity: 0 }], { duration: dur, fill: 'forwards' }));
}
function landLabels() { LAB.forEach(a => a.cancel()); LAB = []; labelScale(U.z); if (!CALM) $$('.sheet-hd', $('#sheets')).forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 })); }
/* 看板飞看板时会路过别的看板：先按路上最远处的样子画好，免得一会儿色块一会儿文字 */
function dressPath() {
  const r = vpRect(); let w = 0; for (let t = 0; t <= 1; t += 0.1) w = Math.max(w, camAnim.p.at(t).w);
  for (const id in BOARDS) { const b = BOARDS[id]; if (b !== B && !b.shown) detail(b, r.width / w / B.T.s); }
}
/* 换当前看板：画面一点不动，只是换谁能操作 */
function activate(b) {
  if (b === B) return; if (ROUND && ROUND.ids[ROUND.i] !== b.id) ROUND = null; leftHere(markHere());
  const old = B, dx = Math.sign(Math.round((b.PT.x - old.PT.x) / TW)), dy = Math.sign(Math.round((b.PT.y - old.PT.y) / TH));
  if (EDIT) commitEdit(); closePop(); endTour(); if (!live()) exitHistory();
  SEL = FILTER = null; HOV = null; CH.ctx = []; CH.to = null; CH.q = b.hq || ''; { const t = $('#ch-q'); if (t && t.value !== CH.q) { t.value = CH.q; autosize(t); } } needSync = true;
  Object.assign(old, grab());
  for (const el of [old.dom.el, old.dom.sheet]) el.classList.remove('on');
  bind(b);
  for (const el of [b.dom.el, b.dom.sheet]) el.classList.add('on');
  if (!b.shown) { b.shown = true; b.dom.el.style.display = ''; regauge(); }
  camFromU(); detail(b, U.z); renderAll(); undoUI(); renderCrumb(dx, dy); if (MODE === 'board') slideIn(dx, dy); checkAway(b); wake();
}
/* 进某个看板。o.card 直接落在某张卡上；o.fit 看全貌；否则回到上次离开时的位置 */
function switchTo(b, o = {}) {
  if (!b || BG) return;
  closeSwitch(); tipOff();
  if (LENS) closeLens(true);
  const hop = b !== B || MODE === 'wall', near = b !== B && MODE === 'board';
  freshen(); if (hop) fadeLabels(false, 420);
  if (b !== B) activate(b);
  setMode('board');
  if (needSync) renderAll();
  const card = o.card && POS[o.card] ? o.card : null; if (card) reveal(card);
  flyTo(card ? camForCard(card, o.side || backSide()) : o.cam ? o.cam() : !o.fit && lastCam(b) || fitCam(), o.dur, { hop, done: () => { if (hop) landLabels(); if (card) flashCard(card); if (o.done) o.done(); } });
  if (near) dressPath();
}
function goWall() { if (LENS) closeLens(true); closeSwitch(); freshen(); wallLayout(); setMode('wall'); labelScale(WALL.z); wallText(WALL.z); flyTo(wallCam(), 0, { wall: true, hop: true, done: () => { LAB = []; } }); fadeLabels(true, camAnim.dur); }
function setMode(m) {
  if (m === MODE) return;
  if (m === 'wall') { ROUND = null; if (EDIT) commitEdit(); leftHere(markHere()); closePop(); if (!live()) exitHistory(); SEL = FILTER = null; endTour(); if (DTAB !== 'chat') closeDrawer(); }
  MODE = m; tipOff(); if (m === 'board') BRIEF = null;
  $('#app').classList.toggle('wall', m === 'wall');
  needSync = true; WDIRTY = true; checkAway(B); paintShelf(); undoUI(); renderPanel(); renderCrumb(0, m === 'wall' ? -1 : 1); slideIn(0, m === 'wall' ? -1 : 1); wake();
}
/* 一层一层往外退：看板里 → 看板全貌 → 全部看板 */
function stepOut() {
  if (MODE === 'wall') { switchTo(B, { fit: true }); return; }
  if (isFit()) goWall(); else fitAll();
}
/* 左右换看板，上下换项目 */
function hop(dx, dy) {
  PTR = null;   // 改用键盘选了，鼠标停在哪就不算数
  const ps = PROJECTS.filter(p => p.boards.length), p = projOf(B), n = ps.length;
  let pi = ps.indexOf(p), i = p.boards.indexOf(B.id) + dx;
  if (dy) pi = (pi + dy + n) % n; else if (i < 0) { pi = (pi - 1 + n) % n; i = 1e9; } else if (i >= p.boards.length) { pi = (pi + 1) % n; i = 0; }
  const q = ps[pi], b = BOARDS[q.boards[clamp(i, 0, q.boards.length - 1)]];
  if (b === B) return;
  if (MODE === 'wall') activate(b); else switchTo(b);
}
/* 左栏的内容顺着移动方向滑进来 */
function slideIn(dx, dy) {
  if (CALM || !READY) return;
  $$('#inbox-list > *, #agent-list > *').slice(0, 14).forEach((el, i) => el.animate([{ opacity: 0, transform: `translate(${dx * 18}px,${dy * 12 || (dx ? 0 : 8)}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 60 + i * 26, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
}

/* ---------- 汇总：别的看板有几件事等你 ---------- */
let WDIRTY = true, WAT = 0;
LISTENERS.push(() => { WDIRTY = true; });
const pending = b => inBoard(b, () => downOf(S) ? 0 : inboxItems(S).length);   // 放下的看板，它的事先不算
const elsewhere = () => allBoards().reduce((n, b) => n + (b === B ? 0 : pending(b)), 0);
function refreshWall(now) {
  if (!WDIRTY || now - WAT < 260) return;
  WDIRTY = false; WAT = now; paintSheets(); renderBadge(); renderPanel(); renderStart(); if (SW) renderSwitch(); if (LENS) renderLens();
}
const renaming = el => !!$('[contenteditable=true]', el);
function paintSheets() {
  for (const b of allBoards()) {
    if (renaming(b.dom.hd)) continue;
    const n = pending(b), k = inBoard(b, () => graphOf(S).stuck.size), run = inBoard(b, () => AGENT_IDS.filter(a => agentState(S, a).state === 'run').length);
    setHTML(b.dom.hd, `<button class="bi" data-pick="b:${b.id}" title="更换图标">${icon(bIcon(b))}</button><span class="sheet-nm" data-nm="b:${b.id}" title="双击重命名">${esc(b.name)}</span>${run ? `<span class="s-run" title="进行中">${icon('activity')}${run}</span>` : ''}${k ? `<span class="s-k" title="阻塞">${icon('卡住')}${k}</span>` : ''}${n ? `<span class="s-n" title="待处理">${icon('inbox')}${n}</span>` : ''}${(x => x ? `<span class="sheet-me ${x[0]}"${x[3] ? '' : ` data-me="${b.id}"`}>${icon(x[1])}<span>${esc(x[2])}</span></span>` : '')(relLine1(b) || nowLine(b))}`);
    b.dom.sheet.style.setProperty('--pc', projOf(b).color); for (const el of [b.dom.sheet, b.dom.el]) el.classList.toggle('down', !!relOf(b).down);
  }
  for (const p of PROJECTS) if (PDOM[p.id] && !renaming(PDOM[p.id])) setHTML(PDOM[p.id], `<div><button class="pi" data-pick="p:${p.id}" title="更换图标" style="color:${p.color}">${solid(pIcon(p))}</button><span data-nm="p:${p.id}" title="双击重命名">${esc(p.name)}</span></div><button data-addb="${p.id}" title="新看板">${icon('plus')}</button>`);
}

/* 看全部时的左栏：所有看板的待处理，和所有 agent 在干什么 */
function renderPanel() { if (MODE === 'wall') renderWall(); else renderInbox(); }
function renderWall() {
  const rows = allBoards().map(b => ({ b, ...inBoard(b, () => ({
    items: (downOf(S) ? [] : inboxItems(S)).map(it => ({ ...it, h: inboxHTML(it, true, b) })), res: resultsToday(V).length, stuck: graphOf(S).stuck.size, tl: knowOf(S).map(n => ({ n, b })),
    ags: AGENT_IDS.map(a => ({ st: agentState(S, a), h: agentHTML(a, agentState(S, a), false) })) })) }));
  const items = rows.flatMap(r => r.items).sort((a, b) => a.pr - b.pr || b.hold - a.hold || a.at - b.at), tl = rows.flatMap(r => r.tl).sort((a, b) => b.n.at - a.n.at); knowList(tl);
  const cnt = $('#inbox-count'); setText(cnt, items.length); cnt.classList.toggle('zero', !items.length);
  setHTML($('#inbox-list'), (items.length > IB_MAX ? items.slice(0, IB_MAX - 1) : items).map(i => i.h).join('') + moreInbox(items.length) || EMPTY_INBOX);
  setHTML($('#agent-list'), rows.map(({ b, ags }) => `<div class="ag-g" data-b="${b.id}" data-go="1"><span style="color:${projOf(b).color}">${solid(bIcon(b))}</span>${esc(b.name)}</div>` + ags.map(x => x.h.replace('<div class="ag"', `<div class="ag" data-b="${b.id}"`)).join('')).join(''));
  const run = rows.reduce((n, r) => n + r.ags.filter(x => x.st.state === 'run').length, 0);
  renderMe(); $('#ib-rest').hidden = true;
  setHTML($('#pills'), pillsHTML(run, rows.reduce((n, r) => n + r.stuck, 0), items.length, rows.reduce((n, r) => n + r.res, 0), tl.length)); pillsOn();
}

/* ---------- 左上角：现在在哪，点开换看板 ---------- */
function renderCrumb(dx = 0, dy = 0) {
  const el = $('#cr-in'), p = projOf(B), wall = MODE === 'wall'; if (renaming(el)) return;
  $('#topbar').style.setProperty('--pc', wall ? 'var(--ink)' : p.color);
  $('#btn-wall').classList.toggle('on', wall);
  setHTML(el, wall ? '<span class="cr-b">全部看板</span>' : `<span class="cr-p">${icon(pIcon(p))}<span class="cr-t">${esc(p.name)}</span></span>${icon(bIcon(B), 'cr-i')}<span class="cr-b" data-crb="1">${esc(B.name)}</span>`);
  paintTitle(); paintSim();
  renderBadge();
  if ((dx || dy) && !CALM && READY) el.animate([{ opacity: 0, transform: `translate(${dx * 22}px,${dy * 14}px)` }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
/* 空看板：说一句话就能开始 */
const IDEAS = ['开发家庭记账小程序', '撰写睡眠分期综述', '准备周五的工作汇报'];
function renderStart() {
  const el = $('#start'), on = MODE === 'board' && STARTED && live() && !LENS && !EDIT && !NEW && !Object.keys(S.cards).length; if (el.hidden !== on) return;
  el.hidden = !on; if (!on) return; if (LIVE && isGhost(B)) { el.innerHTML = lvStart(); return; }
  el.innerHTML = `<div class="st-m">${AGENT_IDS.slice(0, 3).map(a => av(a, false, '', 'attentive')).join('')}</div><h2>请输入项目目标</h2>${note('用一句话描述即可。agent 将先拆解为若干步骤，供你确认和调整')}<label>${icon('goal')}<input id="st-q" placeholder="例如：在两周内完成睡眠分期综述的初稿" autocomplete="off" maxlength="80"><button class="btn on icon" data-start="1" title="开始 ↵">${icon('up')}</button></label><div class="chips">${IDEAS.map(x => `<button data-idea="1">${x}</button>`).join('')}</div>`;
  if (innerWidth > 760) $('#st-q').focus({ preventScroll: true });
}
function startWith(t) {
  t = String(t || '').trim(); if (!t || Object.keys(S.cards).length) return; if (document.activeElement) document.activeElement.blur();
  const go = () => emit({ type: 'place', by: 'user', card: { id: 'g1', kind: 'goal', lane: 'anchor', title: t, short: shortT(t, 10), edited: { at: Date.now(), fields: ['new'] } } });
  go(); did('设定目标', () => emit({ type: 'remove', by: 'user', id: 'g1', forget: true }), go); renderAll(); say('已提交，agent 正在分析');
}
function renderBadge() { const n = MODE === 'wall' ? 0 : elsewhere(), el = $('#cr-n'); el.hidden = !n; setText(el, n); paintTitle(); }
/* 浏览器标签上也写着一共几件等你，不用切过来看 */
/* 左上角那块牌子：现在看的是模拟的，还是真 agent 跑出来的 */
function paintSim() {
  const b = $('#btn-scene'); if (LIVE || !b) return; const on = MODE === 'board' && isRan(B); b.classList.toggle('ran', on); $('#btn-sim').hidden = on; b.parentNode.classList.toggle('ran', on);
  setHTML(b, on ? icon('agent') + '真实记录' : icon('Clapperboard') + '模拟演示'); b.dataset.tip = on ? '真实记录' : '模拟演示'; b.dataset.why = on ? '由真实 agent 生成，未作修改。点击可切换看板' : '内容与 agent 均为脚本模拟。点击可切换场景、调整速度'; b.removeAttribute('title');
}
function paintTitle() { const n = allBoards().reduce((a, b) => a + pending(b), 0), t = `${n ? `(${n}) ` : ''}${MODE === 'wall' ? '全部看板' : B.name} · Agent 项目白板`; if (document.title !== t) document.title = t; }

let SW = null;   // 切换面板 { q 搜索词, cur 高亮的看板, tpl 正在给哪个项目选模板 }
function openSwitch(tpl) {
  if (SW) { closeSwitch(); return; }
  if (EDIT) commitEdit(); closePop(); freshen();
  SW = { q: '', cur: B.id, tpl: tpl || null };
  const el = $('#switch');
  el.innerHTML = `<div class="sw-top">${icon('find')}<input id="sw-q" placeholder="搜索看板、卡片、评论" autocomplete="off">${MODE === 'board' ? `<button class="btn sw-st" data-sw="st" title="关注级别">${icon(STANCE[stanceOf(S)][1])}${STANCE[stanceOf(S)][0]}</button>` : ''}<button class="btn icon" data-sw="wall" title="全部看板">${icon('wall')}</button></div><div class="sw-list"></div><button class="sw-np" data-sw="proj">${icon('plus')}项目</button>`;
  el.hidden = false; $('#btn-switch').classList.add('on'); renderSwitch();
  if (!CALM) {
    el.animate([{ opacity: 0, transform: 'translateY(-10px) scale(.965)' }, { opacity: 1, transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.2,.9,.3,1.1)' });
    $$('.sw-b', el).forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 30 + i * 24, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  }
  $('#sw-q').focus({ preventScroll: true });
}
function closeSwitch() { if (!SW) return; SW = null; const el = $('#switch'); el.hidden = true; el.innerHTML = ''; $('#btn-switch').classList.remove('on'); }
function renderSwitch() {
  const list = $('.sw-list'); if (!SW || !list || renaming(list)) return;
  const q = SW.q.trim().toLowerCase(), hit = (p, b) => !q || (p.name + b.name).toLowerCase().includes(q), shown = [];
  setHTML(list, PROJECTS.map(p => {
    const bs = p.boards.map(id => BOARDS[id]).filter(b => hit(p, b)); if (q && !bs.length) return ''; shown.push(...bs.map(b => b.id));
    return `<section><h4><span style="color:${p.color}">${solid(pIcon(p))}</span><span data-swp="${p.id}">${esc(p.name)}</span><button class="mini" data-sw="tpl" data-p="${p.id}" title="新看板">${icon('plus')}</button></h4>`
      + (SW.tpl === p.id ? `<div class="sw-tpl">${Object.keys(TPL).map(t => `<button data-sw="new" data-p="${p.id}" data-t="${t}">${icon(guessIcon(t, 'Kanban'))}${t}</button>`).join('')}</div>` : '')
      + `<div class="sw-grid">${bs.map(b => { const n = pending(b); return `<div class="sw-b${b === B && MODE === 'board' ? ' here' : ''}" data-sw="go" data-swb="${b.id}" style="--pc:${p.color}"><canvas></canvas><span class="sw-nm">${icon(bIcon(b))}<span>${esc(b.name)}</span></span>${n ? `<em>${n}</em>` : ''}<span class="sw-x"><button class="mini" data-sw="ren" data-swb="${b.id}" title="重命名">${icon('edit')}</button><button class="mini" data-sw="del" data-swb="${b.id}" title="删除">${icon('trash')}</button></span></div>`; }).join('')}</div></section>`;
  }).join('') + shelfHits(q) + cardHits(q, shown) || none('find', '未找到') + note('请更换关键词。支持搜索标题、理由和评论内容'));
  if (!shown.includes(SW.cur)) SW.cur = shown[0] || null;
  $$('.sw-b canvas', list).forEach(x => paintThumb(x, BOARDS[x.parentNode.dataset.swb])); markSwitch();
}
/* 收起来的也列在这里 */
function shelfHits(q) { const a = Object.values(SHELF).filter(x => !q || x.b.name.toLowerCase().includes(q)).sort((x, y) => y.t - x.t); return a.length ? `<section><h4>${icon('park')}已归档</h4><div class="sw-sh">${a.map(({ b, t }) => `<button data-shelf="${b.id}">${icon(bIcon(b))}<span>${esc(b.name)}</span><small>${agoZh(t)}归档</small></button>`).join('')}</div></section>` : ''; }
const swItems = () => $$('.sw-b, .sw-c'), swKey = x => x.dataset.swb && x.classList.contains('sw-b') ? x.dataset.swb : x.dataset.hit, markSwitch = () => swItems().forEach(x => x.classList.toggle('cur', swKey(x) === SW.cur));
/* 搜卡片：标题、理由、结论、评论都算，收着的也找得到；当前看板的排前面 */
function cardHits(q, shown) {
  if (!q) return '';
  const out = [];
  for (const b of [...allBoards(), ...shelved()]) inBoard(b, () => {
    for (const id in S.cards) {
      const c = S.cards[id], T = c.title || mdPlain(c.text), more = [c.why, c.body, c.sub, c.look, c.doneLine, c.context, c.crit, c.summary, c.text, ...(c.rejected || []), ...(c.steps || []).map(s => s.t), ...(c.files || [])].filter(Boolean).map(mdPlain).concat((c.media || []).map(m => m.name || '')), said = threadsOf(S, id).flatMap(t => t.msgs.map(m => mdPlain(m.text)));
      const i = T.toLowerCase().indexOf(q), m = i < 0 ? [...more, ...said].find(x => x.toLowerCase().includes(q)) : ''; if (i < 0 && !m) continue;
      out.push({ b, c, T, m, k: kindInfo(c)[0], r: (i === 0 ? 0 : i > 0 ? 1 : 2) + (b === B ? 0 : SHELF[b.id] ? 0.8 : 0.5), at: c.upd });
    }
  });
  if (!out.length) return '';
  const hl = s => { const i = s.toLowerCase().indexOf(q); return i < 0 ? esc(s) : esc(s.slice(0, i)) + `<mark>${esc(s.slice(i, i + q.length))}</mark>` + esc(s.slice(i + q.length)); }, around = s => { const i = s.toLowerCase().indexOf(q), a = Math.max(0, i - 12); return hl((a ? '…' : '') + s.slice(a, a + 40)); };
  const a = out.sort((x, y) => x.r - y.r || y.at - x.at).slice(0, 12); shown.push(...a.map(x => x.b.id + '/' + x.c.id));
  return `<section><h4>${icon('find')}卡片<em>${out.length}</em></h4>${a.map(x => `<button class="sw-c" data-hit="${x.b.id}/${x.c.id}"><span style="color:var(${kindVar(x.c)})">${icon(x.k)}</span><span><b>${hl(shortT(x.T, 34))}</b>${x.m ? `<small>${around(x.m)}</small>` : ''}</span><em>${icon(SHELF[x.b.id] ? 'park' : bIcon(x.b))}${esc(x.b.name)}</em></button>`).join('')}${out.length > 12 ? `<p class="sw-more">其余 ${out.length - 12} 张未显示，请输入更具体的关键词</p>` : ''}</section>`;
}
const goHit = k => { const [bid, id] = k.split('/'); closeSwitch(); if (SHELF[bid]) unshelve(bid, () => { if (id) focusCard(id); }); else if (BOARDS[bid]) switchTo(BOARDS[bid], id ? { card: id } : {}); };
function moveSwitch(dx, dy) {
  const a = swItems(), i = a.findIndex(x => swKey(x) === SW.cur); if (!a.length) return;
  let to = a[clamp(i + dx, 0, a.length - 1)];
  if (dy && a[i]) {
    const c = a[i].getBoundingClientRect(), far = a.map(x => ({ x, r: x.getBoundingClientRect() })).filter(o => dy > 0 ? o.r.top > c.top + 20 : o.r.top < c.top - 20);
    to = far.length ? far.reduce((m, o) => { const d = Math.abs(o.r.top - c.top) * 4 + Math.abs(o.r.left - c.left); return !m || d < m.d ? { ...o, d } : m; }, null).x : a[i];
  }
  SW.cur = swKey(to); markSwitch(); to.scrollIntoView({ block: 'nearest' });
}
/* 缩略图：和远景里看到的一样，一张卡一个色块 */
function paintThumb(cv, b) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; if (!W) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr);
  inBoard(b, () => {
    const c = b.box, s = Math.min((W - 12) / c.w, (H - 12) / c.h), ox = (W - c.w * s) / 2 - c.x * s, oy = (H - c.h * s) / 2 - c.y * s;
    const rr = (X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
    x.fillStyle = cssv('--frame-line'); x.globalAlpha = 0.55;
    for (const k of ALL_LANES) { if (!LB[k] && k !== 'anchor') continue; const f = frameBox(k); rr(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s, 2.5); }
    x.globalAlpha = 1;
    for (const id in V.cards) { const p = POS[id]; if (!p || p.in) continue; x.fillStyle = cssv(kindVar(V.cards[id])); rr(ox + p.x * s, oy + p.y * s, Math.max(2, p.w * s), Math.max(2, nh(id) * s), 1.5); }
    x.fillStyle = cssv('--ink3'); x.globalAlpha = 0.55; for (const id in B.fl.items) { const p = POS[id]; if (p && B.fl.items[id].k !== 'grip') rr(ox + p.x * s, oy + p.y * s, Math.max(3, p.w * s), Math.max(2, nh(id) * s), 1.5); }
  });
}

/* ---------- 改名：双击名字，或者点铅笔 ---------- */
function inlineRename(el, old, set) {
  if (!el || el.isContentEditable) return;
  el.contentEditable = 'true'; el.textContent = old; el.focus({ preventScroll: true }); getSelection().selectAllChildren(el);
  const end = ok => { if (!el.isContentEditable) return; el.onkeydown = el.onblur = null; el.contentEditable = 'false'; const v = el.textContent.trim().slice(0, 14); el.textContent = ok && v ? v : old; set(ok && v ? v : old); };
  el.onkeydown = e => { e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') { e.preventDefault(); end(false); } };
  el.onblur = () => end(true);
}
const redrawNames = () => { for (const e of [...$$('.sheet-hd'), ...$$('.plabel'), $('#cr-in')]) e._h = ''; WDIRTY = true; WAT = 0; renderCrumb(); saveIndex(); };
function named(o, v, label) {
  const old = o.name, go = x => { o.name = x; redrawNames(); };
  if (v === old) { go(old); return; }
  go(v); wDid(label, () => go(old), () => go(v));
}
const renameBoard = (b, el) => inlineRename(el || (MODE === 'board' && b === B ? $('[data-crb]') : $('.sheet-nm', b.dom.hd)), b.name, v => named(b, v, '重命名'));
/* 换图标：b: 看板，p: 项目；a: agent 换的是形象 */
function pickFor(key, pt) {
  const id = key.slice(2), o = key[0] === 'b' ? BOARDS[id] : PROJECTS.find(p => p.id === id);
  if (key[0] === 'a') { pickLook(pt, id); return; }
  const was = o.icon, go = v => { o.icon = v; redrawNames(); };
  pickIcon(pt, key[0] === 'b' ? bIcon(o) : pIcon(o), v => { go(v); wDid('更换图标', () => go(was), () => go(v)); });
}
const renameProj = (p, el) => inlineRename(el || $('[data-nm]', PDOM[p.id]), p.name, v => named(p, v, '重命名'));

/* ---------- 新建、删除、搬动看板；这些操作单独一条撤销记录 ---------- */
const WUNDO = [], WREDO = [];
function wDid(label, back, again) { WUNDO.push({ label, back, again, t: performance.now() }); if (WUNDO.length > 40) WUNDO.shift(); WREDO.length = 0; undoUI(); saveIndex(); }
function wUndo() { const u = WUNDO.pop(); if (!u) { say('无可撤销'); return; } u.back(); WREDO.push(u); undoUI(); saveIndex(); say('已撤销：' + u.label); }
function wRedo() { const u = WREDO.pop(); if (!u) return; u.again(); WUNDO.push(u); undoUI(); saveIndex(); say('已重做：' + u.label); }

const AGENT_C = ['#0f9d8a', '#e0457b', '#e07a1f', '#2f6fde', '#8a55e0', '#4f8a10', '#b0507a', '#0b78b8'], PROJ_C = ['#4b4fd6', '#d9480f', '#2e9e4f', '#b5338a', '#0b78b8', '#9a6a12'];
const TPL = { 研究: ['数据', '实验', '文献'], 开发: ['前端', '后端', '测试'], 写作: ['提纲', '写作', '校对'], 空白: ['助手'] };
function putBoard(b, p, i) {
  BOARDS[b.id] = b; p.boards.splice(i, 0, b.id);
  if (!b.dom.el.isConnected) { $('#world').append(b.dom.el); $('#sheets').append(b.dom.sheet); }
  wallLayout(); WDIRTY = true; WAT = 0; saveBoard(b);
}
function takeBoard(b) {
  const p = projOf(b);
  if (b === B) { const a = allBoards(), i = a.indexOf(b); activate(a[i + 1] || a[i - 1]); }
  p.boards.splice(p.boards.indexOf(b.id), 1); delete BOARDS[b.id];
  for (const el of [b.dom.el, b.dom.sheet]) { if (CALM || !b.shown) { el.remove(); continue; } const t = el.style.transform; el.animate([{ opacity: 1, transform: t }, { opacity: 0, transform: t + ' scale(.92)' }], { duration: 220, easing: 'ease-in' }).onfinish = () => { if (!BOARDS[b.id]) el.remove(); }; }
  dropMates(b); wallLayout(); WDIRTY = true; WAT = 0;
}
function addBoard(p, tpl) {
  closeSwitch(); closePop();
  const b = makeBoard({ id: uid('b'), name: tpl === '空白' ? '新看板' : tpl, agents: TPL[tpl].map((n, i) => ({ id: uid('a') + i, name: n, c: AGENT_C[i] })) }), from = PLT[p.id], i = p.boards.length;
  inBoard(b, () => { renderBoard(); settle(); });
  putBoard(b, p, i);
  b.P = { x: from.x, y: from.y }; b.F = { ...tileFit(b), s: tileFit(b).s * 0.3 };   // 从“＋”那里长出来
  wDid('新建看板', () => takeBoard(b), () => putBoard(b, p, i));
  if (!CALM) $$('.frame,.tile', b.dom.el).forEach((f, k) => f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 160 + k * 60, fill: 'backwards' }));
  switchTo(b, { fit: true, done: () => renameBoard(b) });
}
/* 做完的、不想看见的：收起来。不占墙，也不再惦记；搜得到，随时拿出来 */
let SHELF = {};   // 看板 id → { b, p 项目 id, i 原来排第几, t }
const shelved = () => Object.values(SHELF).map(x => x.b), boardOf = id => BOARDS[id] || (SHELF[id] ? SHELF[id].b : null);
const offWall = b => { const p = projOf(b); if (!p || SHELF[b.id]) return; const i = p.boards.indexOf(b.id); takeBoard(b); SHELF[b.id] = { b, p: p.id, i, t: Date.now() }; saveBoard(b); saveIndex(); paintShelf(); };
const onWall = id => { const x = SHELF[id]; if (!x) return null; delete SHELF[id]; putBoard(x.b, PROJECTS.find(p => p.id === x.p) || PROJECTS[0], x.i); saveIndex(); paintShelf(); return x.b; };
function shelve(b, quiet) {
  if (allBoards().length < 2) { say('至少保留一个看板'); return; } if (b === B && MODE === 'board') goWall(); const n = inBoard(b, () => Object.values(S.cards).filter(openTask).length);
  offWall(b); wDid('归档' + b.name, () => onWall(b.id), () => offWall(b)); if (!quiet) say(`「${b.name}」已归档${n ? `，${n} 项未完成的任务已暂停` : ''}`, wUndo);
}
function unshelve(id, done) { const b = onWall(id); if (b) switchTo(b, { fit: true, done }); }
function paintShelf() { const n = Object.keys(SHELF).length, el = $('#shelf'); el.hidden = !n || MODE !== 'wall'; if (n) setHTML(el, `${icon('park')}<span>已归档</span>${n}<span>个</span>`); }
function delBoard(b) {
  if (allBoards().length < 2) { say('至少保留一个'); return; }
  const p = projOf(b), i = p.boards.indexOf(b.id);
  takeBoard(b); wDid('删除' + b.name, () => putBoard(b, p, i), () => takeBoard(b)); say('已删除' + b.name, wUndo);
  if (SW) renderSwitch();
}
function addProj() {
  closeSwitch(); closePop();
  const p = { id: uid('p'), name: '新项目', color: PROJ_C[PROJECTS.length % PROJ_C.length], boards: [] }, on = () => { PROJECTS.push(p); wallLayout(); WDIRTY = true; WAT = 0; }, off = () => { PROJECTS.splice(PROJECTS.indexOf(p), 1); wallLayout(); };
  on(); wDid('新建项目', off, on); paintSheets(); goWall();
  camAnim.done = () => renameProj(p);
}
function delProj(p) {
  const bs = p.boards.map(id => BOARDS[id]), at = PROJECTS.indexOf(p);
  if (allBoards().length <= bs.length) { say('至少保留一个'); return; }
  const off = () => { bs.forEach(takeBoard); PROJECTS.splice(PROJECTS.indexOf(p), 1); wallLayout(); }, on = () => { PROJECTS.splice(at, 0, p); bs.forEach((b, i) => putBoard(b, p, i)); wallLayout(); };
  off(); wDid('删除' + p.name, on, off); say('已删除' + p.name, wUndo);
}
/* 在墙上拖看板：别的看板让位；拖到别的行就是换项目 */
function dragSheet(e) {
  if (!TD.over) { const F = TD.b.F, st = TD.b.dom.el.style; st.setProperty('--px', -F.dx / F.s + 'px'); st.setProperty('--py', -F.dy / F.s + 'px'); st.setProperty('--pw', TW / F.s + 'px'); st.setProperty('--ph', TH / F.s + 'px'); st.setProperty('--uz', U.z.toFixed(4)); st.setProperty('--pc', projOf(TD.b).color); }   // 拖起来的那张纸要盖住别的看板
  const b = TD.b, r = vpRect(), m = toU(e.clientX - r.left, e.clientY - r.top);
  b.P.x = TD.px + (e.clientX - TD.sx) / U.z; b.P.y = TD.py + (e.clientY - TD.sy) / U.z;
  let best = null;
  for (const p of PROJECTS) {
    const ids = p.boards.filter(id => id !== b.id), { y0, y1, x0, x1 } = PSPAN[p.id], d = (m.y < y0 ? y0 - m.y : m.y > y1 ? m.y - y1 : 0) + (x0 === undefined ? 0 : m.x < x0 ? x0 - m.x : m.x > x1 ? m.x - x1 : 0);
    if (!best || d < best.d) best = { p, d, i: ids.filter(id => { const q = BOARDS[id].PT; return m.y > q.y + TH ? true : m.y >= q.y - 200 && m.x > q.x + TW / 2; }).length };
  }
  if (!TD.over || TD.over.p !== best.p || TD.over.i !== best.i) { TD.over = best; wallLayout(); }
}
function dropSheet(d, cancel) {
  const b = d.b, p = projOf(b), i = p.boards.indexOf(b.id), to = d.over;
  for (const el of [b.dom.el, b.dom.sheet]) el.classList.remove('drag');
  const mv = (q, j) => { const c = projOf(b); c.boards.splice(c.boards.indexOf(b.id), 1); q.boards.splice(j, 0, b.id); wallLayout(); WDIRTY = true; WAT = 0; };
  if (!cancel && to && (to.p !== p || to.i !== i)) { mv(to.p, to.i); wDid('移动' + b.name, () => mv(p, i), () => mv(to.p, to.i)); say(to.p === p ? '已移动' : '已移动到' + to.p.name, wUndo); }
  wallLayout();
}
const tplMenu = (p, pt) => openMenu(pt, [{ h: '新看板' }, ...Object.keys(TPL).map(t => ({ i: guessIcon(t, 'Kanban'), t, d: TPL[t].join(' '), f: () => addBoard(p, t) }))], 'tpl' + p.id);
const sheetMenu = (b, pt) => openMenu(pt, [{ i: 'open', t: '打开', f: () => switchTo(b, { fit: true }) }, { i: 'edit', t: '重命名', f: () => renameBoard(b) }, { i: bIcon(b), t: '图标', f: () => pickFor('b:' + b.id, pt) }, { s: 1 }, { i: STANCE[stanceOf(b === B ? S : b.S)][1], t: '关注级别', d: STANCE[stanceOf(b === B ? S : b.S)][0], f: () => openStance(b) }, ...(relOf(b).down ? [{ i: 'undo', t: '恢复', f: () => pickUp(b) }] : [{ h: '搁置，并定时提醒' }, ...whenPicks().filter(x => /早上|下周|一个月/.test(x[0])).map(([t, at]) => ({ i: 'park', t, d: fmtThen(at), f: () => putDown(b, at) }))]), { i: 'fold', t: '归档', d: '不再显示', f: () => shelve(b) }, { s: 1 }, { i: 'trash', t: '删除', danger: 1, f: () => delBoard(b) }], 'sh' + b.id);
const projMenu = (p, pt) => openMenu(pt, [{ i: 'plus', t: '新看板', f: () => tplMenu(p, pt) }, { i: 'edit', t: '重命名', f: () => renameProj(p) }, { i: pIcon(p), t: '图标', f: () => pickFor('p:' + p.id, pt) }, { s: 1 }, { i: 'trash', t: '删除', danger: 1, f: () => delProj(p) }], 'pj' + p.id);

/* ---------- 把一张卡送到另一个看板 ---------- */
function sendMenu(id, anchor) { openMenu(anchor, PROJECTS.flatMap(p => { const bs = p.boards.map(x => BOARDS[x]).filter(b => b !== B); return bs.length ? [{ h: p.name }, ...bs.map(b => ({ i: bIcon(b), c: p.color, t: b.name, f: () => sendCard(id, b) }))] : []; }), 'send' + id); }
function sendCard(id, to) {
  const from = B, c = clone(S.cards[id]), snap = snapshot(id), nid = uid('u'), msgs = threadsOf(S, id).map(clone), ag = agentOf(c) && nameOf(agentOf(c));
  shrinkAway(EL[id], c.title || c.text);
  const go = () => {
    inBoard(to, () => {
      const lane = c.kind === 'decision' ? 'decision' : ['goal', 'constraint', 'note'].includes(c.kind) ? 'anchor' : AGENT_IDS.find(a => nameOf(a) === ag) || AGENT_IDS[0], busy = c.kind === 'activity' && c.status !== 'done';
      const card = { id: nid, lane, kind: busy ? 'plan' : c.kind, status: busy ? 'todo' : c.status === 'blocked' ? 'todo' : c.status, edited: { at: Date.now(), fields: ['new'] }, origin: from.name };
      for (const k of ['title', 'text', 'short', 'why', 'sub', 'body', 'crit', 'rejected', 'steps', 'metrics', 'chart', 'look', 'files', 'summary', 'review', 'doneLine', 'doneWarn', 'progress', 'started', 'finished', 'decidedAt', 'mind', 'metric', 'tool', 'media', 'tone', 'w']) if (c[k] != null) card[k] = c[k];
      if (busy && card.steps) card.steps.forEach(s => { if (s.s === 'run') s.s = 'todo'; });
      emit({ type: 'place', by: 'user', card });
      msgs.forEach((t, i) => t.msgs.forEach((m, j) => emit({ type: 'comment', by: m.by === 'user' ? 'user' : 'board', tid: nid + 't' + i, text: m.text, t: m.at, ...(j ? {} : { card: nid, part: t.part, label: t.label, to: AGENT_IDS[0] }) })));
      for (const t of Object.values(S.threads)) if (t.card === nid) setRead(t.id, t.msgs.length);
    });
    inBoard(from, () => emit({ type: 'remove', by: 'user', id }));
  };
  if (SEL === id) SEL = null;
  go();
  did('移动到' + to.name, () => { inBoard(to, () => S.cards[nid] && emit({ type: 'remove', by: 'user', id: nid, forget: true })); inBoard(from, () => emit({ type: 'restore', by: 'user', ...snap })); }, go);
  say('已移动到' + to.name, true);
}
/* 卡片缩进左上角的入口，告诉你它去了哪 */
function shrinkAway(el, text) {
  if (!el || CALM) return;
  const a = el.getBoundingClientRect(), b = $('#btn-switch').getBoundingClientRect(), g = document.createElement('div');
  g.className = 'ghost'; g.textContent = shortT(text, 16); Object.assign(g.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  document.body.append(g);
  g.animate([{ transform: 'none', opacity: 0.9 }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.08)`, opacity: 0.25 }], { duration: 520, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = () => { g.remove(); $('#btn-switch').animate([{ scale: '1' }, { scale: '1.06' }, { scale: '1' }], { duration: 260 }); };
}

/* ---------- 给看板加一个、减一个 agent ---------- */
function setAgents(b, agents) {
  inBoard(b, () => {
    b.agents = agents; ({ ACTORS, AGENT_IDS, LANE_KEYS, ALL_LANES, LANE_DEF } = laneSetup(agents));
    S = LOG.length ? cloneState(project(LOG.length - 1)) : emptyState(); V = HIST === null ? S : project(HIST);   // 线变了，按新的一组从头推一遍
    for (const a of agents) { CLK[a.id] = CLK[a.id] || 0; RCLK[a.id] = RCLK[a.id] || 0; }
    AS = { n: -1, m: {} }; needSync = true; b.mateKey = '';
  });
  WDIRTY = true; saveIndex();
}
function addAgent() {
  const b = B, a = { id: uid('a'), name: '助手', c: AGENT_C.find(c => !b.agents.some(x => x.c === c)) || AGENT_C[b.agents.length % AGENT_C.length] }, old = b.agents, now = [...old, a]; a.shape = shapesFor(now)[a.id];
  setAgents(b, now); did('添加 Agent', () => setAgents(b, b.agents.filter(x => x.id !== a.id)), () => setAgents(b, [...b.agents, a]));
  renderAll(); flyTo(camForBox({ x: LX - 20, y: LB[a.id].y - 30, w: 900, h: LB[a.id].h + 90 }, Math.max(CAM.z, 0.8), 60)); later(() => renameLane(a.id), 420);
}
function delAgent(a) {
  if (S.lanes[a].length) { say('请先清空该工作线'); return; }
  if (AGENT_IDS.length < 2) { say('至少保留一个'); return; }
  const b = B, old = b.agents; setAgents(b, old.filter(x => x.id !== a)); did('删除 Agent', () => setAgents(b, old), () => setAgents(b, old.filter(x => x.id !== a))); say('已删除', true);
}
const laneMenu = (k, pt) => openMenu(pt, [{ i: 'edit', t: '重命名', f: () => renameLane(k) }, ...(LANE_DEF[k].agent ? [{ i: 'look2', t: '形象', f: () => pickFor('a:' + k, pt) }] : []), { i: 'comment', t: LANE_DEF[k].agent ? '留言' : '评论', f: () => openThread({ lane: k }) }, ...(LANE_DEF[k].agent ? [{ i: S.meta[k].paused ? 'play' : 'pause', t: S.meta[k].paused ? '继续' : '暂停', f: () => pauseAgent(k) }, { s: 1 }, { i: 'trash', t: '删除', danger: 1, f: () => delAgent(k) }] : [])], 'ln' + k);

/* ---------- 墙上悬停：小色块是哪张卡 ---------- */
let TIP = '';
function tipOff() { if (TIP) { TIP = ''; $('#tip').hidden = true; } }
function cardUnder(b, m) {
  return inBoard(b, () => { const x = (m.x - b.T.x) / b.T.s, y = (m.y - b.T.y) / b.T.s; const on = id => { const p = POS[id]; return p && !p.in && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + nh(id); };
    for (const id in V.cards) if (on(id)) return { id, t: V.cards[id].title || V.cards[id].text, k: kindInfo(V.cards[id])[0] };
    for (const id in B.fl.items) if (on(id)) return { id, t: `已收起 ${B.fl.items[id].ids.length} 张`, k: 'fold' }; return null; });
}
function tipAt(e) {
  const r = vpRect(), m = toU(e.clientX - r.left, e.clientY - r.top), b = e.target.closest('.sheet') && boardAt(m), c = b && cardUnder(b, m), el = $('#tip');
  if (!c) { tipOff(); return; }
  const key = b.id + c.id; if (key !== TIP) { TIP = key; el.innerHTML = icon(c.k) + esc(shortT(c.t, 22)); el.hidden = false; }
  el.style.transform = `translate(${clamp(e.clientX - r.left + 14, 8, r.width - el.offsetWidth - 8)}px,${clamp(e.clientY - r.top + 18, 8, r.height - 40)}px)`;
}
/* 点墙上的看板：飞进去看全貌；如果点在要你处理的卡上，落地后闪一下它 */
function enterAt(b, e) {
  const r = vpRect(), c = cardUnder(b, toU(e.clientX - r.left, e.clientY - r.top)), hot = c && inBoard(b, () => inboxItems(S).some(i => i.id === c.id));
  switchTo(b, { fit: true, done: () => { if (hot) flashCard(c.id); } });
}
