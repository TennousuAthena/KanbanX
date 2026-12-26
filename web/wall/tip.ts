import Inline from '../ui/Inline.svelte';
import { board, inBoard } from '../../core/context.ts';
import { inboxItems } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { nh } from '../../core/layout.ts';
import { clamp, shortT } from '../../core/util.ts';
import { flashCard } from '../canvas/cards.ts';
import { $, vpRect } from '../dom.ts';
import { show } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { switchTo } from './switch.ts';
import { boardAt, toU } from './wall.ts';

/* ---------- 墙上悬停：小色块是哪张卡 ---------- */
let TIP = '';

export function tipOff() {
  if (TIP) {
    TIP = '';
    $('#tip').hidden = true;
  }
}

function cardUnder(b, m) {
  return inBoard(b, () => {
    const x = (m.x - b.T.x) / b.T.s,
      y = (m.y - b.T.y) / b.T.s;
    const on = (id) => {
      const p = board.pos[id];
      return p && !p.in && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + nh(id);
    };
    for (const id in board.view.cards)
      if (on(id))
        return { id, t: board.view.cards[id].title || board.view.cards[id].text, k: kindInfo(board.view.cards[id])[0] };
    for (const id in board.fl.items)
      if (on(id)) return { id, t: `已收起 ${board.fl.items[id].ids.length} 张`, k: 'fold' };
    return null;
  });
}

export function tipAt(e) {
  const r = vpRect(),
    m = toU(e.clientX - r.left, e.clientY - r.top),
    b = e.target.closest('.sheet') && boardAt(m),
    c = b && cardUnder(b, m),
    el = $('#tip');
  if (!c) {
    tipOff();
    return;
  }
  const key = b.id + c.id;
  if (key !== TIP) {
    TIP = key;
    show(el, Inline, [ic(c.k), shortT(c.t, 22)]);
    el.hidden = false;
  }
  el.style.transform = `translate(${clamp(e.clientX - r.left + 14, 8, r.width - el.offsetWidth - 8)}px,${clamp(e.clientY - r.top + 18, 8, r.height - 40)}px)`;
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
