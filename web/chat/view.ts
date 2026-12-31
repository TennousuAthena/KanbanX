/* 对话要显示什么。只算数据，画法在 Chat.svelte 和它下面的几个组件里 */
import { agentState } from '../../core/agents.ts';
import { askIdeas, sayNow } from '../../core/answers/board.ts';
import { oneLine, what } from '../../core/cards.ts';
import { allBoards, app, board, inBoard } from '../../core/context.ts';
import { isAsk } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { md, mdi } from '../../core/md.ts';
import { dayDiff, dayKey, fmtShort } from '../../core/time.ts';
import { last } from '../../core/util.ts';
import { MOOD_OF } from '../mates/face.ts';
import { ui } from '../state.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { CH, CHAT_U, wallNow } from './chat.ts';

export type ChipView = { id: string; ic: string; t: string; b: string };
const chips = (ids: string[]): ChipView[] =>
  ids.flatMap((id) => {
    const c = board.state.cards[id];
    return c ? { id, ic: kindInfo(c)[0], t: c.title || oneLine(c.text, 40), b: what(c) } : [];
  });

export type RowView = {
  cls: (string | false)[];
  focus?: string;
  jump?: string;
  who: AvatarView | null;
  n: number | string;
  ic: string;
  t: string;
  star: boolean;
  d: string;
  act: { t: string; on: boolean; off: boolean; chosen: boolean } | null;
};
function row(r): RowView {
  const x = r.act,
    c = x && board.state.cards[x.id],
    off = !!x && !!(x.did || !isAsk(c)),
    chosen = !!c && c.answer === x.v && !isAsk(c);
  return {
    cls: [r.tone || false, chosen && 'chosen'],
    focus: r.id && !r.b ? r.id : undefined,
    jump: r.b ? `${r.b}/${r.id || ''}` : undefined,
    who: r.a ? avatar(r.a, true) : null,
    n: r.n || '',
    ic: r.ic || 'go',
    t: mdi(r.t),
    star: !!r.star,
    d: r.d ? mdi(r.d) : '',
    act: x ? { t: x.t, on: !!r.star && !off, off, chosen } : null,
  };
}

export type AnswerView = {
  id: string;
  cls: (string | false)[];
  who: AvatarView;
  name: string;
  real: boolean;
  busy: string | null; // 正在做什么；空着就只有三个点
  read: { n: number; open: boolean; list: ChipView[] } | null;
  body: {
    text: string | null;
    lead: string;
    p: string[];
    rows: RowView[];
    foot: string;
    acts: { ic: string; t: string; did: boolean; why: string }[];
    undo: boolean;
    tools: { walk: string; keep: boolean } | null;
    next: string[];
  } | null;
};
/* 按钮上的字放不下的，悬停时给全文 */
const LONG = ['relay', 'task', 'decide', 'rule'];

function answer(m, tail: boolean, re: boolean): AnswerView {
  const a = m.a,
    who = board.agentIds.includes(m.by) ? m.by : 'board',
    face = avatar(who, true),
    read = (a.read || []).filter((id) => board.state.cards[id]),
    u = CHAT_U.get(m.id),
    look = m.st === 'look',
    run = !!CH.run && CH.run.id === m.id,
    now = m.now && board.state.cards[m.now],
    acts = a.acts || [];
  return {
    id: m.id,
    cls: ['st-' + (m.real && m.st === 'say' ? 'live' : m.st), !!m.late && !re && 'late'],
    who: face,
    name: m.by === 'board' ? '白板' : face.t,
    real: !!m.real,
    busy: look ? (now ? `正在查看「${what(now)}」` : '思考中') : run ? '' : null,
    read: read.length ? { n: read.length, open: !!m.see, list: m.see ? chips(read) : [] } : null,
    body:
      look && !a.text
        ? null
        : {
            text: a.text != null ? md(a.text) : null,
            lead: a.text != null ? '' : mdi(a.lead),
            p: a.text != null ? [] : (a.p || []).map((x) => md(x)),
            rows: a.text != null ? [] : (a.rows || []).map(row),
            foot: a.text == null && a.foot ? mdi(a.foot) : '',
            acts: acts.map((x) => ({
              ic: x.did ? 'check' : x.ic || 'go',
              t: x.t,
              did: !!x.did,
              why: typeof x.v === 'string' && LONG.includes(x.k) ? x.v : '',
            })),
            undo: !!u && last(board.undo) === u,
            tools:
              look || a.err || run
                ? null
                : {
                    walk:
                      a.walk && a.walk.length > 1 && !acts.some((x) => x.k === 'walk') && !(a.auto && m.st !== 'done')
                        ? a.auto
                          ? '重新浏览'
                          : '在白板中定位'
                        : '',
                    keep: read.length > 0 && !m.kept && !a.ran && !m.wall,
                  },
            next: tail && !look ? (a.next || []).slice(0, 3) : [],
          },
  };
}

