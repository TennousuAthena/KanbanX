/* --- 12c-store.js --- */
/* =========================================================
   存在哪。
   直接打开文件：存在浏览器里。
   发布在 magpie 里：那边的网页是隔离的，碰不到浏览器的存档，就存进 magpie 给每个网页配的小库（只在这台机器上，每个人各存各的）。
   小库一份最多 256 KB，所以切成一段一段存；事件只往后加，前面的段不会变，每次只写尾巴上变了的那几段。
   两个窗口同时开着时各写各的一套，头上写明现在认哪一套，所以不会拼串；后写的算数
   ========================================================= */
const LS = (() => { try { localStorage.getItem('x'); return true; } catch (e) { return false; } })(), HOSTED = !!(window.claude && claude.use) && parent !== window;
const MEM = {}, PARTS = {}, GEN = {}, TOSAVE = new Set(), PART = 16000;   // 手上这份、已经存进去的各段、自己写的是哪一套、等着存的
let BANK = null, HURRY = false, outT = 0, outAt = 0, outBusy = false, outBad = 0;
const put = (k, v) => { const s = JSON.stringify(v); if (LS) { try { localStorage.setItem(k, s); } catch (e) { /* 存不了就算了 */ } return; } if (MEM[k] === s) return; MEM[k] = s; TOSAVE.add(k); pushSoon(k.startsWith(KEY) ? 6000 : 300); };
const get = k => { try { return JSON.parse(LS ? localStorage.getItem(k) : MEM[k] || null); } catch (e) { return null; } };
const savedKeys = () => { try { return Object.keys(LS ? localStorage : MEM); } catch (e) { return []; } };
const unsave = k => { if (LS) { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } return; } delete MEM[k]; TOSAVE.add(k); pushSoon(300); };
function pushSoon(ms) { const at = Date.now() + ms; if (!BANK || (outT && outAt <= at)) return; clearTimeout(outT); outAt = at; outT = setTimeout(pushOut, ms); }   // 有更急的就提前
const slices = s => { const a = []; for (let i = 0; i < s.length;) { let j = Math.min(s.length, i + PART); if (/[\uDC00-\uDFFF]/.test(s[j] || '')) j++; a.push(s.slice(i, j)); i = j; } return a; };   // 别把一个表情从中间切开
async function pushOne(k) {
  const { db, at } = BANK, C = db.collection(at), name = k.replace(/[^\w-]/g, '_'), s = MEM[k], now = s === undefined ? [] : slices(s), h = (await C.doc(name).get()).data();
  if (!GEN[k] || !h || h.g !== GEN[k]) { GEN[k] = Math.random().toString(36).slice(2, 9); PARTS[k] = []; }   // 头上认的不是自己这套：整份另写一套，写全了才换过去
  const g = GEN[k], was = PARTS[k], id = (x, i) => C.doc(`${name}.${x}.${i}`); let w = db.writeBatch(), size = 0;
  for (let i = 0; i < Math.max(now.length, was.length); i++) {
    if (now[i] === was[i]) continue; if (size > 4e5) { await w.commit(); w = db.writeBatch(); size = 0; }
    if (i < now.length) { w.set(id(g, i), { g, i, v: now[i], t: Date.now() }); size += now[i].length * 3 + 90; } else w.delete(id(g, i));
  }
  if (now.length) w.set(C.doc(name), { k, g, n: now.length }); else w.delete(C.doc(name));
  if (h && h.g !== g) for (let i = 0; i < h.n; i++) w.delete(id(h.g, i));
  await w.commit(); PARTS[k] = now;
}
async function pushOut() {
  clearTimeout(outT); outT = 0; if (!BANK || outBusy || !TOSAVE.size) return; outBusy = true; const ks = [...TOSAVE]; TOSAVE.clear();
  while (ks.length) {
    try { await pushOne(ks[0]); ks.shift(); outBad = 0; }
    catch (e) {   // 不知道写进去了几段：下次另起一套整份写
      GEN[ks[0]] = ''; ks.forEach(k => TOSAVE.add(k)); if (e.code === 'revoked') BANK = null; else { if (!outBad++) say('保存失败，稍后将自动重试'); pushSoon(Math.min(60000, 5000 * outBad)); } break;
    }
  }
  outBusy = false; if (TOSAVE.size && !outT) pushSoon(3000);
}
/* 打开小库，把上次存的拼回来。库开不了、或者太慢，就当没有，这次也不往里写，免得盖掉上次的 */
async function openBank() {
  if (LS || !window.claude || !claude.use) return; let late = false; const t = new Promise(r => setTimeout(() => { late = true; r(); }, 3000));
  await Promise.race([t, (async () => {
    const db = await claude.use('db'); if (!db) return; let me = null; try { const u = await claude.use('user'); me = u && await u.id(); } catch (e) { /* 没有就放公用的那格 */ }
    const at = me ? `data/users/${me}` : 'save', D = [], V1 = {}; for (let q = db.collection(at).limit(500), z = null; ;) { const r = await (z ? q.startAfter(z) : q).get(); D.push(...r.docs.map(d => ({ ...d.data(), id: d.id }))); if (r.size < 500) break; z = r.docs[r.size - 1]; }
    if (late) return; for (const x of D) if (x && x.g && x.v !== undefined) (V1[x.g] = V1[x.g] || [])[x.i] = x.v;
    for (const x of D) if (x && x.g && x.k && x.n) { const a = Array.from({ length: x.n }, (_, i) => (V1[x.g] || [])[i]); if (!a.includes(undefined)) MEM[x.k] = a.join(''); }
    BANK = { db, at }; const on = new Set(D.filter(x => x.g && x.n).map(x => x.g)), junk = D.filter(x => x.v !== undefined && !on.has(x.g) && Date.now() - (x.t || 0) > 6e5).slice(0, 400);   // 写到一半断掉、没人认的，过十分钟收走
    if (junk.length) { const w = db.writeBatch(); junk.forEach(x => w.delete(db.collection(at).doc(x.id))); w.commit().catch(() => {}); }
  })().catch(() => {})]);
}

