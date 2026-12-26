/* --- 04b-mates.js --- */
/* =========================================================
   agent 的样子：bloub 的小家伙，一人一个造型、一个颜色。
   头像是定格的脸；白板上那只是活的，干活、等你、等别人、发呆、睡觉，各有各的样子。
   弹、跳、压扁是样式动画，由浏览器合成，不占主线程；眼神在主循环里算，大家赶在同一拍重画
   ========================================================= */
const BODY = Object.fromEntries(Bloub.SHAPES.map(s => [s.id, s.radii]));
const LOOKS = ['octopus', 'ghost', 'cloud', 'triangle', 'jellyfish', 'droplet', 'squircle', 'hexagon', 'diamond', 'pentagon', 'pebble', 'capsule', 'circle', 'square'];
const LOOK_ZH = { octopus: '章鱼', ghost: '幽灵', cloud: '云', triangle: '三角', jellyfish: '水母', droplet: '水滴', squircle: '方圆', hexagon: '六边', diamond: '菱形', pentagon: '五边', pebble: '石子', capsule: '胶囊', circle: '圆', square: '方块' };
/* 示例里的 agent 造型和分工有点关系：写作是墨滴，讲稿是云，后端是胶囊 */
const SHAPE_OF = { data: 'octopus', exp: 'ghost', lit: 'squircle', write: 'droplet', fig: 'pebble', cite: 'hexagon', say: 'cloud', ppt: 'square', web: 'squircle', api: 'capsule', qa: 'octopus', art: 'jellyfish', law: 'pentagon', way: 'triangle', book: 'cloud' };
/* 自己挑过的优先，剩下的挑这个看板里没人用的 */
function shapesFor(agents) {
  const out = {}, used = new Set();
  for (const a of agents) { const s = a.shape || SHAPE_OF[a.id]; if (BODY[s]) { out[a.id] = s; used.add(s); } }
  for (const a of agents) if (!out[a.id]) { const s = LOOKS.find(x => !used.has(x)) || LOOKS[agents.indexOf(a) % LOOKS.length]; out[a.id] = s; used.add(s); }
  return out;
}
/* 表情。库里自带 16 种，另外加四种：头像用的正脸、闭眼睡觉、笑（眼睛弯起来）、低落（库里的高兴和难过眉眼都往里压，看着像生气） */
const twoEyes = (w, h, tilt = 0) => [{ w, h, tilt, open: 1 }, { w, h, tilt: -tilt, open: 1 }];
const MOOD = { ...Object.fromEntries(Bloub.EXPRESSIONS.map(e => [e.id, e])),
  face: { id: 'face', gaze: { yaw: 3, pitch: 3, roll: -3 }, split: 18, eyes: twoEyes(0.27, 0.52) },
  asleep: { id: 'asleep', gaze: { yaw: 4, pitch: -9, roll: -4 }, split: 17, eyes: twoEyes(0.34, 0.085) },
  joy: { id: 'joy', gaze: { yaw: 4, pitch: 5, roll: 0 }, split: 18, eyes: twoEyes(0.34, 0.2) },
  down: { id: 'down', gaze: { yaw: 2, pitch: -13, roll: 0 }, split: 17, eyes: twoEyes(0.19, 0.36, 26) } };
const MOOD_OF = { run: 'attentive', wait: 'curious', fail: 'down', stuck: 'sleepy', blocked: 'unimpressed', ext: 'unimpressed', idle: 'face', off: 'asleep' };

