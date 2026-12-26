import { app, projOf } from '../../core/context.ts';
import { wDid, wUndo } from '../actions/undo.ts';
import { vpRect } from '../dom.ts';
import { ui } from '../state.ts';
import { say } from '../ui/toast.ts';
import { PSPAN, TH, TW, U, toU, wallLayout } from './wall.ts';

/* 在墙上拖看板：别的看板让位；拖到别的行就是换项目 */
export function dragSheet(e) {
  if (!ui.tileDrag.over) {
    const F = ui.tileDrag.b.F,
      st = ui.tileDrag.b.dom.el.style;
    st.setProperty('--px', -F.dx / F.s + 'px');
    st.setProperty('--py', -F.dy / F.s + 'px');
    st.setProperty('--pw', TW / F.s + 'px');
    st.setProperty('--ph', TH / F.s + 'px');
    st.setProperty('--uz', U.z.toFixed(4));
    st.setProperty('--pc', projOf(ui.tileDrag.b).color);
  } // 拖起来的那张纸要盖住别的看板
  const b = ui.tileDrag.b,
    r = vpRect(),
    m = toU(e.clientX - r.left, e.clientY - r.top);
  b.P.x = ui.tileDrag.px + (e.clientX - ui.tileDrag.sx) / U.z;
  b.P.y = ui.tileDrag.py + (e.clientY - ui.tileDrag.sy) / U.z;
  let best = null;
  for (const p of app.projects) {
    const ids = p.boards.filter((id) => id !== b.id),
      { y0, y1, x0, x1 } = PSPAN[p.id],
      d =
        (m.y < y0 ? y0 - m.y : m.y > y1 ? m.y - y1 : 0) +
        (x0 === undefined ? 0 : m.x < x0 ? x0 - m.x : m.x > x1 ? m.x - x1 : 0);
    if (!best || d < best.d)
      best = {
        p,
        d,
        i: ids.filter((id) => {
          const q = app.boards[id].PT;
          return m.y > q.y + TH ? true : m.y >= q.y - 200 && m.x > q.x + TW / 2;
        }).length,
      };
  }
  if (!ui.tileDrag.over || ui.tileDrag.over.p !== best.p || ui.tileDrag.over.i !== best.i) {
    ui.tileDrag.over = best;
    wallLayout();
  }
}

export function dropSheet(d, cancel) {
  const b = d.b,
    p = projOf(b),
    i = p.boards.indexOf(b.id),
    to = d.over;
  for (const el of [b.dom.el, b.dom.sheet]) el.classList.remove('drag');
  const mv = (q, j) => {
    const c = projOf(b);
    c.boards.splice(c.boards.indexOf(b.id), 1);
    q.boards.splice(j, 0, b.id);
    wallLayout();
    app.wallDirty = true;
    app.wallAt = 0;
  };
  if (!cancel && to && (to.p !== p || to.i !== i)) {
    mv(to.p, to.i);
    wDid(
      '移动' + b.name,
      () => mv(p, i),
      () => mv(to.p, to.i),
    );
    say(to.p === p ? '已移动' : '已移动到' + to.p.name, wUndo);
  }
  wallLayout();
}
