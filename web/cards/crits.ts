import { what } from '../../core/cards.ts';
import { board, later, live, nameOf } from '../../core/context.ts';
import { CRIT_IC, critState, critsOf, daysTo } from '../../core/crits.ts';
import { graphOf } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { emit } from '../../core/log.ts';
import { mdi } from '../../core/md.ts';
import { looked } from '../../core/recap.ts';
import { did } from '../../core/undo.ts';
import { shortT, uid } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { fld, lbl, pa, pin } from './parts.ts';
import { openMenu } from '../popover/menu.ts';
import { under } from '../popover/pop.ts';
import { say } from '../ui/toast.ts';
import { nearAim } from '../views/check.ts';

export function critHTML(c) {
  const L = critsOf(c),
    st = L.map((t) => critState(board.view, t));
  if (!st.some(Boolean) || (c.suggest && c.suggest.field === 'crit')) return fld(c, 'crit', '标准');
  return `<div class="field crits" data-f="crit" ${pa('crit', '标准')}>${lbl('crit', '标准')}<ul class="v">${L.map(
    (t, i) => {
      const x = st[i];
      return `<li class="${x ? 'cr-' + x.k : ''}"><span>${mdi(t)}</span>${x ? `<button data-crit="${i}" data-id="${c.id}" title="${x.t}" data-why="${x.k === 'gap' ? '点击分配任务' : x.ids.length ? '点击查看相关任务' : ''}">${icon(CRIT_IC[x.k])}${x.t}</button>` : ''}</li>`;
    },
  ).join('')}</ul>${pin(c, 'crit')}</div>`;
}

/* 写了日期的约束：还剩几天，照现在这样来不来得及 */
export function dueHTML(c) {
  const n = daysTo(c);
  if (n === null) return '';
  const g = graphOf(board.view),
    k = g.stuck.size;
  return `<div class="meta due${n <= 7 && n >= 0 ? ' near' : ''}">${icon('today')}<span>${n < 0 ? `已超过 ${-n} 天` : n === 0 ? '今日到期' : `剩余 ${n} 天`}${k && n >= 0 ? `，当前 ${k} 项受阻` : ''}</span></div>`;
}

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
