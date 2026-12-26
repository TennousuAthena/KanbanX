import { userLink } from '../../core/actions.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, live, nameOf } from '../../core/context.ts';
import { SAY_REL, graphOf, isAsk, openTask, reaches, relFor, relLine, stateOf, troubleOf } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { eid } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';
import { esc } from '../../core/util.ts';
import { focusCard, inView } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { kindVar } from '../canvas/minimap.ts';
import { relN } from '../cards/deps.ts';
import { $, vpRect } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { closePop, openPop } from './pop.ts';
import { none } from '../sidebar/inbox.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { say } from '../ui/toast.ts';
import { switchTo } from '../wall/switch.ts';

/* 分四组：它在等谁、谁在等它、它从哪来、它牵动谁 */
export function relGroups(s, id) {
  const g = graphOf(s),
    w = (g.wait[id] || []).filter((x) => x[0] !== '@'),
    h = g.held[id] || [],
    out = { wait: [], hold: [], up: [], down: [] },
    had = new Set();
  const put = (k, x, e) => {
    if (had.has(k + x)) return;
    had.add(k + x);
    out[k].push({ id: x, e });
  };
  for (const { e, id: x } of g.up[id] || []) put(w.includes(x) ? 'wait' : 'up', x, e);
  for (const x of w) if (!had.has('wait' + x)) put('wait', x, null);
  for (const { e, id: x } of g.down[id] || []) put(h.includes(x) ? 'hold' : 'down', x, e);
  return out;
}

export const REL_H = { wait: '前置', hold: '后续', up: '来源', down: '影响' };

export const relDesc = (s, k, r) => {
  const c = s.cards[r.id];
  return k === 'wait' || k === 'hold'
    ? stateOf(s, r.id)
    : (r.e ? SAY_REL[r.e.rel][k === 'up' ? 0 : 1] : '') +
        (openTask(c) || c.look || c.doneLine || c.why
          ? ' · ' + (openTask(c) ? stateOf(s, r.id) : oneLine(firstSay(mdPlain(c.doneLine || c.look || c.why))[0], 28))
          : '');
};

export function relRows(s, id, on, cut = 99) {
  const G = relGroups(s, id);
  return Object.keys(REL_H)
    .filter((k) => G[k].length)
    .map(
      (k) =>
        `<h4>${REL_H[k]}<em>${G[k].length}</em></h4>${G[k]
          .slice(0, cut)
          .map((r) => {
            const c = s.cards[r.id],
              bad = k === 'wait' && troubleOf(s, c);
            return `<div class="rr${bad ? ' bad' : ''}${r.e && board.pop && board.pop.fresh === r.e.id ? ' fresh' : ''}" data-focus="${r.id}"><span class="rr-i" style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(c.title || oneLine(c.text, 40))}</b><small>${esc(relDesc(s, k, r))}</small></span>${on && r.e && !['产出', '取代'].includes(r.e.rel) ? `<button class="mini" data-unlink="${r.e.id}" title="解除关联">${icon('unlink')}</button>` : ''}</div>`;
          })
          .join('')}${G[k].length > cut ? `<p class="nt">其余 ${G[k].length - cut} 张</p>` : ''}`,
    )
    .join('');
}

/* 这张卡能加哪几种关系 */
const relVerbs = (c) =>
  openTask(c)
    ? [
        ['wait', '设为前置', '对方完成后执行此项'],
        ['ref', '设为参考', '执行此项时参考对方'],
        ['front', '设为后续', '此项完成后执行对方'],
      ]
    : [
        [
          'give',
          ['decision', 'constraint', 'goal'].includes(c.kind) ? '作为依据' : '供其参考',
          '对方执行时将读取此卡片',
        ],
      ];

function relCan(id, v) {
  const C = Object.values(board.state.cards),
    g = graphOf(board.state),
    had = new Set([...(g.up[id] || []), ...(g.down[id] || [])].map((x) => x.id)),
    me = board.state.cards[id],
    a = agentOf(me);
  return C.filter(
    (c) =>
      c.id !== id &&
      !had.has(c.id) &&
      (v === 'wait'
        ? (openTask(c) || isAsk(c)) && !reaches(board.state, c.id, id)
        : v === 'front'
          ? openTask(c) && c.status !== 'running' && !reaches(board.state, id, c.id)
          : v === 'ref'
            ? !openTask(c) && !isAsk(c) && c.kind !== 'goal' && c.kind !== 'assumption' && c.status !== 'superseded'
            : openTask(c)),
  ).sort((x, y) =>
    v === 'ref'
      ? (y.kind === 'result') - (x.kind === 'result') || y.upd - x.upd
      : (y.status === 'running') - (x.status === 'running') || (agentOf(y) === a) - (agentOf(x) === a) || x.at - y.at,
  );
}