/* 定格的一帧：避开眨眼的那一下 */
function stillOf(eng, t) { let f = eng.sample(t); for (let i = 0; i < 40 && !f.eyes.every(y => y.open > y.rest * 0.98); i++) f = eng.sample(t += 0.1); return f; }
/* 定格的脸：同一个造型加表情只画一次，到处引用 */
const FACES = {};
function faceId(shape, mood = 'face') {
  const id = `f-${shape}-${mood}`; if (FACES[id]) return id; FACES[id] = 1;
  const f = stillOf(new Bloub.BotEngine(100, 'idle', BODY[shape], MOOD[mood]), 0);
  $('#faces').insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="-114 -114 228 228"><path d="${f.bodyPath}" fill="currentColor"/>${f.eyes.map(y => `<path d="${y.d}" transform="${y.matrix}" fill="#fff"/>`).join('')}</symbol>`);
  return id;
}
const faceSVG = (shape, mood) => `<svg class="face" aria-hidden="true"><use href="#${faceId(shape, mood)}"/></svg>`;
const av = (id, sm, cls = '', mood) => { const a = ACTORS[id] || ACTORS.board; return `<i class="av${a.shape ? ' bot' : ''}${sm ? ' sm' : ''}${cls ? ' ' + cls : ''}" style="--c:${a.c}" title="${esc(nameOf(id))}">${a.shape ? faceSVG(a.shape, mood) : solid(a.icon)}</i>`; };

/* ---------- 白板上活的那只 ---------- */
function makeMate(b, a) {
  const el = document.createElement('button'); el.className = 'mate'; el.dataset.mate = a; el.dataset.mb = b.id;
  el.innerHTML = '<span class="m-i"><svg viewBox="-122 -122 244 244" aria-hidden="true"><path class="m-b"/><path class="m-e"/><path class="m-e"/></svg></span><i class="m-s"></i>';
  $('#mates').append(el);
  const [body, ...eyes] = $$('path', el);
  const ph = Math.random() * 9; el.style.setProperty('--p', `-${ph.toFixed(2)}s`);   // 各走各的节奏
  return { el, inner: el.firstChild, body, eyes, eye: [], tag: el.lastChild, eng: null, x: null, y: null, ph, morph: 0, now: true, land: -1e9, hop: null, react: null, at: '', st: 'idle', act: '', d: '' };
}
function dropMates(b) { for (const a in b.mates) b.mates[a].el.remove(); b.mates = {}; b.mateKey = ''; }
/* 谁在做什么变了才重新算；平时每帧只挪位置 */
function readMates(b) {
  for (const a in b.mates) if (!AGENT_IDS.includes(a)) { b.mates[a].el.remove(); delete b.mates[a]; }
  for (const a of AGENT_IDS) {
    const m = b.mates[a] || (b.mates[a] = makeMate(b, a)), A = ACTORS[a], st = live() ? agentNow(a) : agentState(V, a);
    if (!m.eng) m.eng = new Bloub.BotEngine(100, 'idle', BODY[A.shape], MOOD.face); else if (m.shape !== A.shape) { const t = performance.now() / 1000 + m.ph; m.eng.setShape(BODY[A.shape], t); m.morph = t + 1.5; }
    m.shape = A.shape; m.st = st.state; m.card = st.state === 'idle' ? null : st.card; m.now = true;
    if (m.c !== A.c) { m.c = A.c; m.el.style.setProperty('--c', A.c); }
    const tip = [nameOf(a), st.text || ST[st.state][1]].join(' · '); if (m.tip !== tip) { m.tip = tip; m.el.dataset.tip = tip; m.el.setAttribute('aria-label', tip); }
  }
}
/* 眼睛看哪：dx、dy 是目标相对自己的方向，-1 到 1 */
const lookAt = (dx, dy) => ({ yaw: dx * 27, pitch: -dy * 20, mix: 1, spin: 0, wander: 0.25 });
function drawMate(m, t, mood, look) {
  if (m.mood !== mood) { m.mood = mood; m.eng.setExpression(MOOD[mood], t); m.morph = Math.max(m.morph, t + 1); }
  m.eng.setLook(look, t, 0.16);
  const joy = mood === 'joy'; if (m.joy !== joy) { m.joy = joy; m.el.classList.toggle('joy', joy); }
  const f = CALM ? stillOf(m.eng, t + 3) : m.eng.sample(t);
  if (!m.d || CALM || t < m.morph) { const d = f.bodyPath; if (m.d !== d) { m.d = d; m.body.setAttribute('d', d); } }   // 平时的呼吸起伏不到半个像素，不重画身体
  for (const i of [0, 1]) {
    const y = f.eyes.find(q => q.side === i), c = y && y.coefficients, d = !y ? '' : joy ? 'M-14 6Q0 -15 14 6' : y.d, tf = y ? `matrix(${c.slice(0, 4).map(v => v.toFixed(2))},${Math.round(c[4] * 2) / 2},${Math.round(c[5] * 2) / 2})` : '', k = d + tf;
    if (m.eye[i] === k) continue; m.eye[i] = k; m.eyes[i].setAttribute('d', d); m.eyes[i].setAttribute('transform', tf);
  }
}
/* 头顶的小标记。正在干活就不用标了 */
const TAG = { wait: '?', fail: '!', stuck: icon('eta'), blocked: icon('wait'), ext: icon('ext'), off: icon('pause'), idle: icon('idle'), seen: icon('seen') };
let MPX = 0, MBEAT = 0;
function stepMates(now) {
  const uz = U.z, r = vpRect(), px = clamp(6 + 44 * Math.max(uz * B.T.s, Math.min(uz, 0.37)), 13, 46), far = uz < 0.15, fly = !!(camAnim && camAnim.hop), beat = !CALM && !fly && now >= MBEAT, t0 = now / 1000;
  if (fly) MBEAT = now + 120; else if (beat) MBEAT = now + (px < 26 ? 100 : 55);   // 远处的画得稀一点；镜头在飞时只挪位置，落稳了再画
  if (Math.abs(px - MPX) > 0.2) { MPX = px; $('#mates').style.setProperty('--m', px.toFixed(1) + 'px'); }
  $('#mates').classList.toggle('wee', px < 26);
  for (const id in BOARDS) {
    const b = BOARDS[id], G = b === B ? { VIS, POS, HGT, HN, VISIT, TILE, LOG, HIST, EDIT } : b;
    if (far || !b.shown) { if (!b.mOff) { b.mOff = true; for (const a in b.mates) b.mates[a].el.hidden = true; } continue; }
    b.mOff = false;
    const key = G.LOG.length + '/' + G.HIST; if (b.mateKey !== key) { b.mateKey = key; inBoard(b, () => readMates(b)); }
    const sc = uz * b.T.s, seat = {}, over = px * 0.38 + (Math.min(px * 0.38, 11 * sc) - px * 0.38) * clamp((sc - 0.38) / 0.06, 0, 1);   // 压住卡片多少：近处只占底边的留白，不挡字和按钮
    for (const a in b.mates) {
      const m = b.mates[a], v0 = G.HIST === null && G.VISIT[a], seen = v0 && v0.until > now && G.POS[v0.id] ? v0.id : null, at0 = seen || m.card, p0 = at0 && G.POS[at0], ref = p0 && p0.in || at0, card = ref && G.VIS[ref] && G.POS[ref] ? ref : null;   // 它的卡被收着，就坐在那一叠旁边
      // 坐在卡片右下角；没活干就坐在行尾的“＋”旁边等活
      const v = card && G.VIS[card], q = G.TILE[a], at = card || '+'; if (!(v && v.x !== undefined) && !q) { m.el.hidden = true; continue; }
      const n = card ? seat[card] = (seat[card] || 0) + 1 : 1, low = G.EDIT && G.EDIT.id === card;
      const tx = (v ? v.x + G.POS[card].w : q.x + q.w) - (n - 1) * px * 0.85 / sc, ty = v ? v.y + (G.HGT[card] || G.HN[card] || 100) : q.y + q.h;
      if (m.x === null || CALM) { m.x = tx; m.y = ty; m.at = at; m.hop = null; }
      else if (m.at !== at) { m.at = at; const len = Math.hypot(tx - m.x, ty - m.y) * sc; m.hop = len > 8 ? { x: m.x, y: m.y, t: now, dur: clamp(330 + len * 0.7, 380, 1000), h: clamp(len * 0.24, 12, 90) } : null; }
      let lift = 0;
      if (m.hop) {                                                                             // 换任务：跳过去
        const k = clamp((now - m.hop.t) / m.hop.dur, 0, 1), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
        m.x = m.hop.x + (tx - m.hop.x) * e; m.y = m.hop.y + (ty - m.hop.y) * e; lift = m.hop.h * 4 * k * (1 - k);
        if (k >= 1) { m.hop = null; m.land = now; }
      } else { m.x = tx; m.y = ty; }
      const glad = m.react && m.react.until > now ? m.react : null, st = seen ? 'seen' : m.st;
      const act = CALM ? '' : m.hop ? ' air' : now - m.land < 200 ? ' land' : glad && glad.jump ? ' jump' : st === 'run' && SPEED ? ' bob' : '';
      if (m.act !== act) { m.act = act; m.inner.className = 'm-i' + act; }
      const cx = U.x + (b.T.x + m.x * b.T.s) * uz - px * 0.42, cy = U.y + (b.T.y + m.y * b.T.s) * uz + (low ? px * 0.62 : px / 2 - over) - lift, on = cx > -px && cy > -px && cx < r.width + px && cy < r.height + px;
      if (m.el.hidden === on) m.el.hidden = !on; if (!on) continue;
      const tf = `translate(${(cx - px / 2).toFixed(1)}px,${(cy - px / 2).toFixed(1)}px)`; if (m.tf !== tf) { m.tf = tf; m.el.style.transform = tf; }
      if (m.tagged !== st) { m.tagged = st; m.tag.innerHTML = TAG[st] || ''; m.tag.className = 'm-s s-' + st; }
      const mood = glad ? glad.mood : st === 'seen' ? 'surprised' : MOOD_OF[st];
      if (!(beat || m.now || !m.d || (CALM && m.mood !== mood))) continue;
      m.now = false;
      const t = t0 + m.ph, p = (t * 0.42) % 1;
      const look = st === 'run' && SPEED ? lookAt(-0.95 + 0.85 * p, -0.75 + 0.45 * (Math.floor(t * 0.42) % 3) / 2)   // 一行一行看卡片
        : st === 'wait' && PTR ? lookAt(clamp((PTR.x - cx) / 260, -1, 1), clamp((PTR.y - cy) / 200, -1, 1))  // 等你：望着你的鼠标
        : st === 'seen' ? lookAt(-0.7, -0.6) : null;
      drawMate(m, t, mood, look);
    }
  }
}
/* 你做了什么、它做成了什么，当场给个反应 */
function cheer(a, mood, ms, jump) { const m = B.mates[a], n = performance.now(); if (m) m.react = { mood, until: n + ms, jump }; }
LISTENERS.push(e => {
  if (SEEDING || !B || !B.mates) return;
  const C = S.cards[e.id], who = C && agentOf(C);
  if (e.by === 'user') {
    if (e.type === 'update' && who) { const r = { answer: ['joy', 1], confirm: ['joy', 1], ok: ['joy', 1], gave: ['joy', 1], came: ['joy', 1], retry: ['excited', 1], nudge: ['surprised'], reject: ['down'], redo: ['surprised'] }[e.op]; if (r) cheer(who, r[0], 2200, r[1]); }
    if (e.type === 'comment') { const t = S.threads[e.tid]; if (t && t.to) cheer(t.to, 'surprised', 1100); }
  } else if (AGENT_IDS.includes(e.by)) {
    if (e.type === 'update' && e.patch.status === 'done') cheer(e.by, 'excited', 2000, 1);
    if (e.type === 'update' && e.patch.status === 'failed') cheer(e.by, 'down', 2600);
    if (e.type === 'place' && e.card.kind === 'result') cheer(e.by, 'joy', 2600, 1);
  }
});

/* ---------- 换形象：造型和颜色 ---------- */
function lookHTML(a) {
  const A = ACTORS[a];
  return `<div class="lk-s" style="--c:${A.c}">${LOOKS.map(s => `<button data-look="shape" data-v="${s}" class="${s === A.shape ? 'on' : ''}" title="${LOOK_ZH[s]}">${faceSVG(s)}</button>`).join('')}</div><div class="lk-c">${AGENT_C.map(c => `<button data-look="c" data-v="${c}" class="${c === A.c ? 'on' : ''}" style="--c:${c}" title="颜色"></button>`).join('')}</div>`;
}
function pickLook(anchor, a) { openPop({ key: 'look' + a, cls: 'looks', side: 'below', anchor, look: a, html: lookHTML(a) }); }
function setLook(a, k, v) {
  const b = B, set = o => setAgents(b, b.agents.map(x => x.id === a ? { ...x, ...o } : x)), was = { shape: ACTORS[a].shape, c: ACTORS[a].c }, now = { ...was, [k]: v };
  if (was[k] === v) return;
  set(now); did('更换形象', () => set(was), () => set(now));
  if (POP && POP.look === a) $('#pop').innerHTML = lookHTML(a);
}

/* --- 04e-fold.js --- */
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
const FOLD_CACHE = new WeakMap();
function foldsOf(s) {
  const rev = s._rev || 0, fv = B._foldVer || 0, ed = EDIT && EDIT.id || '', dr = DRAG && DRAG.moved && DRAG.id || '', pp = POP && POP.anchor && POP.anchor.card || '';
  const hit = FOLD_CACHE.get(s);
  if (hit && hit.b === B && hit.rev === rev && hit.lv === LANE_VER && hit.fv === fv && hit.rv === READ_VER && hit.sel === SEL && hit.ed === ed && hit.dr === dr && hit.pp === pp) return hit.fl;
  const open = B.open, by = {}, items = {}, flow = {}, bands = [], ot = idxOf(s).openThreads;
  const hot = new Set(); for (let i = 0; i < ot.length; i++) if (isUnread(ot[i])) hot.add(ot[i].card);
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
      if (aside.length) pack(out, k, aside, 'z');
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
  const fl = { by, items, flow, bands };
  FOLD_CACHE.set(s, { b: B, rev, lv: LANE_VER, fv, rv: READ_VER, sel: SEL, ed, dr, pp, fl });
  return fl;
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
  B._foldVer = (B._foldVer || 0) + 1;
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
const foldAll = on => { B._foldVer = (B._foldVer || 0) + 1; B.open = {}; if (on) { let n = 0; for (let g = 0; g < 4; g++) { const f = foldsOf(V), s = Object.values(f.items).filter(x => x.k === 'stack'); if (!s.length) break; s.forEach(x => { B.open[x.key] = 1; n++; }); } } renderAll(); saveSoon(); };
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

/* --- 04f-flow.js --- */
/* =========================================================
   谁在等谁、源头是什么、哪些事要告诉你。
   全部从卡片和它们的关系推出来，不另外存一份，所以永远和白板一致
   ========================================================= */
const openTask = c => !!c && isTask(c) && c.status !== 'done', isAsk = c => !!c && c.kind === 'question' && c.status === 'open';
/* 关系有前有后：前面的变了，后面的跟着变。依赖和取代是从后往前指的，其余从前往后 */
const BACKWARD = { 依赖: 1, 取代: 1 };
const causeOf = e => BACKWARD[e.rel] ? e.to : e.from, fruitOf = e => BACKWARD[e.rel] ? e.from : e.to;
/* 同一种关系，站在两头各怎么说：[说前面那张, 说后面那张] */
const SAY_REL = { 依赖: ['前置任务', '依赖本项'], 卡住: ['前置决策', '依赖本项'], 影响: ['遵循此项', '遵循本项'], 依据: ['参考此项', '参考本项'], 产出: ['由此项产出', '由本项产出'], 补充: ['补充说明', '由本项补充'], 取代: ['由本项取代', '取代本项'] };
/* 动不了的几种原因。前面几种你动手就能解开，后面两种只能等 */
const SRC = {
  ask: ['question', '待决策'], need: ['need', '待提供'], fail: ['failed', '出错'], loop: ['loop', '循环依赖'], quiet: ['eta', '无进展'], off: ['paused', '已暂停'], paused: ['paused', '已暂停'], ext: ['ext', '等待外部'], parked: ['park', '已搁置'],
};
const SRC_RANK = { ask: 0, need: 0, fail: 0, loop: 0, quiet: 0, off: 1, paused: 1, ext: 2, parked: 3 };
const troubleOf = (s, c) => !c ? '' : c.kind === 'question' ? (isAsk(c) ? c.need ? 'need' : 'ask' : '') : !openTask(c) ? '' : c.parked ? 'parked' : c.status === 'failed' ? 'fail' : c.ext ? 'ext' : c.status === 'paused' ? 'paused' : c.quietAt && c.status === 'running' && !(s.meta[agentOf(c)] || {}).paused ? 'quiet' : '';

/* 整块看板的关系算一次，WeakMap 按 (s, s._rev) 缓存，快照间永不串味 */
const GR_CACHE = new WeakMap();
function graphOf(s = V) {
  const rev = s._rev || 0, hit = GR_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER) return hit.g;
  const C = s.cards, G = { up: {}, down: {}, wait: {}, held: {}, roots: {}, by: {}, src: [], normal: [], stuck: new Set(), ring: new Set() }, add = (m, k, v) => { (m[k] || (m[k] = [])).push(v); };
  for (const id in s.edges) { const e = s.edges[id], a = causeOf(e), b = fruitOf(e); if (!C[a] || !C[b] || a === b) continue; add(G.up, b, { e, id: a }); add(G.down, a, { e, id: b }); }
  const hold = (id, by) => { const w = G.wait[id] || (G.wait[id] = []); if (!w.includes(by)) { w.push(by); add(G.held, by, id); } };
  for (const id in C) {
    const c = C[id]; if (!openTask(c)) continue;
    if (c.status !== 'running') for (const { e, id: x } of G.up[id] || []) if (e.rel === '依赖' ? openTask(C[x]) || isAsk(C[x]) : e.rel === '卡住' && isAsk(C[x])) hold(id, x);
    if (c.waitFor && isAsk(C[c.waitFor])) hold(id, c.waitFor);
    const a = agentOf(c); if (a && s.meta[a] && s.meta[a].paused) hold(id, '@' + a);   // @ 开头的是整个 agent 停着
  }
  // 互相等：Tarjan SCC（O(V+E)），不漏任何相交环（8 字环等）
  const idx = new Map(), low = new Map(), onS = new Set(), stk = [], inLoop = G.ring, src = []; let next = 0;
  const tarjan = v => {
    idx.set(v, next); low.set(v, next); next++; stk.push(v); onS.add(v);
    for (const w of G.wait[v] || []) {
      if (!C[w]) continue;
      if (!idx.has(w)) { tarjan(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onS.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = []; let w;
      do { w = stk.pop(); onS.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1 || (comp.length === 1 && (G.wait[v] || []).includes(v))) {
        comp.sort(); comp.forEach(y => inLoop.add(y));
        src.push({ id: '~' + comp[0], k: 'loop', ids: comp, at: Math.max(...comp.map(y => C[y].at || 0)) });
      }
    }
  };
  for (const id in G.wait) if (C[id] && !idx.has(id)) tarjan(id);
  for (const id in C) { const k = troubleOf(s, C[id]); if (k) src.push({ id, k, at: C[id].quietAt || (C[id].ext || {}).since || (k === 'ask' || k === 'need' ? C[id].at : C[id].upd) }); }
  for (const a of AGENT_IDS) if (s.meta[a] && s.meta[a].paused && G.held['@' + a]) src.push({ id: '@' + a, k: 'off', lane: a, at: s.meta[a].at || 0 });
  // 从每个源头往后数：它卡着谁，隔着几层
  for (const x of src) {
    const q = x.ids ? x.ids.slice() : [x.id], got = new Map(q.map(id => [id, x.ids ? 1 : 0])); x.out = (x.ids || []).map(id => ({ id, from: x.id, d: 1 }));
    for (let qi = 0; qi < q.length; qi++) { const id = q[qi]; for (const n of G.held[id] || []) if (!got.has(n)) { got.set(n, got.get(id) + 1); x.out.push({ id: n, from: id, d: got.get(id) + 1 }); q.push(n); } }
    x.out.forEach(o => { (G.roots[o.id] || (G.roots[o.id] = new Set())).add(x.id); });
  }
  for (const x of src) { x.solo = x.out.filter(o => G.roots[o.id].size === 1).length; x.out.forEach(o => G.stuck.add(o.id)); if (C[x.id] && isTask(C[x.id])) G.stuck.add(x.id); G.by[x.id] = x; }
  G.src = src.filter(x => !(x.k === 'parked' && (G.roots[x.id] || !x.out.length)) && !(x.k === 'paused' && G.roots[x.id])).sort((a, b) => SRC_RANK[a.k] - SRC_RANK[b.k] || b.solo - a.solo || b.out.length - a.out.length || a.at - b.at);
  for (const id in G.wait) if (!G.roots[id] && !inLoop.has(id)) G.normal.push(id);
  GR_CACHE.set(s, { rev, lv: LANE_VER, g: G });
  return B ? (B.gr = G) : G;
}
/* 源头叫什么、为什么停着，说成一句话 */
const srcName = (s, x) => x.k === 'loop' ? x.ids.slice(0, 2).map(id => `「${what(s.cards[id])}」`).join('和') : x.lane ? nameOf(x.lane) : `「${what(s.cards[x.id])}」`;
const extText = (x, now = nowView()) => `${x.who}${x.what ? (/[A-Za-z0-9]$/.test(x.who) ? ' ' : '') + x.what : ''}` + (x.eta ? x.eta > now ? `，预计${fmtEta(x.eta)}有结果` : `，已超过预计时间` : '');
const fmtEta = t => { const k = -dayDiff(t); return (k === 0 ? '今天 ' + fmtClock(t) : k === 1 ? '明天 ' + fmtClock(t) : k === 2 ? '后天' : ' ' + mmdd(t)) + (k === 2 ? '' : ' '); };
/* 等的那件事现在怎样了，三四个字 */
function stateOf(s, id) {
  if (id[0] === '@') return '已暂停';
  if (graphOf(s).ring.has(id)) return '循环依赖';
  const c = s.cards[id], k = troubleOf(s, c); if (k) return { ask: '待决策', need: '待提供', fail: '出错', ext: '等待外部', paused: '已暂停', quiet: '无进展', parked: '已搁置' }[k];
  if (c.kind !== 'activity' && c.kind !== 'plan') return kindInfo(c)[1];
  if (c.status === 'done') return '已完成';
  if (c.kind === 'activity') { const t = etaOf(c); return c.status === 'waiting' ? '等待决策' : t > MIN ? `剩余约 ${fmtDur(t)}` : '进行中'; }
  return graphOf(s).wait[id] ? '等待中' : '待开始';
}
/* 从 a 往前找，会不会等到 b：再加一条“b 等 a”就成了互相等 */
function reaches(s, a, b) {
  const g = graphOf(s), q = [a], got = new Set(q);
  for (let qi = 0; qi < q.length; qi++) {
    const x = q[qi]; if (x === b) return true;
    for (const e of g.up[x] || []) if ((e.e.rel === '依赖' || e.e.rel === '卡住') && !got.has(e.id)) { got.add(e.id); q.push(e.id); }
    const wf = s.cards[x] && s.cards[x].waitFor; if (wf && s.cards[wf] && !got.has(wf)) { got.add(wf); q.push(wf); }
  }
  return false;
}

/* ---------- 卡片最下面一行：在等谁、卡着几件。只写现在用得上的，其余收在右上角的数字里 ---------- */
function waitRow(c) {
  const g = graphOf(V), w = (openTask(c) && g.wait[c.id] || []).filter(x => x[0] !== '@'), bad = g.roots[c.id], out = [];
  if (w.length) {
    const far = bad && [...bad].filter(x => !w.includes(x) && x[0] !== '@').map(x => g.by[x])[0], x = w.find(y => troubleOf(V, V.cards[y])) || w[0];   // 先说有问题的那件
    out.push(`<button class="wr${bad ? ' bad' : ''}" data-rel="${c.id}" title="${bad ? '受阻' : '等待前置任务'}" data-why="${esc('等待：' + w.map(y => what(V.cards[y]) + '（' + stateOf(V, y) + '）').join('、'))}">${icon('wait')}<span><i>等待「${esc(what(V.cards[x]))}」${w.length > 1 ? `等 ${w.length} 项` : ''}</i><em>${stateOf(V, x)}</em></span></button>`);
    if (far && !troubleOf(V, V.cards[x]) && !g.ring.has(c.id)) out.push(`<button class="wr src" data-stuck="${far.id}" title="源头" data-why="点击查看完整链路">${icon('卡住')}<span><i>源头：${esc(srcName(V, far))}</i><em>${SRC[far.k][1]}</em></span></button>`);
  }
  const me = g.by[c.id], n = me ? me.out.length : openTask(c) && !bad ? (g.held[c.id] || []).length : 0;   // 自己都动不了的，就不再说后面还有谁
  if (n) out.push(`<button class="wr ${me ? 'hold' : ''}" ${me ? 'data-stuck' : 'data-rel'}="${c.id}" title="${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}" data-why="${esc((me ? me.out.map(o => o.id) : g.held[c.id]).slice(0, 5).map(x => what(V.cards[x])).join('、'))}">${icon(me ? '卡住' : 'rel')}<span>${me ? `阻塞 ${n} 项` : `${n} 项依赖此项`}</span></button>`);
  return out.length ? `<div class="wrs">${out.join('')}</div>` : '';
}
/* 右上角的数字：和几张卡有关系。指着它亮出来，点开能看、能加、能断 */
const relN = c => { const g = graphOf(V); return new Set([...(g.up[c.id] || []), ...(g.down[c.id] || [])].map(x => x.id)).size; };

/* ---------- 要你知道的事：不用你动手，但该让你知道 ---------- */
const TELL = {
  way: ['方案调整', '原方案不可行，已改用其他方案', 'tell'], late: ['进度延后', '晚于预计时间', 'tell'], cost: ['费用超出', '费用、额度或时间超出预计', 'tell'], odd: ['结果异常', '结果与预期差异较大', 'tell'],
  gone: ['不可撤销', '删除、发布、对外发送等操作', 'ask'], out: ['外部变化', '接口、价格或规定发生变化', 'tell'], clash: ['修改冲突', '两个 agent 修改了同一处内容', 'tell'], found: ['额外发现', '职责范围之外发现的问题', 'tell'],
};
const POL = [['ask', '事先确认'], ['tell', '事后告知'], ['mute', '仅作记录']], polOf = (k, s = S) => (s.policy || {})[k] || STANCE_POL[stanceOf(s)][k] || TELL[k][2];
const tellsOf = (s, id) => { const ix = idxOf(s); return id ? (ix.tellsByCard.get(id) || []) : ix.tellsAll; };
/* 它回了你的话：不用拍板的放在“要你知道”；回话里反过来问你的，才算要你定 */
const asksBack = t => { const x = mdPlain(last(t.msgs).text).trim(); return /[？?][”"』」)）]?$/.test(x) || /(?:告诉我|告知我|请(?:确认|选择|决定|说明|告知)|你说改|你来定|你定|由你(?:决定|确认)|等你)[^。！!]{0,16}[。！!]?$/.test(x); }, mates = t => !t.msgs.some(m => m.by === 'user') && AGENT_IDS.includes(t.msgs[0].by) && ((AGENT_IDS.includes(t.to) && t.to !== t.msgs[0].by) || !(t.card && S.cards[t.card] && (S.cards[t.card].by === 'user' || S.cards[t.card].owner === 'user' || S.cards[t.card].edited))), unreadBack = s => Object.values(s.threads).filter(t => t.status === 'open' && !t.gone && !t.cardGone && (!t.card || s.cards[t.card]) && isUnread(t) && !mates(t));   // mates：agent 之间说的，或者它在自己卡上留的话，不算回你
const knowOf = s => [...tellsOf(s), ...unreadBack(s).filter(t => !asksBack(t)).map(t => { const m = last(t.msgs); return { id: 'rp:' + t.id, tid: t.id, k: 'reply', by: m.by, card: t.card, text: m.text, at: m.at, ops: [] }; })].sort((a, b) => b.at - a.at), tellName = n => n.k === 'reply' ? '已回复' : TELL[n.k][0];
const toldSet = (nid, st) => { if (!nid.startsWith('rp:')) return emit({ type: 'told', by: 'user', nid, st }); const tid = nid.slice(3), t = S.threads[tid]; if (t) { setRead(tid, t.msgs.length); emit({ type: 'thread', by: 'user', tid, patch: { status: st === 'new' ? 'open' : 'resolved' } }); } };
/* 第一句是结论，单独拎出来 */
function firstSay(t) { t = String(t || '').trim(); const m = t.match(/^[^\n]*?[。！？!?](?=.)|^[^\n]+(?=\n)/); return m && m[0].length >= 4 && m[0].length <= 60 && t.length > m[0].length + 6 && !((m[0].match(/\*\*|`/g) || []).length % 2) ? [m[0], t.slice(m[0].length).trim()] : [t, '']; }
function tellHTML(c) {
  const a = tellsOf(V, c.id); if (!a.length) return '';
  return a.slice(0, 2).map(n => { const [h, r] = firstSay(n.text); return `<div class="tl"><div class="tl-h">${icon(n.k)}<b>${TELL[n.k][0]}</b><span class="when">${fmtShort(n.at)}</span></div><p><b>${mdi(h)}</b>${r ? ' ' + mdi(r) : ''}</p>${live() ? `<div class="acts">${tellBtns(n)}${askBtn(n)}</div>` : ''}</div>`; }).join('') + (a.length > 2 ? `<button class="lnk" data-lens="know">其余 ${a.length - 2} 条</button>` : '');
}
const TELL_IC = { back: 'undo', policy: 'policy', pause: 'pause', task: 'plus', first: 'first', redo: 'again', say: 'comment', pick: 'check' };
const tellBtns = (n, at = '') => `<button class="btn ok" ${at} data-told="${n.id}" data-v="ok">${icon('check')}已知悉</button>` + (n.ops || []).map((o, i) => `<button class="btn" ${at} data-told="${n.id}" data-v="${i}">${icon(TELL_IC[o.do] || 'go')}${esc(o.t)}</button>`).join('');
/* 想多问一句：带着这件事去聊 */
const askBtn = (n, at = '') => `<button class="btn icon" ${at} data-ask="${n.card ? '' : esc('「' + firstSay(mdPlain(n.text))[0].replace(/。$/, '') + '」，具体情况是什么？')}" data-id="${n.card || ''}" title="提问" data-why="了解更多信息">${icon('chat')}</button>`;
/* 看到了、或者让它照你说的办。都能撤 */
function tellDo(nid, v) {
  if (nid.startsWith('rp:')) { if (!live()) return; toldSet(nid, 'ok'); did('已知悉', () => toldSet(nid, 'new'), () => toldSet(nid, 'ok')); return '已知悉'; }
  const n = S.tells[nid]; if (!n || !live()) return; const c = n.card && S.cards[n.card], o = v === 'ok' ? null : n.ops[+v], mark = (st, how) => emit({ type: 'told', by: 'user', nid, st, how }), u0 = UNDO.length;
  mark('ok', o ? o.t : null); if (!o) { did('已知悉', () => mark('new'), () => mark('ok')); return '已知悉'; }
  if (o.do === 'policy') setPolicy(n.k, 'ask');
  else if (o.do === 'pause' && c && c.status === 'running') pauseTask(c.id);
  else if (o.do === 'first' && c && c.kind === 'plan') doFirst(c.id);
  else if (o.do === 'redo' && c) redoTask(c.id);
  else if (o.do === 'task') { const id = uid('u'), go = () => emit({ type: 'place', by: 'user', card: { id, kind: 'plan', lane: o.to || n.by, agent: o.to || n.by, status: 'todo', title: o.title || firstSay(n.text)[0], short: shortT(o.title || firstSay(n.text)[0], 12), origin: '额外发现', edited: { at: Date.now(), fields: ['new'] } } }); go(); did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go); }
  else { const tid = uid('t'); emit({ type: 'comment', by: 'user', tid, text: o.say || o.t, card: n.card, lane: n.card ? null : n.by, part: null, label: null, to: n.by }); did(o.t, () => emit({ type: 'thread', by: 'user', tid, patch: { gone: true } }), () => emit({ type: 'thread', by: 'user', tid, patch: { gone: false } })); }
  // 两步合成一步撤
  if (UNDO.length > u0) { const u = UNDO.pop(); did(o.t, () => { u.back(); mark('new'); }, () => { u.again(); mark('ok', o.t); }); }
  return o.do === 'task' ? '已分配给' + nameOf(o.to || n.by) : o.do === 'policy' ? '今后此类事项将事先确认' : '已告知：' + o.t;
}
function setPolicy(k, v) { const was = polOf(k); if (was === v) return; const go = x => emit({ type: 'policy', by: 'user', k, v: x }); go(v); did('调整「' + TELL[k][0] + '」', () => go(was), () => go(v)); }
/* agent 有事要说：按你定的档位，先问、说一声、或者只记下来 */
function speak(a, n) {
  const v = polOf(n.k);
  if (v === 'ask') { const [h, r] = firstSay(n.text); board.place(a, { id: n.id + 'q', kind: 'question', lane: a, status: 'open', stuck: [a], short: TELL[n.k][0], title: n.ask || h, context: n.ask ? n.text : r, blocks: [], options: n.options || [{ label: '同意，按此执行', rec: true, detail: '', decision: n.ask || h, why: '已获同意' }, { label: '不同意，维持原方案', detail: '', decision: '不同意：' + (n.ask || h), why: '由你决定' }] }); if (n.card) board.link(a, n.card, n.id + 'q', '依据'); return; }
  emit({ type: 'tell', by: a, nid: n.id, id: n.card || null, k: n.k, text: n.text, ops: n.ops || [], mute: v === 'mute' });
}

