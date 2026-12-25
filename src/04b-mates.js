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
