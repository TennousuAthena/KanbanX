import { board } from '../../core/context.ts';
import { frameBox, nh } from '../../core/layout.ts';
import { $, vpRect } from '../dom.ts';
import { toneVar } from '../notes/view.ts';
import { ui } from '../state.ts';
import { CAM, contentBox } from './camera.ts';

/* ---------- 小地图 ---------- */
export let MM = null;

export const cssv = (n) =>
  ui.cssCache[n] || (ui.cssCache[n] = getComputedStyle(document.documentElement).getPropertyValue(n).trim());

export function kindVar(c) {
  if (c.kind === 'decision') return c.status === 'superseded' ? '--line2' : '--dec';
  if (c.kind === 'activity') return { done: '--done', running: '--act', paused: '--con' }[c.status] || '--q';
  return (
    {
      goal: '--goal',
      constraint: '--con',
      question: '--q',
      assumption: '--asm',
      result: '--res',
      note: '--note-line',
      plan: '--line2',
    }[c.kind] || '--ink3'
  );
}

export function drawMinimap() {
  const cv = $('#minimap');
  if (vpRect().width <= 960 || innerWidth <= 1100) return; // 画布窄的时候小地图是收着的
  const W = 220,
    H = 136,
    dpr = window.devicePixelRatio || 1;
  if (cv.width !== W * dpr) {
    cv.width = W * dpr;
    cv.height = H * dpr;
  }
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, W, H);
  const b = contentBox(true),
    s = Math.min((W - 14) / b.w, (H - 14) / b.h),
    ox = (W - b.w * s) / 2 - b.x * s,
    oy = (H - b.h * s) / 2 - b.y * s;
  x.fillStyle = cssv('--frame-line');
  x.globalAlpha = 0.6;
  for (const k of board.allLanes) {
    const f = frameBox(k);
    x.fillRect(ox + f.x * s, oy + f.y * s, f.w * s, f.h * s);
  }
  x.globalAlpha = 1;
  for (const id in board.view.cards) {
    const p = board.pos[id],
      v = board.vis[id];
    if (!p || !v || p.in) continue;
    x.fillStyle = cssv(
      board.view.cards[id].kind === 'note' ? toneVar(board.view.cards[id]) : kindVar(board.view.cards[id]),
    );
    x.fillRect(ox + v.x * s, oy + v.y * s, Math.max(2, p.w * s), Math.max(2, nh(id) * s));
  }
  for (const id in board.fl.items) {
    const p = board.pos[id],
      v = board.vis[id];
    if (!p || !v || board.fl.items[id].k === 'grip') continue;
    x.fillStyle = cssv('--ink3');
    x.globalAlpha = 0.55;
    x.fillRect(ox + v.x * s, oy + v.y * s, Math.max(3, p.w * s), Math.max(2, nh(id) * s));
    x.globalAlpha = 1;
  }
  const r = vpRect();
  x.strokeStyle = cssv('--ink');
  x.lineWidth = 1.4;
  x.strokeRect(ox - (CAM.x / CAM.z) * s, oy - (CAM.y / CAM.z) * s, (r.width / CAM.z) * s, (r.height / CAM.z) * s);
  MM = { s, ox, oy };
}