/* --- 12d-live.js --- */
/* =========================================================
   接真的 agent。
   页面由本机的看板服务打开时走这条路：内容不再是模拟的，agent 一动这边就跟着变，你做的事它们也收得到。
   你做的事先在页面上生效，再送过去；次序由服务那边排，两边对不上时听它的
   ========================================================= */
const LV = LIVE ? { id: uid('w'), q: [], busy: false, hear: false, on: {}, idx: '', known: [], fix: new Set(), down: 0, saved: '', t: 0, told: 0 } : null;
const lvReq = (p, method = 'GET', v) => fetch(p, { method, headers: { 'X-Board-Key': LIVE.k, ...(v ? { 'Content-Type': 'application/json' } : {}) }, body: v ? JSON.stringify(v) : undefined }).then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); });
const boardAny = id => BOARDS[id] || (SHELF[id] ? SHELF[id].b : null), isGhost = b => !!b && b.id === 'ghost', lvOn = (a, b = B) => ((LV.on[b.id] || {})[a] || {}).on === true, sizeOf = b => (b === B ? LOG : b.LOG).length;

/* ---------- 你做的事：送过去 ---------- */
if (LIVE) LISTENERS.push(e => { if (LV.hear || !STARTED || isGhost(B)) return; if (e.by !== 'user' && e.by !== 'board') return; LV.q.push({ b: B.id, e, at: e.i }); setTimeout(lvPush, 0); if (e.by === 'user') lvAbsent(e); });
async function lvPush() {
  if (LV.busy || !LV.q.length) return; LV.busy = true;
  try {
    while (LV.q.length) {
      const b = LV.q[0].b, k = LV.q.findIndex(x => x.b !== b), part = LV.q.slice(0, k < 0 ? LV.q.length : k), r = await lvReq('/api/emit', 'POST', { b, at: part[0].at, id: LV.id, events: part.map(x => x.e) }); LV.q.splice(0, part.length); if (!r.ok || LV.fix.has(b)) await lvSync(b);
    } lvLink(true);
  } catch (e) { lvLink(false); setTimeout(lvPush, 1500); } finally { LV.busy = false; }
}
/* 次序对不上：把服务那边的整份拿来，再把还没送出去的接在后面 */
async function lvSync(id) {
  const b = boardAny(id); if (!b) return; const { log } = await lvReq('/api/log?b=' + id); LV.fix.delete(id); LV.hear = true;
  try { inBoard(b, () => { LOG = log; S = LOG.length ? cloneState(project(LOG.length - 1)) : emptyState(); if (HIST === null || HIST >= LOG.length) { HIST = null; V = S; } AS = { n: -1, m: {} }; b.gr = null; needSync = true; for (const x of LV.q) if (x.b === id) { delete x.e.i; emit(x.e); x.at = x.e.i; } }); } finally { LV.hear = false; } WDIRTY = true;
}
/* 你让一个不在线的 agent 做事：说清楚它什么时候才会看到 */
function lvAbsent(e) {
  const c = S.cards[e.id || (e.card && e.card.id) || e.card] || (e.type === 'comment' && S.threads[e.tid] && S.cards[S.threads[e.tid].card]), t = e.type === 'comment' ? (S.threads[e.tid] || {}).to : null, a = t && AGENT_IDS.includes(t) ? t : c ? c.kind === 'decision' ? c.by : agentOf(c) : null; if (!a || !AGENT_IDS.includes(a) || lvOn(a) || Date.now() - LV.told < 30e3) return;
  if (!(e.type === 'comment' || (e.type === 'place' && e.card.kind === 'plan') || (e.type === 'update' && ['answer', 'gave', 'redo', 'retry', 'nudge', 'came', 'unpark', 'resume'].includes(e.op)))) return; LV.told = Date.now(); const b = B, n = nameOf(a); setTimeout(() => { if (b === B) say(`${n}当前离线，上线后将查看`); }, 2400);
}

