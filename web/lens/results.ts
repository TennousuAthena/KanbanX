import { agentState } from '../../core/agents.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, inBoard, nameOf } from '../../core/context.ts';
import { targetOf } from '../../core/crits.ts';
import { etaOf } from '../../core/eta.ts';
import { icon } from '../../core/icons.ts';
import { inboxItems } from '../../core/inbox.ts';
import { mdi } from '../../core/md.ts';
import { TERM } from '../../core/terms.ts';
import { DAYS, fmtDur, fmtNear, inDay, mmdd } from '../../core/time.ts';
import { esc, last } from '../../core/util.ts';
import { metricsHTML } from '../cards/card.ts';
import { barChart } from '../cards/chart.ts';
import { filesHTML } from '../cards/old-text.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { WHY } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { each, keyed, packGrid } from './lens.ts';

export const dayTabs = () => (app.away ? [['away', '上次查看后'], ...DAYS] : DAYS);

function resHTML(b, c) {
  const st = c.stale
    ? ['again', '待重做', 'con']
    : c.review === 'pending'
      ? ['seen', '待查看', 'q']
      : ['done', '已认可', 'act'];
  return (
    `<div class="rs-hd">${av(c.by, true)}<b>${esc(nameOf(c.by))}</b><span>${esc(b.name)}</span><time>${fmtNear(c.rev > 1 ? c.upd : c.at)}</time><span class="rs-st" style="color:var(--${st[2]})">${icon(st[0])}${st[1]}</span></div><h3><button data-b="${b.id}" data-go="${c.id}" title="在白板中查看">${esc(c.title)}${c.rev > 1 ? `<em>第 ${c.rev} 版</em>` : ''}${icon('go')}</button></h3>` +
    (c.look ? `<p class="td-look">${mdi(c.look)}</p>` : '') +
    (c.metrics ? metricsHTML(c, true).replace(/<button class="pin.*?<\/button>/g, '') : '') +
    (c.chart ? `<div class="chart">${barChart(c)}</div>` : '') +
    (c.files || (c.review === 'pending' && !c.stale)
      ? `<footer>${filesHTML(c, b.id)}${c.review === 'pending' && !c.stale ? `<button class="btn ok" data-b="${b.id}" data-act="review" data-v="ok" data-id="${c.id}">${icon('check')}认可</button><button class="btn" data-b="${b.id}" data-ask="" data-id="${c.id}">${icon('chat')}追问</button>` : ''}</footer>`
      : '')
  );
}

/* 同一个指标交过三次以上：画一条走势，一眼看出在变好还是变差 */
function trends(s) {
  const m = new Map();
  Object.values(s.cards)
    .filter((c) => c.kind === 'result' && c.metrics && !c.stale)
    .sort((a, b) => a.at - b.at)
    .forEach((c) =>
      c.metrics.forEach((x) => {
        const v = parseFloat(String(x.v).replace(/,/g, ''));
        if (!isFinite(v)) return;
        const id = c.lane + '/' + x.k;
        if (!m.has(id)) m.set(id, []);
        m.get(id).push({ v, t: x.v, c, k: x.k, note: x.note });
      }),
    ); // 只连同一条线上交的，不同 agent 的数不混着比
  return [...m.values()].filter((a) => a.length >= 3).slice(0, 4);
}

function trendHTML(b, a) {
  const k = a[0].k,
    z = last(a),
    g = targetOf(k),
    all = [...a.map((p) => p.v), ...(g ? [g.v] : [])],
    W = 168,
    H = 46,
    lo = Math.min(...all),
    hi = Math.max(...all),
    x = (i) => 5 + ((W - 10) * i) / (a.length - 1),
    y = (v) => (hi === lo ? H / 2 : 7 + (H - 14) * (1 - (v - lo) / (hi - lo))),
    ok = g && (g.up ? z.v >= g.v : z.v <= g.v);
  return `<div class="tr"><span title="${esc(k)}" data-why="${esc(z.note || TERM[k] || '')}">${esc(k)}</span><p><b>${esc(z.t)}</b><em>起始 ${esc(a[0].t)}，共 ${a.length} 次</em>${g ? `<em class="${ok ? 'ok' : 'ng'}">${ok ? '已达标' : '未达标'} ${esc(g.t)}</em>` : ''}</p><svg viewBox="0 0 ${W} ${H}">${g ? `<line x1="0" x2="${W}" y1="${y(g.v).toFixed(1)}" y2="${y(g.v).toFixed(1)}"/>` : ''}<polyline points="${a.map((p, i) => x(i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ')}"/>${a.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === a.length - 1 ? 3.8 : 2.5}" data-b="${b.id}" data-go="${p.c.id}" data-tip="${esc(p.t)}" data-why="${esc(p.c.title)} · ${mmdd(p.c.at)}"/>`).join('')}</svg></div>`;
}

export function lensRes(host) {
  const rows = each((b) => ({
    b,
    ...inDay(ui.lens.day, board.state),
    run: board.agentIds
      .map((a) => ({ a, st: agentState(board.state, a) }))
      .filter((x) => x.st.state === 'run')
      .map((x) => {
        const c = board.state.cards[x.st.card];
        return { c, t: etaOf(c) || Infinity };
      }),
    goal: Object.values(board.state.cards).find((c) => c.kind === 'goal'),
  }));
  const n = (k) => rows.reduce((m, r) => m + r[k].length, 0),
    dz = dayTabs().find((d) => d[0] === ui.lens.day)[1],
    wait = rows.reduce((m, r) => m + inBoard(r.b, () => inboxItems(board.state).length), 0),
    bad = rows.reduce(
      (m, r) => m + inBoard(r.b, () => Object.values(board.state.cards).filter((c) => c.status === 'failed').length),
      0,
    ),
    line = (b, c, t, i, d) =>
      `<button data-b="${b.id}" data-go="${c.id}" title="在白板中查看"><span>${icon(i)}</span><span><b>${esc(c.title)}</b>${d ? `<small>${esc(oneLine(d, 34))}</small>` : ''}</span><time>${fmtNear(t)}</time></button>`;
  if (!host._res) {
    host.innerHTML =
      '<p class="ls-sum ls-x"></p><div class="rs-tr ls-x"></div><div class="rs-w"><div class="rs-g"></div><aside class="rs-s ls-x"></aside></div>';
    host._res = 1;
  }
  const [sum, tr, w] = host.children,
    [grid, side] = w.children,
    g = rows.length === 1 && rows[0].goal;
  setHTML(
    sum,
    `<span>${dz}提交 <b>${n('res')}</b> 个结果</span><span>完成 <b>${n('done')}</b> 项任务</span><span>作出 <b>${n('dec')}</b> 项决策</span><span><b>${n('run')}</b> 项进行中</span>${bad ? `<span class="c-fail"><b>${bad}</b> 项出错</span>` : ''}${wait ? `<button class="rs-go" data-lens="todo">${icon('inbox')}${wait} 项待处理${icon('go')}</button>` : ''}${g && g.crit ? `<span class="rs-crit" title="标准" data-why="${esc(WHY.标准)}">${icon('aim')}${esc(oneLine(g.crit, 60))}</span>` : ''}`,
  );
  setHTML(
    tr,
    rows.length === 1
      ? rows.flatMap((r) => inBoard(r.b, () => trends(board.state).map((x) => trendHTML(r.b, x)))).join('')
      : '',
  );
  const list = rows
    .flatMap((r) =>
      inBoard(r.b, () =>
        r.res.map((c) => ({
          at: c.rev > 1 ? c.upd : c.at,
          key: r.b.id + '/' + c.id,
          src: r.b.id + '/' + c.id,
          stale: !!c.stale,
          cls: 'rs' + (c.stale ? ' stale' : ''),
          html: resHTML(r.b, c),
        })),
      ),
    )
    .sort((a, b) => a.stale - b.stale || b.at - a.at);
  if (!list.length) {
    const nx = rows.flatMap((r) => r.run).sort((a, b) => a.t - b.t)[0];
    list.push({
      key: 'none',
      cls: 'rs-no ls-x',
      html: `${icon('result')}<h3>${dz}暂无结果</h3><p>${nx ? `预计最先完成的是「${esc(what(nx.c))}」${nx.t < Infinity ? `，预计还需 ${fmtDur(nx.t)}` : ''}` : '当前没有进行中的任务'}</p>${ui.lens.day === 'd0' ? `<button class="btn" data-day="d7">查看近 7 天</button>` : ''}`,
    });
  }
  keyed(grid, list);
  packGrid(grid);
  const sec = (t, k, i, f, d) => {
    const a = rows.flatMap((r) => r[k].map((c) => [r.b, c])).sort((x, y) => f(y[1]) - f(x[1]));
    return a.length
      ? `<section><h4>${t}<em>${a.length}</em></h4>${a
          .slice(0, 12)
          .map(([b, c]) => line(b, c, f(c), i, d(c)))
          .join('')}${a.length > 12 ? `<p class="more">另有 ${a.length - 12} 项较早记录</p>` : ''}</section>`
      : '';
  };
  setHTML(
    side,
    sec(
      '已完成任务',
      'done',
      'done',
      (c) => c.finished || c.upd,
      (c) => c.doneLine,
    ) +
      sec(
        '已作决策',
        'dec',
        'decision',
        (c) => c.decidedAt || c.at,
        (c) => c.why,
      ),
  );
}
