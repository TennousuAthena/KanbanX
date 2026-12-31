import Live from './Live.svelte';
import BoardLink from './BoardLink.svelte';
import Sum from './Sum.svelte';
import { agentState } from '../../core/agents.ts';
import { what } from '../../core/cards.ts';
import { board, projOf } from '../../core/context.ts';
import { etaOf } from '../../core/eta.ts';
import { extText } from '../../core/graph.ts';
import { bIcon } from '../../core/icons.ts';
import { ST } from '../../core/labels.ts';
import { fmtDur, fmtNear, MIN } from '../../core/time.ts';
import { stepOf } from '../cards/view.ts';
import { $ } from '../dom.ts';
import { MOOD_OF } from '../mates/face.ts';
import { putBefore } from '../ui/patch.ts';
import { drop, show, together } from '../ui/show.svelte.ts';
import { avatar, spent } from '../ui/views.ts';
import { each, keyed, RANK, trail } from './lens.ts';

export type LiveView = ReturnType<typeof liveView>;
function liveView(b, a: string, st) {
  const c = board.state.cards[st.card],
    [cls, t, ic] = ST[st.state],
    queue = board.state.lanes[a]
      .map((id) => board.state.cards[id])
      .filter((x) => x && x.kind === 'plan' && x.id !== st.card);
  return {
    b: b.id as string,
    a,
    who: avatar(a, false, '', MOOD_OF[st.state]),
    job: (board.actors[a].job || '') as string,
    st: { cls, t, ic, spin: st.state === 'run' },
    idle: st.state === 'idle',
    card: c ? cardOf(c, st.state) : null,
    trail: trail(a).map(([at, t]) => ({ at: fmtNear(at) as string, t: t as string })),
    next: queue.slice(0, 3).map(what).join('、') + (queue.length > 3 ? ` 等 ${queue.length} 项` : ''),
    paused: !!board.state.meta[a].paused,
  };
}
function cardOf(c, state: string) {
  const act = c.kind === 'activity' && c.status !== 'done' && !c.ext,
    s = c.steps || [],
    k = s.findIndex((x) => x.s !== 'done'),
    i = k < 0 ? s.length : k,
    eta = etaOf(c),
    ask = { wait: 'question', fail: 'failed', stuck: 'eta' }[state] || '';
  const wait =
    state === 'ext'
      ? { ic: 'ext', t: extText(c.ext) as string }
      : state === 'blocked'
        ? { ic: 'wait', t: (c.blockedText || '等待其他任务') as string }
        : null;
  return {
    id: c.id as string,
    t: c.title as string,
    run: act
      ? {
          pct: Math.round((c.progress || 0) * 100),
          ago: spent(c.started || c.at),
          left: eta > MIN ? ` · 剩余约 ${fmtDur(eta)}` : '',
          at: s.length ? `第 ${Math.min(i + 1, s.length)} 步，共 ${s.length} 步` : '',
        }
      : null,
    todo: ask,
    wait,
    steps: s.slice(Math.max(0, i - 1), i + 3).map((x) => ({ ...stepOf(c, x, s.indexOf(x)), pin: null })),
    rest: Math.max(0, s.length - i - 3),
  };
}

export function lensRun(host) {
  const rows = each((b) =>
    board.agentIds.map((a) => {
      const st = agentState(board.state, a);
      return {
        b,
        a,
        st,
        key: b.id + '/' + a,
        src: b.id + '/' + (st.card || Object.keys(board.state.cards)[0] || ''),
        cls: 'lv is-' + st.state,
        C: Live,
        m: liveView(b, a, st),
      };
    }),
  );
  const n = {};
  rows.flat().forEach((x) => {
    n[x.st.state] = (n[x.st.state] || 0) + 1;
  });
  if (!host._run) {
    host.innerHTML = '<p class="ls-sum ls-x"></p><div class="lv-secs"></div>';
    host._run = 1;
  }
  const SAY = {
    run: '进行中',
    wait: '待决策',
    fail: '出错',
    stuck: '无进展',
    ext: '等待外部',
    blocked: '等待其他任务',
    off: '已暂停',
    idle: '空闲',
  };
  show(host.firstChild, Sum, {
    list: Object.keys(SAY)
      .filter((k) => n[k])
      .map((k) => ({ cls: 'c-' + k, a: '', n: n[k], z: ` 个${SAY[k]}` })),
  });
  // 看全部时一块看板一小片，宽屏上并排放
  const many = rows.length > 1,
    secs = host.lastChild;
  secs.className = 'lv-secs' + (many ? '' : ' one');
  $('#lens').classList.toggle('wide', many);
  const old = Object.fromEntries([...secs.children].map((e) => [e.dataset.bid, e]));
  let at = null;
  together(() => {
    for (const r of rows) {
      if (!r.length) continue;
      const b = r[0].b;
      let s = old[b.id];
      delete old[b.id];
      if (!s) {
        s = document.createElement('section');
        s.dataset.bid = b.id;
        s.innerHTML = '<div class="lv-h ls-x"></div><div class="lv-g"></div>';
      }
      s.style.setProperty('--n', r.length > 4 ? Math.ceil(r.length / 2) : r.length);
      const next = at ? at.nextSibling : secs.firstChild;
      if (next !== s) putBefore(secs, s, next);
      at = s;
      show(s.firstChild, BoardLink, many ? { b: b.id, ic: bIcon(b), t: b.name, p: projOf(b).name } : null);
      keyed(
        s.lastChild,
        r.sort((x, y) => RANK[x.st.state] - RANK[y.st.state]),
      );
    }
  });
  for (const k in old) drop(old[k]);
}
