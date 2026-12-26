import { app, board } from '../../core/context.ts';
import { rep, seqOf } from '../../core/folds.ts';
import { causeOf, fruitOf, graphOf } from '../../core/graph.ts';
import { IC } from '../../core/icons.ts';
import { ANCHOR, GAP, LGAP, LX, PAD, TOP } from '../../core/layout.ts';
import { clamp, last } from '../../core/util.ts';
import { CALM } from '../env.ts';
import { wake } from '../main/loop.ts';
import { renderPanel } from '../sidebar/sidebar.ts';
import { ui } from '../state.ts';
import { put } from '../store/store.ts';
import { say } from '../ui/toast.ts';
import { legendKey, nowish } from './cards.ts';
import { box } from './motion.ts';

function bez(t, a, b, c, d) {
  const u = 1 - t,
    f = (k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
  return { x: f('x'), y: f('y') };
}

const MIDS = [0.5, 0.32, 0.68]; // 标签可以放的几个位置，撞上别的标签就换一个

function curve(A, B, under) {
  const ac = { x: A.x + A.w / 2, y: A.y + A.h / 2 },
    bc = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
  const dx = bc.x - ac.x,
    dy = bc.y - ac.y,
    m = (h) => Math.min(24, h / 2),
    lo = Math.max(A.y, B.y),
    hi = Math.min(A.y + A.h, B.y + B.h);
  let p1, p2, c1, c2;
  if (under) {
    // 同一行里隔着别的卡：先直着下到最高那张卡的底，再从下面绕过去
    const s = dx > 0 ? 1 : -1,
      h = 36,
      f = (q) => q.x.toFixed(1) + ',' + q.y.toFixed(1);
    p1 = { x: ac.x + s * A.w * 0.2, y: A.y + A.h };
    p2 = { x: bc.x - s * B.w * 0.2, y: B.y + B.h };
    const u1 = { x: p1.x, y: under },
      u2 = { x: p2.x, y: under };
    c1 = { x: p1.x, y: under + h };
    c2 = { x: p2.x, y: under + h };
    return {
      d: `M${f(p1)} L${f(u1)} C${f(c1)} ${f(c2)} ${f(u2)} L${f(p2)}`,
      p1,
      p2,
      c2: { x: p2.x, y: p2.y + 1 },
      mids: MIDS.map((t) => bez(t, u1, c1, c2, u2)),
    };
  }
  if (Math.abs(dx) > (A.w + B.w) / 2 + 8 && hi - lo > 34) {
    // 左右并排：走直线
    const s = dx > 0 ? 1 : -1,
      y = clamp((ac.y + bc.y) / 2, lo + 16, hi - 16);
    p1 = { x: s > 0 ? A.x + A.w : A.x, y };
    p2 = { x: s > 0 ? B.x : B.x + B.w, y };
    c1 = { x: p1.x + (p2.x - p1.x) / 3, y };
    c2 = { x: p2.x - (p2.x - p1.x) / 3, y };
  } else if (Math.abs(dx) > (A.w + B.w) / 2 + 8) {
    const s = dx > 0 ? 1 : -1;
    p1 = { x: s > 0 ? A.x + A.w : A.x, y: clamp(bc.y, A.y + m(A.h), A.y + A.h - m(A.h)) };
    p2 = { x: s > 0 ? B.x : B.x + B.w, y: clamp(ac.y, B.y + m(B.h), B.y + B.h - m(B.h)) };
    const k = Math.max(36, Math.abs(p2.x - p1.x) * 0.45);
    c1 = { x: p1.x + s * k, y: p1.y };
    c2 = { x: p2.x - s * k, y: p2.y };
  } else {
    const s = dy > 0 ? 1 : -1,
      q = (w) => Math.min(30, w / 2);
    p1 = { x: clamp(bc.x, A.x + q(A.w), A.x + A.w - q(A.w)), y: s > 0 ? A.y + A.h : A.y };
    p2 = { x: clamp(ac.x, B.x + q(B.w), B.x + B.w - q(B.w)), y: s > 0 ? B.y : B.y + B.h };
    const k = Math.max(36, Math.abs(p2.y - p1.y) * 0.45);
    c1 = { x: p1.x, y: p1.y + s * k };
    c2 = { x: p2.x, y: p2.y - s * k };
  }
  const f = (p) => p.x.toFixed(1) + ',' + p.y.toFixed(1);
  return { d: `M${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)}`, p1, p2, c1, c2, mids: MIDS.map((t) => bez(t, p1, c1, c2, p2)) };
}

/* 懒预计算：按 (B, B.fl, VIS_REV) 缓存；每条线的顺序、底边和竖缝仅在被跨线边用到时才算一次 */
let _RC = null;

function routeCtx() {
  if (_RC && _RC.b === board && _RC.fl === board.fl && _RC.vr === app.visRev) {
    _RC.use = {};
    return _RC;
  }
  const rowOf = {};
  for (let i = 0; i < board.laneKeys.length; i++) rowOf[board.laneKeys[i]] = i;
  const rc: Record<string, any> = {
    b: board,
    fl: board.fl,
    vr: app.visRev,
    rowOf,
    seq: {},
    ends: {},
    gaps: {},
    pos: {},
    boxes: {},
    use: {},
  };
  rc.box = (id) => {
    const r = rep(id);
    return rc.boxes[r] !== undefined ? rc.boxes[r] : (rc.boxes[r] = box(r));
  };
  rc.getSeq = (k) => rc.seq[k] || (rc.seq[k] = board.fl && board.fl.flow[k] ? board.fl.flow[k].map((x) => x.id) : []);
  rc.getPos = (k, r) => {
    let m = rc.pos[k];
    if (!m) {
      const s = rc.getSeq(k);
      m = rc.pos[k] = Object.create(null);
      for (let i = 0; i < s.length; i++) m[s[i]] = i;
    }
    return m[r] ?? -1;
  };
  rc.getEnd = (k) => {
    if (rc.ends[k] !== undefined) return rc.ends[k];
    const s = rc.getSeq(k);
    let mx = 0;
    for (let i = 0; i < s.length; i++) {
      const p = rc.box(s[i]);
      if (p && p.y + p.h > mx) mx = p.y + p.h;
    }
    return (rc.ends[k] = mx);
  };
  rc.getGap = (k) => {
    if (rc.gaps[k]) return rc.gaps[k];
    const s = rc.getSeq(k),
      cs = [];
    for (let i = 0; i < s.length; i++) {
      const id = s[i];
      if (id[0] === '¤') continue;
      const p = rc.box(id);
      if (p) cs.push(p);
    }
    cs.sort((p, q) => p.x - q.x);
    const gs = [LX + PAD / 2];
    for (let i = 0; i < cs.length; i++) gs.push(cs[i].x + cs[i].w + GAP / 2);
    const end = board.tiles[k] ? board.tiles[k].x + board.tiles[k].w + GAP / 2 : LX;
    gs.push(end);
    return (rc.gaps[k] = { gs, end });
  };
  return (_RC = rc);
}

function slotFast(rc, k, x) {
  if (!rc) return slot(k, x);
  const info = rc.getGap(k);
  if (x >= info.end) return x;
  const gs = info.gs;
  let best = gs[0],
    bd = Math.abs(best - x);
  for (let i = 1; i < gs.length; i++) {
    const d = Math.abs(gs[i] - x);
    if (d < bd) {
      bd = d;
      best = gs[i];
    }
  }
  return best;
}

function between(e, rc) {
  const a = board.view.cards[e.from],
    b = board.view.cards[e.to];
  if (a.free || b.free || a.lane !== b.lane || !(rc ? a.lane in rc.rowOf : board.laneKeys.includes(a.lane))) return 0;
  const l = rc ? rc.getSeq(a.lane) : seqOf(a.lane),
    ra = rep(a.id),
    rb = rep(b.id);
  const i = rc ? rc.getPos(a.lane, ra) : l.indexOf(ra),
    j = rc ? rc.getPos(a.lane, rb) : l.indexOf(rb);
  if (i < 0 || j < 0 || Math.abs(i - j) < 2) return 0;
  let mx = 0;
  for (let k = Math.min(i, j), hi = Math.max(i, j); k <= hi; k++) {
    const x = rc ? rc.box(l[k]) : box(l[k]);
    if (x && x.y + x.h > mx) mx = x.y + x.h;
  }
  return mx;
}

function slot(k, x) {
  const cs = seqOf(k)
      .filter((id) => id[0] !== '¤')
      .map(box)
      .filter(Boolean)
      .sort((p, q) => p.x - q.x),
    gaps = [LX + PAD / 2, ...cs.map((p) => p.x + p.w + GAP / 2)],
    end = board.tiles[k].x + board.tiles[k].w + GAP / 2;
  return x >= end ? x : [...gaps, end].reduce((m, g) => (Math.abs(g - x) < Math.abs(m - x) ? g : m));
}

const bandEnd = (k, rc) =>
  rc
    ? rc.getEnd(k)
    : Math.max(
        0,
        ...seqOf(k).map((id) => {
          const p = box(id);
          return p ? p.y + p.h : 0;
        }),
      );

const SPREAD = [0, 5, -5, 9, -9];

const PORTS = [0, 17, -17, 34, -34, 51, -51];

function route(e, useOrRc: Record<string, any> = {}) {
  const rc = useOrRc && useOrRc.getGap ? useOrRc : null,
    use = rc ? rc.use : useOrRc;
  const rf = rep(e.from),
    rt = rep(e.to),
    P = rc ? rc.box(rf) : box(e.from),
    Q = rc ? rc.box(rt) : box(e.to);
  if (!P || !Q) return null;
  const nth = (k, a) => a[(use[k] = (use[k] ?? -1) + 1) % a.length];
  const a = board.view.cards[e.from],
    b = board.view.cards[e.to],
    row = (c) => (c.free ? -1 : rc ? (c.lane in rc.rowOf ? rc.rowOf[c.lane] : -1) : board.laneKeys.indexOf(c.lane)),
    i = row(a),
    j = row(b),
    at = (K, x) => clamp(x, K.x + Math.min(30, K.w / 2), K.x + K.w - Math.min(30, K.w / 2));
  if (i >= 0 && j >= 0 && i !== j) {
    const s = j > i ? 1 : -1,
      cx = P.x + P.w / 2,
      dx = Q.x + Q.w / 2 - cx,
      pass = [];
    for (let r = i + s; r !== j; r += s) {
      const k = board.laneKeys[r],
        shut = board.fl.flow[k][0] && board.fl.flow[k][0].k === 'bar',
        y0 = board.laneBox[k].y + (shut ? 0 : TOP),
        y1 = shut ? board.laneBox[k].y + board.laneBox[k].h : Math.max(y0, bandEnd(k, rc)),
        g = slotFast(rc, k, cx + (dx * (r - i)) / (j - i));
      pass.push({ x: g + nth(k + Math.round(g), SPREAD), y0: s > 0 ? y0 : y1, y1: s > 0 ? y1 : y0 });
    }
    const p1 = {
        x: at(P, at(P, pass.length ? pass[0].x : Q.x + Q.w / 2) + nth(rf + s, PORTS)),
        y: s > 0 ? P.y + P.h : P.y,
      },
      p2 = { x: at(Q, at(Q, pass.length ? last(pass).x : cx) + nth(rt + -s, PORTS)), y: s > 0 ? Q.y : Q.y + Q.h };
    const from = { x: p1.x, y: s > 0 ? Math.max(p1.y, bandEnd(a.lane, rc)) : p1.y },
      to = { x: p2.x, y: s > 0 ? p2.y : Math.max(p2.y, bandEnd(b.lane, rc)) };
    let d = `M${p1.x.toFixed(1)},${p1.y.toFixed(1)} L${from.x.toFixed(1)},${from.y.toFixed(1)}`,
      c = from;
    const mids = [];
    for (const w of [...pass, { x: to.x, y0: to.y, y1: to.y }]) {
      const k = Math.abs(w.y0 - c.y) * 0.55,
        q1 = { x: c.x, y: c.y + s * k },
        q2 = { x: w.x, y: w.y0 - s * k },
        end = { x: w.x, y: w.y0 };
      d += ` C${q1.x.toFixed(1)},${q1.y.toFixed(1)} ${q2.x.toFixed(1)},${q2.y.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)} L${w.x.toFixed(1)},${w.y1.toFixed(1)}`;
      for (let n = 0; n < MIDS.length; n++) {
        const p: { x: number; y: number; n?: number } = bez(MIDS[n], c, q1, q2, end);
        p.n = n;
        mids.push(p);
      }
      c = { x: w.x, y: w.y1 };
    }
    return {
      d: d + ` L${p2.x.toFixed(1)},${p2.y.toFixed(1)}`,
      p1,
      p2,
      c2: { x: p2.x, y: p2.y - s },
      mids: mids.sort((x, y) => x.n - y.n),
    };
  }
  const col = (c) => !c.free && c.lane === 'anchor',
    inRow = i >= 0 ? a : b,
    k = inRow.lane;
  if (
    col(a) &&
    col(b) &&
    Math.abs(
      (rc ? rc.getPos('anchor', rf) : seqOf('anchor').indexOf(rf)) -
        (rc ? rc.getPos('anchor', rt) : seqOf('anchor').indexOf(rt)),
    ) > 1
  ) {
    const x = P.x + P.w,
      p1 = { x, y: P.y + P.h / 2 },
      p2 = { x: Q.x + Q.w, y: Q.y + Q.h / 2 },
      c1 = { x: x + 42, y: p1.y },
      c2 = { x: x + 42, y: p2.y },
      f = (q) => q.x.toFixed(1) + ',' + q.y.toFixed(1);
    return {
      d: `M${f(p1)} C${f(c1)} ${f(c2)} ${f(p2)}`,
      p1,
      p2,
      c2: { x: p2.x + 1, y: p2.y },
      mids: MIDS.map((t) => bez(t, p1, c1, c2, p2)),
    };
  }
  if (
    ((col(a) && j >= 0) || (col(b) && i >= 0)) &&
    ((rc ? rc.getPos(k, rep(inRow.id)) : seqOf(k).indexOf(rep(inRow.id))) > 0 ||
      board.pos[rep(inRow.id)].x > LX + PAD + 4)
  ) {
    const K = col(a) ? P : Q,
      C = col(a) ? Q : P,
      x0 = K.x + K.w,
      y0 = K.y + K.h / 2,
      gx = (ANCHOR.x + ANCHOR.w + LX) / 2,
      up = board.laneBox[board.laneKeys[board.laneKeys.indexOf(k) - 1]],
      gy = up ? (up.y + up.h + board.laneBox[k].y) / 2 : board.laneBox[k].y - LGAP / 2,
      x1 = at(C, C.x),
      y1 = C.y,
      v = Math.sign(gy - y0) || 1,
      q = Math.min(16, Math.abs(gy - y0) / 2);
    const n = (v) => v.toFixed(1);
    const fwd = `M${n(x0)},${n(y0)} L${n(gx - 8)},${n(y0)} Q${n(gx)},${n(y0)} ${n(gx)},${n(y0 + v * q)} L${n(gx)},${n(gy - v * q)} Q${n(gx)},${n(gy)} ${n(gx + 16)},${n(gy)} L${n(x1 - 16)},${n(gy)} Q${n(x1)},${n(gy)} ${n(x1)},${n(gy + 16)} L${n(x1)},${n(y1)}`;
    const p = { x: x0, y: y0 },
      r = { x: x1, y: y1 },
      mids = MIDS.map((t) => ({ x: gx + (x1 - gx) * t, y: gy }));
    return col(a)
      ? { d: fwd, p1: p, p2: r, c2: { x: x1, y: y1 - 1 }, mids }
      : { d: fwd, p1: r, p2: p, c2: { x: x0 + 1, y: y0 }, mids };
  }
  return curve(P, Q, between(e, rc));
}

export let HOVT: Timer = 0; // 一直显示全部；正指着哪张

const LINE_ZH = {
  依赖: '先完成',
  卡住: '先决策',
  影响: '遵循',
  依据: '参考',
  产出: '产出',
  补充: '补充',
  取代: '取代',
};

const beside = (a, b) => {
  const x = board.view.cards[a],
    y = board.view.cards[b];
  if (x.free || y.free || x.lane !== y.lane) return false;
  const l = seqOf(x.lane);
  return Math.abs(l.indexOf(a) - l.indexOf(b)) === 1;
};

function linesNow() {
  const g = graphOf(board.view),
    base = [],
    hot = [],
    r = (ui.hover || board.sel) && rep(ui.hover || board.sel);
  for (const id in board.view.edges) {
    const e = board.view.edges[id],
      a = causeOf(e),
      b = fruitOf(e),
      x = rep(a),
      y = rep(b);
    if (x === y || !board.pos[x] || !board.pos[y]) continue; // 两头都在同一叠里，不画
    const hold =
        (e.rel === '依赖' || e.rel === '卡住') && (g.by[a] || g.ring.has(a)) && (g.wait[b] || []).includes(a)
          ? g.by[a]
            ? g.by[a].k
            : 'loop'
          : '',
      o = { id, e, a, b, x, y, hold };
    if (r && (x === r || y === r)) hot.push(o);
    if (ui.lines || hold || (e.rel === '产出' && beside(a, b))) base.push(o);
  }
  return [base, hot];
}

export function renderEdges() {
  const [base, hot] = linesNow(),
    G = board.dom.edges,
    H = board.dom.hot,
    rc = routeCtx();
  patchEdgeGroup(G, drawEdgeList(base, false, rc));
  rc.use = {};
  const hadH = H.childNodes && H.childNodes.length > 0;
  patchEdgeGroup(H, drawEdgeList(hot, true, rc));
  const hasH = hot.length > 0;
  G.parentNode.classList.toggle('lit', hasH && !ui.lines);
  if (!hadH && hasH && !CALM && !app.inBack) H.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
}

/* 键值原地更新 SVG 连线：只修改端位/样式变化了的 <g>，不每帧重解析整层 SVG */
const EDGE_NS = 'http://www.w3.org/2000/svg';

function drawEdgeList(list, hot, rc) {
  const all = new Map(),
    out = [];
  for (let i = 0; i < list.length; i++) {
    const o = list[i],
      one = o.x === o.a && o.y === o.b,
      k = one ? o.id : `${o.x}>${o.y}:${o.e.rel}`,
      h = all.get(k);
    if (h) h.ids.push(o.id);
    else all.set(k, { ...o, ids: [o.id], one });
  }
  const put = [],
    ah = board.lod === 'zf' ? 20 : board.lod === 'zm' ? 14 : 10,
    words = (hot || ui.lines) && ui.notes && !board.lod && !app.inBack,
    crowd = !hot && all.size > 10,
    now = (id) => {
      const c = board.view.cards[id];
      return c && nowish(c) && c.kind !== 'goal';
    };
  for (const { e, a, b, x, y, ids, one, hold } of all.values()) {
    const R = route({ from: a, to: b, rel: e.rel }, rc);
    if (!R) continue;
    const { d, p1, p2, c2, mids } = R,
      n1 = ids.length,
      short = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 60,
      col = hold === 'fail' ? 'var(--warn)' : hold ? 'var(--q)' : 'var(--ink3)',
      op =
        board.filter &&
        !ids.some((id) =>
          [board.view.edges[id].from, board.view.edges[id].to].some(
            (z) => legendKey(board.view.cards[z]) === board.filter,
          ),
        )
          ? '.12'
          : '';
    const say = LINE_ZH[e.rel] || e.rel,
      t = (words && !short ? say : '') + (n1 > 1 ? (words && !short ? ' ' : '') + n1 : ''),
      tw = [...t].reduce((n, c) => n + (c > '~' ? 12 : c === ' ' ? 4 : 7.4), 0),
      lw = t ? 30 + tw + 6 : 26;
    const free = mids.find(
        (m) => !put.some((q) => Math.abs(q.x - m.x) < (q.w + lw) / 2 + 6 && Math.abs(q.y - m.y) < 28),
      ),
      mid = free || mids[0],
      tag = (hot || ui.lines || n1 > 1) && !short && free;
    if (tag) put.push({ ...mid, w: lw });
    for (const id of ids) board.edgeMid[id] = mid;
    const an = Math.atan2(p2.y - c2.y, p2.x - c2.x),
      ca = Math.cos(an),
      sa = Math.sin(an),
      bx = p2.x - ca * ah,
      by = p2.y - sa * ah,
      hw = ah / 2,
      n = (v) => v.toFixed(1),
      x0 = mid.x - lw / 2;
    const cls =
      (short ? 'short' : '') +
      (tag ? '' : ' notag') +
      (n1 > 1 ? ' many' : '') +
      (hold ? ' hold' : '') +
      (crowd && !hold && !ids.some((id) => now(board.view.edges[id].from) || now(board.view.edges[id].to))
        ? ' past'
        : '');
    const pts = `${n(p2.x)},${n(p2.y)} ${n(bx - sa * hw)},${n(by + ca * hw)} ${n(bx + sa * hw)},${n(by - ca * hw)}`;
    const lbl =
      short && !hot
        ? ''
        : `<g class="elabel" data-tip="${say}${n1 > 1 ? ' · ' + n1 + ' 条' : ''}"${one ? '' : ' data-why="连接到已收起的卡片，点击查看"'}>${t ? `<rect x="${n(x0)}" y="${n(mid.y - 13)}" width="${n(lw)}" height="26" rx="13"/>` : `<circle cx="${n(mid.x)}" cy="${n(mid.y)}" r="13"/>`}<use href="#r-${IC[e.rel] || 'Link'}" x="${n(t ? x0 + 8 : mid.x - 8)}" y="${n(mid.y - 8)}" width="16" height="16"/>${t ? `<text x="${n(x0 + 28)}" y="${n(mid.y + 4.2)}">${t}</text>` : ''}</g>`;
    out.push({ key: ids[0], es: one ? '' : ids.join(' '), x, y, cls, col, op, off: e.rel === '取代', d, pts, lbl });
  }
  return out;
}

function patchEdgeGroup(host, items) {
  const map = host._em || (host._em = new Map()),
    keep = new Set();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    keep.add(it.key);
    let rec = map.get(it.key);
    if (!rec) {
      const g = document.createElementNS(EDGE_NS, 'g');
      g.setAttribute('data-edge', it.key);
      g.innerHTML = `<path class="ln"/><polygon class="arrow"/><path class="hit"/>`;
      rec = {
        g,
        ln: g.childNodes[0],
        ar: g.childNodes[1],
        hit: g.childNodes[2],
        lb: null,
        d: '',
        pts: '',
        cls: '',
        col: '',
        op: '',
        lbl: '',
        es: '',
        off: false,
      };
      map.set(it.key, rec);
      host.appendChild(g);
    }
    if (rec.cls !== it.cls) {
      rec.g.setAttribute('class', it.cls);
      rec.cls = it.cls;
    }
    if (rec.col !== it.col) {
      rec.g.style.color = it.col;
      rec.col = it.col;
    }
    if (rec.op !== it.op) {
      rec.g.style.opacity = it.op;
      rec.op = it.op;
    }
    if (rec.es !== it.es) {
      if (it.es) rec.g.setAttribute('data-es', it.es);
      else rec.g.removeAttribute('data-es');
      rec.es = it.es;
    }
    if (rec.a !== it.x) {
      rec.g.setAttribute('data-a', it.x);
      rec.a = it.x;
    }
    if (rec.z !== it.y) {
      rec.g.setAttribute('data-z', it.y);
      rec.z = it.y;
    }
    if (rec.off !== it.off) {
      rec.ln.classList.toggle('off', it.off);
      rec.off = it.off;
    }
    if (rec.d !== it.d) {
      rec.ln.setAttribute('d', it.d);
      rec.hit.setAttribute('d', it.d);
      rec.d = it.d;
    }
    if (rec.pts !== it.pts) {
      rec.ar.setAttribute('points', it.pts);
      rec.pts = it.pts;
    }
    if (rec.lbl !== it.lbl) {
      if (rec.lb) {
        rec.lb.remove();
        rec.lb = null;
      }
      if (it.lbl) {
        const tmp = document.createElementNS(EDGE_NS, 'g');
        tmp.innerHTML = it.lbl;
        rec.lb = tmp.firstChild;
        if (rec.lb) rec.g.appendChild(rec.lb);
      }
      rec.lbl = it.lbl;
    }
  }
  for (const [k, rec] of map)
    if (!keep.has(k)) {
      rec.g.remove();
      map.delete(k);
    }
}

/* 指着一张卡停一下，它的关系才亮出来；鼠标只是路过就不闪 */
export function hoverRel(id) {
  clearTimeout(HOVT);
  if (id === ui.hover) return;
  HOVT = setTimeout(
    () => {
      if (board.drag && board.drag.moved) return;
      ui.hover = id;
      board.edgesDirty = true;
      wake();
    },
    id ? (ui.hover ? 60 : 150) : 90,
  );
}

export function setLines(on) {
  ui.lines = on;
  put('agent-board/lines', on);
  for (const id in app.boards) if (app.boards[id] !== board) app.boards[id].needSync = true;
  board.edgesDirty = true;
  app.wallDirty = true;
  app.wallAt = 0;
  say(on ? '始终显示全部关联' : '仅在悬停时显示关联');
  renderPanel();
}
