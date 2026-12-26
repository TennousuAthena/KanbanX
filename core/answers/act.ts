import {
  doFirst,
  gaveNeed,
  giveTo,
  nudgeTask,
  parkTask,
  pauseAgent,
  pauseTask,
  recOf,
  redoTask,
  resumeTask,
  retryTask,
  stepPatch,
  userAnswer,
  userReview,
} from '../actions.ts';
import { DEF } from '../cards.ts';
import { board, nameOf } from '../context.ts';
import { graphOf, isAsk, openTask, relFor } from '../graph.ts';
import { asAgent, eid, emit } from '../log.ts';
import { agentOf } from '../lookup.ts';
import { isTask } from '../state.ts';
import { did } from '../undo.ts';
import { clean, shortT, uid } from '../util.ts';
import { grams, ref, refId } from './text.ts';

/* ---------- 说的是一句指令：照做，能撤销 ---------- */
const cleanAsk = (m) =>
  clean(m)
    .replace(/^(让|叫|请)?.{0,6}?(去|来)/, '')
    .replace(/^(查|做)(一?下|一查)/, '$1')
    .trim();

export function ansDo(q, c, a) {
  const did1 = (lead, id, next?) => ({ lead, ran: true, read: id ? [id] : [], next: next || ['当前进展如何？'] }),
    task = c && openTask(c),
    open = (id) => board.state.cards[id];
  if (/(都|全部|全|所有人?).{0,3}(停|暂停)/.test(q)) {
    board.agentIds.filter((x) => !board.state.meta[x].paused).forEach(pauseAgent);
    return did1('所有 agent 均已暂停，当前进度已保留。', null, ['全部继续']);
  }
  if (/(都|全部|全).{0,3}(继续|接着|恢复)/.test(q)) {
    board.agentIds.filter((x) => board.state.meta[x].paused).forEach(pauseAgent);
    return did1('所有 agent 均已恢复执行。', null);
  }
  if (c && isAsk(c) && !c.need) {
    const n = q.match(/第?\s*([一二三四五1-5])\s*(个|种|项)?/),
      i = c.options.findIndex(
        (o) =>
          q.includes(o.label) ||
          (grams(o.label).size > 1 &&
            [...grams(o.label)].filter((g) => q.toLowerCase().includes(g)).length / grams(o.label).size > 0.6),
      ),
      j =
        i >= 0
          ? i
          : /推荐|你定|听你|按你/.test(q)
            ? recOf(c)
            : n && /选|就|用|按|第/.test(q)
              ? '一二三四五'.indexOf(n[1]) >= 0
                ? '一二三四五'.indexOf(n[1])
                : +n[1] - 1
              : -1;
    if (c.options[j]) {
      const h = (graphOf(board.state).by[c.id] || { out: [] }).out.length,
        l = c.options[j].label;
      userAnswer(c.id, j);
      return did1(`已决定：**${l}**。${h ? `${h} 项任务可继续。` : ''}`, c.id, [
        '后续有哪些工作？',
        '更改决定有何影响？',
      ]);
    }
  }
  if (c && c.need && isAsk(c) && /好了|给了|弄好|放好|搞定|可以了/.test(q)) {
    gaveNeed(c.id);
    return did1('已提供，任务继续执行。', c.id);
  }
  if (task && a && a !== agentOf(c) && /交给|给|让|换/.test(q)) {
    giveTo(c.id, a);
    return did1(`${ref(c)}已转交给**${nameOf(a)}**，排在下一项。`, c.id, ['执行此任务的原因是什么？']);
  }
  if (task && /先放|以后再说|先不做|先别做|搁/.test(q)) {
    parkTask(c.id);
    return did1(`${ref(c)}已搁置，暂不执行。`, c.id);
  }
  if (task && /先做|优先|提前|插队|赶紧|先赶|往前/.test(q)) {
    if (c.kind === 'plan') {
      doFirst(c.id);
      return did1(`${ref(c)}已排到最前，当前任务完成后执行。`, c.id);
    }
    return did1(`${ref(c)}正在执行中。`, c.id);
  }
  if (c && c.kind === 'activity' && ['running', 'waiting'].includes(c.status) && /停|暂停|别做|别跑/.test(q)) {
    pauseTask(c.id);
    return did1(`${ref(c)}已暂停，当前步骤「${c.stepNote || '开始'}」。`, c.id, ['继续执行']);
  }
  if (task && c.kind === 'plan' && /^(那就|那)?先/.test(q)) {
    doFirst(c.id);
    return did1(`${ref(c)}已排到最前，当前任务完成后执行。`, c.id);
  }
  if (c && c.status === 'paused' && /继续|接着|恢复|开始/.test(q)) {
    resumeTask(c.id);
    return did1(`${ref(c)}已继续执行。`, c.id);
  }
  if (c && c.parked && /拿回|继续|做吧|排回/.test(q)) {
    parkTask(c.id, false);
    return did1(`${ref(c)}已恢复排队。`, c.id);
  }
  if (c && c.status === 'failed' && /再试|重试|跳过/.test(q)) {
    retryTask(c.id, /跳过/.test(q) ? 'skip' : 1);
    return did1(/跳过/.test(q) ? '已跳过该步骤，继续执行。' : '已安排重试。', c.id);
  }
  if (c && c.quietAt && /催|问问|看看/.test(q)) {
    nudgeTask(c.id, 1);
    return did1('已催办。', c.id);
  }
  if (a && /停|暂停/.test(q)) {
    if (!board.state.meta[a].paused) pauseAgent(a);
    return did1(`**${nameOf(a)}**已暂停。`, null, [`恢复${nameOf(a)}`]);
  }
  if (a && /继续|接着|恢复/.test(q)) {
    if (board.state.meta[a].paused) pauseAgent(a);
    return did1(`**${nameOf(a)}**已恢复执行。`, null);
  }
  if (c && c.kind === 'result' && c.review === 'pending' && /认可|没问题|通过|可以了|行/.test(q)) {
    userReview(c.id, 'ok');
    return did1(`${ref(c)}已认可。`, c.id);
  }
  if (c && /重做|重跑|重新|再做一遍|再来/.test(q)) {
    const src =
      c.kind === 'result'
        ? Object.values(board.state.edges).find((e) => e.to === c.id && e.rel === '产出')
        : isTask(c)
          ? { from: c.id }
          : null;
    if (src && open(src.from)) {
      redoTask(src.from);
      return did1(`${refId(src.from)}已安排重做。`, src.from);
    }
  }
  const words = q.replace(/^(好|行|嗯|那|就)[，,。\s]*/, '').trim();
  if (/决策|以后.{0,10}(都|一律|就|不)|就这么定|定下来|统一/.test(q) && words.length > 5)
    return {
      lead: '是否保存为决策？保存后 agent 将据此执行。',
      p: [`“${shortT(words, 60)}”`],
      acts: [
        { t: '保存为决策', k: 'decide', v: words.replace(/(，|。)?(记成?|作为)?(一条)?决策/, ''), ic: 'decision' },
        { t: '保存为约束', k: 'rule', v: words, ic: 'constraint' },
      ],
      read: c ? [c.id] : [],
      next: [],
    };
  if (/记一下|提醒|别忘|备忘/.test(q)) {
    const t = words.replace(/^(帮我)?(记一下|提醒(大家|它|我)?|别忘了?|备忘)[，：:,\s]*/, '');
    chatNote(t);
    return did1('已保存为便签，相关 agent 均会读取。', null);
  }
  const w = a || (c && agentOf(c)) || board.agentIds[0],
    t = cleanAsk(words.replace(nameOf(w), '')) || words,
    order =
      /^(先|那就|现在|赶紧)?(帮我|帮忙|麻烦|请|让|叫|去|加|派|排|开|再|顺便|把|给|查|做|写|改|补|试|画|整理|对比|测|跑|算|列|找|换)/.test(
        words,
      ) ||
      (a && /让|叫|交给/.test(q));
  // 不像吩咐，像是一句看法：别自作主张，问一声要怎么处理
  if (!order || (/^先/.test(words) && !c))
    return words.length > 3
      ? {
          lead: '请选择对此内容的处理方式。',
          p: [`“${shortT(words, 60)}”`],
          acts: [
            { t: '分配给' + nameOf(w), k: 'task', v: words, a: w, id: c ? c.id : null, ic: 'plus' },
            { t: '保存为决策', k: 'decide', v: words, ic: 'decision' },
          ],
          read: c ? [c.id] : [],
          next: [],
        }
      : null;
  if (t.length > 2) {
    if (task && /再?加(一)?步|顺便|多做/.test(q)) {
      asAgent.update(
        agentOf(c),
        c.id,
        stepPatch(c, [...(c.steps && c.steps.length ? c.steps : DEF()), { k: uid('s'), t: shortT(t, 18) }]),
      );
      return did1(`已为${ref(c)}新增步骤：${shortT(t, 18)}。`, c.id);
    }
    const id = chatTask(t, w, c);
    return did1(`已分配给**${nameOf(w)}**：${ref(board.state.cards[id])}。`, id, ['预计何时开始？', '优先处理']);
  }
  return null;
}