/* ---------- 那边发生的事：接过来 ---------- */
function lvHear(m) {
  if (m.t === 'ev') { const b = boardAny(m.b); if (!b) return; const n = sizeOf(b); if (m.i === n && !LV.q.some(x => x.b === m.b)) { LV.hear = true; try { inBoard(b, () => emit(m.e)); } finally { LV.hear = false; } WDIRTY = true; } else if (LV.q.some(x => x.b === m.b) || LV.busy) LV.fix.add(m.b); else if (m.i >= n) lvSync(m.b).catch(() => {}); return; }
  if (m.t === 'index') { lvIndex(m.index).catch(() => {}); return; } if (m.t === 'on') lvOnline(m.on);
}
/* 谁在线：没变就不重画 */
function lvOnline(on) { const k = x => JSON.stringify(x, (n, v) => n === 'at' ? undefined : v), was = k(LV.on); LV.on = on; if (k(on) === was) return; needSync = true; WDIRTY = true; lvBadge(); }
/* 取完整份看板，到真正连上之间，这一小段里发生的事补上 */
function lvLate(m) { if (m.on) lvOnline(m.on); for (const id in m.n || {}) { const b = boardAny(id); if (b && sizeOf(b) < m.n[id] && !LV.busy && !LV.q.some(x => x.b === id)) lvSync(id).catch(() => {}); } }
let lvES = null, lvN = 0;
function lvListen() {
  const es = lvES = new EventSource(`/api/stream?id=${LV.id}&k=${encodeURIComponent(LIVE.k)}`); es.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.t === 'hi') { if (lvN++) lvAgain(m); else lvLate(m); lvLink(true); return; } lvHear(m); }; es.onerror = () => lvLink(false);
}
/* 断开过又连上：把漏掉的补齐；服务换了新版，页面也跟着换 */
async function lvAgain(m) { if (LV.ver && m.ver !== LV.ver && !EDIT && !CH.q && !LVUP.size) { location.reload(); return; } try { const d = await lvReq('/api/state'); LV.on = d.on; await lvIndex(d.index); for (const id in d.logs) { const b = boardAny(id); if (b && sizeOf(b) !== d.logs[id].length) await lvSync(id); } } catch (e) { /* 过一会儿还会再连 */ } }
function lvLink(ok) { if (ok === !LV.down) return; LV.down = ok ? 0 : Date.now(); if (ok) { lvBadge(); for (const j of [...LVUP.values()]) if (j.go) j.go(); } else setTimeout(() => { if (LV.down) lvBadge(); }, 2500); }

