import Inline from '../ui/Inline.svelte';
import { agentNow, agentState } from '../../core/agents.ts';
import { app, board, inBoard, LISTENERS, live, nameOf } from '../../core/context.ts';
import { ST } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { clamp } from '../../core/util.ts';
import { $, $$, vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { ui } from '../state.ts';
import { drop, show, together } from '../ui/show.svelte.ts';
import { type Bit, ic } from '../ui/views.ts';
import { Bloub } from '../vendor/bloub.js';
import { U } from '../wall/wall.ts';
import { BODY, MOOD, MOOD_OF, stillOf } from './face.ts';

/* ---------- 白板上活的那只 ---------- */
function makeMate(b, a) {
  const el = document.createElement('button');
  el.className = 'mate';
  el.dataset.mate = a;
  el.dataset.mb = b.id;
  el.innerHTML =
    '<span class="m-i"><svg viewBox="-122 -122 244 244" aria-hidden="true"><path class="m-b"/><path class="m-e"/><path class="m-e"/></svg></span><i class="m-s"></i>';
  $('#mates').append(el);
  const [body, ...eyes] = $$('path', el);
  const ph = Math.random() * 9;
  el.style.setProperty('--p', `-${ph.toFixed(2)}s`); // 各走各的节奏
  return {
    el,
    inner: el.firstChild,
    body,
    eyes,
    eye: [],
    tag: el.lastChild,
    eng: null,
    x: null,
    y: null,
    ph,
    morph: 0,
    now: true,
    land: -1e9,
    hop: null,
    react: null,
    at: '',
    st: 'idle',
    act: '',
    d: '',
  };
}

export function dropMates(b) {
  for (const a in b.mates) drop(b.mates[a].el);
  b.mates = {};
  b.mateKey = '';
}

/* 谁在做什么变了才重新算；平时每帧只挪位置 */
function readMates(b) {
  for (const a in b.mates)
    if (!board.agentIds.includes(a)) {
      drop(b.mates[a].el);
      delete b.mates[a];
    }
  for (const a of board.agentIds) {
    const m = b.mates[a] || (b.mates[a] = makeMate(b, a)),
      A = board.actors[a],
      st = live() ? agentNow(a) : agentState(board.view, a);
    if (!m.eng) m.eng = new Bloub.BotEngine(100, 'idle', BODY[A.shape], MOOD.face);
    else if (m.shape !== A.shape) {
      const t = performance.now() / 1000 + m.ph;
      m.eng.setShape(BODY[A.shape], t);
      m.morph = t + 1.5;
    }
    m.shape = A.shape;
    m.st = st.state;
    m.card = st.state === 'idle' ? null : st.card;
    m.now = true;
    if (m.c !== A.c) {
      m.c = A.c;
      m.el.style.setProperty('--c', A.c);
    }
    const tip = [nameOf(a), st.text || ST[st.state][1]].join(' · ');
    if (m.tip !== tip) {
      m.tip = tip;
      m.el.dataset.tip = tip;
      m.el.setAttribute('aria-label', tip);
    }
  }
}

/* 眼睛看哪：dx、dy 是目标相对自己的方向，-1 到 1 */
const lookAt = (dx, dy) => ({ yaw: dx * 27, pitch: -dy * 20, mix: 1, spin: 0, wander: 0.25 });

function drawMate(m, t, mood, look) {
  if (m.mood !== mood) {
    m.mood = mood;
    m.eng.setExpression(MOOD[mood], t);
    m.morph = Math.max(m.morph, t + 1);
  }
  m.eng.setLook(look, t, 0.16);
  const joy = mood === 'joy';
  if (m.joy !== joy) {
    m.joy = joy;
    m.el.classList.toggle('joy', joy);
  }
  const f = CALM ? stillOf(m.eng, t + 3) : m.eng.sample(t);
  if (!m.d || CALM || t < m.morph) {
    const d = f.bodyPath;
    if (m.d !== d) {
      m.d = d;
      m.body.setAttribute('d', d);
    }
  } // 平时的呼吸起伏不到半个像素，不重画身体
  for (const i of [0, 1]) {
    const y = f.eyes.find((q) => q.side === i),
      c = y && y.coefficients,
      d = !y ? '' : joy ? 'M-14 6Q0 -15 14 6' : y.d,
      tf = y
        ? `matrix(${c.slice(0, 4).map((v) => v.toFixed(2))},${Math.round(c[4] * 2) / 2},${Math.round(c[5] * 2) / 2})`
        : '',
      k = d + tf;
    if (m.eye[i] === k) continue;
    m.eye[i] = k;
    m.eyes[i].setAttribute('d', d);
    m.eyes[i].setAttribute('transform', tf);
  }
}

/* 头顶的小标记。正在干活就不用标了 */
const TAG: Record<string, Bit[]> = {
  wait: ['?'],
  fail: ['!'],
  stuck: [ic('eta')],
  blocked: [ic('wait')],
  ext: [ic('ext')],
  off: [ic('pause')],
  idle: [ic('idle')],
  seen: [ic('seen')],
};

let MPX = 0;

let MBEAT = 0;
let LAST_PTR_X = -1;
let LAST_PTR_Y = -1;

export function hasMateHop(now: number): boolean {
  if (app.mode !== 'board' || !board.mates) return false;
  for (const a in board.mates) {
    const m = board.mates[a];
    if (m.hop || now - m.land < 220 || (m.react && m.react.until > now)) return true;
  }
  return false;
}

export function hasMateRun(): boolean {
  if (app.mode !== 'board' || !board.mates || !app.speed) return false;
  for (const a in board.mates) if (board.mates[a].st === 'run') return true;
  return false;
}

export function stepMates(now) {
  const host = $('#mates');
  if (!host) return;
  const worldEl = $('#world');
  if (app.mode === 'wall' || !board.mounted || (worldEl && worldEl.style.display === 'none')) {
    if (host.style.display !== 'none') host.style.display = 'none';
    return;
  }
  if (host.style.display !== '') host.style.display = '';

  const uz = U.z,
    r = vpRect(),
    px = clamp(6 + 44 * Math.max(uz * board.T.s, Math.min(uz, 0.37)), 13, 46),
    far = uz < 0.15,
    fly = !!(ui.camAnim && ui.camAnim.hop),
    beat = !CALM && !fly && now >= MBEAT,
    t0 = now / 1000,
    ptrMoved = !!(ui.pointer && (ui.pointer.x !== LAST_PTR_X || ui.pointer.y !== LAST_PTR_Y));
  if (ui.pointer) {
    LAST_PTR_X = ui.pointer.x;
    LAST_PTR_Y = ui.pointer.y;
  }
  if (fly) MBEAT = now + 120;
  else if (beat) MBEAT = now + (px < 26 ? 90 : 55);
  if (Math.abs(px - MPX) > 0.2) {
    MPX = px;
    host.style.setProperty('--m', px.toFixed(1) + 'px');
  }
  host.classList.toggle('wee', px < 26);

  // 确保非当前看板不留 DOM 小人
  for (const id in app.boards) {
    const o = app.boards[id];
    if (o !== board && !o.mOff && o.mates) {
      o.mOff = true;
      for (const a in o.mates) o.mates[a].el.hidden = true;
    }
  }

  const b = board,
    G = b;
  if (far || !b.shown) {
    if (!b.mOff) {
      b.mOff = true;
      for (const a in b.mates) b.mates[a].el.hidden = true;
    }
    return;
  }
  b.mOff = false;
  const key = G.log.length + '/' + G.histAt;
  if (b.mateKey !== key) {
    b.mateKey = key;
    inBoard(b, () => readMates(b));
  }
  const sc = uz * b.T.s,
    seat = {},
    over = px * 0.38 + (Math.min(px * 0.38, 11 * sc) - px * 0.38) * clamp((sc - 0.38) / 0.06, 0, 1);

  together(() => {
    for (const a in b.mates) {
      const m = b.mates[a],
        v0 = G.histAt === null && G.visit[a],
        seen = v0 && v0.until > now && G.pos[v0.id] ? v0.id : null,
        at0 = seen || m.card,
        p0 = at0 && G.pos[at0],
        ref = (p0 && p0.in) || at0,
        card = ref && G.vis[ref] && G.pos[ref] ? ref : null;
      const v = card && G.vis[card],
        q = G.tiles[a],
        at = card || '+';
      if (!(v && v.x !== undefined) && !q) {
        m.el.hidden = true;
        continue;
      }
      const n = card ? (seat[card] = (seat[card] || 0) + 1) : 1,
        low = G.edit && G.edit.id === card;
      const tx = (v ? v.x + G.pos[card].w : q.x + q.w) - ((n - 1) * px * 0.85) / sc,
        ty = v ? v.y + (G.heights[card] || G.natural[card] || 100) : q.y + q.h;
      if (m.x === null || CALM) {
        m.x = tx;
        m.y = ty;
        m.at = at;
        m.hop = null;
      } else if (m.at !== at) {
        m.at = at;
        const len = Math.hypot(tx - m.x, ty - m.y) * sc;
        m.hop =
          len > 8
            ? { x: m.x, y: m.y, t: now, dur: clamp(330 + len * 0.7, 380, 1000), h: clamp(len * 0.24, 12, 90) }
            : null;
      }
      let lift = 0;
      if (m.hop) {
        const k = clamp((now - m.hop.t) / m.hop.dur, 0, 1),
          e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
        m.x = m.hop.x + (tx - m.hop.x) * e;
        m.y = m.hop.y + (ty - m.hop.y) * e;
        lift = m.hop.h * 4 * k * (1 - k);
        if (k >= 1) {
          m.hop = null;
          m.land = now;
        }
      } else {
        m.x = tx;
        m.y = ty;
      }
      const glad = m.react && m.react.until > now ? m.react : null,
        st = seen ? 'seen' : m.st;
      const act = CALM
        ? ''
        : m.hop
          ? ' air'
          : now - m.land < 200
            ? ' land'
            : glad && glad.jump
              ? ' jump'
              : st === 'run' && app.speed
                ? ' bob'
                : '';
      if (m.act !== act) {
        m.act = act;
        m.inner.className = 'm-i' + act;
      }
      const cx = U.x + (b.T.x + m.x * b.T.s) * uz - px * 0.42,
        cy = U.y + (b.T.y + m.y * b.T.s) * uz + (low ? px * 0.62 : px / 2 - over) - lift,
        on = cx > -px && cy > -px && cx < r.width + px && cy < r.height + px;
      if (m.el.hidden === on) m.el.hidden = !on;
      if (!on) continue;
      const tf = `translate(${(cx - px / 2).toFixed(1)}px,${(cy - px / 2).toFixed(1)}px)`;
      if (m.tf !== tf) {
        m.tf = tf;
        m.el.style.transform = tf;
      }
      if (m.tagged !== st) {
        m.tagged = st;
        show(m.tag, Inline, TAG[st] || []);
        m.tag.className = 'm-s s-' + st;
      }
      const mood = glad ? glad.mood : st === 'seen' ? 'surprised' : MOOD_OF[st];
      const t = t0 + m.ph;
      const still =
        m.d && m.mood === mood && t >= m.morph && !(st === 'run' && app.speed) && !(st === 'wait' && ptrMoved) && !glad;
      if (still || !(beat || m.now || !m.d || (CALM && m.mood !== mood))) continue;
      m.now = false;
      const p = (t * 0.42) % 1;
      const look =
        st === 'run' && app.speed
          ? lookAt(-0.95 + 0.85 * p, -0.75 + (0.45 * (Math.floor(t * 0.42) % 3)) / 2)
          : st === 'wait' && ui.pointer
            ? lookAt(clamp((ui.pointer.x - cx) / 260, -1, 1), clamp((ui.pointer.y - cy) / 200, -1, 1))
            : st === 'seen'
              ? lookAt(-0.7, -0.6)
              : null;
      drawMate(m, t, mood, look);
    }
  });
}

/* 你做了什么、它做成了什么，当场给个反应 */
export function cheer(a, mood, ms, jump?) {
  const m = board.mates[a],
    n = performance.now();
  if (m) m.react = { mood, until: n + ms, jump };
}

export function watchMates() {
  LISTENERS.push((e) => {
    if (app.seeding || !board.mates) return;
    const C = board.state.cards[e.id],
      who = C && agentOf(C);
    if (e.by === 'user') {
      if (e.type === 'update' && who) {
        const r = {
          answer: ['joy', 1],
          confirm: ['joy', 1],
          ok: ['joy', 1],
          gave: ['joy', 1],
          came: ['joy', 1],
          retry: ['excited', 1],
          nudge: ['surprised'],
          reject: ['down'],
          redo: ['surprised'],
        }[e.op];
        if (r) cheer(who, r[0], 2200, r[1]);
      }
      if (e.type === 'comment') {
        const t = board.state.threads[e.tid];
        if (t && t.to) cheer(t.to, 'surprised', 1100);
      }
    } else if (board.agentIds.includes(e.by)) {
      if (e.type === 'update' && e.patch.status === 'done') cheer(e.by, 'excited', 2000, 1);
      if (e.type === 'update' && e.patch.status === 'failed') cheer(e.by, 'down', 2600);
      if (e.type === 'place' && e.card.kind === 'result') cheer(e.by, 'joy', 2600, 1);
    }
  });
}
