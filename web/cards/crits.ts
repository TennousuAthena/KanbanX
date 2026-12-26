import { what } from '../../core/cards.ts';
import { board, later, live, nameOf } from '../../core/context.ts';
import { critsOf, critState } from '../../core/crits.ts';
import { kindInfo } from '../../core/labels.ts';
import { emit } from '../../core/log.ts';
import { looked } from '../../core/recap.ts';
import { did } from '../../core/undo.ts';
import { shortT, uid } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { openMenu } from '../popover/menu.ts';
import { under } from '../popover/pop.ts';
import { say } from '../ui/toast.ts';
import { nearAim } from '../views/check.ts';

/* 点标准后面的状态：看是哪几张在做，没人做的可以分配或先不管 */
export function critMenu(b) {
  const c = board.state.cards[b.dataset.id],
    t = critsOf(c)[+b.dataset.crit],
    x = t && critState(board.state, t);
  if (!x || !live()) return;
  const a = nearAim(t),
    put = (v) => {
      const go = (y) => emit({ type: 'crit', by: 'user', k: t, v: y });
      go(v);
      did(
        v ? '暂不处理' : '恢复处理',
        () => go(v ? null : 'skip'),
        () => go(v),
      );
      say(v ? '已标记为暂不处理' : '恢复处理', true);
    };
  openMenu(
    under(b),
    [
      { h: t },
      ...x.ids.slice(0, 8).map((id) => ({
        i: kindInfo(board.state.cards[id])[0],
        t: what(board.state.cards[id]),
        d: looked(board.state.cards[id]),
        f: () => focusCard(id),
      })),
      ...(x.ids.length ? [{ s: 1 }] : []),
      {
        a,
        t: '分配任务给' + nameOf(a),
        f: () => {
          const id = uid('u'),
            go = () =>
              emit({
                type: 'place',
                by: 'user',
                card: {
                  id,
                  kind: 'plan',
                  lane: a,
                  agent: a,
                  status: 'todo',
                  title: '达成：' + shortT(t, 32),
                  short: shortT(t, 12),
                  aim: t,
                  edited: { at: Date.now(), fields: ['new'] },
                },
              });
          go();
          did('分配任务', () => emit({ type: 'remove', by: 'user', id }), go);
          say('已分配给' + nameOf(a) + '', true);
          later(() => focusCard(id), 80);
        },
      },
      x.k === 'skip'
        ? { i: 'undo', t: '恢复处理', f: () => put(null) }
        : { i: 'later', t: '暂不处理', f: () => put('skip') },
    ],
    'crit' + b.dataset.crit,
  );
}