/* --- 04g-keep.js --- */
/* =========================================================
   替你记着。
   人会切来切去，会忘，放久了就管不住；看板不会。所以这里替你记四样东西：
   你停在哪、上次看到什么样、这块打算管多细、到时候要叫你的事。
   项目里的事都在事件里；“你看到哪了”是你这边的，跟着看板存，不进事件
   ========================================================= */

/* ---------- 管多细：每块看板一档，真的影响 agent 怎么做 ---------- */
const STANCE = {
  close: ['重点关注', 'seen', '每日查看', ['调整方案、增加费用前先行确认', '待查看的结果达到 3 项时暂停推进', '每日提示一次更新']],
  reg: ['常规关注', 'today', '每周复核', ['存在疑问时确认', '其他事项告知后继续执行', '每周提示一次更新']],
  free: ['自主推进', 'free', '必要时通知', ['不影响其他任务的事项按推荐方案执行，并记录待复核', '方案调整、额外发现仅作记录', '每月提示一次更新']],
};
const STANCE_POL = { close: { way: 'ask', cost: 'ask' }, reg: {}, free: { way: 'mute', found: 'mute' } }, LOOK = { close: 18 * 60 * MIN, reg: 7 * DAY, free: 30 * DAY }, LIMIT = 3;
const stanceOf = s => s && s.stance ? s.stance.v : 'reg';
function setStance(v) { const was = S.stance && S.stance.v || null; if ((was || 'reg') === v) return; const go = x => emit({ type: 'stance', by: 'user', v: x }); go(v); did('调整为' + STANCE[v][0], () => go(was), () => go(v)); WDIRTY = true; }
/* 盯着的看板：没看过的结果攒满 3 个，就先别往下做，不然你越落越远 */
const unread = s => idxOf(s).unread, overLimit = s => idxOf(s).over;

