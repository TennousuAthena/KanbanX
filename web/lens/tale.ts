import type { State } from '../../core/types.ts';
import Tale from './Tale.svelte';
import { oneLine } from '../../core/cards.ts';
import { board, live } from '../../core/context.ts';
import { etaOf } from '../../core/eta.ts';
import { extText, graphOf, openTask, SAY_REL, srcName, stateOf, troubleOf } from '../../core/graph.ts';
import { kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';
import { fmtDur, fmtNear, MIN } from '../../core/time.ts';
import { shortT } from '../../core/util.ts';
import { kindVar } from '../canvas/minimap.ts';
import { para } from '../cards/text.ts';
import { $, $$ } from '../dom.ts';
import { CALM } from '../env.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { closeLens } from './lens.ts';
import { wires } from './wires.ts';

/* ---------- 上下游：以一张卡为中心，左边是它的由来，右边是它牵动的，点哪张就换哪张当中心 ---------- */
function taleSide(s: State, id, m, depth) {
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

export type TaleNode = {
  id: string;
  src: string;
  ps: string;
  c: string;
  bad: boolean;
  hold: boolean;
  ic: string;
  rel: string;
  t: string;
  say: boolean;
  d: string;
  who: AvatarView | null;
  st: string;
  more: number;
};
export type TaleCol = { key: string; side: 0 | 1; first: boolean; list: TaleNode[]; more: number };
export type TaleView = { slim: boolean; left: TaleCol[]; mid: ReturnType<typeof middle>; right: TaleCol[] };

/* 中间那张：是什么、眼下怎样、卡着谁 */
function middle(id, c, g, none: boolean) {
  const s = board.view,
    a = agentOf(c),
    pct = Math.round((c.progress || 0) * 100),
    eta = etaOf(c),
    body = c.why || c.context || c.look || c.doneLine || c.sub || c.body || (c.kind === 'note' ? c.text : ''),
    busy = c.kind === 'activity' && c.status !== 'done',
    x = g.by[id],
    wait = g.wait[id] || [],
    roots = g.roots[id];
  return {
    id: id as string,
    src: (board.id + '/' + id) as string,
    c: kindVar(c) as string,
    ic: kindInfo(c)[0] as string,
    ok: (kindInfo(c)[2] || '') as string,
    zh: kindInfo(c)[1] as string,
    who: a ? avatar(a, true) : null,
    at: fmtNear(c.upd) as string,
    t: (c.title || oneLine(c.text, 60)) as string,
    say: (busy && c.status === 'failed'
      ? shortT(c.error || '执行失败', 120)
      : busy && c.ext
        ? extText(c.ext)
        : '') as string,
    run:
      busy && c.status !== 'failed' && !c.ext
        ? { pct, note: (c.stepNote || '') as string, left: eta > MIN ? `剩余约 ${fmtDur(eta)}` : '' }
        : null,
    body: body && !busy ? para(oneLine(body, 220)) : null,
    hint:
      x && x.out.length
        ? { ic: '卡住', t: `阻塞 ${x.out.length} 项`, ok: false }
        : wait.length
          ? {
              ic: 'wait',
              t: roots
                ? `受阻，源头：${[...roots]
                    .slice(0, 2)
                    .map((y) => srcName(s, g.by[y]))
                    .join('、')}${roots.size > 2 ? `等 ${roots.size} 个` : ''}`
                : `待 ${wait.length} 项完成后开始`,
              ok: !roots,
            }
          : null,
    link: live(),
    none,
  };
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
  const all = new Set([id, ...L.flat().map((x) => x.id), ...R.flat().map((x) => x.id)]),
    node = (x, side): TaleNode => {
      const o = board.view.cards[x.id],
        a = agentOf(o),
        k = troubleOf(board.view, o);
      return {
        id: x.id,
        src: board.id + '/' + x.id,
        ps: x.p.join(' '),
        c: kindVar(o),
        bad: !!k,
        hold: x.p.some((p) =>
          side ? (g.wait[x.id] || []).includes(p) && g.by[p] : (g.wait[p] || []).includes(x.id) && k,
        ),
        ic: kindInfo(o)[0],
        rel: SAY_REL[x.e.rel][side].replace(/本项/, x.p[0] === id ? '本项' : '该项'),
        t: o.title || oneLine(o.text, 40),
        d: openTask(o) || k ? '' : oneLine(firstSay(mdPlain(o.look || o.doneLine || o.why || ''))[0], 34),
        say: !openTask(o) && !k,
        who: a ? avatar(a, true) : null,
        st: stateOf(board.view, x.id),
        more: ((side ? g.down : g.up)[x.id] || []).filter((o) => !all.has(o.id)).length,
      };
    },
    col = (a, side, d): TaleCol => {
      const key = (side ? 'r' : 'l') + d,
        cut = a.length > MAX + 1 && !(ui.lens.wide && ui.lens.wide[key]);
      return {
        key,
        side,
        first: !d,
        list: (cut ? a.slice(0, MAX) : a).map((x) => node(x, side)),
        more: cut ? a.length - MAX : 0,
      };
    },
    left = (slim ? L.slice(0, 1) : L).map((a, i) => col(a, 0, i)).reverse();
  show(host, Tale, { slim, left, mid: middle(id, c, g, !L.length && !R.length), right: R.map((a, i) => col(a, 1, i)) });
  const T = $('.tale', host),
    by = Object.fromEntries($$('[data-t]', T).map((e) => [e.dataset.t, e]));
  wires([
    {
      svg: $('.wires', T),
      list: slim
        ? []
        : $$('.tn', T).flatMap((e) =>
            e.dataset.ps.split(' ').map((p) => ({
              a: e.closest('.l') ? e : by[p],
              b: e.closest('.l') ? by[p] : e,
              cls: e.classList.contains('hold') ? 'hold' : '',
            })),
          ),
    },
  ]);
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
