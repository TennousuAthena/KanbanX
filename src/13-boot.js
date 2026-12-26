/* =========================================================
   第 10 部分：自动保存，以及启动
   ========================================================= */
/* 每个看板单独存一份，只存改过的；刷新页面，你的改动还在 */
const DEMO_NOW = 15;   // 示例内容改过就加一：存档里的示例比它旧，开场会提示换新的
let DEMO_AT = 0;
const KEY = 'agent-board/3', OLD_KEY = 'agent-board/2', DIRTY = new Set();
function saveBoard(b) { if (STARTED && !LIVE) put(KEY + ':' + b.id, b === B ? { log: LOG, read: READ, chat: b.chat } : { log: b.LOG, read: b.READ, chat: b.chat }); }
function saveIndex() { if (LIVE) return lvSave(); if (STARTED) put(KEY, { demo: DEMO_AT, projects: PROJECTS, active: B.id, here: HERE_T, wchat: WCHAT, shelf: Object.values(SHELF).map(x => [x.b.id, x.p, x.i, x.t]), boards: [...allBoards(), ...Object.values(SHELF).map(x => x.b)].map(b => ({ id: b.id, name: b.name, icon: b.icon, agents: b.agents, story: b.story, cam: b.cam, open: b.open, shut: b.shut, seen: b.seen, mark: b.mark, ckq: b.ckq })) }); }
function saveAll() { if (!STARTED) return; if (LIVE) { DIRTY.clear(); lvSave(); return; } saveIndex(); for (const id of DIRTY) if (BOARDS[id]) saveBoard(BOARDS[id]); DIRTY.clear(); if (HURRY) { HURRY = false; pushSoon(50); } }
LISTENERS.push(e => { if (STARTED && B) DIRTY.add(B.id); if (e.by === 'user') HURRY = true; });   // 你改的马上存，它们干活的动静攒一攒
setInterval(() => { if (DIRTY.size && !camAnim) saveAll(); }, 1200);
for (const [o, t] of [[window, 'pagehide'], [document, 'visibilitychange']]) o.addEventListener(t, () => { if (t === 'pagehide' || document.hidden) { if (B && !BG && MODE === 'board') { const m = B.mark; markHere(); if (B.mark !== m && B.mark && m && m.note && !m.read) B.mark.note = m.note; } saveAll(); if (LIVE) lvBye(); else pushOut(); } else if (B) B.came = Date.now(); });
function clearSaved() { savedKeys().filter(k => k.startsWith(KEY)).forEach(unsave); }