/* ---------- 名单：哪些项目、哪些看板、谁在里面 ---------- */
const lvShape = () => ({ projects: PROJECTS.filter(p => p.id !== 'ghost').map(p => ({ id: p.id, name: p.name, color: p.color, icon: p.icon || null, boards: p.boards.filter(id => id !== 'ghost') })), boards: [...allBoards(), ...shelved()].filter(b => !isGhost(b)).map(b => ({ id: b.id, name: b.name, icon: b.icon || null, agents: b.agents.map(a => ({ id: a.id, name: a.name, c: a.c, job: a.job || '', shape: a.shape })) })), shelf: Object.values(SHELF).map(x => [x.b.id, x.p, x.i, x.t]) });
const lvKnow = () => { const x = lvShape(); LV.idx = JSON.stringify(x); LV.known = [...x.projects.map(p => p.id), ...x.boards.flatMap(b => [b.id, ...b.agents.map(a => b.id + '/' + a.id)])]; };
async function lvIndex(ix) {
  const looks = a => JSON.stringify(a.map(x => [x.id, x.name, x.c, x.job || '', x.shape])); LV.on = LV.on || {};
  for (const m of ix.boards) { const b = boardAny(m.id); if (!b) { const { log } = await lvReq('/api/log?b=' + m.id); if (!boardAny(m.id)) { const nb = makeBoard({ ...m, story: 'free', log }); inBoard(nb, () => { renderBoard(); settle(); }); LV.fresh = nb; } continue; } if (looks(b.agents) !== looks(m.agents)) { LV.hear = true; try { setAgents(b, m.agents); } finally { LV.hear = false; } } if (b.name !== m.name || (b.icon || null) !== (m.icon || null)) { b.name = m.name; b.icon = m.icon; redrawNames(); } }
  const old = PROJECTS.map(p => p.id).join(), away = new Set(ix.shelf.map(r => r[0]));
  for (const p of ix.projects) { let q = PROJECTS.find(x => x.id === p.id); if (!q) { q = { id: p.id, name: p.name, color: p.color, icon: p.icon, boards: [] }; PROJECTS.push(q); } q.name = p.name; q.color = p.color; q.icon = p.icon; for (const id of p.boards) if (SHELF[id]) delete SHELF[id]; q.boards = p.boards.filter(id => boardAny(id) || BOARDS[id]); for (const id of q.boards) if (!BOARDS[id]) BOARDS[id] = boardAny(id); }
  const keep = new Set(ix.boards.map(b => b.id)); for (const b of allBoards()) if (!isGhost(b) && (!keep.has(b.id) || away.has(b.id)) && allBoards().length > 1) { takeBoard(b); const r = ix.shelf.find(x => x[0] === b.id); if (r) SHELF[b.id] = { b, p: r[1], i: r[2], t: r[3] }; }
  PROJECTS = PROJECTS.filter(p => p.id === 'ghost' || ix.projects.some(x => x.id === p.id)); const g = BOARDS.ghost, nb = LV.fresh; LV.fresh = null;
  if (nb) { for (const el of [nb.dom.el, nb.dom.sheet]) if (!el.isConnected) $(el === nb.dom.el ? '#world' : '#sheets').append(el); wallLayout(); if (g) { switchTo(nb, { fit: true }); const i = PROJECTS.findIndex(p => p.id === 'ghost'); setTimeout(() => { if (BOARDS.ghost && B !== BOARDS.ghost) { takeBoard(BOARDS.ghost); if (i >= 0) PROJECTS = PROJECTS.filter(p => p.id !== 'ghost'); wallLayout(); } }, 900); } else say(`新看板「${nb.name}」已创建`); }
  if (old !== PROJECTS.map(p => p.id).join()) wallLayout(); paintShelf(); WDIRTY = true; WAT = 0; lvKnow(); lvBadge();
}
/* 名单你动过就送过去；停在哪、镜头、聊天这些是你自己的，单独存，agent 看不到 */
function lvSave() {
  if (!STARTED || LV.hear) return; const x = lvShape(), t = JSON.stringify(x); if (t !== LV.idx && !LV.down) { const known = LV.known; lvReq('/api/index', 'PUT', { ...x, known, id: LV.id }).catch(() => { LV.idx = ''; }); lvKnow(); }
  clearTimeout(LV.t); LV.t = setTimeout(() => { const me = { active: B.id, here: HERE_T, wchat: WCHAT, boards: Object.fromEntries([...allBoards(), ...shelved()].filter(b => !isGhost(b)).map(b => [b.id, { cam: b.cam, open: b.open, shut: b.shut, seen: b.seen, mark: b.mark, ckq: b.ckq, chat: b.chat, read: b === B ? READ : b.READ }])) }, s = JSON.stringify(me); if (s === LV.saved) return; lvReq('/api/me', 'PUT', me).then(() => { LV.saved = s; }, () => {}); }, 700);
}
/* 关页面、切走的时候，来不及等的也要送到 */
function lvBye() { const me = { active: B.id, here: HERE_T, wchat: WCHAT, boards: Object.fromEntries([...allBoards(), ...shelved()].filter(b => !isGhost(b)).map(b => [b.id, { cam: b.cam, open: b.open, shut: b.shut, seen: b.seen, mark: b.mark, ckq: b.ckq, chat: b.chat, read: b === B ? READ : b.READ }])) }; try { fetch('/api/me', { method: 'PUT', keepalive: true, headers: { 'X-Board-Key': LIVE.k, 'Content-Type': 'application/json' }, body: JSON.stringify(me) }).catch(() => {}); } catch (e) { /* 太大就算了，刚才存过 */ } }

