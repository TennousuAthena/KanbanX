import { app, board } from '../../core/context.ts';
import { clamp } from '../../core/util.ts';
import { CAM, fitCam, flyTo } from '../canvas/camera.ts';
import { isTyping, vpRect } from '../dom.ts';
import { anchorRect } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { goWall, switchTo } from '../wall/switch.ts';
import { boardAt, labelScale, nearest, toU, WALL, wallCam } from '../wall/wall.ts';

let ZT = 0;

let ZFROM = ''; // 上一次缩放按键的时间，和按下时在墙上还是在看板里

/* 围着哪里放大：正在改或评论的卡、鼠标指着的地方、选中的卡，都没有就是正中 */
function zoomFocus() {
  const r = vpRect(),
    on = (id) => {
      const b = id && anchorRect({ card: id });
      return b && b.x + b.w > 0 && b.y + b.h > 0 && b.x < r.width && b.y < r.height
        ? { x: clamp(b.x + b.w / 2, 0, r.width), y: clamp(b.y + b.h / 2, 0, r.height) }
        : null;
    };
  return (
    on(board.edit ? board.edit.id : board.pop && board.pop.anchor.card) ||
    ui.pointer ||
    on(board.sel) || { x: r.width / 2, y: r.height / 2 }
  );
}

/* 一档一停，每一档都对得齐：全部看板 ↔ 看板全貌 ↔ 100% ↔ 更近。held 是按住不放，不越过看板的边界 */
export function zoomStep(d, held?) {
  if (!app.started) return;
  if (app.mode === 'wall') {
    if (held) return;
    if (d > 0) switchTo((ui.pointer && boardAt(toU(ui.pointer.x, ui.pointer.y))) || board, { fit: true });
    else flyTo(wallCam(), 320, { wall: true, done: () => labelScale(WALL.z) });
    return;
  }
  const a = ui.camAnim && !ui.camAnim.wall ? ui.camAnim.t : CAM,
    f = fitCam(),
    busy = !!board.edit || isTyping(),
    low = busy ? Math.max(f.z, 0.5) : f.z;
  if (d < 0 && a.z <= low * 1.04) {
    if (!held && !busy) goWall();
    return;
  } // 已经是全貌，再缩就是全部看板
  let z = d ? a.z * (d > 0 ? 1.25 : 0.8) : 1;
  if (d < 0 && z < f.z * 1.12 && !busy) {
    flyTo(f, 260);
    return;
  }
  if (d && Math.abs(Math.log(a.z)) > 0.02 && ((a.z - 1) * (z - 1) < 0 || Math.abs(Math.log(z)) < 0.12)) z = 1; // 到 100% 附近就停在 100%
  z = d > 0 ? Math.max(a.z, Math.min(z, 2.2)) : d < 0 ? Math.max(z, low) : z;
  const p = zoomFocus();
  flyTo({ z, x: p.x - ((p.x - a.x) / a.z) * z, y: p.y - ((p.y - a.y) / a.z) * z }, 220, { zoom: true });
}

export function zoomKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.normalize('NFKC'),
    d = k === '+' || k === '=' ? 1 : k === '-' || k === '_' ? -1 : k === '0' ? 0 : null;
  if (d === null) return;
  // 网页自己被放大过（像素比不是整数）时，⌘0 也放行给浏览器，把网页一起恢复
  if (d || !(devicePixelRatio % 1 || devicePixelRatio > 2)) e.preventDefault();
  e.stopPropagation();
  if (ui.lens || ui.help) return;
  const n = performance.now();
  if (!e.repeat) ZFROM = app.mode;
  if (e.repeat && (!d || n - ZT < 130 || ZFROM === 'wall')) return; // 从墙上按住不放：进了看板就停，不一路冲到底
  ZT = n;
  zoomStep(d, e.repeat);
}

/* ---------- 双击：以指针为中心放大 ---------- */
/* 比 ⌘+ 走得远：全貌 → 看得清 → 看得细，再双击回到全貌。指针下面的那一点不动 */
const ZSTOP = [1, 2];

export function zoomInAt(cx, cy, out?) {
  if (!app.started || ui.lens) return;
  const r = vpRect(),
    px = cx - r.left,
    py = cy - r.top;
  if (app.mode === 'wall') {
    const p = toU(px, py);
    if (!out) switchTo(boardAt(p) || nearest(p), { fit: true });
    return;
  }
  const a = ui.camAnim && !ui.camAnim.wall ? ui.camAnim.t : CAM,
    f = fitCam(),
    z = out ? ZSTOP.filter((s) => s < a.z / 1.15).pop() : ZSTOP.find((s) => s > a.z * 1.15);
  if (out && a.z <= f.z * 1.04) {
    goWall();
    return;
  }
  if (!z || (out && z < f.z * 1.12)) {
    flyTo(f, 320);
    return;
  }
  flyTo({ z, x: px - ((px - a.x) / a.z) * z, y: py - ((py - a.y) / a.z) * z }, 240, { zoom: true });
}
