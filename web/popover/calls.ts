import { addCall, whenPicks } from '../../core/calls.ts';
import { board } from '../../core/context.ts';
import { openTask } from '../../core/graph.ts';
import { clock1, fmtThen } from '../../core/time.ts';
import { openMenu } from './menu.ts';
import { say } from '../ui/toast.ts';

export function callMenu(id, anchor) {
  const c = board.state.cards[id],
    set = (o) => {
      addCall({ id, ...o });
      say(o.at ? `${fmtThen(o.at)} 提醒` : o.on === 'done' ? '完成后提醒' : '有更新时提醒', true);
    };
  openMenu(
    anchor,
    [
      { h: '设置提醒' },
      ...whenPicks().map(([t, at]) => ({
        i: 'later',
        t,
        d: /后/.test(t) || /晚上/.test(t) ? clock1(at) : fmtThen(at),
        f: () => set({ at }),
      })),
      { s: 1 },
      ...(openTask(c) ? [{ i: 'done', t: '完成后', f: () => set({ on: 'done' }) }] : []),
      { i: 'history', t: '有更新时', f: () => set({ on: 'change' }) },
    ],
    'call' + id,
  );
}
