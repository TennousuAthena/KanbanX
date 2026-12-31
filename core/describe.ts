import { board } from './context.ts';
import { causeOf, fruitOf, relText } from './graph.ts';
import { FIELD_ZH, OP_ZH } from './labels.ts';
import { mdPlain } from './md.ts';
import { STANCE } from './stance.ts';
import { POL, TELL } from './tells.ts';
import { shortT } from './util.ts';

/* ---------- 把事件翻译成一行短字 ---------- */
export function listDiff(a, b, get) {
  const A = (a || []).map(get),
    B = (b || []).map(get),
    q = (x) => shortT(x, 12);
  const add = B.filter((x) => !A.includes(x)),
    del = A.filter((x) => !B.includes(x));
  return [...add.map((x) => '+' + q(x)), ...del.map((x) => '−' + q(x))].join(' ') || '顺序调整';
}

export const LIST_GET = { steps: (x) => x.t, options: (x) => x.label, rejected: (x) => x, media: (x) => x.name };

/* 便签的标题是从附件名来的，不是你写的，说“改了什么”时不提它 */
export const editFields = (e) =>
  Object.keys(e.patch).filter(
    (k) => FIELD_ZH[k] && !(k === 'title' && !e.patch.kind && ('text' in e.patch || 'media' in e.patch)),
  );

const OPS = {
  answer: 'question.answered',
  confirm: 'assumption.confirmed',
  reject: 'assumption.rejected',
  ok: 'result.accepted',
  pause: 'task.paused',
  resume: 'task.resumed',
  redo: 'task.redo',
  stale: 'result.stale',
  skip: 'impact.ignored',
  reopen: 'card.reopened',
  retry: 'task.retried',
  nudge: 'task.nudged',
  park: 'task.parked',
  unpark: 'task.unparked',
  gave: 'need.given',
  came: 'task.unblocked',
};

export function describe(e) {
  const C = (id) => (board.view && board.view.cards[id]) || board.state.cards[id];
  const nm = (id) => {
    const c = C(id);
    return shortT(c ? c.title || c.text : board.state.names[id] || '已删除', 16);
  };
  const me = e.by === 'user';
  switch (e.type) {
    case 'place': {
      const c = e.card,
        t = shortT(c.title || c.text, 24);
      return [me ? 'card.added' : c.kind === 'question' ? 'board.ask' : 'board.place', t];
    }
    case 'edit': {
      const fs = editFields(e);
      const d = fs
        .map((f) =>
          LIST_GET[f] ? `${FIELD_ZH[f]} ${listDiff(e.before && e.before[f], e.patch[f], LIST_GET[f])}` : FIELD_ZH[f],
        )
        .join('、');
      return [
        me ? 'card.edited' : 'board.update',
        `${nm(e.id)}：${d || ('tone' in e.patch ? '颜色' : 'icon' in e.patch ? '图标' : '类型')}`,
      ];
    }
    case 'update': {
      const p = e.patch;
      if (me) return [OPS[e.op] || 'card.updated', e.op === 'answer' ? shortT(p.title, 24) : nm(e.id)];
      const bits = [];
      if (p.progress != null) bits.push(Math.round(p.progress * 100) + '%');
      if (p.status)
        bits.push(
          {
            running: '开始',
            waiting: '等待决策',
            blocked: '等待中',
            done: '完成',
            superseded: '已取代',
            active: '恢复',
            paused: '暂停',
            failed: '出错',
          }[p.status] || '',
        );
      if (p.impact) bits.push(`影响 ${p.impact.ids.length} 张`);
      if (p.doneLine) bits.push(shortT(p.doneLine, 18));
      return ['board.update', [nm(e.id), ...bits.filter(Boolean)].join(' · ')];
    }
    case 'ack':
      return ['board.ack', nm(e.id)];
    case 'suggest':
      return ['board.suggest', `${nm(e.id)}：${FIELD_ZH[e.field]}`];
    case 'suggestion':
      return [e.ok ? 'suggestion.accepted' : 'suggestion.declined', nm(e.id)];
    case 'relane':
      return [me ? 'card.moved' : 'board.file', `${nm(e.id)} → ${(board.state.meta[e.lane] || { title: '' }).title}`];
    case 'move':
      return ['card.moved', nm(e.id)];
    case 'link':
      return [me ? 'link.added' : 'board.link', relText(e.rel, `「${nm(causeOf(e))}」`, `「${nm(fruitOf(e))}」`)];
    case 'relink':
      return ['link.changed', e.rel || '反向'];
    case 'unlink':
      return [me ? 'link.removed' : 'board.unlink', `${nm(e.from)} ✕ ${nm(e.to)}`];
    case 'lane':
      return [
        'paused' in e.patch ? (e.patch.paused ? 'agent.paused' : 'agent.resumed') : 'lane.renamed',
        (board.state.meta[e.lane] || { title: '' }).title,
      ];
    case 'tell':
      return ['board.tell', `${TELL[e.k][0]}：${shortT(mdPlain(e.text), 26)}`];
    case 'told':
      return [
        e.st === 'new' ? 'notice.reopened' : 'notice.read',
        e.how || (board.state.tells[e.nid] ? TELL[board.state.tells[e.nid].k][0] : ''),
      ];
    case 'policy':
      return ['policy.changed', `${TELL[e.k][0]} → ${POL.find((p) => p[0] === e.v)[1]}`];
    case 'stance':
      return ['stance.changed', `关注级别 → ${STANCE[e.v || 'reg'][0]}`];
    case 'call':
      return ['reminder.set', shortT(e.text || nm(e.id), 24)];
    case 'called':
      return [
        e.st === 'wait' ? 'reminder.moved' : 'reminder.done',
        shortT((board.state.calls[e.cid] || {}).text || '', 24),
      ];
    case 'okd':
      return ['card.reviewed', nm(e.id)];
    case 'crit':
      return ['goal.criterion', `${shortT(e.k, 18)}${e.v ? '：暂不处理' : ''}`];
    case 'comment':
      return [me ? 'comment.added' : 'board.reply', shortT(e.text, 34)];
    case 'thread':
      return [
        e.patch.gone ? 'comment.removed' : e.patch.status === 'resolved' ? 'comment.resolved' : 'comment.reopened',
        shortT((board.state.threads[e.tid] || { msgs: [{}] }).msgs[0].text, 24),
      ];
    case 'remove':
      return ['card.removed', nm(e.id)];
    case 'restore':
      return ['card.restored', nm(e.id)];
  }
  return [e.type, ''];
}

