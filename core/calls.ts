import { what } from './cards.ts';
import { app, board, inBoard } from './context.ts';
import { isAsk, openTask } from './graph.ts';
import { emit } from './log.ts';
import { idxOf } from './lookup.ts';
import { page } from './page.ts';
import { fmtThen, HOUR } from './time.ts';
import type { State } from './types.ts';
import { did, undoOn } from './undo.ts';
import { uid } from './util.ts';

/* ---------- 到时候叫我 ---------- */
export function callDue(s: State, x, now = Date.now()) {
  if (!x || x.st !== 'wait') return 0;
  const c = x.card && s.cards[x.card];
  if ((x.card || x.on) && !c) return 0;
  if (x.on === 'done') return !openTask(c) && !isAsk(c) ? c.finished || c.decidedAt || c.upd : 0;
  if (x.on === 'change') {
    const i = c.hist.find((i) => i > x.n0 && board.log[i] && board.log[i].by !== 'user');
    return i === undefined ? 0 : board.log[i].t;
  }
  return x.at && x.at <= now ? x.at : 0;
}

export const callsOf = (s) => idxOf(s).callsAll;

export const callWhen = (x) => (x.on === 'done' ? '完成后' : x.on === 'change' ? '有更新时' : fmtThen(x.at));

export const downOf = (s) => callsOf(s).find((x) => x.whole && !callDue(s, x));

export const callName = (s: State, x) =>
  x.text || (x.whole ? `查看「${board.name}」` : x.card ? what(s.cards[x.card]) : '再次查看');

export function addCall(o) {
  const cid = uid('k'),
    go = () => emit({ type: 'call', by: 'user', cid, ...o });
  go();
  did(
    '设置提醒',
    () => emit({ type: 'called', by: 'user', cid, st: 'drop' }),
    () => emit({ type: 'called', by: 'user', cid, st: 'wait' }),
  );
  app.wallDirty = true;
  return cid;
}

export function endCall(cid, st = 'done', at?) {
  const x = board.state.calls[cid];
  if (!x) return;
  const was = { st: x.st, at: x.at };
  emit({ type: 'called', by: 'user', cid, st, at });
  did(
    st === 'wait' ? '延后提醒' : st === 'drop' ? '取消提醒' : '已完成',
    () => emit({ type: 'called', by: 'user', cid, st: was.st, at: was.at }),
    () => emit({ type: 'called', by: 'user', cid, st, at }),
  );
  app.wallDirty = true;
}

export const whenPicks = (): [name: string, at: number][] => {
  const n = Date.now(),
    d = new Date(n),
    at = (off, h) => {
      const x = new Date(n);
      x.setDate(x.getDate() + off);
      x.setHours(h, 0, 0, 0);
      return x.getTime();
    };
  return [
    ['一小时后', n + HOUR],
    ...(d.getHours() < 18 ? [['今天晚上', at(0, 20)] as [string, number]] : []),
    ['明天早上', at(1, 9)],
    ['下周一', at(7 - ((d.getDay() + 6) % 7), 9)],
    ['一个月后', at(30, 9)],
  ];
};

/* 整块先放下：到时候再叫你，这期间它的事不来打扰 */
export function putDown(b, at) {
  inBoard(b, () => {
    const o = callsOf(board.state).find((x) => x.whole);
    if (o) endCall(o.id, 'drop');
    addCall({ whole: true, at });
  });
  app.wallDirty = true;
  app.wallAt = 0;
  page.say(`「${b.name}」已搁置，${fmtThen(at)} 提醒`, () => undoOn(b));
}

export function pickUp(b) {
  inBoard(b, () => {
    const o = callsOf(board.state).find((x) => x.whole);
    if (o) endCall(o.id, 'done');
  });
  app.wallDirty = true;
  app.wallAt = 0;
}