/* ---------- 说时间 ---------- */
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], HOUR = 60 * MIN;
const weekNo = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return Math.floor((d.getTime() / DAY + 3) / 7 - d.getTimezoneOffset() / 1440 / 7); };
const clock1 = t => { const d = new Date(t); return d.getHours() + ':' + pad2(d.getMinutes()); };
/* 往后说：今天 20:00、明天 9:00、周五 9:00、下周一 9:00、1 月 8 日 */
function fmtThen(t, short) { const k = -dayDiff(t), d = new Date(t), w = weekNo(t) - weekNo(Date.now()), c = short ? '' : ' ' + clock1(t); return k < 0 ? fmtWhen(t) : k === 0 ? '今天' + c : k === 1 ? '明天' + c : k === 2 && short ? '后天' : w === 0 ? WEEK[d.getDay()] + c : w === 1 ? '下' + WEEK[d.getDay()] + c : `${d.getMonth() + 1} 月 ${d.getDate()} 日`; }
const agoZh = t => { const x = fmtDur(Date.now() - t); return x === '刚刚' ? x : x + '前'; };
/* “周五上午问财务”：听出什么时候，剩下的就是要做的事 */
const CN = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12, 半: 0.5 };
const cn = x => {
  if (x in CN) return CN[x];
  const m = String(x).match(/^(二十|十)?([一二三四五六七八九]?)$/);
  if (m && (m[1] || m[2])) return (m[1] === '二十' ? 20 : m[1] === '十' ? 10 : 0) + (CN[m[2]] || 0);
  return +x;
};
function parseWhen(q, now = Date.now()) {
  let t = String(q || ''), day = null, h = null, mi = 0, m, got = false, night = false;
  const d0 = new Date(now), N = '(\\d+|二十[一二三]?|十[一二三四五六七八九]?|[一两二三四五六七八九半])', cut = x => { t = t.replace(x, ' '); got = true; };
  const at = (off, hh = 9, mm = 0) => { const d = new Date(now); d.setDate(d.getDate() + off); d.setHours(hh, mm, 0, 0); return d.getTime(); };
  if ((m = t.match(new RegExp(`(?:再?过)?${N}\\s*个?\\s*(分钟|小时|钟头|天|星期|礼拜|周|月)(?:以后|之后|后)`)))) {
    const n = cn(m[1]), u = m[2]; cut(m[0]);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (/分钟|小时|钟头/.test(u) || n < 1) { const r = now + n * (u === '分钟' ? MIN : /小时|钟头/.test(u) ? HOUR : u === '天' ? DAY : u === '月' ? 30 * DAY : 7 * DAY); return Number.isFinite(r) && r > now ? { at: r, rest: tidyWhen(t) } : null; }
    day = Math.round(n * (u === '天' ? 1 : u === '月' ? 30 : 7));
  }
  if (day === null && (m = t.match(/大后天|后天|明天|明早|明晚|今天|今晚/))) { day = { 大后天: 3, 后天: 2, 明天: 1, 明早: 1, 明晚: 1, 今天: 0, 今晚: 0 }[m[0]]; if (/晚/.test(m[0])) { h = 20; night = true; } if (/早/.test(m[0])) h = 9; cut(m[0]); }
  if (day === null && (m = t.match(/(下下|下|这|本)?个?(?:周|星期|礼拜)([一二三四五六日天末])/))) { const w = '一二三四五六日'.indexOf(m[2] === '天' ? '日' : m[2] === '末' ? '六' : m[2]), cur = (d0.getDay() + 6) % 7, k = { 下下: 14, 下: 7 }[m[1]] || 0; day = w - cur + k; if (!m[1] && day <= 0) day += 7; if (day < 0) day += 7; cut(m[0]); }
  if (day === null && (m = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/))) {
    const mo = +m[1], da = +m[2]; if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    const d = new Date(d0.getFullYear(), mo - 1, da, 9); if (d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    if (d < now - DAY) d.setFullYear(d.getFullYear() + 1); day = Math.round((d - at(0)) / DAY); cut(m[0]);
  }
  if (day === null && (m = t.match(/(?:^|[^\d])(\d{1,2})\s*[日号]/))) {
    const da = +m[1]; if (da < 1 || da > 31) return null;
    const d = new Date(d0.getFullYear(), d0.getMonth(), da, 9); if (d.getDate() !== da) return null;
    if (d < now) d.setMonth(d.getMonth() + 1); day = Math.round((d - at(0)) / DAY); cut(m[0].replace(/^[^\d]/, ''));
  }
  if (day === null && (m = t.match(/月底|年底|下个?月初?|下周/))) { const d = m[0] === '月底' ? new Date(d0.getFullYear(), d0.getMonth() + 1, 0, 9) : m[0] === '年底' ? new Date(d0.getFullYear(), 11, 30, 9) : m[0] === '下周' ? new Date(at(7 - (d0.getDay() + 6) % 7)) : new Date(d0.getFullYear(), d0.getMonth() + 1, 1, 9); day = Math.max(0, Math.round((d - at(0)) / DAY)); cut(m[0]); }
  if ((m = t.match(new RegExp(`(早上|上午|中午|下午|傍晚|晚上|晚)?\\s*${N}\\s*(?:点|[:：])\\s*(半|\\d{1,2})?\\s*分?`))) && (day !== null || m[1] || /[:：]/.test(m[0]))) {
    h = cn(m[2]); mi = m[3] === '半' ? 30 : +m[3] || 0;
    if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(mi) || mi < 0 || mi > 59) return null;
    if ((night || /下午|傍晚|晚/.test(m[1] || '')) && h < 12) h += 12; if (m[1] === '中午' && h < 3) h += 12;
    if (h > 23) return null; cut(m[0]);
  }
  else if ((m = t.match(/早上|上午|中午|下午|傍晚|晚上/))) { h = { 早上: 9, 上午: 10, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20 }[m[0]]; cut(m[0]); }
  t = t.replace(/^(\s*)(之前|以前|前)/, '$1'); if (!got) return null;
  let r = at(day ?? 0, h ?? 9, mi);
  if (!Number.isFinite(r)) return null;
  if (r <= now) r = day === null || day === 0 ? (h === null ? now + HOUR : r + DAY) : r + 7 * DAY;
  return Number.isFinite(r) && r > now ? { at: r, rest: tidyWhen(t) } : null;
}
const tidyWhen = t => t.replace(/(请|麻烦)?(你|帮我|记得|到时候|到时)*再?(提醒|叫|喊|通知)(一下|一声|我|下)*/g, ' ').replace(/^[\s，,。、：:的]+|[\s，,。、：:！!]+$/g, '').replace(/^(我)?\s*(记得|需要|打算|要|得|想|该|就)*\s*/, '').replace(/\s+/g, ' ').trim();

