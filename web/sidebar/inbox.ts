import { agentState } from '../../core/agents.ts';
import { oneLine } from '../../core/cards.ts';
import { app, board, live, nameOf } from '../../core/context.ts';
import { graphOf } from '../../core/graph.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { inboxItems, resultsToday } from '../../core/inbox.ts';
import { ST } from '../../core/labels.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay, knowOf, mates, tellName } from '../../core/tells.ts';
import { since } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { legendKey } from '../canvas/cards.ts';
import { $ } from '../dom.ts';
import { pillsOn } from '../lens/lens.ts';
import { todoKey } from '../lens/todo.ts';
import { lvOn } from '../live/live.ts';
import { MOOD_OF, av } from '../mates/face.ts';
import { renderMe } from './keep.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { setHTML, setText } from '../ui/patch.ts';
import { elsewhere } from '../wall/paint.ts';

export const LEGEND = [
  ['goal', '目标', '--goal'],
  ['constraint', '约束', '--con'],
  ['decision', '决策', '--dec'],
  ['question', '待决策', '--q'],
  ['assumption', '假设', '--asm'],
  ['activity', '进行中', '--act'],
  ['result', '结果', '--res'],
  ['done', '已完成', '--done'],
  ['plan', '待开始', '--done'],
  ['note', '便签', '--asm'],
];

/* 一条待处理；b 有值时是在“全部看板”里，右上角写看板名 */
export function inboxHTML(it, on, b) {
  const at = b ? `data-b="${b.id}" ` : '';
  return (
    `<div class="ib k-${it.k}${ui.lens && ui.lens.cur === todoKey(b || board, it) ? ' cur' : ''}" data-key="${esc(todoKey(b || board, it))}" ${at}${it.cid ? `data-cid="${it.cid}"` : it.tid ? `data-open="${it.tid}"` : `data-focus="${it.id}"`}><span class="kd" title="${it.label}">${icon(it.ic)}</span><div class="ib-m"><div class="ib-t">${esc(it.t)}</div><div class="ib-s">${(it.who || []).map((a) => av(a, true)).join('')}${it.n ? `<span>影响 ${it.n} 张</span>` : it.hold ? `<span class="ib-h">阻塞 ${it.hold} 项</span>` : ''}<span>${b ? icon(bIcon(b)) + esc(b.name) : since(it.at)}</span></div></div>` +
    (it.q && on
      ? `<div class="ib-q">${it.q.map((q) => `<button ${at}${it.cid ? `data-kend="${it.cid}/done"` : `data-act="${q[0]}" data-v="${q[1]}" data-id="${it.id}"`} class="${q[3] === 'x' ? 'no' : q[3] === 'check' ? 'yes' : ''}" title="${q[2]}">${icon(q[3])}</button>`).join('')}</div>`
      : '') +
    '</div>'
  );
}

export function agentHTML(a, st, on) {
  const [cls, t, ic] = ST[st.state];
  const away = app.live && live() && !lvOn(a),
    why = away && ['run', 'stuck', 'idle'].includes(st.state);
  return (
    `<div class="ag${away ? ' away' : ''}" data-focus="${st.card || ''}">${av(a, false, '', MOOD_OF[st.state])}<div class="ag-main"><div class="ag-n">${esc(nameOf(a))}</div>${st.text ? `<div class="ag-t" title="${esc(st.text)}">${esc(st.text)}</div>` : board.actors[a].job ? `<div class="ag-t kl">${esc(board.actors[a].job)}</div>` : ''}</div>` +
    (on
      ? `<div class="ag-acts"><button class="ib-btn" data-lact="comment" data-lane="${a}" title="留言">${icon('comment')}</button><button class="ib-btn" data-lact="pause" data-lane="${a}" title="${board.view.meta[a].paused ? '继续' : '暂停'}">${icon(board.view.meta[a].paused ? 'play' : 'pause')}</button></div>`
      : '') +
    `<span class="st ${why ? 'st-off' : cls}" title="${why ? '离线' : t}">${icon(why ? 'moon' : ic, st.state === 'run' && !why ? 'spin' : '')}</span></div>`
  );
}

/* 顶部中间：几种摆法。数字随时在变，点了就换过去 */
export const pillsHTML = (run, stuck, todo, res, know) =>
  [
    ['board', 'wall', '白板', '', ''],
    ['run', 'activity', '进行中', run, run ? 'go' : ''],
    ['stuck', '卡住', '阻塞', stuck, stuck ? 'bad' : ''],
    ['todo', 'inbox', '待处理', todo, todo ? 'hot' : know ? 'know' : ''],
    ['res', 'result', '今日结果', res, res ? 'res' : ''],
  ]
    .map(
      ([k, i, t, n, cls], j) =>
        `<button class="pill ${cls}${k === 'todo' && know ? ' dot' : ''}" data-lens="${k}" title="${k === 'board' ? '返回白板' : t}${j ? ' ' + j : ''}"${k === 'todo' && know ? ` data-why="另有 ${know} 项知会"` : ''}>${icon(i)}<span>${t}</span>${k === 'board' ? '' : `<b>${n}</b>`}</button>`,
    )
    .join('');

