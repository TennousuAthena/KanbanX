import { board } from '../../core/context.ts';
import { $, vpRect } from '../dom.ts';
import { closeDrawer, drawerOpen, openDrawer } from '../drawer/drawer.ts';
import { ui } from '../state.ts';
import { CAM, camForCard, flyTo, isFit } from './camera.ts';
import { scheduleRender } from './flags.ts';
import { reveal } from './folds.ts';
import { box } from './motion.ts';

/* ---------- 单击一张卡：放大到这张，右栏写出详情 ---------- */
/* from 是点之前的镜头，to 是放大后的；opened 表示右栏是这一下打开的，退出时一起收 */
type Peek = { b: any; from: any; to: any; opened: boolean };
let PEEK: Peek | null = null;

const near = (a, b) => Math.abs(a.z / b.z - 1) < 0.02 && Math.hypot(a.x - b.x, a.y - b.y) < 12;
const mine = () => PEEK && PEEK.b === board;

/* 右栏打开后画布还剩多宽里，这张卡是不是已经看得清、看得全 */
function clear(id, w: number) {
  const p = box(id),
    r = vpRect();
  if (!p || CAM.z < 0.9 || isFit()) return false;
  const x = p.x * CAM.z + CAM.x,
    y = p.y * CAM.z + CAM.y;
  return x > 12 && y > 12 && x + p.w * CAM.z < w - 12 && y + Math.min(p.h * CAM.z, r.height * 0.7) < r.height - 12;
}

export function openCard(id) {
  const c = board.view.cards[id],
    r = vpRect();
  if (!c || !board.pos[id]) return;
  board.sel = id;
  // 便签的内容都写在面上，放大就看全了；窄屏的右栏会盖住整块白板；正在对话时不抢走右栏
  const pane = c.kind !== 'note' && innerWidth > 760 && !(drawerOpen() && ui.drawerTab === 'chat'),
    was = $('#drawer').offsetWidth,
    opened = pane && !drawerOpen();
  if (pane) openDrawer('detail');
  const less = pane ? $('#pane-detail').offsetWidth - was : 0; // 右栏展开要一会儿，先按展开后的宽度算
  const from = mine() && near(PEEK.to, CAM) ? PEEK.from : { ...CAM };
  reveal(id);
  let to = { ...CAM };
  if (!clear(id, r.width - less)) flyTo((to = camForCard(id, less / 2)));
  PEEK = { b: board, from, to, opened: opened || !!(mine() && PEEK.opened) };
}

/* 不看了：收起右栏，镜头不动 */
export function shutCard() {
  if (!PEEK) return;
  if (PEEK.opened && drawerOpen() && ui.drawerTab === 'detail') closeDrawer();
  PEEK = null;
}

/* 退回点之前看的地方；期间自己挪过画布，就停在现在的位置 */
export function leaveCard() {
  if (!mine() || !board.sel) return false;
  const { from, to } = PEEK;
  shutCard();
  board.sel = null;
  if (near(to, ui.camAnim && !ui.camAnim.wall ? ui.camAnim.t : CAM) && !near(from, to)) flyTo(from);
  scheduleRender();
  return true;
}
