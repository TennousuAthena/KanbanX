import { oneLine } from '../../core/cards.ts';
import { board, live, nameOf } from '../../core/context.ts';
import { etaOf } from '../../core/eta.ts';
import { SAY_REL, extText, graphOf, openTask, srcName, stateOf, troubleOf } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';
import { MIN, fmtDur, fmtNear } from '../../core/time.ts';
import { esc, shortT } from '../../core/util.ts';
import { kindVar } from '../canvas/minimap.ts';
import { kd } from '../cards/parts.ts';
import { para } from '../cards/old-text.ts';
import { $, $$ } from '../dom.ts';
import { CALM } from '../env.ts';
import { closeLens } from './lens.ts';
import { wires } from './stuck.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';

/* ---------- 来龙去脉 ---------- */
function taleSide(s, id, m, depth) {
  const cols = [],
    got = new Set([id]);
  let cur = [id];
  for (let d = 0; d < depth && cur.length; d++) {
    const by = new Map();
    for (const p of cur)
      for (const { e, id: x } of m[p] || []) {
        if (got.has(x)) continue;
        const o = by.get(x);
        if (o) o.p.push(p);
        else by.set(x, { id: x, e, p: [p] });
      }
    if (!by.size) break;
    by.forEach((_, x) => got.add(x));
    const at = (p) => cur.indexOf(p),
      rank = (x) => {
        const c = s.cards[x.id];
        return troubleOf(s, c) ? 0 : openTask(c) ? 1 : 2;
      };
    const col = [...by.values()].sort(
      (x, y) =>
        (d
          ? x.p.reduce((n, p) => n + at(p), 0) / x.p.length - y.p.reduce((n, p) => n + at(p), 0) / y.p.length
          : rank(x) - rank(y)) || s.cards[y.id].upd - s.cards[x.id].upd,
    );
    cols.push(col);
    cur = col.map((x) => x.id);
  }
  return cols;
}

