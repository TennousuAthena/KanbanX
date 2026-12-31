import { agentState } from '../../core/agents.ts';
import { panelColor } from '../panels/appearance.ts';
import { allBoards, app, board, currentPanel, inBoard, nameOf } from '../../core/context.ts';
import { glanceOf } from '../../core/icons.ts';
import { kindInfo, ST } from '../../core/labels.ts';
import { frameBox, TOP } from '../../core/layout.ts';
import { relOf } from '../../core/recap.ts';
import { clamp, shortT } from '../../core/util.ts';
import { nowish } from '../canvas/cards.ts';
import { cssv, kindVar } from '../canvas/minimap.ts';
import { $, vpRect } from '../dom.ts';
import { CALM } from '../env.ts';
import { faceCanvas, MOOD_OF } from '../mates/face.ts';
import { toneVar } from '../notes/view.ts';
import { ui } from '../state.ts';
import { drawGlyph } from '../ui/glyph.ts';
import { TH, tilePreview, TW, U } from './wall.ts';

/* 总览底图缓存卡片、工作线和文字，进度和头像单独绘制。
   镜头在详情和总览之间移动时，两层跟随同一个缩放变换。 */

type WallMateHit = { b: any; a: string; card: string | null; tip: string; cx: number; cy: number; r: number };

/* 卡片上的图标和词。x、y、w、h 是卡片除去顶边色条后在屏幕上的位置 */
type Glance = { ic: string; t: string; x: number; y: number; w: number; h: number; tint: string; ink: string };

type ScreenLabel = {
  kind: 0 | 2; // 0: lane, 2: fold count
  text: string;
  x: number;
  y: number;
  maxW: number;
  maxH: number;
  color: string;
};

type DynRunCard = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  col: string;
  targetPg: number;
  glance: { ic: string; t: string };
  isChanged: boolean;
};

type DynRunBoard = {
  sx: number;
  sy: number;
  tw: number;
  th: number;
  ox: number;
  oy: number;
  sc: number;
  rad: number;
  barH: number;
  thin: number;
  alpha: number;
  cards: DynRunCard[];
};

type WallMateState = {
  x: number;
  y: number;
  at: string;
  hop: { x: number; y: number; t: number; dur: number; h: number } | null;
  land: number;
  jumpUntil: number;
  prevSt: string;
  ph: number;
  gen: number;
};

type DynMate = {
  key: string;
  b: any;
  a: string;
  shape: string;
  color: string;
  st: string;
  card: string | null;
  tip: string;
  tx: number;
  ty: number;
  bTx: number;
  bTy: number;
  bTs: number;
  uz: number;
  sx: number;
  sy: number;
  tw: number;
  th: number;
  px: number;
  over: number;
  alpha: number;
};

let WALL_MATES: WallMateHit[] = [];

// 明确指定中文字体，避免浏览器在首次绘制和打开详情后为 system-ui 选择不同的字形。
const FONT_FAMILY = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const FONT_LANE = '600 11.5px ' + FONT_FAMILY;
const FONT_FOLD = '600 10px ' + FONT_FAMILY;

const PAL_KEYS = [
  '--dot',
  '--panel',
  '--line',
  '--line2',
  '--frame',
  '--frame-line',
  '--card',
  '--ink',
  '--ink2',
  '--ink3',
  '--goal',
  '--con',
  '--dec',
  '--q',
  '--q-bg',
  '--asm',
  '--act',
  '--res',
  '--done',
  '--note-bg',
  '--note-line',
  '--note-blue-l',
  '--note-green-l',
  '--note-pink-l',
  '--warn',
];

let PAL: Record<string, string> | null = null;
const DOT_CACHE = new Map<string, { pat: CanvasPattern; step: number }>();

let STATIC_CV: HTMLCanvasElement | null = null;
let STATIC_W = 0;
let STATIC_H = 0;
let STATIC_DPR = 0;
let STATIC_VALID = false;
let SNAP_UX = 0;
let SNAP_UY = 0;
let SNAP_UZ = 0;
let SNAP_MODE: 'wall' | 'board' = 'wall';

let DYN_RUN_BOARDS: DynRunBoard[] = [];
let DYN_MATES: DynMate[] = [];
let DRAGGED_BOARD: any = null;
let LAST_DYN_T = 0;
let PAINT_GEN = 0;

const BOT_SPRITES = new Map<string, HTMLCanvasElement>();
const WALL_MATE_STATE = new Map<string, WallMateState>();
const CARD_PG = new Map<string, { disp: number; target: number; gen: number }>();

export let wallHasAnim = false;