/* ---------- 到时候叫我 ---------- */
function callDue(s, x, now = Date.now()) {
  if (!x || x.st !== 'wait') return 0; const c = x.card && s.cards[x.card]; if ((x.card || x.on) && !c) return 0;
  if (x.on === 'done') return !openTask(c) && !isAsk(c) ? c.finished || c.decidedAt || c.upd : 0;
  if (x.on === 'change') { const i = c.hist.find(i => i > x.n0 && LOG[i] && LOG[i].by !== 'user'); return i === undefined ? 0 : LOG[i].t; }
  return x.at && x.at <= now ? x.at : 0;
}
const callsOf = s => idxOf(s).callsAll, callWhen = x => x.on === 'done' ? '完成后' : x.on === 'change' ? '有更新时' : fmtThen(x.at), downOf = s => callsOf(s).find(x => x.whole && !callDue(s, x));
const callName = (s, x) => x.text || (x.whole ? `查看「${B.name}」` : x.card ? what(s.cards[x.card]) : '再次查看');
function addCall(o) { const cid = uid('k'), go = () => emit({ type: 'call', by: 'user', cid, ...o }); go(); did('设置提醒', () => emit({ type: 'called', by: 'user', cid, st: 'drop' }), () => emit({ type: 'called', by: 'user', cid, st: 'wait' })); WDIRTY = true; return cid; }
function endCall(cid, st = 'done', at) { const x = S.calls[cid]; if (!x) return; const was = { st: x.st, at: x.at }; emit({ type: 'called', by: 'user', cid, st, at }); did(st === 'wait' ? '延后提醒' : st === 'drop' ? '取消提醒' : '已完成', () => emit({ type: 'called', by: 'user', cid, st: was.st, at: was.at }), () => emit({ type: 'called', by: 'user', cid, st, at })); WDIRTY = true; }
const whenPicks = () => { const n = Date.now(), d = new Date(n), at = (off, h) => { const x = new Date(n); x.setDate(x.getDate() + off); x.setHours(h, 0, 0, 0); return x.getTime(); }; return [['一小时后', n + HOUR], ...(d.getHours() < 18 ? [['今天晚上', at(0, 20)]] : []), ['明天早上', at(1, 9)], ['下周一', at(7 - (d.getDay() + 6) % 7, 9)], ['一个月后', at(30, 9)]]; };
function callMenu(id, anchor) {
  const c = S.cards[id], set = o => { addCall({ id, ...o }); say(o.at ? `${fmtThen(o.at)} 提醒` : o.on === 'done' ? '完成后提醒' : '有更新时提醒', true); };
  openMenu(anchor, [{ h: '设置提醒' }, ...whenPicks().map(([t, at]) => ({ i: 'later', t, d: /后/.test(t) || /晚上/.test(t) ? clock1(at) : fmtThen(at), f: () => set({ at }) })), { s: 1 }, ...(openTask(c) ? [{ i: 'done', t: '完成后', f: () => set({ on: 'done' }) }] : []), { i: 'history', t: '有更新时', f: () => set({ on: 'change' }) }], 'call' + id);
}
/* 整块先放下：到时候再叫你，这期间它的事不来打扰 */
function putDown(b, at) { inBoard(b, () => { const o = callsOf(S).find(x => x.whole); if (o) endCall(o.id, 'drop'); addCall({ whole: true, at }); }); WDIRTY = true; WAT = 0; say(`「${b.name}」已搁置，${fmtThen(at)} 提醒`, () => undoOn(b)); }
function pickUp(b) { inBoard(b, () => { const o = callsOf(S).find(x => x.whole); if (o) endCall(o.id, 'done'); }); WDIRTY = true; WAT = 0; }

