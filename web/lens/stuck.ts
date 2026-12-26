import {
  cameTask,
  gaveNeed,
  nudgeTask,
  parkTask,
  pauseAgent,
  resumeTask,
  retryTask,
  userAnswer,
  userUnlink,
} from '../../core/actions.ts';
import { what } from '../../core/cards.ts';
import { app, board, inBoard, nameOf } from '../../core/context.ts';
import { causeOf, extText, fruitOf, graphOf, SRC, SRC_RANK, srcName, stateOf } from '../../core/graph.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { agentOf } from '../../core/lookup.ts';
import { fmtDur } from '../../core/time.ts';
import { undoOn } from '../../core/undo.ts';
import { esc, shortT } from '../../core/util.ts';
import { needHTML } from '../cards/card.ts';
import { para, txt } from '../cards/old-text.ts';
import { $, $$ } from '../dom.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { setHTML } from '../ui/patch.ts';
import { say } from '../ui/toast.ts';
import { each, keyed, renderLens, scope } from './lens.ts';

/* =========================================================
   另外两种摆法，都是按关系排的，所以线是直的：
   卡住 → 一个源头一行，左边是源头和能马上按的按钮，右边是跟着停下的；
   来龙去脉 → 以一张卡为中心，左边是它的由来，右边是它牵动的，点哪张就换哪张当中心
   ========================================================= */
/* 在几块元素之间连线：从左边那块的右缘，到右边那块的左缘 */
export function wires(box, list) {
  let g = $(':scope>.wires', box);
  if (!g) {
    box.insertAdjacentHTML('afterbegin', '<svg class="wires" aria-hidden="true"></svg>');
    g = $(':scope>.wires', box);
  }
  const o = box.getBoundingClientRect(),
    n = (v) => v.toFixed(1);
  setHTML(
    g,
    list
      .map(({ a, b, cls = '' }) => {
        if (!a || !b) return '';
        const p = a.getBoundingClientRect(),
          q = b.getBoundingClientRect(),
          x1 = p.right - o.left,
          x2 = q.left - o.left - 7;
        if (x2 - x1 < 12) return '';
        const y1 = p.top + p.height / 2 - o.top,
          y2 = q.top + q.height / 2 - o.top,
          k = (x2 - x1) * 0.5;
        return `<g class="${cls}"><path d="M${n(x1)},${n(y1)} C${n(x1 + k)},${n(y1)} ${n(x2 - k)},${n(y2)} ${n(x2)},${n(y2)}"/><polygon points="${n(x2 + 7)},${n(y2)} ${n(x2 - 1)},${n(y2 - 4.5)} ${n(x2 - 1)},${n(y2 + 4.5)}"/></g>`;
      })
      .join(''),
  );
}

/* ---------- 卡住 ---------- */
const go2 = (b, id, t) =>
  `<button data-b="${b.id}" data-go="${id}" title="在白板中查看">${esc(t)}${icon('go')}</button>`;