/* ---------- 左上角：谁在线，怎么接 ---------- */
function lvBadge() {
  const b = $('#btn-scene'); if (!b || !LIVE) return; const n = allBoards().reduce((s, x) => s + x.agents.filter(a => lvOn(a.id, x)).length, 0); b.className = 'tag-sim hk-tag' + (LV.down ? ' off' : n ? ' on' : ''); setHTML(b, `${icon(LV.down ? 'unlink' : 'agent')}${LV.down ? '连接中断' : n ? `${n} 个在线` : '无 agent 在线'}`); b.dataset.tip = LV.down ? '看板服务已断开' : '在线状态'; b.dataset.why = LV.down ? '正在重新连接。期间的操作已保存，连接后自动同步' : '查看在线的 agent 及接入方式'; b.removeAttribute('title');
}
const HOOKUP = () => [['Claude Code', 'claude'], ['Codex', 'codex'], ['OpenCode', 'opencode'], ['Cursor', 'cursor']].map(([t, k]) => [t, `${LIVE.run} install ${k}`]);
function openLive() {
  if (HELP) { closeHelp(); return; } closePop(); closeSwitch(); HELP = 'live'; const on = allBoards().flatMap(b => b.agents.map(a => ({ b, a, x: (LV.on[b.id] || {})[a.id] || {} }))).sort((p, q) => !!q.x.on - !!p.x.on || (q.x.at || 0) - (p.x.at || 0));
  $('#help').innerHTML = `<div class="hp hk-p"><header><h2>在线状态</h2><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><div class="hk-l">${on.filter(o => !isGhost(o.b)).slice(0, 12).map(({ b, a, x }) => `<button data-lvgo="${b.id}"><i class="${x.on ? 'on' : ''}"></i>${inBoard(b, () => av(a.id, false, '', x.on ? '' : 'sleepy'))}<span><b>${esc(a.name)}</b><small>${esc(b.name)}${x.by ? ' · ' + esc(x.by) : ''}</small></span><em>${x.on ? '在线' : x.at ? agoZh(x.at) + '离线' : '离线'}</em></button>`).join('') || `<p class="nt">暂无 agent 接入</p>`}</div><h3>接入 agent</h3><p class="nt">接入后，在项目文件夹中照常描述任务即可，agent 开始工作时将自动创建看板</p>${HOOKUP().map(([t, c]) => `<div class="hk-c"><b>${t}</b><code title="${esc(c)}">node …/board.mjs${esc(c.slice(LIVE.run.length))}</code><button class="btn icon" data-lvcopy="${esc(c)}" title="复制">${icon('copy')}</button></div>`).join('')}<p class="nt">在终端中粘贴并运行，仅需安装一次。如需卸载，将 install 改为 uninstall。看板数据保存在 ${esc(LIVE.home || '')}，仅存于本机</p></div>`; $('#help').hidden = false;
}
/* 还没有看板时的那一页 */
const lvStart = () => `<div class="st-m">${icon('wall')}</div><h2>暂无看板</h2>${note('请先接入一个 agent，再在项目文件夹中描述任务。agent 开始工作后，看板将显示在此处')}<div class="hk-s">${HOOKUP().slice(0, 2).map(([t, c]) => `<div class="hk-c"><b>${t}</b><code title="${esc(c)}">node …/board.mjs${esc(c.slice(LIVE.run.length))}</code><button class="btn icon" data-lvcopy="${esc(c)}" title="复制">${icon('copy')}</button></div>`).join('')}</div>`;