export function verb(e) {
  const me = e.by === 'user',
    p = e.patch || {};
  switch (e.type) {
    case 'place':
      return me
        ? '新建'
        : {
            goal: '启动',
            constraint: '约束',
            plan: '安排任务',
            decision: '决策',
            question: '提问',
            result: '提交结果',
            assumption: '假设',
            note: '便签',
          }[e.card.kind] || '新增卡片';
    case 'edit':
      return p.kind ? '转换类型' : '修改';
    case 'update':
      if (me) return OP_ZH[e.op] || '修改';
      if (p.impact) return '标记影响';
      return (
        {
          running: '开始',
          waiting: '等待决策',
          blocked: '等待中',
          done: '完成',
          paused: '暂停',
          failed: '出错',
          superseded: '作废',
          active: '恢复',
          confirmed: '已更正',
        }[p.status] || (p.progress != null ? '进度' : '更新')
      );
    case 'ack':
      return '已读';
    case 'suggest':
      return '建议';
    case 'suggestion':
      return e.ok ? '采纳' : '忽略';
    case 'relane':
      return me ? '移动' : '归类';
    case 'move':
      return '移动';
    case 'tell':
      return '知会';
    case 'told':
      return e.st === 'new' ? '重新查看' : '已知悉';
    case 'policy':
    case 'stance':
      return '调整规则';
    case 'call':
      return '设置提醒';
    case 'called':
      return e.st === 'wait' ? '延后提醒' : '已提醒';
    case 'okd':
      return '已复核';
    case 'crit':
      return '调整标准';
    case 'link':
      return '新增关联';
    case 'relink':
      return '修改关联';
    case 'unlink':
      return '解除关联';
    case 'lane':
      return 'paused' in p ? (p.paused ? '暂停' : '继续') : '重命名';
    case 'comment':
      return me ? '评论' : '回复';
    case 'thread':
      return p.gone ? '删除评论' : p.status === 'open' ? '重新打开' : '解决';
    case 'remove':
      return '删除';
    case 'restore':
      return '恢复';
  }
  return '';
}

/* 新旧文字对比：只标出改动的那一段 */
export function diffParts(a, b) {
  a = String(a || '');
  b = String(b || '');
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return { a, i, j, del: a.slice(i, a.length - j), add: b.slice(i, b.length - j) };
}

export const addedText = (a, b) => diffParts(a, b).add.replace(/^[；，、。\s]+/, '');
