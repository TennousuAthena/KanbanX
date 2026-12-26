import { board } from './context.ts';
import { tellsOf } from './lookup.ts';
import { mdCells, mdPlain, mdRule } from './md.ts';
import { notePics } from './notes.ts';
import { isTask } from './state.ts';
import { clamp } from './util.ts';

/* 字多的卡宽一点。一行二十来个字最好读，再宽就要来回找行头 */
const TLEN = new WeakMap();

function textLen(c) {
  const o = TLEN.get(c);
  if (o && o.v === c.v) return o.n;
  const n = Math.max(
    0,
    ...[
      c.why,
      c.context,
      c.ext && c.ext.note,
      c.look,
      c.sub,
      c.text,
      c.mind,
      c.kind === 'activity' && c.status === 'done' ? c.doneLine : '',
      ...(c.kind === 'question' ? (c.options || []).map((x) => (x.detail || '') + x.label) : []),
      ...tellsOf(board.view || board.state, c.id).map((t) => t.text),
    ]
      .filter(Boolean)
      .map((x) => mdPlain(x).length),
  );
  TLEN.set(c, { v: c.v, n });
  return n;
}

const TASKW = 244; // 任务从待开始到完成都一样宽：状态变了，右边的卡不跟着左右挪

const WIDTH = { goal: 296, constraint: 296, decision: 232, question: 304, assumption: 236, result: 316, note: 226 };

export function cardW(c) {
  if (c.kind === 'note') return noteW(c);
  if (board.edit && board.edit.id === c.id)
    return Math.max(c.kind === 'question' ? 360 : 300, c.lane === 'anchor' && !c.free ? 296 : 0);
  if (c.lane === 'anchor' && !c.free) return 296;
  if (isTask(c)) {
    const n = Math.max(0, ...[c.sub, c.ext && c.ext.note, c.mind].filter(Boolean).map((x) => mdPlain(x).length));
    return n > 130 ? 372 : n > 64 ? 324 : TASKW;
  }
  const w = c.kind === 'result' && !c.metrics && !c.chart ? 250 : WIDTH[c.kind] || 260,
    n = textLen(c);
  return n > 130 ? Math.max(w, 372) : n > 64 ? Math.max(w, 324) : n > 30 ? Math.max(w, 268) : w;
}

/* ---------- 多宽 ---------- */
/* 你拉过的听你的；没拉过的，图按长宽比定，字按多少定。写字的时候宽度不变，写完也不变 */
export const ratioOf = (m) => clamp((m.w || 4) / (m.h || 3), 0.5, 3);

const photoW = (m) => Math.round(clamp(Math.min(Math.sqrt(62000 * ratioOf(m)), m.w || 420), 144, 420)); // 小图不硬放大

const wideOf = (s) => [...s].reduce((a, x) => a + (x > '~' ? 13.2 : 7.4), 0); // 13 号字大约多宽

function tableW(s) {
  const R = s
    .split('\n')
    .filter((l) => /^ {0,3}\|.*\|/.test(l) && !mdRule(l))
    .map((l) => mdCells(l).map((x) => wideOf(mdPlain(x))));
  return R.length
    ? clamp(Math.round(R[0].reduce((a, _, j) => a + Math.max(28, ...R.map((r) => r[j] || 0)) + 14, 34)), 240, 460)
    : 0;
}

export function noteW(c) {
  if (board.edit && board.edit.id === c.id && board.edit.w) return board.edit.w;
  if (c.lane === 'anchor' && !c.free) return 296;
  if (c.w) return clamp(Math.round(c.w), 140, 960);
  const P = notePics(c),
    s = c.text || '',
    n = s ? textLen(c) : 0;
  if (P.length) {
    const w = P.length > 1 ? 360 : photoW(P[0]);
    return s ? clamp(w, 248, 420) : w;
  }
  return Math.max(tableW(s), n > 130 ? 372 : n > 64 ? 324 : n > 30 || (c.media || []).length ? 268 : 240);
}

/* ---------- 平时的样子 ---------- */
export const mediaBox = (P) => {
  const n = P.length,
    a = P.map(ratioOf);
  return n === 1 ? a[0] : n === 2 ? clamp(a[0] + a[1], 1.2, 4) : n === 3 ? 1.5 : 1.34;
};
