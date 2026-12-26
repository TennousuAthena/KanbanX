/* “待处理”“复核”里正在看的这一件：要说什么、能怎么选。只算数据，画法在 Focus.svelte */
import { askIdeas } from '../../core/answers/board.ts';
import { callName, whenPicks } from '../../core/calls.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, projOf } from '../../core/context.ts';
import { downstream, whyAsk } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { FIELD_ZH, kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { md, mdi } from '../../core/md.ts';
import { looked } from '../../core/recap.ts';
import { agoZh, fmtDur, fmtThen } from '../../core/time.ts';
import { kindVar } from '../canvas/minimap.ts';
import { type Block, chart, diffOf, files, metrics, need, out } from '../cards/view.ts';
import { message, type MessageView } from '../drawer/comments.ts';
import { REL_H, relDesc, relGroups } from '../popover/rel.ts';
import { ui } from '../state.ts';
import { type AgoView, avatar, type AvatarView, spent } from '../ui/views.ts';
import { checkBlocks } from '../views/check.ts';
import { bare } from './results.ts';
import { TODO_ZH } from './todo.ts';

/* 一个大选项：按数字键就选它 */
export type Choice = { act: string; v: string; ic: string; t: string; d: string; rec?: boolean; warn?: string };
export const choice = (act: string, v: string | number, ic: string, t: string, d = ''): Choice => ({
  act,
  v: String(v),
  ic,
  t,
  d,
});
export type FocusBlock =
  | { k: 'h1' | 'code'; t: string }
  | { k: 'md' | 'look'; html: string }
  | { k: 'why'; ic: string; t?: string; html?: string; cls?: string }
  | { k: 'card'; id: string; c: string; ic: string; t: string; d: string }
  | { k: 'pick'; list: Choice[] }
  | { k: 'say'; act: string; ph: string; chips: string[] }
  | { k: 'rel'; list: { ic: string; t: string; d: string }[] }
  | { k: 'diff'; m: ReturnType<typeof diffOf> }
  | { k: 'talk'; list: MessageView[] }
  | { k: 'then'; id: string }
  | { k: 'did'; list: string[]; n: number }
  | { k: 'part'; m: Block };

export const h1 = (t: string): FocusBlock => ({ k: 'h1', t });
export const why = (ic: string, t: string): FocusBlock => ({ k: 'why', ic, t });
export const pick = (...list: Choice[]): FocusBlock => ({ k: 'pick', list });
export const typeIn = (act: string, ph: string, chips: string[] = []): FocusBlock => ({ k: 'say', act, ph, chips });
export const rich = (t): FocusBlock[] => (t ? [{ k: 'md', html: md(t) }] : []);
const part = (m: Block): FocusBlock => ({ k: 'part', m });

function blocks(it): FocusBlock[] {
  const c = board.state.cards[it.id],
    T = c ? c.title || oneLine(c.text, 40) : '',
    steps = (c && c.steps) || [];
  switch (it.k) {
    case 'call': {
      const x = board.state.calls[it.cid],
        tomorrow = whenPicks().find((p) => p[0] === '明天早上')[1],
        hit = x.on === 'done' ? '。该任务已完成' : x.on === 'change' ? '。该卡片有更新' : '';
      return [
        h1(callName(board.state, x)),
        why(x.mine ? 'owe' : 'later', `${x.mine ? '个人提醒' : '定时提醒'}，${agoZh(x.made)}创建${hit}`),
        ...(c ? [{ k: 'card', id: c.id, c: kindVar(c), ic: kindInfo(c)[0], t: T, d: looked(c) } as FocusBlock] : []),
        pick(
          choice('called', 'done', 'check', x.whole ? '恢复查看' : '已完成', x.whole ? '先展示更新概览' : ''),
          choice('called', 'later', 'later', '明天提醒', fmtThen(tomorrow)),
          choice('called', 'drop', 'x', '不再提醒', '取消此提醒'),
        ),
      ];
    }
    case 'need':
      return [
        h1(T),
        ...rich(c.context),
        why('info', whyAsk(c)),
        ...need(c, true).map(part),
        pick(choice('gave', 1, 'check', '已全部提供', '将据此继续执行')),
        typeIn('cant', '无法提供？请说明原因'),
      ];
    case 'question':
      return [
        h1(T),
        ...rich(c.context),
        why('info', whyAsk(c)),
        pick(
          ...c.options.map((o, i) => ({
            ...choice('answer', i, '', o.label, o.detail || ''),
            rec: !!o.rec,
            warn: o.conflict || '',
          })),
        ),
        typeIn('answer', '以上均不合适？可自行填写'),
      ];
    case 'failed': {
      const s = steps.find((s) => s.s === 'fail' || s.s === 'run');
      return [
        h1(T),
        why('failed', (s ? `失败步骤「${s.t}」` : '执行失败') + (c.tries ? `，已尝试 ${c.tries} 次` : '')),
        ...(c.error ? [{ k: 'code', t: c.error } as FocusBlock] : []),
        pick(
          choice('retry', 1, 'again', '重试', '适用于临时性问题'),
          choice('retry', 'skip', 'next', '跳过此步骤', '适用于后续不依赖此步骤'),
        ),
        typeIn('tell', '说明调整方式'),
      ];
    }
    case 'stuck': {
      const s = steps.find((s) => s.s === 'run');
      return [
        h1(T),
        why('eta', `当前步骤「${s ? s.t : '开始'}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展，可能已阻塞`),
        ...(c.tool ? [{ k: 'code', t: c.tool } as FocusBlock] : []),
        pick(
          choice('nudge', 1, 'play', '催办', '要求说明情况并继续'),
          choice('nudge', 'again', 'again', '从此步骤重新执行', '保留已完成的步骤'),
          choice('stop', 1, 'pause', '暂停任务', '稍后再处理'),
        ),
        typeIn('tell', '说明调整方式'),
      ];
    }
    case 'impact':
      return [
        h1(`「${T}」已修改，后续内容是否重做？`),
        why('info', `以下 ${c.impact.ids.length} 项基于修改前的内容`),
        {
          k: 'rel',
          list: c.impact.ids
            .map((id) => board.state.cards[id])
            .filter(Boolean)
            .map((x) => ({ ic: kindInfo(x)[0], t: x.title, d: oneLine(x.look || x.doneLine || '', 24) })),
        },
        pick(
          choice('impact', 'redo', 'again', '全部重做', '按新的前提重新执行'),
          choice('impact', 'skip', 'x', '无需重做', '保留现有结果'),
        ),
      ];
    case 'suggest':
      return [
        h1(`建议修改「${what(c)}」的${FIELD_ZH[c.suggest.field]}`),
        { k: 'diff', m: diffOf(c[c.suggest.field], c.suggest.value) },
        why('info', c.suggest.why || ''),
        pick(choice('sg', 1, 'check', '采纳', '按建议内容修改'), choice('sg', 0, 'x', '不采纳', '保留原有内容')),
      ];
    case 'assumption': {
      if (c.status === 'rejected')
        return [
          h1(T),
          ...rich(c.why),
          why('info', '已否决，请说明调整方式'),
          typeIn('fix', '请说明调整方式', ['按晚划分', '再按年龄分层']),
        ];
      const dn = downstream(board.state, c.id).map((x) => board.state.cards[x]),
        hit = dn.length ? `。影响「${what(dn[0])}」${dn.length > 1 ? `等 ${dn.length} 项` : ''}` : '';
      return [
        h1(T),
        ...rich(c.why),
        why('info', '尚未确认，暂按此执行' + hit),
        pick(choice('assume', 1, 'check', '确认', '后续均按此执行')),
        typeIn('deny', '不成立？请说明调整方式'),
      ];
    }
    case 'result': {
      const asks = (board.qa[c.id] || []).map((x) => x[0]).slice(0, 2);
      return [
        h1(T),
        ...(c.look ? [{ k: 'look', html: mdi(c.look) } as FocusBlock] : []),
        ...(c.out ? [part(out(c))] : []),
        ...(c.checked ? [{ k: 'why', ic: 'check2', html: mdi(c.checked), cls: 'ckd' } as FocusBlock] : []),
        ...(c.doubt ? [{ k: 'why', ic: 'doubt', html: mdi(c.doubt), cls: 'ckd dbt' } as FocusBlock] : []),
        ...(c.metrics ? [part(bare(metrics(c, true)))] : []),
        ...(c.chart ? [part({ k: 'chart', ...chart(c) })] : []),
        ...(c.files ? [part(files(c, true))] : []),
        pick(choice('review', 'ok', 'check', '认可', '结果确认无误')),
        typeIn('ask', '如有疑问，可直接提问', asks),
      ];
    }
    case 'reply': {
      const t = board.state.threads[it.tid];
      return [
        h1(c ? T : board.state.meta[t.lane].title),
        { k: 'talk', list: t.msgs.slice(-4).map((m) => message(m)) },
        pick(choice('solve', 1, 'done', '已知悉', '关闭此评论')),
        typeIn('reply', '继续回复'),
      ];
    }
  }
  return [];
}

export type FocusView = {
  ic: string;
  t: string;
  who: AvatarView | null;
  from: { b: string; ic: string; t: string };
  at: { t: string } | { ago: AgoView } | null;
  goal: { p: string; t: string } | null;
  body: FocusBlock[];
  ask: { id: string; list: string[] } | null;
  near: { id: string; c: string; ic: string; t: string; d: string }[];
};
export function focusView(it): FocusView {
  const s = board.state,
    c = s.cards[it.id],
    who = (it.who || [])[0] || (c && agentOf(c)),
    check = ui.lens.tab === 'check',
    wide = ui.lens.all || app.mode === 'wall',
    goal = wide && it.k !== 'gone' && Object.values<any>(s.cards).find((x) => x.kind === 'goal'),
    G = c ? relGroups(s, c.id) : null;
  return {
    ic: it.ic,
    t: TODO_ZH[it.k] || it.label,
    who: who ? avatar(who, true) : null,
    from: { b: it.b.id, ic: bIcon(it.b), t: it.b.name },
    at:
      it.k === 'gone' ? null : check ? { t: agoZh(it.at) } : it.k === 'call' ? { t: '已到期' } : { ago: spent(it.at) },
    goal:
      goal && goal.id !== it.id ? { p: `${(projOf(it.b) || { name: '' }).name} / ${it.b.name}`, t: goal.title } : null,
    body: check ? checkBlocks(it) : blocks(it),
    ask:
      c && it.k !== 'gap'
        ? {
            id: c.id,
            list: askIdeas(c)
              .slice(0, 3)
              .map((x) => x[0]),
          }
        : null,
    near: (G ? ['hold', 'wait', 'up', 'down'] : [])
      .flatMap((k) => G[k].map((r) => ({ k, r, o: s.cards[r.id] })))
      .slice(0, 6)
      .map(({ k, r, o }) => ({
        id: o.id,
        c: kindVar(o),
        ic: kindInfo(o)[0],
        t: o.title || oneLine(o.text, 30),
        d: (k === 'wait' || k === 'hold' ? REL_H[k] + '，' : '') + relDesc(s, k, r),
      })),
  };
}
