/* 左栏和顶部要显示什么 */
import { agentState } from '../../core/agents.ts';
import { briefRows } from '../../core/brief.ts';
import { callDue, callName, callsOf, callWhen } from '../../core/calls.ts';
import { oneLine, what } from '../../core/cards.ts';
import { checkItems } from '../../core/check.ts';
import { allBoards, app, board, inBoard, live, projOf, shelved } from '../../core/context.ts';
import { bIcon } from '../../core/icons.ts';
import { ST } from '../../core/labels.ts';
import { mdPlain } from '../../core/md.ts';
import { relOf } from '../../core/recap.ts';
import { STANCE } from '../../core/stance.ts';
import { firstSay, tellName } from '../../core/tells.ts';
import { agoZh, DAY, fmtThen } from '../../core/time.ts';
import { legendKey } from '../canvas/cards.ts';
import { todoKey } from '../lens/todo.ts';
import { lvOn } from '../live/live.ts';
import { MOOD_OF } from '../mates/face.ts';
import { ui } from '../state.ts';
import { ago, type AgoView, avatar, type AvatarView } from '../ui/views.ts';

/* ---------- 待处理 ---------- */
export type InboxItem = {
  key: string;
  k: string;
  cur: boolean;
  board: string; // 在“全部看板”里才写是哪块
  cid: string;
  tid: string;
  id: string;
  label: string;
  ic: string;
  t: string;
  who: AvatarView[];
  tag: string;
  hold: boolean;
  from: { ic: string; t: string } | null;
  ago: AgoView;
  quick: { a: string; v: string; t: string; ic: string; cls: string }[];
};
export function inboxItem(it, on: boolean, b = null): InboxItem {
  const key = todoKey(b || board, it);
  return {
    key,
    k: it.k,
    cur: !!ui.lens && ui.lens.cur === key,
    board: b ? b.id : '',
    cid: it.cid || '',
    tid: it.tid || '',
    id: it.id || '',
    label: it.label,
    ic: it.ic,
    t: it.t,
    who: (it.who || []).map((a) => avatar(a, true)),
    tag: it.n ? `影响 ${it.n} 张` : it.hold ? `阻塞 ${it.hold} 项` : '',
    hold: !it.n && !!it.hold,
    from: b ? { ic: bIcon(b), t: b.name } : null,
    ago: ago(it.at),
    quick: (on && it.q ? it.q : []).map(([a, v, t, ic]) => ({
      a,
      v: String(v),
      t,
      ic,
      cls: ic === 'x' ? 'no' : ic === 'check' ? 'yes' : '',
    })),
  };
}

/* 事情太多时左栏只放最急的几件，其余进“待处理”一件件过，不把下面的 agent 挤走 */
export const IB_MAX = 5;
export type InboxView = { list: InboxItem[]; more: number };
export const inboxView = (list: InboxItem[]): InboxView =>
  list.length > IB_MAX ? { list: list.slice(0, IB_MAX - 1), more: list.length - IB_MAX + 1 } : { list, more: 0 };

/* ---------- 知会：左栏只写一句；全文在卡片上，也能打开一页看完 ---------- */
const KN_MAX = 3;
export type KnowView = {
  list: { id: string; board: string; tid: string; card: string; ic: string; t: string; d: string }[];
  n: number;
  more: number;
};
export function knowView(rows): KnowView {
  const n = rows.length,
    cut = n > KN_MAX;
  return {
    list: rows.slice(0, cut ? KN_MAX - 1 : KN_MAX).map(({ n, b }) => ({
      id: n.id,
      board: b ? b.id : '',
      tid: n.tid || '',
      card: n.card || '',
      ic: n.k,
      t: tellName(n),
      d: oneLine(n.tid ? mdPlain(n.text) : firstSay(n.text)[0], 44),
    })),
    n,
    more: cut ? n - KN_MAX + 1 : 0,
  };
}

/* ---------- agent ---------- */
export type AgentView = {
  a: string;
  card: string;
  away: boolean;
  who: AvatarView;
  t: string;
  job: string;
  on: boolean;
  paused: boolean;
  st: { cls: string; t: string; ic: string; spin: boolean };
};
export function agentView(a: string, on: boolean): AgentView {
  const st = agentState(board.view, a),
    [cls, t, ic] = ST[st.state],
    away = !!app.live && live() && !lvOn(a),
    off = away && ['run', 'stuck', 'idle'].includes(st.state);
  return {
    a,
    card: st.card || '',
    away,
    who: avatar(a, false, '', MOOD_OF[st.state]),
    t: st.text || '',
    job: board.actors[a].job || '',
    on,
    paused: !!board.view.meta[a].paused,
    st: off ? { cls: 'st-off', t: '离线', ic: 'moon', spin: false } : { cls, t, ic, spin: st.state === 'run' },
  };
}