/* 聊天里派的活、记的便签，来处写明“聊天” */
export function chatTask(t, a, c) {
  const id = uid('u'),
    go = () => {
      emit({
        type: 'place',
        by: 'user',
        card: {
          id,
          kind: 'plan',
          lane: a,
          agent: a,
          status: 'todo',
          title: shortT(t, 40),
          short: shortT(t, 12),
          sub: t.length > 40 ? t : '',
          origin: '对话',
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
      if (c && board.state.cards[c.id] && c.id !== id)
        emit({ type: 'link', by: 'user', id: eid(c.id, id), from: c.id, to: id, rel: relFor(c) });
    };
  go();
  did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go);
  return id;
}

function chatNote(t) {
  const id = uid('u'),
    go = () =>
      emit({
        type: 'place',
        by: 'user',
        card: {
          id,
          kind: 'note',
          lane: 'anchor',
          text: t,
          short: shortT(t, 10),
          origin: '对话',
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
  go();
  did('新增便签', () => emit({ type: 'remove', by: 'user', id }), go);
  return id;
}

export function chatDecide(t, kind) {
  const id = uid('u'),
    go = () =>
      emit({
        type: 'place',
        by: 'user',
        card: {
          id,
          kind,
          lane: kind === 'constraint' ? 'anchor' : 'decision',
          ...(kind === 'decision' ? { status: 'active', decidedAt: Date.now() } : {}),
          title: shortT(t, 40),
          short: shortT(t, 12),
          why: t.length > 40 ? t : '',
          origin: '对话',
          edited: { at: Date.now(), fields: ['new'] },
        },
      });
  go();
  did(kind === 'decision' ? '新增决策' : '新增约束', () => emit({ type: 'remove', by: 'user', id }), go);
  return id;
}