/* ---------- 打开页面 ---------- */
async function bootLive() {
  document.documentElement.classList.add('is-live'); let d; for (;;) { try { d = await lvReq('/api/state'); break; } catch (e) { $('#intro h1').innerHTML = '看板服务未启动'; $('#intro .lead').textContent = '正在等待连接，也可在终端运行：' + LIVE.run + ' open'; $('#intro .ges').hidden = true; $('.intro-act').hidden = true; await new Promise(r => setTimeout(r, 1500)); } }
  LV.ver = d.ver; LV.on = d.on || {}; const me = d.me || {}, mine = me.boards || {}, has = d.index.boards.length > 0, ix = has ? d.index : { projects: [{ id: 'ghost', name: '开始', color: '#6b6f78', boards: ['ghost'] }], boards: [{ id: 'ghost', name: '开始', agents: [{ id: 'x', name: '助手', c: '#0f9d8a' }] }], shelf: [] };
  LV.first = { projects: ix.projects.map(p => ({ id: p.id, name: p.name, color: p.color, icon: p.icon || null, boards: p.boards.slice() })), boards: ix.boards.map(b => ({ ...b, story: 'free', ...(mine[b.id] || {}) })), logs: ix.boards.map(b => ({ log: d.logs[b.id] || [], chat: (mine[b.id] || {}).chat || [], read: (mine[b.id] || {}).read || {} })), shelf: ix.shelf, active: me.active, wchat: me.wchat || [], here: me.here || 0 }; boot();
}
function liveGo(old) {
  $('#intro').hidden = true; const want = location.hash.slice(1), t = old.here || 0, gone = t ? Date.now() - t : 0; HERE_T = Date.now(); start(); lvKnow(); lvListen(); lvBadge(); addEventListener('hashchange', () => { const b = BOARDS[location.hash.slice(1)]; if (b && b !== B) switchTo(b, { fit: true }); });
  if (BOARDS[want]) switchTo(BOARDS[want], { fit: true }); else if (allBoards().length < 2) switchTo(B, { fit: true }); else if (gone > 3 * HOUR) { WDIRTY = true; WAT = 0; paintShelf(); openBrief(gone); } else { WDIRTY = true; WAT = 0; paintShelf(); }
}
/* agent 交上来的文件：真的去读 */
const FILES = {};
function liveDoc(b, c, i) {
  const k = `${b.id}/${c.id}/${i}/${c.rev || 1}/${c.upd}`; if (FILES[k]) return FILES[k]; const q = `/api/file?b=${b.id}&c=${c.id}&i=${i}`, f = c.files[i], ext = f.split('.').pop().toLowerCase(), o = FILES[k] = { wait: true }, done = () => { const p = $('#pane-file'); if (p) p._h = ''; needSync = true; renderFile(); };
  if (/^(png|jpe?g|gif|webp|svg)$/.test(ext)) { fetch(q, { headers: { 'X-Board-Key': LIVE.k } }).then(async r => { if (!r.ok) throw new Error((await r.json()).error); const bl = await r.blob(); o.img = URL.createObjectURL(bl); }).catch(e => { o.err = e.message; }).finally(() => { o.wait = false; done(); }); return o; }
  fetch(q, { headers: { 'X-Board-Key': LIVE.k } }).then(async r => { if (!r.ok) { const j = await r.json(); o.err = j.error; o.path = j.path; } else o.text = await r.text(); }).catch(e => { o.err = String(e.message || e); }).finally(() => { o.wait = false; done(); }); return o;
}
/* ---------- 便签里的图片和文件：交给服务存着，看板里只留个名字（srv:…），换文件夹、重启都不会断 ---------- */
const LVUP = new Map(), lvBare = ref => String(ref || '').replace(/^srv:/, '');   // 正在传的几个
const lvMediaURL = (ref, b = B) => '/api/media?' + new URLSearchParams({ b: b.id, f: lvBare(ref), k: LIVE.k });
const lvSend = (blob, q, on) => new Promise((ok, no) => {   // fetch 看不到传了多少，所以用 XHR
  const x = new XMLHttpRequest(); x.open('POST', '/api/media?' + new URLSearchParams(q)); x.setRequestHeader('X-Board-Key', LIVE.k); x.upload.onprogress = e => on(e.total ? e.loaded / e.total : 0);
  x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) { /* 不是看板服务回的 */ } if (x.status === 200 && j.f) ok(j); else no(Object.assign(new Error(j.error || '保存失败'), { hard: x.status >= 400 && x.status < 500 })); }; x.onerror = () => no(new Error('连接中断')); x.send(blob);
});
/* 大图另存一份小的：白板上显示它，agent 看的也是它，原图点开才取。动图不缩，缩了就不动了 */
async function lvShrink(blob, side = 1568) {
  const vec = /svg/.test(blob.type), odd = /avif|bmp|svg/.test(blob.type); if (!vec && !/^image\/(?:png|jpe?g|webp|avif|bmp)$/.test(blob.type)) return null; let im, u = '';
  try { if (vec) { im = new Image(); im.src = u = URL.createObjectURL(blob); await im.decode(); } else im = await createImageBitmap(blob); const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = vec ? 1024 / Math.max(w, h) : Math.min(1, side / Math.max(w, h)); if (k === 1 && blob.size < 5e5 && !odd) return null;
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); const out = await new Promise(r => c.toBlob(r, /jpe?g/.test(blob.type) ? 'image/jpeg' : 'image/webp', 0.86)); return out && (k < 1 || odd || out.size < blob.size) ? out : null;
  } catch (e) { return null; } finally { if (u) URL.revokeObjectURL(u); else if (im && im.close) im.close(); }
}
/* 存一个：返回 { src, pre }。断了不算失败：说清哪个没传完，连上就接着传，也可以点重试；点了取消才算没传成 */
async function lvPutMedia(blob, info = {}) {
  if (blob.size > 200e6) throw new Error('文件超过 200 MB，无法添加'); const b = (info.b && info.b.id) || info.b || B.id, name = info.name || blob.name || '', j = { name, p: 0, n: 0, why: '', go: null, stop: null }, k = uid('up'), at = p => { j.p = p; if (info.on) info.on(p); lvUpShow(); };
  const put1 = async (x, nm1, on) => { for (;;) { try { return await lvSend(x, { b, name: nm1, type: x.type || '' }, on); } catch (e) { if (e.hard) throw e; await new Promise((ok, no) => { j.why = e.message; const t = setTimeout(() => j.go && j.go(), Math.min(20e3, 1500 * 2 ** j.n++)), end = f => () => { clearTimeout(t); j.go = j.stop = null; j.why = ''; f(); lvUpShow(); }; j.go = end(ok); j.stop = end(() => no(Object.assign(new Error('已取消上传'), { stop: true }))); lvUpShow(); }); } } };
  if (!LVUP.size) LV.upAt = performance.now(); LVUP.set(k, j); setTimeout(lvUpShow, 350);
  try { const r = await put1(blob, name, p => at(p * 0.9)), small = info.pre === undefined ? await lvShrink(blob) : info.pre, q = small && small !== blob ? await put1(small, small.type === 'image/jpeg' ? '预览.jpg' : small.type === 'image/png' ? '预览.png' : '预览.webp', p => at(0.9 + p * 0.1)) : null; at(1); return { src: 'srv:' + r.f, pre: q ? 'srv:' + q.f : r.pre ? 'srv:' + r.pre : null }; } finally { LVUP.delete(k); lvUpShow(); }
}
/* 底下一条：正在传哪个、传到多少。本机上一眨眼就传完的，不闪出来 */
function lvUpShow() {
  const L = [...LVUP.values()]; let el = $('#lvup'); if (!L.length) { if (el) el.remove(); return; } const bad = L.filter(j => j.why); if (!el && !bad.length && performance.now() - LV.upAt < 300) return;
  if (!el) { el = document.createElement('div'); el.id = 'lvup'; el.setAttribute('role', 'status'); el.style.cssText = 'position:absolute;left:50%;bottom:116px;transform:translateX(-50%);z-index:12;display:flex;align-items:center;gap:9px;max-width:calc(100% - 28px);height:38px;padding:0 8px 0 13px;border-radius:14px;background:var(--card);color:var(--ink);font-size:13px;white-space:nowrap;box-shadow:var(--pop),0 0 0 1px var(--line2)'; el.onpointerdown = e => e.stopPropagation(); el.onclick = e => { const k = e.target.closest('[data-up]'); if (k) for (const j of [...LVUP.values()]) if (j.go) (k.dataset.up === 'go' ? j.go : j.stop)(); }; $('#say').parentElement.append(el); }
  const M = bad.length ? bad : L, who = M.length > 1 ? `${M.length} 个文件` : esc(shortT(M[0].name || '文件', 22)); setHTML(el, bad.length ? `${icon('unlink')}<span style="overflow:hidden;text-overflow:ellipsis">${esc(bad[0].why)}，${who}尚未上传</span><button class="btn" data-up="go" title="重试" data-why="重新连接后也会自动重试">${icon('again')}重试</button><button class="btn" data-up="stop" title="取消上传">${icon('x')}取消</button>` : `${icon('need')}<span style="overflow:hidden;text-overflow:ellipsis">正在上传 ${who}</span><b style="font-variant-numeric:tabular-nums;padding-right:6px">${Math.round(L.reduce((s, j) => s + j.p, 0) / L.length * 100)}%</b>`);
}
/* 用电脑上的程序打开，或者在文件夹里指给你看 */
function lvOpen(how) { const c = DOC && inDoc(() => V.cards[DOC.id]); if (!c) return; lvReq('/api/open', 'POST', { b: DOC.b, c: DOC.id, i: DOC.i, how }).then(() => say(how === 'show' ? '已在文件夹中显示' : '已打开'), e => say(String(e.message || e))); }
/* 聊天里问倒了，转给干活的那个：变成一句留言，它回了就接到聊天里 */
function liveRelay(m) { const w = m.a.wait; if (!w || w.tid || m.a.got) return; const c = S.cards[w.id], tid = w.tid = uid('t'); emit({ type: 'comment', by: 'user', tid, text: w.q, card: c ? w.id : null, lane: c ? null : w.to, part: null, label: null, to: w.to }); keepChat(); }
if (LIVE) LISTENERS.push(e => {
  if (e.type !== 'comment' || !AGENT_IDS.includes(e.by)) return; const m = B.chat.find(x => x.a && x.a.wait && x.a.wait.tid === e.tid && !x.a.got); if (!m) return; m.a.got = 1; setRead(e.tid, (S.threads[e.tid] || { msgs: [] }).msgs.length);
  const id = S.cards[m.a.wait.id] ? m.a.wait.id : null; B.chat.push({ id: uid('m'), re: m.re, by: e.by, at: Date.now(), st: 'done', late: 1, a: { who: e.by, lead: e.text, p: [], acts: [], next: [], read: id ? [id] : [] } }); if (!BG && chatOpen()) renderChat(); else chatPing(B, e.by, e.text); saveSoon();
});