export function lensTale(host) {
  const id = ui.lens.id,
    c = board.view.cards[id];
  if (!c) {
    closeLens();
    return;
  }
  const g = graphOf(board.view),
    W = host.clientWidth || innerWidth,
    slim = W < 700,
    MAX = 6,
    L = taleSide(board.view, id, g.up, 3),
    R = taleSide(board.view, id, g.down, 3),
    was = {};
  // 放得下几列就摆几列，两边轮着加；一列太窄字就挤坏了
  {
    const room = slim ? 2 : Math.max(2, Math.floor((W - 64 - 330) / 238));
    let l = Math.min(1, L.length),
      r = Math.min(1, R.length);
    while (l + r < room && (l < L.length || r < R.length)) {
      if (l < L.length && (l <= r || r >= R.length)) l++;
      else r++;
    }
    L.length = l;
    R.length = r;
  }
  if (host._id && host._id !== id)
    $$('[data-t]', host).forEach((e) => {
      was[e.dataset.t] = e.getBoundingClientRect();
    });
  const more = (m, x, shown) => (m[x] || []).filter((o) => !shown.has(o.id)).length,
    all = new Set([id, ...L.flat().map((x) => x.id), ...R.flat().map((x) => x.id)]);
  const node = (x, side) => {
    const o = board.view.cards[x.id],
      a = agentOf(o),
      k = troubleOf(board.view, o),
      n = more(side ? g.down : g.up, x.id, all),
      hold = x.p.some((p) =>
        side ? (g.wait[x.id] || []).includes(p) && g.by[p] : (g.wait[p] || []).includes(x.id) && k,
      );
    return `<button class="tn${k ? ' bad' : ''}${hold ? ' hold' : ''}" data-tale="${x.id}" data-t="${x.id}" data-src="${board.id}/${x.id}" data-ps="${x.p.join(' ')}" style="--acc:var(${kindVar(o)})"><small>${icon(kindInfo(o)[0])}${SAY_REL[x.e.rel][side].replace(/本项/, x.p[0] === id ? '本项' : '该项')}</small><b>${esc(o.title || oneLine(o.text, 40))}</b>${openTask(o) || k ? '' : `<p>${esc(oneLine(firstSay(mdPlain(o.look || o.doneLine || o.why || ''))[0], 34))}</p>`}<span>${a ? av(a, true) : ''}${esc(stateOf(board.view, x.id))}${n ? `<em>${side ? '后续' : '上游'}另有 ${n} 张</em>` : ''}</span></button>`;
  };
  const col = (a, side, d) => {
    const key = (side ? 'r' : 'l') + d,
      on = ui.lens.wide && ui.lens.wide[key],
      cut = a.length > MAX + 1 && !on;
    return `<div class="tc ${side ? 'r' : 'l'}">${d ? '' : `<h4>${side ? '影响' : '来源'}</h4>`}${(cut ? a.slice(0, MAX) : a).map((x) => node(x, side)).join('')}${cut ? `<button class="tn-m" data-wide="${key}">其余 ${a.length - MAX} 张</button>` : ''}</div>`;
  };
  const x = g.by[id],
    say =
      c.kind === 'activity' && c.status !== 'done'
        ? c.status === 'failed'
          ? `<div class="sx-p">${esc(shortT(c.error || '执行失败', 120))}</div>`
          : c.ext
            ? `<div class="sx-p">${esc(extText(c.ext))}</div>`
            : `<div class="lv-p"><i style="width:${Math.round((c.progress || 0) * 100)}%"></i></div><div class="lv-m"><b>${Math.round((c.progress || 0) * 100)}%</b><span>${esc(c.stepNote || '')}</span>${etaOf(c) > MIN ? `<span>剩余约 ${fmtDur(etaOf(c))}</span>` : ''}</div>`
        : '';
  const body = c.why || c.context || c.look || c.doneLine || c.sub || c.body || (c.kind === 'note' ? c.text : '');
  setHTML(
    host,
    `<div class="tale${slim ? ' slim' : ''}">${
      slim
        ? ''
        : [...L]
            .reverse()
            .map((a, i) => col(a, 0, L.length - 1 - i))
            .join('')
    }${slim && L[0] ? col(L[0], 0, 0) : ''}<div class="tc mid">${slim ? '' : '<h4>&nbsp;</h4>'}<article class="tm" data-t="${id}" data-src="${board.id}/${id}" style="--acc:var(${kindVar(c)})"><header>${kd(...kindInfo(c))}<b>${kindInfo(c)[1]}</b>${agentOf(c) ? av(agentOf(c), true) + `<span>${esc(nameOf(agentOf(c)))}</span>` : ''}<time>${fmtNear(c.upd)}</time></header><h3>${esc(c.title || oneLine(c.text, 60))}</h3>${say}${body && !say ? `<div class="sx-p">${para(oneLine(body, 220))}</div>` : ''}${
      x && x.out.length
        ? `<p class="tm-h">${icon('卡住')}阻塞 ${x.out.length} 项</p>`
        : (g.wait[id] || []).length
          ? `<p class="tm-h${g.roots[id] ? '' : ' ok'}">${icon('wait')}${
              g.roots[id]
                ? `受阻，源头：${esc(
                    [...g.roots[id]]
                      .slice(0, 2)
                      .map((y) => srcName(board.view, g.by[y]))
                      .join('、'),
                  )}${g.roots[id].size > 2 ? `等 ${g.roots[id].size} 个` : ''}`
                : `待 ${g.wait[id].length} 项完成后开始`
            }</p>`
          : ''
    }<footer><button class="btn" data-go="${id}">${icon('open')}在白板中查看</button>${live() ? `<button class="btn" data-addrel="${id}">${icon('plus')}添加关联</button>` : ''}</footer></article>${L.length || R.length ? '' : note('暂无关联。添加后，agent 执行时将参考关联内容')}</div>${R.map((a, i) => col(a, 1, i)).join('')}</div>`,
  );
  const T = host.firstChild,
    by = {};
  $$('[data-t]', T).forEach((e) => {
    by[e.dataset.t] = e;
  });
  const draw = () =>
    wires(
      T,
      slim
        ? []
        : $$('.tn', T).flatMap((e) =>
            e.dataset.ps.split(' ').map((p) => ({
              a: e.closest('.l') ? e : by[p],
              b: e.closest('.l') ? by[p] : e,
              cls: e.classList.contains('hold') ? 'hold' : '',
            })),
          ),
    );
  draw();
  if (host._id && host._id !== id && !CALM) {
    // 换了中心：都从原来的位置滑过去
    $$('[data-t]', T).forEach((e) => {
      const a = was[e.dataset.t],
        z = e.getBoundingClientRect();
      e.animate(
        a
          ? [
              {
                transform: `translate(${(a.left - z.left).toFixed(0)}px,${(a.top - z.top).toFixed(0)}px)`,
                opacity: 0.7,
              },
              { transform: 'none', opacity: 1 },
            ]
          : [
              { opacity: 0, transform: 'scale(.96)' },
              { opacity: 1, transform: 'none' },
            ],
        { duration: a ? 380 : 260, delay: a ? 0 : 120, easing: 'cubic-bezier(.2,.85,.25,1)', fill: 'backwards' },
      );
    });
    const w = $('.wires', T);
    w.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 460 });
  }
  host._id = id;
}