/* ---------- 目标的每条标准，有没有人在做 ---------- */
/* 他定过“不超过 100 个字”的，看板自己数，不听 agent 报的。跟 Word 一样数：标点算一个，一串英文或数字算一个 */
const zi = s => (String(s || '').match(/[A-Za-z0-9][\w.,%:/-]*|[^\sA-Za-z0-9]/g) || []).length;
const CAP = /(?:不(?:要|能|可以?|得)?超过|别超过|最多|控制在|少于|小于|压到)\s*(\d{2,5})\s*个?字|(\d{2,5})\s*个?字\s*(?:以内|之内|以下)/;
function capOf(v, name) {   // 哪条约束或标准管着这段原文；说的是标题、每一条这种局部的，不拿来卡整段
  const L = [...Object.values(v.cards).filter(x => x.kind === 'constraint' && x.status !== 'superseded').map(x => x.title), ...critsOf(Object.values(v.cards).find(x => x.kind === 'goal'))];
  for (const t of L) { const m = String(t).match(CAP), part = m && (t.match(/标题|题目|名字|提示词|摘要|开头|结尾|每一?(?:条|段|页|句|行|个)|一行/) || [])[0]; if (m && (!part || String(name).includes(part))) return { n: +(m[1] || m[2]), t }; }
  return null;
}
const critsOf = g => String(g && g.crit || '').split(/[；;\n]+/).map(x => x.trim()).filter(Boolean), serves = (c, t) => !!c.aim && (t.includes(c.aim) || c.aim.includes(t));
/* 只有卡片写了自己是为哪条标准做的，才敢说“没人管”；没写就不下结论 */
function critState(s, t) {
  if (s.crit[t]) return { k: 'skip', t: '暂不处理', ids: [] };
  const ix = idxOf(s); if (ix.critMap.has(t)) return ix.critMap.get(t);
  const C = Object.values(s.cards), a = C.filter(c => serves(c, t)), open = a.filter(openTask), ids = a.map(c => c.id), g = graphOf(s);
  const pf = C.find(c => c.kind === 'result' && !c.stale && (c.meets || []).includes(t));
  const m = C.filter(c => c.kind === 'result' && c.metrics && !c.stale).sort((x, y) => y.at - x.at).flatMap(c => c.metrics.filter(x => t.includes(x.k)).map(x => ({ x, c })))[0], goal = m && (targetOf(m.x.k) || critNum(t));
  let res;
  if (goal && isFinite(critVal(m.x.v, t))) { const v = critVal(m.x.v, t), ok = goal.up ? v >= goal.v : v <= goal.v, I = [...new Set([m.c.id, ...ids])]; res = goal.up ? { k: ok ? 'ok' : open.length ? 'run' : 'gap', t: ok ? `已达成，${m.x.v}` : `当前 ${m.x.v}${open.length ? '' : '，未安排'}`, ids: I } : { k: ok ? 'ok' : 'gap', t: ok ? `当前 ${m.x.v}，未超出` : `已超出，当前 ${m.x.v}`, ids: I }; }
  else if (pf && !open.length) res = { k: 'ok', t: '已达成', ids: [...new Set([pf.id, ...ids])] };
  else if (open.length) { const run = open.filter(c => c.kind === 'activity' && c.status === 'running').length, st = open.filter(c => g.stuck.has(c.id)).length; res = st === open.length ? { k: 'stop', t: `${st} 项受阻`, ids } : { k: run ? 'run' : 'wait', t: run ? `${run} 项进行中` : `${open.length} 项待开始`, ids }; }
  else if (a.some(c => c.kind === 'activity' && c.status === 'done')) res = { k: 'ok', t: '已完成', ids };
  else res = ix.hasAim ? { k: 'gap', t: '未安排', ids } : null;
  ix.critMap.set(t, res);
  return res;
}
const critNum = t => { const a = t.match(/(?:≤|<=|不超过|不高于|最多)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*(?:以内|以下|之内)/), b = t.match(/(?:≥|>=|至少|不少于|不低于|达到)\s*(\d[\d.]*)|(\d[\d.]*)\s*[^\d\s，。]{0,3}\s*以上/); return a ? { v: +(a[1] || a[2]), up: false } : b ? { v: +(b[1] || b[2]), up: true } : null; };
/* “77/80”这种，标准写的是百分比，就按百分比算 */
const critVal = (v, t) => { const m = String(v).match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/); return m && /[%％]/.test(t) && +m[2] ? +(m[1] / m[2] * 100).toFixed(2) : parseFloat(String(v).replace(/^[^\d-]*/, '').replace(/,/g, '')); };
/* 约束里写了几月几日的，还剩几天 */
function daysTo(c) { const m = c.kind === 'constraint' && String(c.title).match(/(\d{1,2}) ?月 ?(\d{1,2}) ?[日号]/); if (!m) return null; const n = new Date(), d = new Date(n.getFullYear(), m[1] - 1, +m[2]); if (d < n - DAY * 30) d.setFullYear(n.getFullYear() + 1); return Math.ceil((d - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / DAY); }

/* ---------- 你做过什么，说成一句人话 ---------- */
function mineSay(e) {
  if (e.by !== 'user') return null; const n = id => { const c = S.cards[id]; return `「${c ? what(c) : shortT(S.names[id] || '', 12)}」`; }, p = e.patch || {}, id = e.id || (e.card && e.card.id); let t = '';
  if (e.type === 'place') { const c = e.card, x = `「${shortT(c.short || c.title || mdPlain(c.text), 14)}」`; t = { goal: '设定目标', constraint: '新增约束', decision: '决定', note: '新增便签', plan: c.agent && AGENT_IDS.includes(c.agent) ? `向${nameOf(c.agent)}分配` : '新增任务' }[c.kind]; if (!t) return null; t += c.kind === 'goal' ? '' : x; }
  else if (e.type === 'update') { const k = { answer: '决定', confirm: '确认', reject: '否决', ok: '认可', pause: '暂停', resume: '继续', redo: '要求重做', retry: '重试', nudge: '催办', park: '搁置', unpark: '恢复', gave: '提供' }[e.op]; if (!k) return null; t = k + (e.op === 'answer' && p.title ? `「${shortT(p.title, 16)}」` : n(id)); }
  else if (e.type === 'edit') t = '修改' + n(id); else if (e.type === 'comment') { const x = S.threads[e.tid]; t = `评论“${shortT(oneLine(e.text, 40), 18)}”`; return { t, at: e.t, id: x && x.card }; }
  else if (e.type === 'lane' && 'paused' in p) t = (p.paused ? '暂停' : '恢复') + nameOf(e.lane); else if (e.type === 'relane') t = `将${n(id)}转交给${nameOf(e.lane)}`; else if (e.type === 'stance' && e.v) t = `关注级别调整为${STANCE[e.v][0]}`;
  return t ? { t, at: e.t, id } : null;
}
function myLast(n, from = 0, upto = LOG.length - 1) { const out = [], seen = new Set(); for (let i = upto; i >= 0 && out.length < n; i--) { const e = LOG[i]; if (e.t < from) break; const x = mineSay(e); if (!x || seen.has(x.t)) continue; seen.add(x.t); out.push(x); } return out; }

/* ---------- 你走后变了什么：拿走的那一刻和现在比 ---------- */
function looked(c) {   // 这张卡在你眼里是什么样，三四个字
  if (c.kind === 'activity') return c.status === 'done' ? `已完成${c.doneLine ? '，' + oneLine(c.doneLine, 18) : ''}` : c.status === 'failed' ? '出错' : c.ext ? '等待外部' : c.status === 'waiting' ? '等待决策' : c.status === 'paused' ? '已暂停' : c.quietAt ? '无进展' : `进行中 ${Math.round((c.progress || 0) * 100)}%`;
  if (c.kind === 'plan') return c.parked ? '已搁置' : '待开始'; if (c.kind === 'question') return c.need ? '待提供' : '待决策';
  if (c.kind === 'decision') return c.status === 'superseded' ? '已作废' : '已决定'; if (c.kind === 'assumption') return c.status === 'open' ? '暂按假设执行' : c.status === 'rejected' ? '已否决' : '已确认'; if (c.kind === 'result') return c.stale ? '待重做' : c.review === 'ok' ? '已认可' : '新结果'; return '';
}
/* agent 替你记的“你说过”：你没点头之前，标出来问一声 */
const heard = c => ['decision', 'constraint'].includes(c.kind) && c.owner === 'user' && AGENT_IDS.includes(c.by) && !c.ask && c.answer === undefined && !c.okd && c.status !== 'superseded';   // 你在页面上亲自选的不算，那是你点的
const byAgent = c => AGENT_IDS.includes(c.owner || c.by), ownCall = c => c.kind === 'decision' && c.status !== 'superseded' && byAgent(c);   // 它自己定的，没经过你
function diffSince(k) {
  const was = project(k), rows = [], by = {}, told = Object.values(S.tells).filter(n => n.at > (LOG[k] ? LOG[k].t : 0) && n.st !== 'mute');
  for (const id in S.cards) {
    const c = S.cards[id], o = was.cards[id]; if (!c.hist.some(i => i > k && LOG[i] && LOG[i].by !== 'user')) continue;
    const a = o ? looked(o) : '', z = looked(c), t = c.kind === 'activity' && c.status === 'done' ? c.finished || c.upd : o ? c.upd : c.at; let w = 0, bad = 0;
    if (ownCall(c) && !(o && ownCall(o))) { w = 95; bad = 1; } else if (o && c.kind === 'decision' && c.status === 'superseded' && o.status !== 'superseded') w = 92;
    else if (c.status === 'failed' && !(o && o.status === 'failed')) { w = 90; bad = 1; } else if (isAsk(c) && !o) { w = 86; bad = 1; } else if (c.quietAt && !(o && o.quietAt)) { w = 80; bad = 1; }
    else if (c.kind === 'result' && c.stale && !(o && o.stale)) w = 74; else if (c.kind === 'assumption' && !o) w = 72; else if (c.kind === 'result' && (!o || (c.rev || 1) > (o.rev || 1))) w = 70;
    else if (c.kind === 'activity' && c.status === 'done' && !(o && o.status === 'done')) w = 55; else if (o && o.kind !== c.kind) w = 34; else if (o && o.status !== c.status) w = 30; else if (!o) w = 24; else if (o.kind === 'activity' && a !== z) w = 12;
    const n = told.filter(x => x.card === id).sort((x, y) => y.at - x.at)[0], loud = n && ['cost', 'late', 'odd', 'gone', 'clash'].includes(n.k); if (n) { w = Math.max(w, loud ? 88 : 66); bad = bad || (loud && w === 88 ? 1 : 0); } if (w < 12) continue;
    rows.push({ id, a, z: ownCall(c) && !o ? '代为决策' : isAsk(c) && !o ? '新问题，' + z : n && (w === 88 || w === 66) ? `${TELL[n.k][0]}：${oneLine(firstSay(mdPlain(n.text))[0].replace(/。$/, ''), 22)}` : z || (o ? '已修改' : c.kind === 'note' ? '新增便签' : '新增'), w, t, bad, fresh: !o }); if (w >= 20) by[id] = { a, z, fresh: !o };
  }
  rows.sort((x, y) => y.w - x.w || y.t - x.t); return { was, rows, by, n: rows.filter(r => r.w >= 20).length };
}

/* ---------- 离开时自动留的书签 ---------- */
/* 停在哪张：选中的、正在处理的、刚动过的；都没有就是画面正中那张 */
function markCard(from) {
  if (SEL && S.cards[SEL]) return SEL; if (LENS && LENS.k === 'todo' && LENS.cur && LENS.cur.startsWith(B.id + '/') && S.cards[LENS.cur.split('/')[1]]) return LENS.cur.split('/')[1];
  const m = myLast(1, from).find(x => x.id && S.cards[x.id]); if (m) return m.id; if (CAM.z < 0.45) return null;
  const r = vpRect(), x = (r.width / 2 - CAM.x) / CAM.z, y = (r.height / 2 - CAM.y) / CAM.z; let best = null, d = 1e9; for (const id in S.cards) { const p = POS[id]; if (!p || p.in) continue; const e = Math.hypot(p.x + p.w / 2 - x, p.y + nh(id) / 2 - y); if (e < d) { d = e; best = id; } } return d < 420 ? best : null;
}
function markHere() {
  if (!STARTED || BG || !B || MODE !== 'board' || !live() || !Object.keys(S.cards).length) return null;
  const t = Date.now(), from = B.came || t, stay = t - from, did = myLast(3, from).length, q = CH.q.trim(); B.hq = CH.q;
  if (B.mark && !did && !q && (stay < 8000 || (BACK && BACK.b === B.id && BACK.open && stay < 20000))) return null;   // 只是路过，或者还没补上课：原来的书签不动
  const id = markCard(from), dr = Object.values(DRAFTS).map(v => String(v || '').trim()).find(Boolean), c = S.cards[id], half = q || dr || '';
  B.mark = { t, k: LOG.length - 1, id, half, note: '' }; B.seen = t; saveSoon();
  return { b: B, m: B.mark, open: !!half || did > 0 || (!!c && !!SEL && (isAsk(c) || c.status === 'failed')), stay };
}
/* 你和这块看板现在是什么关系：多久没看、变了几处、该不该看了 */
function relOf(b) {
  const key = b.LOG && b !== B ? b.LOG.length : LOG.length, min = Math.floor(Date.now() / 30000), c = b.rl; if (c && c.key === key && c.min === min && c.m === b.mark) return c;
  return b.rl = inBoard(b, () => { const m = b.mark, t = m ? m.t : b.seen || 0, gone = t ? Date.now() - t : 0, dn = downOf(S), k = m ? Math.min(m.k, LOG.length - 1) : t ? LOG.reduce((a, e, i) => e.t <= t ? i : a, 0) : -1, here = b === B && !BG && MODE === 'board'; return { key, min, m, t, gone: here ? 0 : gone, n: t && !here && gone > 5 * MIN ? diffSince(k).n : 0, k, st: stanceOf(S), down: dn || null, late: !here && !!t && !dn && gone > LOOK[stanceOf(S)] }; });
}
/* 有什么更新、上次什么时候看的：只陈述，不评价。人很忙，隔多久看都正常 */
const updZh = (r, sep = ' · ') => [r.n ? `${r.n} 处更新` : '', `上次查看 ${fmtSpan(r.gone)}前`].filter(Boolean).join(sep), remindZh = w => w + (/\d$/.test(w) ? ' ' : '') + '提醒', zhPad = s => (/^[\dA-Za-z]/.test(s) ? ' ' : '') + s + (/[\dA-Za-z]$/.test(s) ? ' ' : '');   // 夹在汉字里的数字和字母，两边空一格
/* 墙上看板名字下面那一行 */
function relLine1(b) {
  const r = relOf(b), nm = r.m && r.m.id && inBoard(b, () => S.cards[r.m.id] ? what(S.cards[r.m.id]) : '');
  if (r.down) return ['dn', 'park', `已搁置，${remindZh(fmtThen(r.down.at, true))}`]; if ((r.late || r.gone > HOUR) && r.n) return [r.late ? 'late' : '', 'history', updZh(r)];
  if (nm) return ['', 'here', `上次位置：「${nm}」`]; return r.late ? ['', 'history', updZh(r)] : null;
}

/* 你还没去看过的看板，写一句它现在怎么样 */
const nowLine = b => inBoard(b, () => { const T = Object.values(S.cards).filter(isTask), run = T.filter(c => c.kind === 'activity' && c.status === 'running' && !c.quietAt && !agentOff(c)), open = T.filter(openTask); return run.length ? ['', 'activity', `进行中：「${what(run[0])}」${run.length > 1 ? `等 ${run.length} 项` : ''}`, 1] : !T.length ? null : open.length ? ['', 'plan', `${open.length} 项未完成`, 1] : ['', 'done', `${T.length} 项已全部完成`, 1]; });

/* ---------- 盘一盘：你可能忘了的，和没经过你的 ---------- */
const SPAN = { old: 14 * DAY, park: 7 * DAY };
function checkItems(all) {
  const C = Object.values(S.cards), now = Date.now(), out = [], g = graphOf(S), add = (k, id, w, at, t) => out.push({ k, id, w, at, t, ic: { ruled: 'auto', gap: 'aim', old: 'history', parked: 'park', spot: 'spot', gone: 'seen', fin: 'done' }[k], label: CK_ZH[k], pr: w, who: id && S.cards[id] ? [agentOf(S.cards[id]) || S.cards[id].by] : [] });
  if (all && B !== ALLB) { const r = relOf(B); if (r.late && r.n) add('gone', null, 0.5, r.t, B.name); }
  for (const c of C) if (ownCall(c) && !c.okd) add('ruled', c.id, 1, c.decidedAt || c.at, c.title);
  const goal = C.find(c => c.kind === 'goal'); if (goal) critsOf(goal).forEach((t, i) => { const x = critState(S, t); if (x && x.k === 'gap') out.push({ k: 'gap', id: goal.id, tid: 'c' + i, crit: t, w: 2, pr: 2, at: goal.at, t, ic: 'aim', label: CK_ZH.gap, who: [] }); });
  const age = c => Math.max(c.okd || 0, c.decidedAt || c.at, c.edited ? c.edited.at : 0); C.filter(c => ['constraint', 'decision'].includes(c.kind) && c.status !== 'superseded' && !byAgent(c) && now - age(c) > SPAN.old && daysTo(c) === null).sort((a, b) => age(a) - age(b)).slice(0, ckLeft('old', 2)).forEach(c => add('old', c.id, 3, age(c), c.title));
  for (const c of C) if (c.parked && now - Math.max(c.upd, c.okd || 0) > SPAN.park) add('parked', c.id, 4, c.upd, c.title);
  const s = C.filter(c => c.kind === 'activity' && c.status === 'done' && !c.okd && now - (c.finished || c.upd) < 14 * DAY && !c.hist.some(i => LOG[i] && LOG[i].by === 'user') && !(g.down[c.id] || []).some(x => S.cards[x.id].kind === 'result' && S.cards[x.id].review === 'ok')).sort((a, b) => (g.down[b.id] || []).length - (g.down[a.id] || []).length || (b.finished || 0) - (a.finished || 0))[0]; if (s && ckLeft('spot', 1) && Object.values(S.cards).filter(isTask).length > 5) add('spot', s.id, 5, s.finished || s.upd, s.title);
  { const T = C.filter(isTask), t = Math.max(0, ...T.map(c => c.finished || c.upd)); if (goal && T.length > 2 && !T.some(openTask) && !C.some(isAsk) && now - t > 2 * DAY && now - (goal.okd || 0) > 7 * DAY) add('fin', goal.id, 0.8, t, B.name); }
  return out.sort((a, b) => a.w - b.w || a.at - b.at);
}
/* 旧的一天最多问两件，抽查一天一件：盘一次两分钟，不能越盘越多 */
const ckDay = () => mmdd(Date.now()), ckLeft = (k, max) => Math.max(0, max - (B.ckq && B.ckq.d === ckDay() ? B.ckq[k] || 0 : 0)), ckUse = (k, n) => { if (!B.ckq || B.ckq.d !== ckDay()) B.ckq = { d: ckDay() }; B.ckq[k] = Math.max(0, (B.ckq[k] || 0) + n); saveSoon(); };
const CK_ZH = { ruled: '代为决策', gap: '未安排', old: '历史决策', parked: '搁置事项', spot: '过程抽查', gone: '看板更新', fin: '全部完成' };
let ALLB = null;   // 看全部看板时，当前这块不用提醒你去看
