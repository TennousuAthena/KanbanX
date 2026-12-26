import Know from './Know.svelte';
import { oneLine } from '../../core/cards.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { bIcon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { md, mdi } from '../../core/md.ts';
import { firstSay, knowOf, POL, polOf, TELL, tellName } from '../../core/tells.ts';
import { fmtNear } from '../../core/time.ts';
import { tellActs, type TellActs } from '../cards/view.ts';
import { $ } from '../dom.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { closeHelp } from '../views/help.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { each } from './lens.ts';
import Policy from './Policy.svelte';

/* ---------- 知会：一页看完，不用一件一件点 ---------- */
export type NoticeView = {
  key: string;
  b: string;
  src: string;
  ic: string;
  t: string;
  who: AvatarView;
  from: { ic: string; t: string } | null;
  at: string;
  q: string;
  h: string;
  r: string;
  card: { id: string; ic: string; t: string } | null;
  acts: TellActs;
};
export type KnowView = {
  list: NoticeView[];
  old: { key: string; b: string; id: string; ic: string; t: string; d: string; at: string }[];
};

function notice(b, n): NoticeView {
  const [h, r] = firstSay(n.text),
    c = n.card && board.state.cards[n.card],
    q = n.tid && board.state.threads[n.tid].msgs.filter((m) => m.by === 'user').pop();
  return {
    key: b.id + '/' + n.id,
    b: b.id,
    src: b.id + '/' + (n.card || ''),
    ic: n.k,
    t: tellName(n),
    who: avatar(n.by, true),
    from: ui.lens.all || app.mode === 'wall' ? { ic: bIcon(b), t: b.name } : null,
    at: fmtNear(n.at),
    q: q ? oneLine(q.text, 60) : '',
    h: mdi(h),
    r: r ? md(r) : '',
    card: c ? { id: c.id, ic: kindInfo(c)[0], t: c.title } : null,
    acts: tellActs(n),
  };
}

export function lensKnow(host) {
  const late = (x, y) => y.n.at - x.n.at,
    flat = (fn) =>
      each((b) => fn().map((n) => ({ b, n })))
        .flat()
        .sort(late),
    list = flat(() => knowOf(board.state)),
    old = flat(() => Object.values<any>(board.state.tells).filter((n) => n.st !== 'new')).slice(0, 20);
  show(host, Know, {
    list: list.map(({ b, n }) => inBoard(b, () => notice(b, n))),
    old: old.map(({ b, n }) => ({
      key: b.id + '/' + n.id,
      b: b.id,
      id: n.card || '',
      ic: n.k,
      t: TELL[n.k][0],
      d: oneLine(firstSay(n.text)[0], 60),
      at: n.st === 'mute' ? '仅记录' : fmtNear(n.at),
    })),
  });
}

export type PolicyView = { k: string; t: string; d: string; pick: { v: string; t: string; on: boolean }[] }[];
/* 什么事要找我：每一类自己定。写进摘要，agent 照着做 */
export function paintPolicy() {
  show(
    $('#help'),
    Policy,
    Object.entries<any>(TELL).map(([k, [t, d]]) => ({
      k,
      t,
      d,
      pick: POL.map(([v, t]) => ({ v, t, on: polOf(k) === v })),
    })),
  );
  $('#help').hidden = false;
}

export function openPolicy() {
  if (ui.help) closeHelp();
  closePop();
  closeSwitch();
  ui.help = 'policy';
  paintPolicy();
}