export function invalidateWallCanvas() {
  PAL = null;
  DOT_CACHE.clear();
  BOT_SPRITES.clear();
  STATIC_VALID = false;
  ui.wallCanvasDirty = true;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

function getPal(): Record<string, string> {
  if (PAL) return PAL;
  const p: Record<string, string> = {};
  for (let i = 0; i < PAL_KEYS.length; i++) p[PAL_KEYS[i]] = cssv(PAL_KEYS[i]) || '#888';
  PAL = p;
  return p;
}

function ensureDotPattern(ctx: CanvasRenderingContext2D, stepPx: number, dpr: number, dotColor: string) {
  const ts = Math.max(16, Math.round((stepPx * dpr) / 4) * 4);
  const key = `${ts}|${dpr}|${dotColor}`;
  const hit = DOT_CACHE.get(key);
  if (hit) return hit;
  const tc = document.createElement('canvas');
  tc.width = ts;
  tc.height = ts;
  const tx = tc.getContext('2d');
  if (!tx) return null;
  tx.fillStyle = dotColor;
  tx.beginPath();
  tx.arc(ts / 2, ts / 2, Math.max(1, 1.15 * dpr), 0, Math.PI * 2);
  tx.fill();
  const pat = ctx.createPattern(tc, 'repeat');
  if (!pat) return null;
  const entry = { pat, step: ts };
  if (DOT_CACHE.size > 24) DOT_CACHE.clear();
  DOT_CACHE.set(key, entry);
  return entry;
}

function drawDotGrid(ctx: CanvasRenderingContext2D, pw: number, ph: number, dpr: number, pal: Record<string, string>) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);
  let s = 17 * U.z;
  while (s < 14) s *= 3;
  const stepRounded = Math.max(16, Math.round(s / 4) * 4);
  const dot = ensureDotPattern(ctx, stepRounded, dpr, pal['--dot']);
  if (dot && dot.step > 0) {
    const ox = ((Math.round(U.x * dpr) % dot.step) + dot.step) % dot.step;
    const oy = ((Math.round(U.y * dpr) % dot.step) + dot.step) % dot.step;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.fillStyle = dot.pat;
    ctx.fillRect(-ox, -oy, pw, ph);
    ctx.restore();
  }
}

const SPRITE_SZ = 128;

function getBotSprite(shape: string, mood: string, color: string, cardBg: string, blink: boolean): HTMLCanvasElement {
  const key = `${shape}|${mood}|${color}|${cardBg}|${blink ? 1 : 0}`;
  const hit = BOT_SPRITES.get(key);
  if (hit) return hit;
  const sc = document.createElement('canvas');
  sc.width = SPRITE_SZ;
  sc.height = SPRITE_SZ;
  const cx = sc.getContext('2d')!;
  const face = faceCanvas(shape, mood);
  const scale = SPRITE_SZ / 244;
  cx.translate(SPRITE_SZ / 2, SPRITE_SZ / 2);
  cx.scale(scale, scale);
  cx.lineJoin = 'round';
  cx.lineWidth = 17;
  cx.strokeStyle = cardBg;
  cx.stroke(face.body);
  cx.fillStyle = color;
  cx.fill(face.body);
  for (let ei = 0; ei < face.eyes.length; ei++) {
    const eye = face.eyes[ei];
    const c = eye.coef;
    cx.save();
    cx.transform(c[0], c[1], c[2], c[3], c[4], c[5]);
    if (blink && !face.joy) {
      cx.scale(1, 0.14);
      cx.fillStyle = '#fff';
      cx.fill(eye.path);
    } else if (face.joy) {
      cx.strokeStyle = '#fff';
      cx.lineWidth = 10;
      cx.lineCap = 'round';
      cx.stroke(eye.path);
    } else {
      cx.fillStyle = '#fff';
      cx.fill(eye.path);
    }
    cx.restore();
  }
  if (BOT_SPRITES.size > 512) BOT_SPRITES.clear();
  BOT_SPRITES.set(key, sc);
  return sc;
}

function cardColor(c: any, pal: Record<string, string>): string {
  return pal[c.kind === 'note' ? toneVar(c) : kindVar(c)] || pal['--ink3'];
}

function drawRounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (r > 0 && w > r * 2 && h > r * 2) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/* 向已有路径追加圆角矩形子路径（不调用 beginPath，用于 evenodd 挖空裁剪） */
function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (r > 0 && w > r * 2 && h > r * 2) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/* 活 DOM 看板背后的干净半透明底纸 */
function drawBoardBackingPaper(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tw: number,
  th: number,
  pal: Record<string, string>,
) {
  ctx.save();
  drawRounded(ctx, sx, sy, tw, th, 14);
  ctx.globalAlpha = 0.62;
  ctx.fillStyle = pal['--panel'];
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.strokeStyle = pal['--line'];
  ctx.stroke();
  ctx.restore();
}

const WRAP_CACHE = new Map<string, string[]>();
const charW = (ch: string) => (ch.charCodeAt(0) > 127 ? 1 : 0.56);

function wrapTitle(text: string, maxW: number, fs: number, maxLines: number): string[] {
  const cols = Math.max(2, Math.floor(maxW / fs));
  const key = `${maxLines}|${cols}|${text}`;
  const hit = WRAP_CACHE.get(key);
  if (hit) return hit;
  const lines: string[] = [];
  let line = '';
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') {
      if (line) lines.push(line);
      line = '';
      w = 0;
      if (lines.length >= maxLines) break;
      continue;
    }
    const cw = charW(ch);
    if (w + cw > cols && line && !/[，。；：、！？）」”]/.test(ch)) {
      if (lines.length + 1 >= maxLines) {
        lines.push(line.length > 1 ? line.slice(0, -1) + '…' : line);
        line = '';
        break;
      }
      lines.push(line);
      line = ch;
      w = cw;
    } else {
      line += ch;
      w += cw;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (WRAP_CACHE.size > 4000) WRAP_CACHE.clear();
  WRAP_CACHE.set(key, lines);
  return lines;
}

