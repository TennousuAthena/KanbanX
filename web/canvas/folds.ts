import { what } from '../../core/cards.ts';
import { app, board } from '../../core/context.ts';
import { FOLD_ZH, foldsOf, spanOf } from '../../core/folds.ts';
import { last } from '../../core/util.ts';
import { vpRect } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { saveIndex } from '../main/boot.ts';
import { renderAll } from '../main/loop.ts';
import { closePop } from '../popover/pop.ts';
import { renderToolbar } from '../popover/toolbar.ts';
import { renderBoard, settle } from '../wall/make.ts';
import { CAM, flyTo } from './camera.ts';
import { redraw, view } from './cards.ts';
import { kindVar } from './minimap.ts';

/* 要看的卡被收着：一层层打开，直到它露出来 */
export function reveal(id) {
  if (!board.fl || !board.fl.by[id]) return false;
  const was = board.fl;
  let n = 0;
  while (board.fl.by[id] && n++ < 5) {
    const it = board.fl.items[board.fl.by[id]];
    if (it.k === 'bar') delete board.shut[it.lane];
    else board.open[it.key] = 1;
    board.fl = foldsOf(view());
  }
  renderBoard(was);
  if (app.inBack || app.mode === 'wall') settle();
  return true;
}

export function toggleFold(key) {
  board._foldVer = (board._foldVer || 0) + 1;
  const [t, id] = key.split(':');
  if (t.length === 1 && 'sto'.includes(t)) {
    if (board.open[key]) delete board.open[key];
    else board.open[key] = 1;
    redraw(id);
    saveSoon();
    return;
  } // 卡片里面的：步骤、长文字、选项
  if (board.edit) commitEdit();
  closePop();
  const g0 = board.fl && board.fl.bands.find((x) => x.key === key);
  if (
    board.sel &&
    ((g0 && g0.ids.includes(board.sel)) ||
      (t === 'row' && board.state.cards[board.sel] && board.state.cards[board.sel].lane === id))
  )
    board.sel = null; // 选中的那张也一起收
  if (t === 'row') {
    if (board.shut[id]) delete board.shut[id];
    else board.shut[id] = 1;
  } else if (board.open[key]) {
    for (const k in board.open) if (k === key || k.startsWith(key + '/')) delete board.open[k];
  } else board.open[key] = 1;
  renderAll();
  if (board.sel && board.fl.by[board.sel]) {
    board.sel = null;
    renderToolbar();
  }
  // 打开后右边放不下：镜头跟过去，把手不出画面
  const g = board.fl.bands.find((x) => x.key === key);
  if (g && !board.drag && app.mode === 'board') {
    const a = board.pos[g.from],
      z = board.pos[last(g.ids)],
      r = vpRect(),
      over = (z.x + z.w) * CAM.z + CAM.x - (r.width - 40),
      dx = Math.min(over, a.x * CAM.z + CAM.x - 110);
    if (over > 0 && dx > 4) flyTo({ z: CAM.z, x: CAM.x - dx, y: CAM.y }, 420);
  }
  saveSoon();
}

export const foldAll = (on) => {
  board._foldVer = (board._foldVer || 0) + 1;
  board.open = {};
  if (on) {
    let n = 0;
    for (let g = 0; g < 4; g++) {
      const f = foldsOf(board.view),
        s = Object.values<any>(f.items).filter((x) => x.k === 'stack');
      if (!s.length) break;
      s.forEach((x) => {
        board.open[x.key] = 1;
        n++;
      });
    }
  }
  renderAll();
  saveSoon();
};

let SAVE_T: Timer = 0;

export const saveSoon = () => {
  clearTimeout(SAVE_T);
  SAVE_T = setTimeout(() => {
    if (board.id) saveIndex();
  }, 600);
};

export type FoldView = {
  k: string;
  key: string;
  shape: 'grip' | 'bar' | 'row' | 'stack';
  title: string;
  why: string;
  cls: string;
  n: number;
  t: string;
  more: string;
  ic: string;
  dots: string[];
};
export function foldView(it): FoldView {
  const C = it.ids.map((id) => board.view.cards[id]).filter(Boolean),
    n = C.length,
    col = it.lane === 'anchor',
    names = (L) => L.map(what).join('、'),
    dots = () => C.slice(-60).map(kindVar),
    v: FoldView = {
      k: it.k,
      key: it.key,
      shape: 'stack',
      title: `展开 ${n} 张`,
      why: '',
      cls: '',
      n,
      t: '',
      more: '',
      ic: '',
      dots: [],
    };
  if (it.k === 'grip')
    return { ...v, shape: 'grip', title: `收起 ${n} 张`, t: it.day ? spanOf(C) : '收起', ic: col ? 'upc' : 'left' };
  if (it.k === 'bar') return { ...v, shape: 'bar', title: '展开此工作线', dots: dots() };
  v.why = it.type === 'q' ? '后续：' + names(C.slice(0, 4)) : '最近：' + names(C.slice(-4).reverse());
  if (col) return { ...v, shape: 'row', t: `其余 ${n} 条` };
  const nr = C.filter((c) => c.kind === 'result').length;
  return {
    ...v,
    cls: [it.day && 'day', it.type === 'z' && 'aside'].filter(Boolean).join(' '),
    t: it.day ? spanOf(C) : FOLD_ZH[it.type],
    ic: it.day ? '' : 'fold',
    more: it.day
      ? ''
      : (it.type === 'q' ? `下一项：${what(C[0])}` : it.type === 'z' ? what(C[0]) : spanOf(C)) +
        (it.type === 'h' && nr ? ` · ${nr} 个结果` : ''),
    dots: dots(),
  };
}
