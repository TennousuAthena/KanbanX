import { agentState } from '../../core/agents.ts';
import { what } from '../../core/cards.ts';
import { board, nameOf, projOf } from '../../core/context.ts';
import { etaOf } from '../../core/eta.ts';
import { extText } from '../../core/graph.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { ST } from '../../core/labels.ts';
import { MIN, fmtDur, fmtNear, span } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { stepRow } from '../cards/steps.ts';
import { $ } from '../dom.ts';
import { RANK, each, keyed, trail } from './lens.ts';
import { MOOD_OF, av } from '../mates/face.ts';
import { putBefore, setHTML } from '../ui/patch.ts';

function liveHTML(b, a, st) {
  const c = board.state.cards[st.card],
    act = c && c.kind === 'activity' && c.status !== 'done' && !c.ext,
    pct = act ? Math.round((c.progress || 0) * 100) : 0,
    q = board.state.lanes[a]
      .map((id) => board.state.cards[id])
      .filter((x) => x && x.kind === 'plan' && x.id !== st.card),
    [cls, zh, ic] = ST[st.state],
    at = `data-b="${b.id}"`;
  let mid = '';
  if (st.state === 'idle')
    mid = `<p class="lv-e">当前无任务</p><label class="lv-in">${icon('plus')}<input data-give="${b.id}/${a}" placeholder="输入任务，按回车分配" autocomplete="off"></label>`;
  else if (c) {
    const s = c.steps || [],
      k = s.findIndex((x) => x.s !== 'done'),
      i = k < 0 ? s.length : k,
      near = s.slice(Math.max(0, i - 1), i + 3),
      left = s.length - Math.min(s.length, i + 3);
    mid =
      `<h3><button ${at} data-go="${c.id}" title="在白板中查看">${esc(c.title)}${icon('go')}</button></h3>` +
      (act
        ? `<div class="lv-p"><i style="width:${pct}%"></i></div><div class="lv-m"><b>${pct}%</b><span>已用 ${span(c.started || c.at)}${etaOf(c) > MIN ? ` · 剩余约 ${fmtDur(etaOf(c))}` : ''}</span>${s.length ? `<span>第 ${Math.min(i + 1, s.length)} 步，共 ${s.length} 步</span>` : ''}</div>`
        : '') +
      (['wait', 'fail', 'stuck'].includes(st.state)
        ? `<button class="btn on lv-do" ${at} data-todo="${c.id}">${icon({ wait: 'question', fail: 'failed', stuck: 'eta' }[st.state])}前往处理</button>`
        : st.state === 'ext'
          ? `<p class="lv-w">${icon('ext')}${esc(extText(c.ext))}</p>`
          : st.state === 'blocked'
            ? `<p class="lv-w">${icon('wait')}${esc(c.blockedText || '等待其他任务')}</p>`
            : near.length
              ? `<ol class="sl">${near.map((x) => stepRow(c, x, s.indexOf(x)).replace(/<button class="pin.*?<\/button>/g, '')).join('')}${left > 0 ? `<li class="more"><span class="si"></span><span>其余 ${left} 步</span></li>` : ''}</ol>`
              : '');
  }
  const tr = trail(a);
  return (
    `<header>${av(a, false, '', MOOD_OF[st.state])}<div><b>${esc(nameOf(a))}</b>${board.actors[a].job ? `<span class="kl">${esc(board.actors[a].job)}</span>` : ''}</div><span class="lv-s ${cls}">${icon(ic, st.state === 'run' ? 'spin' : '')}${zh}</span></header>${mid}` +
    (tr.length
      ? `<div class="lv-l"><h4>近期动态</h4>${tr.map(([t, x]) => `<p><time>${fmtNear(t)}</time>${esc(x)}</p>`).join('')}</div>`
      : '') +
    (q.length
      ? `<div class="lv-q"><h4>后续任务</h4><p>${q
          .slice(0, 3)
          .map((x) => esc(what(x)))
          .join('、')}${q.length > 3 ? ` 等 ${q.length} 项` : ''}</p></div>`
      : '') +
    `<footer><button class="btn" ${at} data-lp="${a}">${icon(board.state.meta[a].paused ? 'play' : 'pause')}${board.state.meta[a].paused ? '继续' : '暂停'}</button><button class="btn" ${at} data-lt2="${a}">${icon('comment')}留言</button></footer>`
  );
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
        html: liveHTML(b, a, st),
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
  setHTML(
    host.firstChild,
    [
      ['run', '个进行中'],
      ['wait', '个待决策'],
      ['fail', '个出错'],
      ['stuck', '个无进展'],
      ['ext', '个等待外部'],
      ['blocked', '个等待其他任务'],
      ['off', '个已暂停'],
      ['idle', '个空闲'],
    ]
      .filter(([k]) => n[k])
      .map(([k, t]) => `<span class="c-${k}"><b>${n[k]}</b> ${t}</span>`)
      .join(''),
  );
  // 看全部时一块看板一小片，宽屏上并排放
  const many = rows.length > 1,
    secs = host.lastChild;
  secs.className = 'lv-secs' + (many ? '' : ' one');
  $('#lens').classList.toggle('wide', many);
  const old = Object.fromEntries([...secs.children].map((e) => [e.dataset.bid, e]));
  let at = null;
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
    setHTML(
      s.firstChild,
      many
        ? `<button class="lv-bd" data-b="${b.id}" data-goto="1">${icon(bIcon(b))}${esc(b.name)}<span>${esc(projOf(b).name)}</span></button>`
        : '',
    );
    keyed(
      s.lastChild,
      r.sort((x, y) => RANK[x.st.state] - RANK[y.st.state]),
    );
  }
  for (const k in old) old[k].remove();
}