/* 在 1:1 屏幕像素空间用固定字号绘制全部标签，CoreText / Skia 字形缓存 100% 命中 */
function drawScreenLabels(ctx: CanvasRenderingContext2D, labels: ScreenLabel[]) {
  if (!labels.length) return;
  let lastKind = -1;
  for (let i = 0; i < labels.length; i++) {
    const lb = labels[i];
    if (lb.kind === 0) {
      if (lb.maxW < 18) continue;
      if (lastKind !== 0) {
        ctx.font = lb.maxH >= 14 ? FONT_LANE : FONT_FOLD;
        ctx.textBaseline = 'top';
        lastKind = 0;
      }
      ctx.fillStyle = lb.color;
      ctx.fillText(lb.text, lb.x, lb.y, lb.maxW);
    } else {
      if (lastKind !== 2) {
        ctx.font = FONT_FOLD;
        ctx.textBaseline = 'middle';
        lastKind = 2;
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = lb.color;
      ctx.fillText(lb.text, lb.x, lb.y);
      ctx.textAlign = 'left';
    }
  }
}

/* 每张卡一个图标，看板够大时下面再加一个词。
   显不显示词看整块看板的比例，一起出现；中间有一小段渐变，图标跟着让位，缩放途中不跳 */
const wordsAt = (sc: number) => clamp((sc * 244 - 46) / 4, 0, 1); // 244 是任务卡的宽度
function drawGlance(ctx: CanvasRenderingContext2D, g: Glance, words: number) {
  const { w, h } = g;
  if (w < 9 || h < 6) return;
  const cx = g.x + w / 2,
    cy = g.y + h / 2,
    fs = clamp(w * 0.12, 10.5, 13),
    lh = fs * 1.22,
    solo = Math.min(w * 0.66, h * 0.86, 11 + w * 0.07),
    show = g.t && h > lh + 11 ? words : 0;
  if (!show) {
    drawGlyph(ctx, g.ic, cx - solo / 2, cy - solo / 2, solo, g.tint);
    return;
  }
  const room = w - 7,
    cols = [...g.t].reduce((n, ch) => n + charW(ch), 0),
    n = Math.ceil((cols * fs) / room);
  let max = Math.min(3, n); // 字多就让图标小一点，多写一行；图标不小于 13
  while (max > 1 && h - max * lh - 4 < 13) max--;
  const size = solo + (Math.min(solo, h - max * lh - 4) - solo) * show,
    // 要折行时各行差不多长，最后不剩一个字
    lines = wrapTitle(g.t, n > 1 && n <= max ? Math.min(room, (Math.ceil(cols / n) + 0.6) * fs) : room, fs, max),
    top = cy - (size + (lines.length * lh + 2) * show) / 2;
  drawGlyph(ctx, g.ic, cx - size / 2, top, size, g.tint);
  ctx.save();
  ctx.globalAlpha *= show;
  ctx.font = `600 ${fs.toFixed(1)}px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = g.ink;
  for (let k = 0; k < lines.length; k++) ctx.fillText(lines[k], cx, top + size + 2 + (k + 0.5) * lh, room);
  ctx.restore();
}

/* ---------- Layer 1：绘制看板静态底图，并采集需 60fps 动画的运行卡与小人 ---------- */
function drawBoardTileStatic(
  ctx: CanvasRenderingContext2D,
  b: any,
  camX: number,
  camY: number,
  uz: number,
  pal: Record<string, string>,
  domBoard: any,
  now: number,
  isDragged: boolean,
  isFlying: boolean,
  outRunBoards: DynRunBoard[],
  outMates: DynMate[],
) {
  const sx = camX + b.P.x * uz;
  const sy = camY + b.P.y * uz;
  const tw = TW * uz;
  const th = TH * uz;
  const pc = panelColor(currentPanel());
  const isSel = app.mode === 'wall' && b === board;
  const isHov = app.mode === 'wall' && !isFlying && ui.wallHover === b.id;
  const activity = b.state && relOf(b);
  const isDown = !!activity?.down;
  const alpha = app.mode === 'wall' && isDown ? (isHov ? 0.8 : 0.42) : 1;

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;

  if (b === domBoard && app.mode === 'board') {
    drawRounded(ctx, sx, sy, tw, th, 14);
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = pal['--panel'];
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal['--line'];
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (isDragged) {
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
  } else if (isHov) {
    ctx.shadowColor = 'rgba(0,0,0,0.14)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 7;
  }
  drawRounded(ctx, sx, sy, tw, th, 14);
  ctx.fillStyle = pal['--panel'];
  ctx.fill();
  if (isDragged || isHov) {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  if (isDragged || isSel) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pc;
    ctx.stroke();
  } else if (isHov) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = pc;
    ctx.globalAlpha *= 0.72;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  } else {
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal['--line'];
    ctx.stroke();
  }

  if (!b.view) {
    ctx.restore();
    return;
  }
  const tile = tilePreview(b);
  const { pos, heights, laneBox, tiles, fl } = tile.preview;
  const sc = uz * tile.s;
  const ox = camX + tile.x * uz;
  const oy = camY + tile.y * uz;
  const showText = !isFlying && uz >= 0.31;
  // 更新标记与看板标题用同一份记录，不随当前打开的详情切换。
  const dots = uz >= 0.15 ? activity?.updatedCards : null;
  const showMates = uz >= 0.08;
  const labels: ScreenLabel[] = [];
  const glances: Glance[] = [];

  ctx.save();
  drawRounded(ctx, sx, sy, tw, th, 14);
  ctx.clip();

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(sc, sc);

  const baseLw = Math.max(1, 1.1 / sc);
  for (let i = 0; i < b.allLanes.length; i++) {
    const k = b.allLanes[i];
    if (!laneBox[k] && k !== 'anchor') continue;
    const f = frameBox(k, tile.preview);
    drawRounded(ctx, f.x, f.y, f.w, f.h, Math.min(22, 16 / sc));
    ctx.fillStyle = pal['--frame'];
    ctx.fill();
    ctx.lineWidth = baseLw;
    ctx.strokeStyle = pal['--frame-line'];
    ctx.stroke();
    if (showText && TOP * sc >= 11) {
      const title = (b.view.meta[k] && b.view.meta[k].title) || (b.laneDef[k] && b.laneDef[k].title) || '';
      if (title) {
        labels.push({
          kind: 0,
          text: title,
          x: ox + (f.x + 22) * sc,
          y: oy + f.y * sc + Math.max(0, Math.min(14 * sc, (TOP * sc - 12) / 2)),
          maxW: (f.w - 44) * sc,
          maxH: TOP * sc,
          color: pal['--ink2'],
        });
      }
    }
  }

  const cards = b.view.cards;
  const barH = Math.max(3, clamp(sc * 20, 1.8, 3.8) / sc); // 看板小时色条变薄，把地方让给图标
  const rad = Math.min(13, 5 / sc);
  const thin = Math.max(1, 1 / sc);
  const thick = Math.max(1.6, 1.8 / sc);
  const runCards: DynRunCard[] = [];

  inBoard(b, () => {
    for (const id in cards) {
      const p = pos[id];
      if (!p || p.in) continue;
      const c = cards[id];
      const { x, y, w } = p;
      const h = heights[id];
      const col = cardColor(c, pal);
      const isPlan = c.kind === 'plan';
      const isNote = c.kind === 'note';
      const isOpenQ = c.kind === 'question' && c.status === 'open';
      const isOpenA = c.kind === 'assumption' && c.status === 'open';
      const isDone = c.kind === 'activity' && c.status === 'done';
      const isRun = c.kind === 'activity' && c.status === 'running';

      if (isRun) {
        runCards.push({
          key: `${b.id}|${id}`,
          x,
          y,
          w,
          h,
          col,
          targetPg: clamp(c.progress || 0, 0, 1),
          glance: glanceOf(c, kindInfo(c)[0]),
          isChanged: !!dots?.has(id),
        });
        continue;
      }

      drawRounded(ctx, x, y, w, h, rad);
      if (isPlan) {
        ctx.fillStyle = pal['--card'];
        ctx.globalAlpha *= 0.25;
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.save();
        ctx.setLineDash([Math.max(4, 4 / sc), Math.max(3, 3 / sc)]);
        ctx.lineWidth = thin * 1.15;
        ctx.strokeStyle = pal['--line2'];
        ctx.stroke();
        ctx.restore();
      } else if (isNote) {
        ctx.fillStyle = pal['--note-bg'];
        ctx.fill();
        ctx.lineWidth = thin;
        ctx.strokeStyle = col;
        ctx.stroke();
      } else if (isOpenQ) {
        ctx.fillStyle = pal['--q-bg'];
        ctx.fill();
        ctx.lineWidth = thick;
        ctx.strokeStyle = pal['--q'];
        ctx.stroke();
      } else {
        ctx.fillStyle = pal['--card'];
        ctx.fill();
        ctx.save();
        ctx.globalAlpha *= isDone ? 0.12 : c.kind === 'goal' ? 0.22 : 0.16;
        ctx.fillStyle = col;
        ctx.fill();
        ctx.restore();
        if (isOpenA) {
          ctx.save();
          ctx.setLineDash([Math.max(4, 4 / sc), Math.max(3, 3 / sc)]);
          ctx.lineWidth = thin * 1.2;
          ctx.strokeStyle = col;
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.lineWidth = thin;
          ctx.strokeStyle = pal['--line'];
          ctx.stroke();
        }
        ctx.fillStyle = col;
        ctx.fillRect(x, y, w, Math.min(h, barH));
      }

      if (dots?.has(id)) {
        const dr = Math.max(3, 3.2 / sc);
        ctx.fillStyle = pal['--q'];
        ctx.beginPath();
        ctx.arc(x + w - dr * 1.4, y + dr * 1.4, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      const bar = isPlan || isNote || isOpenQ ? 0 : Math.min(h, barH) * sc;
      glances.push({
        ...glanceOf(c, kindInfo(c)[0]),
        x: ox + x * sc,
        y: oy + y * sc + bar,
        w: w * sc,
        h: h * sc - bar,
        tint: isOpenQ ? pal['--q'] : isNote || isPlan ? pal['--ink3'] : col,
        ink: isOpenQ || isOpenA ? pal['--q'] : nowish(c) ? pal['--ink'] : pal['--ink2'],
      });
    }
  });

  if (runCards.length) {
    outRunBoards.push({
      sx,
      sy,
      tw,
      th,
      ox,
      oy,
      sc,
      rad,
      barH,
      thin,
      alpha,
      cards: runCards,
    });
  }

  const items = fl.items;
  if (items) {
    for (const id in items) {
      const it = items[id];
      if (it.k === 'grip') continue;
      const p = pos[id];
      if (!p) continue;
      const h = heights[id];
      drawRounded(ctx, p.x, p.y, p.w, h, rad);
      ctx.save();
      ctx.fillStyle = pal['--ink3'];
      ctx.globalAlpha *= 0.24;
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = thin;
      ctx.strokeStyle = pal['--line2'];
      ctx.stroke();
      if (it.ids && p.w * sc >= 14 && h * sc >= 11) {
        labels.push({
          kind: 2,
          text: String(it.ids.length),
          x: ox + (p.x + p.w / 2) * sc,
          y: oy + (p.y + h / 2) * sc,
          maxW: p.w * sc - 12,
          maxH: 16,
          color: pal['--ink2'],
        });
      }
    }
  }

  ctx.restore();
  if (labels.length) drawScreenLabels(ctx, labels);
  for (let i = 0; i < glances.length; i++) drawGlance(ctx, glances[i], wordsAt(sc));
  ctx.restore();
  ctx.restore();

  if (showMates && !(b === domBoard && app.mode === 'board') && b.agentIds && b.agentIds.length) {
    const px = clamp(6 + 44 * Math.max(sc, Math.min(uz, 0.37)), 12, 46);
    const over = px * 0.38 + (Math.min(px * 0.38, 11 * sc) - px * 0.38) * clamp((sc - 0.38) / 0.06, 0, 1);
    const seat: Record<string, number> = {};

    inBoard(b, () => {
      for (let i = 0; i < b.agentIds.length; i++) {
        const a = b.agentIds[i];
        const A = b.actors[a];
        if (!A) continue;
        const st = agentState(b.view, a);
        const card0 = st.state === 'idle' ? null : st.card;
        const p0 = card0 && pos[card0];
        const ref = (p0 && p0.in) || card0;
        const card = ref && pos[ref] ? ref : null;
        const v = card && pos[card];
        const q = tiles[a];
        if (!v && !q) continue;
        const n = card ? (seat[card] = (seat[card] || 0) + 1) : 1;
        const tx = (v ? v.x + v.w : q.x + q.w) - ((n - 1) * px * 0.85) / sc;
        const ty = v ? v.y + heights[card] : q.y + q.h;
        const at = card || '+';
        const key = `${b.id}|${a}`;

        let ms = WALL_MATE_STATE.get(key);
        if (!ms) {
          ms = {
            x: tx,
            y: ty,
            at,
            hop: null,
            land: -1e9,
            jumpUntil: 0,
            prevSt: st.state,
            ph: (hashStr(key) / 10000) * 9,
            gen: PAINT_GEN,
          };
          WALL_MATE_STATE.set(key, ms);
        } else {
          ms.gen = PAINT_GEN;
          if (ms.at !== at) {
            ms.at = at;
            const len = Math.hypot(tx - ms.x, ty - ms.y) * sc;
            if (len > 6 && !CALM) {
              ms.hop = {
                x: ms.x,
                y: ms.y,
                t: now,
                dur: clamp(330 + len * 0.7, 380, 960),
                h: clamp(len * 0.28, 14, 90),
              };
            } else {
              ms.x = tx;
              ms.y = ty;
              ms.hop = null;
            }
          }
          if (
            ms.prevSt === 'run' &&
            st.state !== 'run' &&
            st.state !== 'fail' &&
            st.state !== 'off' &&
            !CALM &&
            app.speed > 0
          ) {
            ms.jumpUntil = now + 1880;
          }
          ms.prevSt = st.state;
        }

        const tip = isFlying ? '' : shortT(`${nameOf(a)} · ${st.text || ST[st.state][1]}`, 42);
        outMates.push({
          key,
          b,
          a,
          shape: A.shape,
          color: A.c,
          st: st.state,
          card: card0,
          tip,
          tx,
          ty,
          bTx: tile.x,
          bTy: tile.y,
          bTs: tile.s,
          uz,
          sx,
          sy,
          tw,
          th,
          px,
          over,
          alpha,
        });
      }
    });
  }
}

/* ---------- Layer 2：60fps 动态覆盖层（运行中进度条 + 弹性跳动小人） ---------- */
function drawDynamicRunBoards(
  ctx: CanvasRenderingContext2D,
  boards: DynRunBoard[],
  now: number,
  dt: number,
  pal: Record<string, string>,
  isFlying: boolean,
) {
  const active = app.speed > 0 && !CALM;
  for (let bi = 0; bi < boards.length; bi++) {
    const rb = boards[bi];
    const glances: Glance[] = [];
    ctx.save();
    if (rb.alpha < 1) ctx.globalAlpha = rb.alpha;
    drawRounded(ctx, rb.sx, rb.sy, rb.tw, rb.th, 14);
    ctx.clip();

    ctx.save();
    ctx.translate(rb.ox, rb.oy);
    ctx.scale(rb.sc, rb.sc);

    const topBarHBase = rb.barH * 1.2;

    for (let ci = 0; ci < rb.cards.length; ci++) {
      const rc = rb.cards[ci];
      let pgSt = CARD_PG.get(rc.key);
      if (!pgSt) {
        pgSt = { disp: rc.targetPg, target: rc.targetPg, gen: PAINT_GEN };
        CARD_PG.set(rc.key, pgSt);
      } else {
        pgSt.target = rc.targetPg;
        pgSt.gen = PAINT_GEN;
        const diff = pgSt.target - pgSt.disp;
        if (Math.abs(diff) > 0.001) {
          if (CALM) pgSt.disp = pgSt.target;
          else pgSt.disp += diff * (1 - Math.exp(-dt / 220));
          if (Math.abs(pgSt.target - pgSt.disp) <= 0.001) pgSt.disp = pgSt.target;
          else wallHasAnim = true;
        }
      }
      const pg = clamp(pgSt.disp, 0, 1);

      drawRounded(ctx, rc.x, rc.y, rc.w, rc.h, rb.rad);
      ctx.fillStyle = pal['--card'];
      ctx.fill();
      ctx.save();
      ctx.globalAlpha *= 0.18;
      ctx.fillStyle = rc.col;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRounded(ctx, rc.x, rc.y, rc.w, rc.h, rb.rad);
      ctx.clip();
      const fillW = rc.w * Math.max(0.04, pg);

      ctx.save();
      ctx.globalAlpha *= 0.44;
      ctx.fillStyle = rc.col;
      ctx.fillRect(rc.x, rc.y, fillW, rc.h);
      ctx.restore();

      if (active) {
        wallHasAnim = true;
        if (!isFlying) {
          const ph = hashStr(rc.key) * 0.00073;
          const sweep = ((now * 0.00058 + ph) % 1.45) - 0.22;
          const bandW = Math.max(rc.w * 0.28, 32);
          const gx = rc.x + sweep * Math.max(fillW, rc.w * 0.35);
          const grad = ctx.createLinearGradient(gx - bandW, rc.y, gx + bandW, rc.y);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(rc.x, rc.y, fillW, rc.h);
        }
      }

      const topBarH = Math.min(rc.h, topBarHBase);
      ctx.save();
      ctx.globalAlpha *= 0.24;
      ctx.fillStyle = rc.col;
      ctx.fillRect(rc.x, rc.y, rc.w, topBarH);
      ctx.restore();
      ctx.fillStyle = rc.col;
      ctx.fillRect(rc.x, rc.y, fillW, topBarH);

      if (pg > 0.02 && pg < 0.99) {
        ctx.save();
        ctx.globalAlpha *= 0.55;
        ctx.fillStyle = rc.col;
        ctx.fillRect(rc.x + fillW - rb.thin, rc.y, rb.thin * 1.4, rc.h);
        ctx.restore();
      }
      ctx.restore();

      drawRounded(ctx, rc.x, rc.y, rc.w, rc.h, rb.rad);
      ctx.lineWidth = rb.thin;
      ctx.strokeStyle = pal['--line'];
      ctx.stroke();

      if (rc.isChanged) {
        const dr = Math.max(3, 3.2 / rb.sc);
        ctx.fillStyle = pal['--q'];
        ctx.beginPath();
        ctx.arc(rc.x + rc.w - dr * 1.4, rc.y + dr * 1.4, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      glances.push({
        ...rc.glance,
        x: rb.ox + rc.x * rb.sc,
        y: rb.oy + (rc.y + topBarH) * rb.sc,
        w: rc.w * rb.sc,
        h: (rc.h - topBarH) * rb.sc,
        tint: rc.col,
        ink: pal['--ink'],
      });
    }

    ctx.restore();
    for (let i = 0; i < glances.length; i++) drawGlance(ctx, glances[i], wordsAt(rb.sc));
    ctx.restore();
  }
}

function drawDynamicMates(
  ctx: CanvasRenderingContext2D,
  mates: DynMate[],
  now: number,
  pal: Record<string, string>,
  recordHits: boolean,
  camX = U.x,
  camY = U.y,
) {
  const cardBg = pal['--card'];
  const running = app.speed > 0 && !CALM;
  const tNow = now * 0.001;

  for (let i = 0; i < mates.length; i++) {
    const dm = mates[i];
    const ms = WALL_MATE_STATE.get(dm.key);
    if (!ms) continue;

    let lift = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rot = 0;
    let dy = 0;
    let mood = MOOD_OF[dm.st] || 'face';
    let blink = false;

    if (ms.hop) {
      const k = clamp((now - ms.hop.t) / ms.hop.dur, 0, 1);
      const e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
      ms.x = ms.hop.x + (dm.tx - ms.hop.x) * e;
      ms.y = ms.hop.y + (dm.ty - ms.hop.y) * e;
      lift = ms.hop.h * 4 * k * (1 - k);
      scaleX = 0.91;
      scaleY = 1.11;
      wallHasAnim = true;
      if (k >= 1) {
        ms.hop = null;
        ms.land = now;
      }
    } else {
      ms.x = dm.tx;
      ms.y = dm.ty;
    }

    if (!ms.hop && !CALM) {
      const landAge = now - ms.land;
      if (landAge >= 0 && landAge < 210) {
        const u = Math.sin((landAge / 210) * Math.PI);
        scaleX = 1 + 0.16 * u;
        scaleY = 1 - 0.16 * u;
        wallHasAnim = true;
      } else if (ms.jumpUntil > now) {
        const elapsed = now - (ms.jumpUntil - 1880);
        const p = (elapsed % 470) / 470;
        const arc = 4 * p * (1 - p);
        lift += Math.max(4, dm.px * 0.34) * arc;
        scaleX = 1.06 - 0.12 * arc;
        scaleY = 0.94 + 0.14 * arc;
        mood = 'joy';
        wallHasAnim = true;
      } else if (dm.st === 'run' && running) {
        const t = tNow + ms.ph;
        const bob = (1 - Math.cos((t / 0.68) * Math.PI * 2)) * 0.5;
        dy = -bob * Math.max(2.2, dm.px * 0.12);
        scaleX = 1.04 - 0.06 * bob;
        scaleY = 0.96 + 0.06 * bob;
        rot = -Math.cos((t / 2.72) * Math.PI * 2) * (3.5 * (Math.PI / 180));
        blink = (t + ms.ph * 0.7) % 4.1 < 0.13;
        wallHasAnim = true;
      }
    }

    const cx = camX + (dm.bTx + ms.x * dm.bTs) * dm.uz - dm.px * 0.42;
    const cy = camY + (dm.bTy + ms.y * dm.bTs) * dm.uz + dm.px / 2 - dm.over - lift;

    if (
      !ms.hop &&
      (cx < dm.sx - dm.px || cx > dm.sx + dm.tw + dm.px || cy < dm.sy - dm.px || cy > dm.sy + dm.th + dm.px)
    ) {
      continue;
    }

    const sprite = getBotSprite(dm.shape, mood, dm.color, cardBg, blink);
    const half = dm.px * 0.5;
    const anchorY = dm.px * 0.4;

    ctx.save();
    if (dm.alpha < 1) ctx.globalAlpha = dm.alpha;
    ctx.translate(cx, cy + anchorY + dy);
    if (rot) ctx.rotate(rot);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    ctx.drawImage(sprite, -half, -half - anchorY, dm.px, dm.px);
    ctx.restore();

    if (dm.st === 'wait' || dm.st === 'fail') {
      const br = Math.max(3.8, dm.px * 0.16);
      let badgeDy = 0;
      if (dm.st === 'wait' && running) {
        const np = ((tNow + ms.ph) % 1.9) / 1.9;
        if (np > 0.72 && np < 0.92) badgeDy = -Math.sin(((np - 0.72) / 0.2) * Math.PI) * 2.5;
      }
      ctx.save();
      if (dm.alpha < 1) ctx.globalAlpha = dm.alpha;
      ctx.fillStyle = dm.st === 'wait' ? pal['--q'] : pal['--warn'];
      ctx.strokeStyle = cardBg;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx + dm.px * 0.34, cy - dm.px * 0.32 + dy + badgeDy, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (recordHits) {
      WALL_MATES.push({
        b: dm.b,
        a: dm.a,
        card: dm.card,
        tip: dm.tip,
        cx,
        cy: cy + dy,
        r: Math.max(12, dm.px * 0.6),
      });
    }
  }
}

/* 绘制可见看板透明静态层到指定 ctx（不包含点阵背景，便于 GPU 任意缩放复用） */
function renderBoardsPass(
  tctx: CanvasRenderingContext2D,
  pw: number,
  ph: number,
  dpr: number,
  r: { width: number; height: number },
  now: number,
  camX: number,
  camY: number,
  uz: number,
  isFlying: boolean,
  forceNoDomBoard: boolean,
  clearTarget: boolean,
) {
  const pal = getPal();
  PAINT_GEN++;

  if (clearTarget) {
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, pw, ph);
  }
  tctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const worldEl = $('#world');
  const domBoard =
    !forceNoDomBoard &&
    board.mounted &&
    worldEl &&
    worldEl.style.display !== 'none' &&
    board.dom &&
    board.dom.el.style.display !== 'none'
      ? board
      : null;

  const visible: any[] = [];
  if (
    app.mode === 'board' &&
    domBoard &&
    domBoard.P &&
    camX + domBoard.P.x * uz <= 0 &&
    camY + domBoard.P.y * uz <= 0 &&
    camX + (domBoard.P.x + TW) * uz >= r.width &&
    camY + (domBoard.P.y + TH) * uz >= r.height
  ) {
    visible.push(domBoard);
  } else {
    const padX = 60;
    const padY = 90;
    const bs = allBoards();
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b.P) continue;
      const sx = camX + b.P.x * uz;
      const sy = camY + b.P.y * uz;
      if (sx < r.width + padX && sx + TW * uz > -padX && sy < r.height + padY && sy + TH * uz > -padX) {
        visible.push(b);
      }
    }
  }

  DRAGGED_BOARD = ui.tileDrag && ui.tileDrag.moved ? ui.tileDrag.b : null;
  DYN_RUN_BOARDS = [];
  DYN_MATES = [];

  for (let i = 0; i < visible.length; i++) {
    const b = visible[i];
    if (b === DRAGGED_BOARD) continue;
    drawBoardTileStatic(tctx, b, camX, camY, uz, pal, domBoard, now, false, isFlying, DYN_RUN_BOARDS, DYN_MATES);
  }

  if (WALL_MATE_STATE.size > 400) {
    for (const [k, v] of WALL_MATE_STATE) if (PAINT_GEN - v.gen > 60) WALL_MATE_STATE.delete(k);
  }
  if (CARD_PG.size > 600) {
    for (const [k, v] of CARD_PG) if (PAINT_GEN - v.gen > 60) CARD_PG.delete(k);
  }
}

function ensureStaticBuffer(pw: number, ph: number, dpr: number) {
  if (!STATIC_CV) STATIC_CV = document.createElement('canvas');
  if (STATIC_W !== pw || STATIC_H !== ph || STATIC_DPR !== dpr) {
    STATIC_CV.width = pw;
    STATIC_CV.height = ph;
    STATIC_W = pw;
    STATIC_H = ph;
    STATIC_DPR = dpr;
    STATIC_VALID = false;
  }
  return STATIC_CV.getContext('2d');
}

export function paintWallCanvas(now: number, fullRedraw = true, moving = false) {
  const cv = $('#wall-canvas') as HTMLCanvasElement | null;
  if (!cv) return;
  const r = vpRect();
  if (!r.width || !r.height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(r.width * dpr);
  const ph = Math.round(r.height * dpr);
  const resized = cv.width !== pw || cv.height !== ph;
  if (resized) {
    cv.width = pw;
    cv.height = ph;
    cv.style.width = r.width + 'px';
    cv.style.height = r.height + 'px';
    STATIC_VALID = false;
  }
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  const pal = getPal();
  const dt = LAST_DYN_T ? clamp(now - LAST_DYN_T, 0, 80) : 16;
  LAST_DYN_T = now;

  const fly = ui.camAnim && ui.camAnim.hop ? ui.camAnim : null;
  const isFlying = !!fly;
  wallHasAnim = false;
  WALL_MATES = [];

  // 始终用原生 DPR 铺平对齐的点阵背景
  drawDotGrid(ctx, pw, ph, dpr, pal);

  // 返回时按这次的终点生成快照。快速折返也可能沿用同一镜头，但选中的看板和内容已经改变。
  if (fly && fly.wall && fly.t && fly.t.z > 0) {
    const tx = fly.t.x;
    const ty = fly.t.y;
    const tz = fly.t.z;
    const needSnap =
      !fly.snapped ||
      !STATIC_VALID ||
      !STATIC_CV ||
      SNAP_MODE !== 'wall' ||
      STATIC_W !== pw ||
      STATIC_H !== ph ||
      STATIC_DPR !== dpr ||
      Math.abs(SNAP_UX - tx) > 0.5 ||
      Math.abs(SNAP_UY - ty) > 0.5 ||
      Math.abs(SNAP_UZ - tz) > 1e-4;
    if (needSnap) {
      const sctx = ensureStaticBuffer(pw, ph, dpr);
      if (sctx) {
        renderBoardsPass(sctx, pw, ph, dpr, r, now, tx, ty, tz, false, true, true);
        SNAP_UX = tx;
        SNAP_UY = ty;
        SNAP_UZ = tz;
        SNAP_MODE = 'wall';
        STATIC_VALID = true;
        fly.snapped = true;
      }
    }
  }

  // 往返用同一套缩略图，文字、进度和头像随底图一起缩放。详情显示时只挖去它所在的格子。
  if (fly && (fly.wall || fly.fromWall) && STATIC_VALID && STATIC_CV && SNAP_MODE === 'wall' && SNAP_UZ > 0) {
    const ratio = U.z / SNAP_UZ;
    const worldOn = $('#world').style.display !== 'none';
    const sx = U.x + board.P.x * U.z;
    const sy = U.y + board.P.y * U.z;
    const tw = TW * U.z;
    const th = TH * U.z;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!worldOn || sx > 0 || sy > 0 || sx + tw < r.width || sy + th < r.height) {
      ctx.save();
      if (worldOn) {
        const pad = Math.max(4, Math.min(28, 3.5 * ratio));
        ctx.beginPath();
        ctx.rect(0, 0, r.width, r.height);
        drawRoundedRectPath(ctx, sx - pad, sy - pad, tw + pad * 2, th + pad * 2, 16);
        ctx.clip('evenodd');
      }
      ctx.translate(U.x - SNAP_UX * ratio, U.y - SNAP_UY * ratio);
      ctx.scale(ratio, ratio);
      ctx.drawImage(STATIC_CV, 0, 0, r.width, r.height);
      if (DYN_RUN_BOARDS.length) drawDynamicRunBoards(ctx, DYN_RUN_BOARDS, now, dt, pal, false);
      if (DYN_MATES.length) drawDynamicMates(ctx, DYN_MATES, now, pal, false, SNAP_UX, SNAP_UY);
      ctx.restore();
    }
    if (worldOn) drawBoardBackingPaper(ctx, sx, sy, tw, th, pal);
    return;
  }

  // 拖拽和滚轮操作时直绘，静止后的第一帧再缓存，暂停演示时也一样。
  if (moving) {
    wallHasAnim = true;
    STATIC_VALID = false;
    renderBoardsPass(ctx, pw, ph, dpr, r, now, U.x, U.y, U.z, isFlying, false, false);
  } else {
    // 静止时缓存底图，只重绘进度和头像。
    const curMode = app.mode === 'wall' ? 'wall' : 'board';
    if (
      fullRedraw ||
      !STATIC_VALID ||
      !STATIC_CV ||
      SNAP_MODE !== curMode ||
      STATIC_W !== pw ||
      STATIC_H !== ph ||
      STATIC_DPR !== dpr ||
      Math.abs(SNAP_UX - U.x) > 0.25 ||
      Math.abs(SNAP_UY - U.y) > 0.25 ||
      Math.abs(SNAP_UZ - U.z) > 1e-4
    ) {
      const sctx = ensureStaticBuffer(pw, ph, dpr);
      if (!sctx) return;
      renderBoardsPass(sctx, pw, ph, dpr, r, now, U.x, U.y, U.z, false, false, true);
      SNAP_UX = U.x;
      SNAP_UY = U.y;
      SNAP_UZ = U.z;
      SNAP_MODE = curMode;
      STATIC_VALID = true;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(STATIC_CV!, 0, 0);
  }

  // Layer 2：60fps 动态层（运行中进度条 + 弹性跳动小人）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const recordHits = app.mode === 'wall' && !isFlying;
  if (DYN_RUN_BOARDS.length) drawDynamicRunBoards(ctx, DYN_RUN_BOARDS, now, dt, pal, isFlying);
  if (DYN_MATES.length) drawDynamicMates(ctx, DYN_MATES, now, pal, recordHits, U.x, U.y);

  if (DRAGGED_BOARD) {
    const dragRuns: DynRunBoard[] = [];
    const dragMates: DynMate[] = [];
    drawBoardTileStatic(ctx, DRAGGED_BOARD, U.x, U.y, U.z, pal, null, now, true, false, dragRuns, dragMates);
    if (dragRuns.length) drawDynamicRunBoards(ctx, dragRuns, now, dt, pal, false);
    if (dragMates.length) drawDynamicMates(ctx, dragMates, now, pal, false, U.x, U.y);
  }
}

export function wallMateAt(sx: number, sy: number): WallMateHit | null {
  for (let i = WALL_MATES.length - 1; i >= 0; i--) {
    const m = WALL_MATES[i];
    if (Math.hypot(sx - m.cx, sy - m.cy) <= m.r) return m;
  }
  return null;
}