/* 要你知道的，左栏只写一句；全文在卡片上，也能打开一页看完 */
const KN_MAX = 3;

export function knowList(rows) {
  const n = rows.length;
  $('#sec-know').hidden = !n;
  if (!n) return;
  setText($('#know-count'), n);
  setHTML(
    $('#know-list'),
    rows
      .slice(0, n > KN_MAX ? KN_MAX - 1 : KN_MAX)
      .map(({ n, b }) => {
        const at = b ? `data-b="${b.id}" ` : '';
        return `<div class="kw" ${at}${n.tid ? `data-open="${n.tid}"` : n.card ? `data-focus="${n.card}"` : 'data-lens="know"'}><span title="${tellName(n)}">${icon(n.k)}</span><p><b>${tellName(n)}</b>${esc(oneLine(n.tid ? mdPlain(n.text) : firstSay(n.text)[0], 44))}</p><button class="mini" ${at}data-told="${n.id}" data-v="ok" title="已知悉">${icon('check')}</button></div>`;
      })
      .join('') +
      (n > 1
        ? `<button class="ib-all kn-a" data-lens="know">${icon('tell')}${n > KN_MAX ? `其余 ${n - KN_MAX + 1} 项，` : ''}查看全部${icon('go')}</button>`
        : ''),
  );
}

export const none = (i, t) => `<div class="none">${icon(i)}${t}</div>`;

export const EMPTY_INBOX = () => none('idle', '暂无待处理事项') + note('新的提问、假设和结果将显示在此处');

/* 事情太多时左栏只放最急的几件，其余进“待处理”一件件过，不把下面的 agent 挤走 */
export const IB_MAX = 5;

export const moreInbox = (n) =>
  n > IB_MAX
    ? `<button class="ib-all" data-lens="todo">${icon('inbox')}其余 ${n - IB_MAX + 1} 项，逐项处理${icon('go')}</button>`
    : '';

export function renderInbox() {
  const items = inboxItems(board.view),
    on = live(),
    other = elsewhere();
  const cnt = $('#inbox-count');
  setText(cnt, items.length);
  cnt.classList.toggle('zero', !items.length);
  setHTML(
    $('#inbox-list'),
    (items.length > IB_MAX ? items.slice(0, IB_MAX - 1) : items).map((it) => inboxHTML(it, on)).join('') +
      moreInbox(items.length) || EMPTY_INBOX(),
  );
  $('#ib-rest').hidden = !other && !ui.quiet;
  $('#ib-more').hidden = false;
  setHTML($('#ib-more'), `${icon('wall')}其他看板<b>${other || ''}</b>`);
  setHTML($('#ib-hush'), icon(ui.quiet ? 'hush' : '提醒'));
  $('#ib-hush').classList.toggle('on', ui.quiet);
  renderMe();
  const sts = board.agentIds.map((a) => [a, agentState(board.view, a)]);
  setHTML($('#agent-list'), sts.map(([a, st]) => agentHTML(a, st, on)).join(''));
  const num = {};
  for (const id in board.view.cards) {
    const k = legendKey(board.view.cards[id]);
    num[k] = (num[k] || 0) + 1;
  }
  setHTML(
    $('#legend'),
    LEGEND.map(
      ([k, t, c]) =>
        `<button class="lg${board.filter === k ? ' on' : ''}" data-leg="${k}" title="仅显示${t}"><span style="color:var(${c})">${icon(k)}</span>${t}<em>${num[k] || ''}</em></button>`,
    ).join(''),
  );
  const res = resultsToday(board.view),
    runs = sts.filter((x) => x[1].state === 'run'),
    tl = knowOf(board.view);
  knowList(on ? tl.map((n) => ({ n })) : []);
  setHTML($('#lines'), `${icon('rel')}<span>${ui.lines ? '始终显示关联' : '悬停时显示关联'}</span><i></i>`);
  $('#lines').classList.toggle('on', ui.lines);
  setHTML($('#pills'), pillsHTML(runs.length, graphOf(board.view).stuck.size, items.length, res.length, tl.length));
  pillsOn();
  setText(
    $('#cmt-n'),
    Object.values(board.view.threads).filter((t) => t.status === 'open' && !t.gone && !t.cardGone && !mates(t))
      .length || '',
  );
}
