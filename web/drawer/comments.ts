import { what } from '../../core/cards.ts';
import { board, nameOf } from '../../core/context.ts';
import { kindInfo } from '../../core/labels.ts';
import { md } from '../../core/md.ts';
import { mates } from '../../core/tells.ts';
import { fmtShort } from '../../core/time.ts';
import { last, shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { show } from '../ui/show.svelte.ts';
import { avatar } from '../ui/views.ts';
import Comments from './Comments.svelte';

export type MessageView = ReturnType<typeof message>;
/* 一条评论。ref 是它提到的那张卡 */
export function message(m, refs = false) {
  const c = refs && m.ref && board.state.cards[m.ref];
  return {
    who: { ...avatar(m.by, true), t: nameOf(m.by) as string },
    at: fmtShort(m.at) as string,
    md: md(m.text) as string,
    ref: c ? { id: c.id as string, ic: kindInfo(c)[0] as string, t: what(c) as string } : null,
  };
}

/* 右栏里的一串：说的是哪张卡，最后三条 */
export type TalkView = ReturnType<typeof talk>;
export function talk(t) {
  const c = t.card && board.view.cards[t.card],
    lane = board.view.meta[t.lane];
  return {
    id: t.id as string,
    open: t.status === 'open',
    ic: (c ? kindInfo(c)[0] : '') as string,
    t: (c ? shortT(c.title || c.text, 18) : lane ? lane.title : '') as string,
    label: (t.label || '') as string,
    msgs: t.msgs.slice(-3).map((m) => message(m)),
  };
}

export type CommentsView = { open: TalkView[]; done: TalkView[]; mates: TalkView[] };
export function renderCmts() {
  const all = Object.values<any>(board.view.threads)
      .filter((t) => !t.gone && !t.cardGone)
      .sort((x, y) => last(y.msgs).at - last(x.msgs).at),
    mine = all.filter((t) => !mates(t));
  show($('#pane-cmts'), Comments, {
    open: mine.filter((t) => t.status === 'open').map(talk),
    done: mine.filter((t) => t.status !== 'open').map(talk),
    mates: all.filter(mates).map(talk),
  });
}