export type SecView = {
  key: string;
  tail: boolean;
  day: string;
  re: string; // 晚到的回答：先说是哪个问题的
  chips: ChipView[];
  t: string;
  as: AnswerView[];
};
/* 一问带着它的几个回答算一段；转给别人、隔了几句才回来的，自己成一段放在最后 */
export function sections(list): SecView[] {
  const secs = [],
    by = {};
  for (const m of list) {
    if (m.by === 'user') {
      const s = { u: m, as: [], k: '' };
      secs.push(s);
      by[m.id] = s;
    } else if (by[m.re]) {
      if (m.late && by[m.re] !== last(secs)) secs.push({ u: by[m.re].u, as: [m], k: m.id });
      else by[m.re].as.push(m);
    }
  }
  const at = (s) => (s.k ? s.as[0] : s.u).at;
  return secs.map((s, i) => {
    const tail = i === secs.length - 1;
    return {
      key: s.k || s.u.id,
      tail,
      day: i && dayKey(at(s)) === dayKey(at(secs[i - 1])) ? '' : dayDiff(at(s)) ? (fmtShort(at(s)) as string) : '今天',
      re: s.k ? oneLine(s.u.text, 40) : '',
      chips: s.k ? [] : chips(s.u.ctx),
      t: s.k ? '' : s.u.text,
      as: s.as.map((m, j) => answer(m, tail && j === s.as.length - 1, !!s.k)),
    };
  });
}

/* 还没聊过：先说一句现在怎样，给个起头 */
export type EmptyView = { who: AvatarView[]; t: string; now: string; tour: boolean; real: boolean };
export function empty(wall: boolean): EmptyView {
  const ids = wall ? allBoards().flatMap((b) => b.agents.map((a) => [b, a.id])) : board.agentIds.map((a) => [board, a]);
  return {
    who: ids
      .slice(0, 5)
      .map(([b, a]) => inBoard(b, () => avatar(a, false, '', MOOD_OF[agentState(board.state, a).state]))),
    t: wall ? '就当前面板提问' : '就当前看板提问',
    now: mdi(wall ? wallNow() : sayNow()),
    tour: !wall && Object.keys(board.state.cards).length > 0,
    real: !!ui.model && !ui.realModel,
  };
}

/* 底下：现在问的是哪张、谁来答、换不换真模型 */
export type BarView = {
  jump: { key: string; who: AvatarView } | null;
  ideas: { t: string; ic: string }[];
  chips: ChipView[];
  on: { ic: string; t: string };
  to: AvatarView | null;
  wall: boolean;
  model: 'real' | 'sim' | 'only' | null; // 用真模型、可换成真的、只有模拟
  run: boolean;
};
const WALL_IDEAS = [
  ['今日应优先查看哪个看板？', 'tour'],
  ['我近期处理了哪些内容？', 'here'],
  ['哪些看板有更新？', 'seen'],
  ['有哪些代为决策？', 'auto'],
];
export function bar(list, ctx: string[], wall: boolean): BarView {
  const c = board.state.cards[ctx[0]],
    z = last(list),
    lu = z && (z.by === 'user' ? z : list.find((m) => m.id === z.re)),
    jump = CH.jump && list.some((m) => m.id === CH.jump.k) ? CH.jump : null,
    ideas = !jump && !CH.run && (!list.length || (c && !(lu && lu.ctx.includes(c.id))));
  return {
    jump: jump ? { key: jump.k, who: avatar(jump.a, true) } : null,
    ideas: ideas ? (wall ? WALL_IDEAS : askIdeas(c)).map(([t, ic]) => ({ t, ic })) : [],
    chips: wall ? [] : chips(ctx),
    on: wall ? { ic: 'Layers', t: '当前面板' } : { ic: bIcon(board), t: '当前看板' },
    to: CH.to && board.agentIds.includes(CH.to) ? avatar(CH.to, true) : null,
    wall,
    model: ui.model ? (ui.realModel ? 'real' : 'sim') : app.live ? null : 'only',
    run: !!CH.run,
  };
}

export type ChatView = { key: string; empty: EmptyView | null; secs: SecView[]; bar: BarView };

export type AnswererView = { v: string; who: AvatarView | null; t: string; d: string; on: boolean }[];
export const answerers = (): AnswererView => [
  { v: '', who: null, t: '由白板回答', d: '根据白板内容即时回答，不影响正在执行的任务', on: !CH.to },
  ...board.agentIds.map((a) => {
    const who = avatar(a, true);
    return { v: a, who, t: who.t, d: board.actors[a].job || '', on: CH.to === a };
  }),
];
