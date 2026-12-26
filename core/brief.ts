import { what } from './cards.ts';
import { allBoards, board, inBoard } from './context.ts';
import { inboxItems } from './inbox.ts';
import { relOf, updZh } from './recap.ts';
import { fmtDur, fmtThen, HOUR } from './time.ts';
import type { Board } from './types.ts';
import { shortT } from './util.ts';

const BR_MAX = 3;

/* 这块为什么要看：只说最要紧的那一个理由 */
/* 这块看板为什么值得看：w 是分量，t 是一句话，id 是先看哪张 */
export type Look = {
  b: Board;
  r: any;
  n: number;
  w: number;
  id?: string | null;
  t?: string;
  bad?: number;
  late?: number;
};
export function whyLook(b): Look {
  const r = relOf(b),
    m = b.mark;
  if (r.down) return { b, r, w: 0, n: 0 };
  return inBoard(b, () => {
    const a = inboxItems(board.state),
      x = a[0],
      c = x && board.state.cards[x.id],
      nm = c ? `「${what(c)}」` : '',
      o = { b, r, n: a.length, id: c ? x.id : m && board.state.cards[m.id] ? m.id : null };
    if (x && x.k === 'call') return { ...o, w: 100, bad: 1, t: `${x.label}：${x.t}` };
    if (x && x.pr < 1)
      return {
        ...o,
        w: 90 - x.pr * 10 + Math.min(x.hold, 8),
        bad: 1,
        t:
          ({ question: `待决策：${nm}`, need: `待提供：${nm}`, failed: `${nm}出错`, stuck: `${nm}无进展` }[x.k] ||
            x.label + nm) + (x.hold ? `，阻塞 ${x.hold} 项` : ''),
      };
    if (r.late && r.n) return { ...o, w: 70, late: 1, t: updZh(r) };
    if (m && m.half)
      return { ...o, w: 60, id: board.state.cards[m.id] ? m.id : null, t: `未发送的内容：“${shortT(m.half, 16)}”` };
    if (m && m.note && !m.read)
      return { ...o, w: 55, id: board.state.cards[m.id] ? m.id : null, t: `备注：“${shortT(m.note, 18)}”` };
    if (x)
      return {
        ...o,
        w: 40 - x.pr,
        t:
          {
            impact: `${nm}已修改，后续内容待确认是否重做`,
            suggest: `${nm}有一条建议`,
            assumption: `${nm}待确认`,
            reply: '有新的回复',
            result: `新结果${nm}`,
          }[x.k] || x.label + nm,
      };
    return { ...o, w: r.n ? 10 + Math.min(r.n, 9) : 0, t: r.n ? `${r.n} 处更新` : '' };
  });
}

export const moreLook = (x) =>
  [
    x.n > 1 || (x.n && x.late) ? `共 ${x.n} 项待处理` : '',
    !x.late && x.r.n && x.w >= 20 ? `${x.r.n} 处更新` : '',
    !x.late && x.r.gone > HOUR ? `上次查看 ${fmtDur(x.r.gone)}前` : '',
  ]
    .filter(Boolean)
    .join(' · ');

export function briefRows() {
  const a = allBoards()
      .map(whyLook)
      .sort((x, y) => y.w - x.w || y.r.gone - x.r.gone),
    top = a.filter((x) => x.w >= 30).slice(0, BR_MAX),
    rest = a.filter((x) => !top.includes(x));
  return { top, some: rest.filter((x) => x.w), none: rest.filter((x) => !x.w) };
}

export const lookName = (x) => x.b.name + (x.r.down ? `（${fmtThen(x.r.down.at, true)}提醒）` : '');

/* 离开了多久：别的看板里最近看过的那块，隔了多久 */
export const FEW = 4;

export const tending = () =>
  allBoards().filter((b) => {
    const r = relOf(b);
    return !r.down && r.st !== 'free';
  }).length; // 一个人通常顾得过来三四块

export const goneAll = () => {
  const a = allBoards()
    .map((b) => relOf(b).gone)
    .filter((g) => g > HOUR / 2);
  return a.length ? Math.min(...a) : 0;
};
