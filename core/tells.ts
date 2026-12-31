import { app, board, LANE_VER } from './context.ts';
import { asAgent, emit, setRead } from './log.ts';
import { stanceOf, tellsOf } from './lookup.ts';
import { mdPlain } from './md.ts';
import { STANCE_POL } from './stance.ts';
import { isUnread } from './threads.ts';
import type { State } from './types.ts';
import { did } from './undo.ts';
import { last } from './util.ts';

/* ---------- 要你知道的事：不用你动手，但该让你知道 ---------- */
export const TELL = {
  way: ['方案调整', '原方案不可行，已改用其他方案', 'tell'],
  late: ['进度延后', '晚于预计时间', 'tell'],
  cost: ['费用超出', '费用、额度或时间超出预计', 'tell'],
  odd: ['结果异常', '结果与预期差异较大', 'tell'],
  gone: ['不可撤销', '删除、发布、对外发送等操作', 'ask'],
  out: ['外部变化', '接口、价格或规定发生变化', 'tell'],
  clash: ['修改冲突', '两个 agent 修改了同一处内容', 'tell'],
  found: ['额外发现', '职责范围之外发现的问题', 'tell'],
};

export const POL = [
  ['ask', '事先确认'],
  ['tell', '事后告知'],
  ['mute', '仅作记录'],
];

export const polOf = (k, s = board.state) => (s.policy || {})[k] || STANCE_POL[stanceOf(s)][k] || TELL[k][2];

/* 它回了你的话：不用拍板的放在“要你知道”；回话里反过来问你的，才算要你定 */
export const asksBack = (t) => {
  const x = mdPlain(last(t.msgs).text).trim();
  return (
    /[？?][”"』」)）]?$/.test(x) ||
    /(?:告诉我|告知我|请(?:确认|选择|决定|说明|告知)|你说改|你来定|你定|由你(?:决定|确认)|等你)[^。！!]{0,16}[。！!]?$/.test(
      x,
    )
  );
};

export const mates = (t) =>
  !t.msgs.some((m) => m.by === 'user') &&
  board.agentIds.includes(t.msgs[0].by) &&
  ((board.agentIds.includes(t.to) && t.to !== t.msgs[0].by) ||
    !(
      t.card &&
      board.state.cards[t.card] &&
      (board.state.cards[t.card].by === 'user' ||
        board.state.cards[t.card].owner === 'user' ||
        board.state.cards[t.card].edited)
    ));

export const unreadBack = (s: State) =>
  Object.values(s.threads).filter(
    (t) => t.status === 'open' && !t.gone && !t.cardGone && (!t.card || s.cards[t.card]) && isUnread(t) && !mates(t),
  ); // mates：agent 之间说的，或者它在自己卡上留的话，不算回你

const KNOW_CACHE = new WeakMap<State, { b: any; rev: number; rv: number; lv: number; v: any }>();

export const knowOf = (s) => {
  const rev = s._rev || 0,
    rv = app.readVer,
    lv = LANE_VER,
    c = KNOW_CACHE.get(s);
  if (c && c.b === board && c.rev === rev && c.rv === rv && c.lv === lv) return c.v;
  const v = [
    ...tellsOf(s),
    ...unreadBack(s)
      .filter((t) => !asksBack(t))
      .map((t) => {
        const m = last(t.msgs);
        return { id: 'rp:' + t.id, tid: t.id, k: 'reply', by: m.by, card: t.card, text: m.text, at: m.at, ops: [] };
      }),
  ].sort((a, b) => b.at - a.at);
  KNOW_CACHE.set(s, { b: board, rev, rv, lv, v });
  return v;
};

export const tellName = (n) => (n.k === 'reply' ? '已回复' : TELL[n.k][0]);

export const toldSet = (nid, st) => {
  if (!nid.startsWith('rp:')) return emit({ type: 'told', by: 'user', nid, st });
  const tid = nid.slice(3),
    t = board.state.threads[tid];
  if (t) {
    setRead(tid, t.msgs.length);
    emit({ type: 'thread', by: 'user', tid, patch: { status: st === 'new' ? 'open' : 'resolved' } });
  }
};

/* 第一句是结论，单独拎出来 */
export function firstSay(t) {
  t = String(t || '').trim();
  const m = t.match(/^[^\n]*?[。！？!?](?=.)|^[^\n]+(?=\n)/);
  return m &&
    m[0].length >= 4 &&
    m[0].length <= 60 &&
    t.length > m[0].length + 6 &&
    !((m[0].match(/\*\*|`/g) || []).length % 2)
    ? [m[0], t.slice(m[0].length).trim()]
    : [t, ''];
}

export function setPolicy(k, v) {
  const was = polOf(k);
  if (was === v) return;
  const go = (x) => emit({ type: 'policy', by: 'user', k, v: x });
  go(v);
  did(
    '调整「' + TELL[k][0] + '」',
    () => go(was),
    () => go(v),
  );
}

/* agent 有事要说：按你定的档位，先问、说一声、或者只记下来 */
export function speak(a, n) {
  const v = polOf(n.k);
  if (v === 'ask') {
    const [h, r] = firstSay(n.text);
    asAgent.place(a, {
      id: n.id + 'q',
      kind: 'question',
      lane: a,
      status: 'open',
      stuck: [a],
      short: TELL[n.k][0],
      title: n.ask || h,
      context: n.ask ? n.text : r,
      blocks: [],
      options: n.options || [
        { label: '同意，按此执行', rec: true, detail: '', decision: n.ask || h, why: '已获同意' },
        { label: '不同意，维持原方案', detail: '', decision: '不同意：' + (n.ask || h), why: '由你决定' },
      ],
    });
    if (n.card) asAgent.link(a, n.card, n.id + 'q', '依据');
    return;
  }
  emit({
    type: 'tell',
    by: a,
    nid: n.id,
    id: n.card || null,
    k: n.k,
    text: n.text,
    ops: n.ops || [],
    mute: v === 'mute',
  });
}