/* ---------- 图例 ---------- */
export const LEGEND = [
  ['goal', '目标', '--goal'],
  ['constraint', '约束', '--con'],
  ['decision', '决策', '--dec'],
  ['question', '待决策', '--q'],
  ['assumption', '假设', '--asm'],
  ['activity', '进行中', '--act'],
  ['result', '结果', '--res'],
  ['done', '已完成', '--done'],
  ['plan', '待开始', '--done'],
  ['note', '便签', '--asm'],
];
export type LegendView = { k: string; t: string; c: string; n: number; on: boolean }[];
export function legendView(): LegendView {
  const num: Record<string, number> = {};
  for (const id in board.view.cards) {
    const k = legendKey(board.view.cards[id]);
    num[k] = (num[k] || 0) + 1;
  }
  return LEGEND.map(([k, t, c]) => ({ k, t, c, n: num[k] || 0, on: board.filter === k }));
}

/* ---------- 顶部中间的几种摆法。数字随时在变，点了就换过去 ---------- */
export type Counts = { run: number; stuck: number; todo: number; res: number; allResults?: boolean; know: number };
export type PillsView = {
  list: { k: string; ic: string; t: string; n: number | null; cls: string; title: string; why: string }[];
  on: string;
};
export function pillsView({ run, stuck, todo, res, allResults, know }: Counts): PillsView {
  const pill = (k: string, ic: string, t: string, n: number, cls: string, key: number, why = '') => ({
    k,
    ic,
    t,
    n,
    cls: n ? cls : '',
    title: `${t} ${key}`,
    why,
  });
  const todoPill = pill('todo', 'inbox', '待处理', todo, 'hot', 3, know ? `另有 ${know} 项知会` : '');
  if (know) todoPill.cls = (todo ? 'hot' : 'know') + ' dot';
  return {
    list: [
      { k: 'board', ic: 'wall', t: '白板', n: null, cls: '', title: '返回白板', why: '' },
      pill('run', 'activity', '进行中', run, 'go', 1),
      pill('stuck', '卡住', '阻塞', stuck, 'bad', 2),
      todoPill,
      pill('res', 'result', allResults ? '全部结果' : '今日结果', res, 'res', 4),
    ],
    on: ui.lens ? ui.lens.k : 'board',
  };
}

/* ---------- 第一行：这块看板多久看一次；看全部时是“优先事项” ---------- */
export type MeView = { me: string; title: string; why: string; ic: string; t: string; d: string; check: number };
export function meView(): MeView {
  const wall = app.mode === 'wall',
    each = wall ? allBoards() : [board],
    check = live() ? each.reduce((s, b) => s + inBoard(b, () => checkItems(wall).length), 0) : 0;
  if (wall) {
    const n = briefRows().top.length,
      d = n ? `${n} 项` : '暂无';
    return { me: 'brief', title: '优先事项 B', why: '建议的查看顺序及原因', ic: 'tour', t: '优先事项', d, check };
  }
  const r = relOf(board),
    [t, ic, d] = STANCE[r.st];
  return {
    me: 'st',
    title: '关注级别',
    why: '设定查看频率，以及 agent 何时需要确认',
    ic,
    t,
    d: r.down ? `已搁置，${fmtThen(r.down.at, true)}提醒` : d,
    check,
  };
}

/* 看全部时：最近停在哪几块，一点就接上 */
export type ContinueView = { b: string; c: string; ic: string; t: string; at: string; note: string; ago: string }[];
export const continueView = (): ContinueView =>
  allBoards()
    .filter((b) => b.mark && Date.now() - b.mark.t < 21 * DAY && !relOf(b).down)
    .map((b) => {
      const c = inBoard(b, () => board.state.cards[b.mark.id]);
      return { b, m: b.mark, at: c ? inBoard(b, () => what(c)) : '' };
    })
    .filter((x) => x.at || x.m.note)
    .sort((a, b) => b.m.t - a.m.t)
    .slice(0, 3)
    .map(({ b, m, at }) => ({
      b: b.id,
      c: projOf(b).color,
      ic: bIcon(b),
      t: b.name,
      at,
      note: m.note || '',
      ago: agoZh(m.t),
    }));

/* 提醒事项 */
export type KeepView = {
  id: string;
  b: string;
  shelf: string;
  card: string;
  ic: string;
  title: string;
  t: string;
  d: string;
}[];
export function keepView(): KeepView {
  const wall = app.mode === 'wall';
  return (wall ? [...allBoards(), ...shelved()] : [board])
    .flatMap((b) =>
      inBoard(b, () =>
        callsOf(board.state)
          .filter((x) => !callDue(board.state, x))
          .map((x) => ({ b, x, t: callName(board.state, x), when: callWhen(x) })),
      ),
    )
    .sort((a, b) => (a.x.at || 9e15) - (b.x.at || 9e15))
    .slice(0, 6)
    .map(({ b, x, t, when }) => ({
      id: x.id,
      b: b.id,
      shelf: app.shelf[b.id] ? b.id : '',
      card: app.shelf[b.id] ? '' : x.card || '',
      ic: x.whole ? 'park' : x.mine ? 'owe' : 'later',
      title: x.mine ? '我的提醒' : '定时提醒',
      t,
      d: when + (wall && !x.whole ? ' · ' + b.name : ''),
    }));
}
