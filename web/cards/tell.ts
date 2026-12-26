import { doFirst, pauseTask, redoTask } from '../../core/actions.ts';
import { board, live, nameOf } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { emit } from '../../core/log.ts';
import { tellsOf } from '../../core/lookup.ts';
import { mdi, mdPlain } from '../../core/md.ts';
import { firstSay, setPolicy, TELL, toldSet } from '../../core/tells.ts';
import { fmtShort } from '../../core/time.ts';
import { did } from '../../core/undo.ts';
import { esc, shortT, uid } from '../../core/util.ts';

export function tellHTML(c) {
  const a = tellsOf(board.view, c.id);
  if (!a.length) return '';
  return (
    a
      .slice(0, 2)
      .map((n) => {
        const [h, r] = firstSay(n.text);
        return `<div class="tl"><div class="tl-h">${icon(n.k)}<b>${TELL[n.k][0]}</b><span class="when">${fmtShort(n.at)}</span></div><p><b>${mdi(h)}</b>${r ? ' ' + mdi(r) : ''}</p>${live() ? `<div class="acts">${tellBtns(n)}${askBtn(n)}</div>` : ''}</div>`;
      })
      .join('') + (a.length > 2 ? `<button class="lnk" data-lens="know">其余 ${a.length - 2} 条</button>` : '')
  );
}

const TELL_IC = {
  back: 'undo',
  policy: 'policy',
  pause: 'pause',
  task: 'plus',
  first: 'first',
  redo: 'again',
  say: 'comment',
  pick: 'check',
};

export const tellBtns = (n, at = '') =>
  `<button class="btn ok" ${at} data-told="${n.id}" data-v="ok">${icon('check')}已知悉</button>` +
  (n.ops || [])
    .map(
      (o, i) =>
        `<button class="btn" ${at} data-told="${n.id}" data-v="${i}">${icon(TELL_IC[o.do] || 'go')}${esc(o.t)}</button>`,
    )
    .join('');

/* 想多问一句：带着这件事去聊 */
export const askBtn = (n, at = '') =>
  `<button class="btn icon" ${at} data-ask="${n.card ? '' : esc('「' + firstSay(mdPlain(n.text))[0].replace(/。$/, '') + '」，具体情况是什么？')}" data-id="${n.card || ''}" title="提问" data-why="了解更多信息">${icon('chat')}</button>`;

/* 看到了、或者让它照你说的办。都能撤 */
export function tellDo(nid, v) {
  if (nid.startsWith('rp:')) {
    if (!live()) return;
    toldSet(nid, 'ok');
    did(
      '已知悉',
      () => toldSet(nid, 'new'),
      () => toldSet(nid, 'ok'),
    );
    return '已知悉';
  }
  const n = board.state.tells[nid];
  if (!n || !live()) return;
  const c = n.card && board.state.cards[n.card],
    o = v === 'ok' ? null : n.ops[+v],
    mark = (st, how) => emit({ type: 'told', by: 'user', nid, st, how }),
    u0 = board.undo.length;
  mark('ok', o ? o.t : null);
  if (!o) {
    did(
      '已知悉',
      () => mark('new'),
      () => mark('ok'),
    );
    return '已知悉';
  }
  if (o.do === 'policy') setPolicy(n.k, 'ask');
  else if (o.do === 'pause' && c && c.status === 'running') pauseTask(c.id);
  else if (o.do === 'first' && c && c.kind === 'plan') doFirst(c.id);
  else if (o.do === 'redo' && c) redoTask(c.id);
  else if (o.do === 'task') {
    const id = uid('u'),
      go = () =>
        emit({
          type: 'place',
          by: 'user',
          card: {
            id,
            kind: 'plan',
            lane: o.to || n.by,
            agent: o.to || n.by,
            status: 'todo',
            title: o.title || firstSay(n.text)[0],
            short: shortT(o.title || firstSay(n.text)[0], 12),
            origin: '额外发现',
            edited: { at: Date.now(), fields: ['new'] },
          },
        });
    go();
    did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go);
  } else {
    const tid = uid('t');
    emit({
      type: 'comment',
      by: 'user',
      tid,
      text: o.say || o.t,
      card: n.card,
      lane: n.card ? null : n.by,
      part: null,
      label: null,
      to: n.by,
    });
    did(
      o.t,
      () => emit({ type: 'thread', by: 'user', tid, patch: { gone: true } }),
      () => emit({ type: 'thread', by: 'user', tid, patch: { gone: false } }),
    );
  }
  // 两步合成一步撤
  if (board.undo.length > u0) {
    const u = board.undo.pop();
    did(
      o.t,
      () => {
        u.back();
        mark('new');
      },
      () => {
        u.again();
        mark('ok', o.t);
      },
    );
  }
  return o.do === 'task'
    ? '已分配给' + nameOf(o.to || n.by)
    : o.do === 'policy'
      ? '今后此类事项将事先确认'
      : '已告知：' + o.t;
}