export function openRel(id, pick) {
  if (!board.view.cards[id] || app.inBack) return;
  if (board.edit) commitEdit();
  if (app.mode === 'wall') {
    switchTo(board, { card: id, side: 130, done: () => openRel(id, pick) });
    return;
  }
  reveal(id);
  if (!inView(id, 24)) focusCard(id, false, vpRect().width > 760 ? 150 : 0);
  if (
    !openPop({
      key: 'rel' + id,
      cls: 'rels',
      side: 'side',
      anchor: { card: id },
      rel: id,
      html: '<div class="rl"></div>',
    })
  )
    return;
  board.sel = id;
  scheduleRender();
  if (pick || (live() && !relN(board.view.cards[id]))) startPick();
  else renderRel();
}

export function startPick(v) {
  const c = board.state.cards[board.pop.rel];
  if (!c || !live()) return renderRel();
  board.pop.pick = v || relVerbs(c)[0][0];
  board.pop.q = board.pop.q || '';
  board.pop.can = new Set(relCan(c.id, board.pop.pick).map((x) => x.id));
  scheduleRender();
  renderRel();
  const i = $('#pop input');
  if (i) i.focus({ preventScroll: true });
}

export function renderRel() {
  if (!board.pop || !board.pop.rel) return;
  const id = board.pop.rel,
    c = board.view.cards[id],
    host = $('#pop .rl');
  if (!c) return closePop();
  if (!host) return;
  const hd = `<div class="pop-hd"><span class="pop-t">${icon(kindInfo(c)[0])}${esc(what(c))}</span><button class="mini" data-pop="close" title="关闭">${icon('x')}</button></div>`;
  if (!board.pop.pick || !live()) {
    setHTML(
      host,
      `${hd}<div class="rl-b">${relRows(board.view, id, live(), 12) || none('rel', '暂无关联')}</div><div class="rl-ft">${live() ? `<button class="btn" data-relv="">${icon('plus')}添加关联</button>` : ''}<button class="btn" data-tale="${id}">${icon('rel')}上下游</button></div>`,
    );
    return;
  }
  const vs = relVerbs(c),
    v = board.pop.pick,
    q = board.pop.q.trim().toLowerCase(),
    a = relCan(id, v).filter((x) => !q || (x.title || x.text || '').toLowerCase().includes(q));
  if (!$('.rl-l', host)) {
    host._h = null;
    host.innerHTML = `${hd}<div class="rl-v"></div><label class="rl-q">${icon('find')}<input id="rl-q" placeholder="搜索，或直接点击白板中的卡片" autocomplete="off"></label><div class="rl-b rl-l"></div>`;
    $('#rl-q').value = board.pop.q;
  }
  setHTML(
    $('.rl-v', host),
    `<div class="seg2">${vs.map(([k, t]) => `<button data-relv="${k}" class="${k === v ? 'on' : ''}">${t}</button>`).join('')}</div>${note(vs.find((x) => x[0] === v)[2])}`,
  );
  setHTML(
    $('.rl-l', host),
    a
      .slice(0, 40)
      .map(
        (x) =>
          `<div class="rr" data-relto="${x.id}"><span class="rr-i" style="color:var(${kindVar(x)})">${icon(kindInfo(x)[0])}</span><span><b>${esc(x.title || oneLine(x.text, 40))}</b><small>${agentOf(x) ? esc(nameOf(agentOf(x))) + ' · ' : ''}${stateOf(board.state, x.id)}</small></span></div>`,
      )
      .join('') || none('find', q ? '未找到' : '没有可选的卡片'),
  );
}

export function relChoose(x) {
  const id = board.pop.rel,
    v = board.pop.pick,
    c = board.state.cards[id],
    y = board.state.cards[x];
  if (!board.pop.can.has(x)) {
    say(
      y && ((v === 'wait' && reaches(board.state, x, id)) || (v === 'front' && reaches(board.state, id, x)))
        ? '无法添加：将形成循环依赖'
        : '此卡片不可选',
    );
    return;
  }
  const [a, b, rel] =
    v === 'wait'
      ? [id, x, '依赖']
      : v === 'front'
        ? [x, id, '依赖']
        : v === 'ref'
          ? [x, id, relFor(y)]
          : [id, x, relFor(c)];
  userLink(a, b, rel);
  Object.assign(board.pop, { pick: null, can: null, q: '', fresh: eid(a, b) });
  scheduleRender();
  renderRel();
  say(relLine(board.state, board.state.edges[eid(a, b)]), true);
}