function srcHTML(b, x) {
  const c = board.state.cards[x.id],
    at = `data-b="${b.id}" data-sid="${esc(x.id)}"`,
    [ic, zh] = SRC[x.k],
    who = x.lane || (c && agentOf(c)),
    btn = (v, i, t, on) =>
      `<button class="btn${on ? ' on' : ''}" ${at} data-sdo="${v}">${i ? icon(i) : ''}${esc(t)}</button>`,
    cur = c && (c.steps || []).find((s) => s.s === 'fail' || s.s === 'run');
  let T = c ? go2(b, c.id, c.title) : '',
    w = '',
    act = '';
  if (x.k === 'ask') {
    w = c.context
      ? `<div class="sx-p">${txt(c, 'context').replace(/<button class="lnk fx".*?<\/button>/g, '')}</div>`
      : '';
    act =
      c.options
        .slice(0, 3)
        .map((o, i) => btn('answer:' + i, o.rec ? 'Star-f' : '', shortT(o.label, 16), o.rec))
        .join('') +
      `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${c.options.length > 3 ? `查看全部 ${c.options.length} 个选项` : '查看详情'}</button>`;
  }
  if (x.k === 'need') {
    w =
      (c.context ? `<div class="sx-p">${para(c.context)}</div>` : '') +
      needHTML(c, true).replace(/data-act="got"/g, `data-b="${b.id}" data-act="got"`);
    act =
      btn('gave', 'check', '已全部提供', true) +
      `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${icon('comment')}无法提供</button>`;
  }
  if (x.k === 'fail') {
    w = `<p class="sx-p">${esc(cur ? `失败步骤「${cur.t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</p>${c.error ? `<pre class="mc"><code>${esc(shortT(c.error, 160))}</code></pre>` : ''}`;
    act =
      btn('retry:1', 'again', '重试', true) +
      btn('retry:skip', 'next', '跳过此步骤') +
      `<button class="btn" data-b="${b.id}" data-todo="${c.id}">${icon('comment')}更换方案</button>`;
  }
  if (x.k === 'quiet') {
    w = `<p class="sx-p">当前步骤「${esc(cur ? cur.t : '开始')}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展</p>`;
    act = btn('nudge:1', 'play', '催办', true) + btn('nudge:again', 'again', '从此步骤重新执行');
  }
  if (x.k === 'paused') {
    w = `<p class="sx-p">暂停于「${esc(cur ? cur.t : '开始')}」</p>`;
    act = btn('resume', 'play', '继续执行', true);
  }
  if (x.k === 'parked') {
    w = '<p class="sx-p">此项已搁置，后续任务相应暂停</p>';
    act = btn('unpark', 'undo', '恢复', true);
  }
  if (x.k === 'ext') {
    w = `<p class="sx-p">${esc(extText(c.ext))}</p>${c.ext.note ? `<div class="sx-p">${para(c.ext.note)}</div>` : ''}`;
    act =
      btn('came', 'check', '已就绪') +
      `<button class="btn" data-b="${b.id}" data-todo2="${c.id}">${icon('comment')}更换方案</button>`;
  }
  if (x.k === 'off') {
    T = `${av(x.lane, false, '', 'asleep')}<span>${esc(nameOf(x.lane))}已暂停</span>`;
    w = '<p class="sx-p">该 agent 已暂停，其排队任务均不执行</p>';
    act = btn('wake', 'play', '恢复执行', true);
  }
  if (x.k === 'loop') {
    const R = x.ids;
    T =
      R.map((id) => `「${esc(what(board.state.cards[id]))}」`).join('等待') +
      `等待「${esc(what(board.state.cards[R[0]]))}」`;
    w = '<p class="sx-p">任务之间形成循环依赖，解除任意一处即可继续</p>';
    act = R.map((id, i) => {
      const y = R[(i + 1) % R.length];
      return `<button class="btn wrap" ${at} data-sdo="cut:${id}:${y}">${icon('unlink')}解除「${esc(what(board.state.cards[id]))}」对「${esc(what(board.state.cards[y]))}」的依赖</button>`;
    }).join('');
  }
  return `<header><span class="kd">${icon(ic)}</span><b>${zh}</b>${who && x.k !== 'off' ? `${av(who, true)}<span>${esc(nameOf(who))}</span>` : ''}${ui.lens.all || app.mode === 'wall' ? `<span class="sx-b">${icon(bIcon(b))}${esc(b.name)}</span>` : ''}${x.at ? `<time>${icon('clock')}${fmtDur(Date.now() - x.at)}</time>` : ''}</header><h3>${T}</h3>${w}<div class="sx-a">${act}${c ? `<button class="btn icon" data-ask="" data-b="${b.id}" data-id="${c.id}" title="提问" data-why="处理前先了解情况">${icon('chat')}</button>` : ''}</div>`;
}

export function lensStuck(host) {
  const rows = each((b) => ({ b, g: graphOf(board.state) })),
    all = rows
      .flatMap(({ b, g }) => g.src.map((x) => ({ b, g, x, key: b.id + '/' + x.id })))
      .sort(
        (p, q) =>
          SRC_RANK[p.x.k] - SRC_RANK[q.x.k] ||
          q.x.solo - p.x.solo ||
          q.x.out.length - p.x.out.length ||
          p.x.at - q.x.at,
      );
  const n = rows.reduce((m, r) => m + r.g.stuck.size, 0),
    main = all.filter((o) => o.x.out.length),
    rest = all.filter((o) => !o.x.out.length),
    norm = rows.flatMap(({ b, g }) => g.normal.map((id) => ({ b, g, id })));
  if (!host._sx) {
    host.innerHTML =
      '<p class="sx-sum ls-x"></p><div class="sx-m"></div><h4 class="sx-h ls-x"></h4><div class="sx-r2"></div><div class="sx-n ls-x"></div>';
    host._sx = 1;
  }
  const [sum, M, h4, R, N] = host.children,
    top = main[0],
    nm = top && inBoard(top.b, () => srcName(board.state, top.x));
  setHTML(
    sum,
    n || all.length
      ? `${n ? `<b>${n}</b> 项任务受阻` : '没有受阻的任务'}${all.length ? `，共 <b>${all.length}</b> 个源头。` : '。'}${top ? `建议优先处理${esc(nm)}，${top.x.solo === top.x.out.length ? `可解除 <b>${top.x.solo}</b> 项阻塞` : top.x.solo ? `影响 ${top.x.out.length} 项任务，其中 <b>${top.x.solo}</b> 项仅受此影响` : `影响 ${top.x.out.length} 项任务，这些任务同时受其他事项影响`}。` : ''}`
      : '',
  );
  keyed(
    M,
    main.map(({ b, x, key }) =>
      inBoard(b, () => {
        const D = [1, 2, 3].map((d) => x.out.filter((o) => o.d === d)),
          far = x.out.filter((o) => o.d > 3).length,
          g = graphOf(board.state);
        const node = (o) => {
          const c = board.state.cards[o.id],
            more = [...(g.roots[o.id] || [])]
              .filter((r) => r !== x.id)
              .map((r) => g.by[r])
              .filter(Boolean),
            a = agentOf(c);
          return `<button class="sn${more.length ? ' also' : ''}" data-b="${b.id}" data-go="${o.id}" data-n="${o.id}" data-p="${o.from}" title="在白板中查看">${a ? av(a, true) : ''}<span><b>${esc(c.title)}</b><small>${more.length ? `另需${esc(srcName(board.state, more[0]))}：${SRC[more[0].k][1]}` : '仅受此影响'}</small></span></button>`;
        };
        return {
          key,
          src:
            b.id +
            '/' +
            (board.state.cards[x.id] ? x.id : x.ids ? x.ids[0] : (board.state.lanes[x.lane] || [])[0] || ''),
          cls: `sx k-${x.k}${ui.lens.cur === x.id ? ' cur' : ''}`,
          html: `<div class="sx-l" data-n="${esc(x.id)}">${srcHTML(b, x)}</div><div class="sx-c">${D.filter(
            (a) => a.length,
          )
            .map(
              (a) =>
                `<div class="sx-d">${a.slice(0, 6).map(node).join('')}${a.length > 6 ? `<span class="sx-more">其余 ${a.length - 6} 项</span>` : ''}</div>`,
            )
            .join('')}${far ? `<div class="sx-d"><span class="sx-more">后续另有 ${far} 项</span></div>` : ''}</div>`,
        };
      }),
    ),
  );
  for (const el of M.children) {
    const L = $('.sx-l', el),
      by = Object.fromEntries($$('.sn', el).map((e) => [e.dataset.n, e]));
    wires(
      el,
      innerWidth < 760
        ? []
        : $$('.sn', el).map((e) => ({
            a: by[e.dataset.p] || L,
            b: e,
            cls: el.classList.contains('k-fail') ? 'bad' : 'hold',
          })),
    );
  }
  h4.hidden = !rest.length;
  setHTML(h4, main.length ? '受阻，但未影响其他任务' : '受阻任务');
  keyed(
    R,
    rest.map(({ b, x, key }) =>
      inBoard(b, () => ({
        key,
        src: b.id + '/' + (board.state.cards[x.id] ? x.id : ''),
        cls: `sx one k-${x.k}${ui.lens.cur === x.id ? ' cur' : ''}`,
        html: `<div class="sx-l">${srcHTML(b, x)}</div>`,
      })),
    ),
  );
  setHTML(
    N,
    norm.length
      ? `<button class="sx-t" data-more="1">${icon(ui.lens.more ? 'upc' : 'down')}正常排队 ${norm.length} 项，无需处理</button>${
          ui.lens.more
            ? `<ul>${norm
                .slice(0, 30)
                .map(({ b, g, id }) =>
                  inBoard(b, () => {
                    const c = board.state.cards[id],
                      w = g.wait[id];
                    return `<li><button data-b="${b.id}" data-go="${id}">${av(agentOf(c), true)}<b>${esc(c.title)}</b><span>等待${w
                      .slice(0, 2)
                      .map((y) => `「${esc(what(board.state.cards[y]))}」`)
                      .join(
                        '、',
                      )}${w.length > 2 ? `等 ${w.length} 项` : ''}，${stateOf(board.state, w[0])}</span></button></li>`;
                  }),
                )
                .join('')}</ul>`
            : ''
        }`
      : '',
  );
  let none1 = $('.sx-none', host);
  if (!all.length !== !!none1) {
    if (none1) none1.remove();
    else {
      none1 = document.createElement('div');
      none1.className = 'sx-none';
      host.insertBefore(none1, N);
    }
  }
  if (!all.length)
    setHTML(
      none1,
      `<div class="td-mates">${scope()
        .flatMap((b) => inBoard(b, () => board.agentIds.map((a) => `<span>${av(a, false, '', 'joy')}</span>`)))
        .slice(0, 7)
        .join('')}</div><h3>没有阻塞</h3><p>各项任务均正常推进</p>`,
    );
  if (ui.lens.cur && !ui.lens.seen) {
    ui.lens.seen = 1;
    const el = $('.sx.cur', host);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
  }
}

/* 在这里直接把源头解开 */
export function stuckDo(b, sid, act) {
  const [k, v, w] = act.split(':');
  let msg = '';
  inBoard(b, () => {
    const g = graphOf(board.state),
      x = g.by[sid],
      n = x ? x.solo : 0,
      c = board.state.cards[sid],
      u0 = board.undo.length;
    if (!x) return;
    if (k === 'answer') {
      userAnswer(sid, +v);
      msg = '已决定';
    }
    if (k === 'gave') {
      gaveNeed(sid);
      msg = '已提供';
    }
    if (k === 'retry') {
      retryTask(sid, v);
      msg = v === 'skip' ? '已跳过' : '已安排重试';
    }
    if (k === 'nudge') {
      nudgeTask(sid, v);
      msg = v === 'again' ? '已从此步骤重新执行' : '已催办';
    }
    if (k === 'resume') {
      resumeTask(sid);
      msg = '已继续';
    }
    if (k === 'unpark') {
      parkTask(sid, false);
      msg = '已恢复';
    }
    if (k === 'came') {
      cameTask(sid);
      msg = '已继续';
    }
    if (k === 'wake') {
      pauseAgent(x.lane);
      msg = nameOf(x.lane) + '已继续';
    }
    if (k === 'cut') {
      const e = Object.values(board.state.edges).find(
        (e) => fruitOf(e) === v && causeOf(e) === w && (e.rel === '依赖' || e.rel === '卡住'),
      );
      if (e) userUnlink(e.id);
      msg = '已解除依赖';
    }
    if (n && ['answer', 'gave', 'came', 'cut', 'wake', 'resume', 'unpark'].includes(k)) msg += `，${n} 项任务可继续`;
    void c;
    void u0;
  });
  app.wallDirty = true;
  renderLens();
  if (msg)
    say(msg, () => {
      undoOn(b);
      if (ui.lens) renderLens();
    });
}