/* 上次的看板；没有的话，看看有没有第二版只有一个看板时存下的改动 */
function loadSaved() {
  if (LIVE) return LV.first;
  const d = get(KEY);
  if (d && Array.isArray(d.projects) && d.boards && d.boards.length) {   // 有一块读坏了，别的照样留着
    const L = d.boards.map(b => [b, get(KEY + ':' + b.id)]).filter(([, l]) => l && Array.isArray(l.log)), ok = new Set(L.map(([b]) => b.id));
    if (L.length) return { ...d, projects: d.projects.map(p => ({ ...p, boards: p.boards.filter(id => ok.has(id)) })), boards: L.map(x => x[0]), logs: L.map(x => x[1]) };
  }
  const o = get(OLD_KEY); return o && Array.isArray(o.log) && o.log.length ? { old: o } : null;
}
function build(d) {
  for (const id in BOARDS) { const b = BOARDS[id]; b.dom.el.remove(); b.dom.sheet.remove(); }
  $('#mates').innerHTML = ''; BOARDS = {}; SHELF = {}; PREV = BACK = AWAY = BRIEF = ROUND = null; HELD.length = 0; PROJECTS = []; B = null; WUNDO.length = WREDO.length = 0;
  DEMO_AT = d && d.projects ? d.demo || 0 : DEMO_NOW; WCHAT = (d && d.wchat) || []; if (d && d.projects) { PROJECTS = d.projects; d.boards.forEach((b, i) => makeBoard({ ...b, ...(d.logs[i] || {}) })); }
  else { seedAll(); (d && d.mine || []).forEach(m => { let p = PROJECTS.find(x => x.id === m.p.id); if (!p) PROJECTS.push(p = { ...m.p, boards: [] }); makeBoard({ ...m.b, ...m.l }); p.boards.push(m.b.id); }); if (d && d.old) { const b = BOARDS.b1; inBoard(b, () => { LOG = d.old.log; READ = d.old.read || {}; S = V = cloneState(project(LOG.length - 1)); needSync = true; }); } }
  for (const [id, p, i, t] of (d && d.shelf) || []) { const b = BOARDS[id]; if (!b) continue; b.dom.el.remove(); b.dom.sheet.remove(); delete BOARDS[id]; SHELF[id] = { b, p, i, t }; }   // 收起来的：读进来，但不摆上墙
  const first = BOARDS[d && d.active] || allBoards()[0];
  if (B) Object.assign(B, grab());   // 先把手上这个看板的状态放回去，再换
  bind(first); for (const el of [B.dom.el, B.dom.sheet]) el.classList.add('on');
  // 懒渲染：启动时只同步渲染并测量当前看板，其余看板在墙面/切换时按需绘制
  inBoard(first, () => { renderBoard(); settle(); });
  for (const b of allBoards()) if (b !== first) { b.needSync = true; b.shown = false; b.dom.el.style.display = 'none'; }
  VPR = null; wallLayout();
  for (const b of allBoards()) { b.P = {}; b.F = {}; }
  stepTiles(9e3); Object.assign(U, wallCam()); camFromU(); paintCam();
  WDIRTY = true; WAT = 0; undoUI(); renderPanel(); renderCrumb(); paintSheets();
}
/* 从墙上推近到第一个看板正在做的地方：问题马上会冒出来 */
const start = () => { STARTED = true; $('#intro').hidden = true; for (const L of [WCHAT, ...allBoards().map(b => b.chat)]) for (const m of L) if (m.a && m.st !== 'done') { m.st = 'done'; delete m._t; if (m.a.text === '') m.a.text = '*回答未完成，请重新提问。*'; } for (const b of allBoards()) inBoard(b, () => b.chat.filter(m => m.a && m.a.wait && !m.a.got).slice(-3).forEach(waitLate)); for (const b of allBoards()) DIRTY.add(b.id); };   // 没动过的看板也要先存一份，不然刷新后是空的
function enterFirst() {
  start();
  const b = BOARDS.b1; if (!b) { switchTo(B); return; }
  switchTo(b, { dur: 1700, cam: () => { const x = POS.da2, y = POS.da5; return x && y ? camForBox({ x: x.x - 10, y: LB.data.y, w: y.x + y.w + 330 - x.x, h: LB.data.h + 40 }, 1, 24) : fitCam(); } });
}
function restart(mine) { STARTED = false; clearSaved(); closePop(); setMode('wall'); build(Array.isArray(mine) ? { mine } : null); enterFirst(); mediaSweep(); }
/* 存档里你自己建的看板：换示例时留着 */
function ownBoards(d) { return d.boards.map((b, i) => ({ b, l: d.logs[i], p: d.projects.find(p => p.boards.includes(b.id)) || d.projects.find(p => (d.shelf || []).some(x => x[0] === b.id && x[1] === p.id)) || { id: 'pm', name: '自建看板', color: '#6b6f78', boards: [] } })).filter(x => !/^(b[1-6]|x_.+)$/.test(x.b.id)); }
function boot() {
  { const n = get('agent-board/notes'); NOTES = n !== false; $('#app').classList.toggle('notes', NOTES); $('#btn-notes').classList.toggle('on', NOTES); LINES = get('agent-board/lines') === true; REAL = get('agent-board/real') === true; QUIET = get('agent-board/quiet') === true; }
  $('#app').classList.toggle('hosted', HOSTED);
  const root = document.documentElement, sys = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; setTheme(root.dataset.theme || sys());
  new MutationObserver(() => { const t = root.dataset.theme || sys(); if (t !== THEME) setTheme(t); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });   // magpie 那边换了深浅色，跟着换
  MODE = 'wall'; $('#app').classList.add('wall');
  const old = loadSaved(); build(old); bindUI();
  requestAnimationFrame(t => { LAST = t; requestAnimationFrame(frame); setTimeout(() => { READY = true; }, 400); });
  if (LIVE) { liveGo(old); return; } setTimeout(() => mediaSweep(DAY), 20e3);
  handOver(old); $('#intro-resume').hidden = !old;
  const stale = !!old && !!old.projects && (old.demo || 0) < DEMO_NOW;   // 存的是旧示例
  if (old) { $('#intro-go').innerHTML = stale ? icon('again') + '载入新示例' : icon('again') + '重新开始'; $('#intro-go').classList.toggle('on', stale); $('#intro-resume').classList.toggle('on', !stale); $('#intro-new').hidden = !stale; $('#intro').classList.toggle('stale', stale); }
  $('#intro-go').onclick = () => { if (stale) restart(ownBoards(old)); else if (old) restart(); else enterFirst(); };
  $('#intro-back').onclick = () => { start(); openScene('back'); };
  { const k = Object.keys(SCENES).find(k => SCENES[k].real); $('#intro-real').hidden = !k; $('#intro-real').onclick = () => { start(); openScene(k); }; }
  $('#intro-resume').onclick = () => { const t = old.here || Math.max(0, ...allBoards().map(b => Math.max(b.seen || 0, b.mark ? b.mark.t : 0))), gone = Date.now() - t; HERE_T = Date.now(); start(); if (t && gone > 3 * HOUR) { WDIRTY = true; WAT = 0; paintShelf(); openBrief(gone); } else switchTo(B); };   // 隔了半天才来：先说从哪开始
  try { if (window.claude && claude.use) claude.use('sample').then(s => { MODEL = s || null; renderChat(); }, () => {}); } catch (e) { /* 不在 magpie 里打开，就只有模拟的 */ }
}
/* 页面发布了新版本，看着的人会被自动换过去。交接一下停在哪，新的一开就接着看，不从开场面板重来 */
function handOver(old) {
  const H = !LIVE && window.claude && claude.hot; if (!H || !H.snapshot || !H.ready) return; const el = $('#intro'); el.style.visibility = 'hidden'; setTimeout(() => { el.style.visibility = ''; }, 350);
  H.snapshot(async () => { if (!STARTED || !B) return {}; saveAll(); await Promise.race([pushOut(), new Promise(r => setTimeout(r, 600))]); return { on: 1, b: B.id, wall: MODE === 'wall', cam: { x: CAM.x, y: CAM.y, z: CAM.z }, lens: LENS ? { k: LENS.k, tab: LENS.tab } : null, sp: SPEED }; });
  H.ready(d => {
    if (!d || !d.on || !old || STARTED || !BOARDS[d.b]) return; HERE_T = Date.now(); start(); setSpeed(d.sp ?? 1);
    if (d.wall) { WDIRTY = true; WAT = 0; paintShelf(); return; } const b = BOARDS[d.b]; if (B !== b) activate(b); setMode('board'); Object.assign(CAM, d.cam); camAnim = null; applyCam(); renderAll(); settle(); if (d.lens) openLens(d.lens.k, { tab: d.lens.tab });
  });
}
if (LIVE) bootLive(); else if (LS) boot(); else openBank().then(boot);
