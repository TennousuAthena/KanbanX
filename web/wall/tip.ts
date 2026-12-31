import Inline from '../ui/Inline.svelte';
import { board, inBoard } from '../../core/context.ts';
import { inboxItems } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { clamp, shortT } from '../../core/util.ts';
import { flashCard } from '../canvas/cards.ts';
import { $, vp, vpRect } from '../dom.ts';
import { wake } from '../main/loop.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { wallMateAt } from './canvas.ts';
import { switchTo } from './switch.ts';
import { boardAt, tilePreview, toU } from './wall.ts';

/* ---------- 墙上悬停：小色块是哪张卡 / 小人是哪个 agent ---------- */
let TIP = '';

export function tipOff() {
  if (TIP) {
    TIP = '';
    $('#tip').hidden = true;
  }
  if (ui.wallHover) {
    ui.wallHover = null;
    ui.wallCanvasDirty = true;
    wake();
  }
  const v = vp();
  if (v && v.style.cursor === 'pointer') v.style.cursor = '';
}

function cardUnder(b, m) {
  if (!b.view) return null;
  return inBoard(b, () => {
    const tile = tilePreview(b);
    const { pos, heights, fl } = tile.preview;
    const x = (m.x - tile.x) / tile.s,
      y = (m.y - tile.y) / tile.s;
    const on = (id) => {
      const p = pos[id];
      const h = heights[id];
      return p && !p.in && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + h;
    };
    for (const id in b.view.cards)
      if (on(id)) return { id, t: b.view.cards[id].title || b.view.cards[id].text, k: kindInfo(b.view.cards[id])[0] };
    for (const id in fl.items) if (on(id)) return { id, t: `已收起 ${fl.items[id].ids.length} 张`, k: 'fold' };
    return null;
  });
}

export function tipAt(e) {
  const t = e.target;
  if (t && t.closest && t.closest('.sheet-hd, .plabel, #new-proj')) {
    tipOff();
    return;
  }
  const r = vpRect(),
    sx = e.clientX - r.left,
    sy = e.clientY - r.top,
    el = $('#tip'),
    v = vp();

  const mt = wallMateAt(sx, sy);
  if (mt) {
    if (ui.wallHover !== mt.b.id) {
      ui.wallHover = mt.b.id;
      ui.wallCanvasDirty = true;
      wake();
    }
    if (v.style.cursor !== 'pointer') v.style.cursor = 'pointer';
    const key = 'm:' + mt.b.id + ':' + mt.a;
    if (key !== TIP) {
      TIP = key;
      show(el, Inline, [ic('agent'), mt.tip]);
      el.hidden = false;
    }
    el.style.transform = `translate(${clamp(sx + 14, 8, r.width - el.offsetWidth - 8)}px,${clamp(sy + 18, 8, r.height - 40)}px)`;
    return;
  }

  const m = toU(sx, sy),
    b = boardAt(m),
    bid = b ? b.id : null;
  if (ui.wallHover !== bid) {
    ui.wallHover = bid;
    ui.wallCanvasDirty = true;
    wake();
  }
  const wantCur = b ? 'pointer' : '';
  if (v.style.cursor !== wantCur) v.style.cursor = wantCur;
  const c = b && cardUnder(b, m);
  if (!c) {
    if (TIP) {
      TIP = '';
      el.hidden = true;
    }
    return;
  }
  const key = b.id + c.id;
  if (key !== TIP) {
    TIP = key;
    show(el, Inline, [ic(c.k), shortT(c.t, 22)]);
    el.hidden = false;
  }
  el.style.transform = `translate(${clamp(sx + 14, 8, r.width - el.offsetWidth - 8)}px,${clamp(sy + 18, 8, r.height - 40)}px)`;
}

/* 点墙上的看板：飞进去看全貌；如果点在要你处理的卡上，落地后闪一下它 */
export function enterAt(b, e) {
  const r = vpRect(),
    c = cardUnder(b, toU(e.clientX - r.left, e.clientY - r.top)),
    hot = c && inBoard(b, () => inboxItems(board.state).some((i) => i.id === c.id));
  switchTo(b, {
    fit: true,
    done: () => {
      if (hot) flashCard(c.id);
    },
  });
}
