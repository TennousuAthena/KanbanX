import { allBoards, app, board, inBoard, panelProjects, shelved } from '../../core/context.ts';
import { bIcon, guessIcon, pIcon } from '../../core/icons.ts';
import { pending } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { stanceOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { STANCE } from '../../core/stance.ts';
import { threadsOf } from '../../core/threads.ts';
import { availablePanels } from '../../core/panels.ts';
import { localArchives } from '../panels/archives.ts';
import { clamp, shortT } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { kindVar } from '../canvas/minimap.ts';
import { $, $$ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closePop } from '../popover/pop.ts';
import { peekTop } from '../main/bars.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';
import { freshen } from './make.ts';
import { TPL, unshelve } from './manage.ts';
import { paintThumb, renaming } from './paint.ts';
import { switchTo } from './switch.ts';
import Switcher from './Switcher.svelte';

let THUMB_IO: IntersectionObserver | null = null;

function disconnectThumbs() {
  if (THUMB_IO) {
    THUMB_IO.disconnect();
    THUMB_IO = null;
  }
}

export function openSwitch(tpl?) {
  if (ui.switcher) {
    closeSwitch();
    return;
  }
  if (board.edit) commitEdit();
  closePop();
  freshen();
  ui.switcher = { q: '', cur: board.id, tpl: tpl || null };
  peekTop();
  const el = $('#switch');
  el.hidden = false;
  $('#btn-switch').classList.add('on');
  renderSwitch();
  if (!CALM) {
    el.animate(
      [
        { opacity: 0, transform: 'translateY(-10px) scale(.965)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 210, easing: 'cubic-bezier(.2,.9,.3,1.1)' },
    );
    const items = $$('.sw-b', el);
    if (items.length <= 12)
      items.forEach((x, i) =>
        x.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, delay: 30 + i * 24, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
        ),
      );
  }
  $('#sw-q').focus({ preventScroll: true });
}

export function closeSwitch() {
  if (!ui.switcher) return;
  disconnectThumbs();
  ui.switcher = null;
  const el = $('#switch');
  el.hidden = true;
  clear(el);
  $('#btn-switch').classList.remove('on');
}

/* 一段字里命中的那几个字 */
export type Mark = { a: string; m: string; z: string };
type Tag = { ic: string; t: string };
export type SwitchView = {
  multiPanel: boolean;
  stance: Tag | null;
  projects: {
    id: string;
    c: string;
    ic: string;
    t: string;
    tpl: Tag[];
    boards: { id: string; ic: string; t: string; n: number; here: boolean }[];
  }[];
  shelf: ReturnType<typeof localArchives>;
  hits: { key: string; c: string; ic: string; t: Mark; d: Mark | null; from: Tag }[];
  nHits: number;
};
function switchView(q: string): SwitchView {
  const st = STANCE[stanceOf(board.state)],
    found = cardHits(q);
  return {
    multiPanel: availablePanels(app.panels).length > 1,
    stance: app.mode === 'board' ? { ic: st[1], t: st[0] } : null,
    projects: panelProjects()
      .map((p) => ({
        id: p.id,
        c: p.color,
        ic: pIcon(p),
        t: p.name,
        tpl: ui.switcher.tpl === p.id ? Object.keys(TPL).map((t) => ({ ic: guessIcon(t, 'Kanban'), t })) : [],
        boards: p.boards
          .map((id) => app.boards[id])
          .filter((b) => b && (!q || (p.name + b.name).toLowerCase().includes(q)))
          .map((b) => ({
            id: b.id,
            ic: bIcon(b),
            t: b.name,
            n: pending(b),
            here: b === board && app.mode === 'board',
          })),
      }))
      .filter((p) => !q || p.boards.length),
    shelf: localArchives(q),
    hits: found.list,
    nHits: found.n,
  };
}

function observeThumbs(el: Element) {
  disconnectThumbs();
  const root = $('.sw-list', el);
  const cvs = $$('.sw-b canvas', el);
  if (!cvs.length) return;
  if (typeof IntersectionObserver === 'undefined' || cvs.length <= 9) {
    for (let i = 0; i < cvs.length; i++) {
      const cv = cvs[i];
      paintThumb(cv, app.boards[cv.parentNode.dataset.swb]);
    }
    return;
  }
  THUMB_IO = new IntersectionObserver(
    (entries) => {
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e.isIntersecting) continue;
        const cv = e.target as any;
        THUMB_IO?.unobserve(cv);
        paintThumb(cv, app.boards[cv.parentNode.dataset.swb]);
      }
    },
    { root: root || null, rootMargin: '120px' },
  );
  for (let i = 0; i < cvs.length; i++) THUMB_IO.observe(cvs[i]);
}

export function renderSwitch() {
  const el = $('#switch');
  if (!ui.switcher || renaming(el)) return;
  const m = switchView(ui.switcher.q.trim().toLowerCase()),
    shown = [...m.projects.flatMap((p) => p.boards.map((b) => b.id)), ...m.hits.map((x) => x.key)];
  show(el, Switcher, m);
  if (!shown.includes(ui.switcher.cur)) ui.switcher.cur = shown[0] || null;
  observeThumbs(el);
  markSwitch();
}

const swItems = () => $$('.sw-b, .sw-c');

const swKey = (x) => (x.dataset.swb && x.classList.contains('sw-b') ? x.dataset.swb : x.dataset.hit);

const markSwitch = () => swItems().forEach((x) => x.classList.toggle('cur', swKey(x) === ui.switcher.cur));

/* 按看板缓存小写搜索文本索引，避免每次敲字重复 mdPlain() */
function searchIdxOf(b: any) {
  const rev = (b.state && b.state._rev) || 0;
  if (b._searchIdx && b._searchIdx.rev === rev) return b._searchIdx.items;
  const items = inBoard(b, () =>
    Object.values<any>(board.state.cards).map((c) => {
      const T = c.title || mdPlain(c.text);
      const fields = [c.why, c.body, c.sub, c.look, c.doneLine, c.context, c.crit, c.summary, c.text];
      const lists = [...(c.rejected || []), ...(c.steps || []).map((s) => s.t), ...(c.files || [])];
      const names = (c.media || []).map((m) => m.name || '');
      const said = threadsOf(board.state, c.id).flatMap((t) => t.msgs.map((m) => mdPlain(m.text)));
      const more = [...[...fields, ...lists].filter(Boolean).map(mdPlain), ...names, ...said];
      return {
        c,
        T,
        tLow: T.toLowerCase(),
        more,
        mLow: more.map((s) => s.toLowerCase()),
      };
    }),
  );
  b._searchIdx = { rev, items };
  return items;
}

/* 搜卡片：标题、理由、结论、评论都算，收着的也找得到；当前看板的排前面 */
function cardHits(q: string): { list: SwitchView['hits']; n: number } {
  if (!q) return { list: [], n: 0 };
  const out = [];
  for (const b of [...allBoards(), ...shelved()]) {
    const idx = searchIdxOf(b);
    const near = b === board ? 0 : app.shelf[b.id] ? 0.8 : 0.5;
    for (let k = 0; k < idx.length; k++) {
      const it = idx[k];
      const i = it.tLow.indexOf(q);
      let more = '';
      if (i < 0) {
        const j = it.mLow.findIndex((s) => s.includes(q));
        if (j < 0) continue;
        more = it.more[j];
      }
      out.push({ b, c: it.c, T: it.T, more, rank: (i === 0 ? 0 : i > 0 ? 1 : 2) + near });
    }
  }
  const mark = (s: string): Mark => {
      const i = s.toLowerCase().indexOf(q);
      return i < 0
        ? { a: s, m: '', z: '' }
        : { a: s.slice(0, i), m: s.slice(i, i + q.length), z: s.slice(i + q.length) };
    },
    around = (s: string) => {
      const a = Math.max(0, s.toLowerCase().indexOf(q) - 12);
      return mark((a ? '…' : '') + s.slice(a, a + 40));
    };
  return {
    n: out.length,
    list: out
      .sort((x, y) => x.rank - y.rank || y.c.upd - x.c.upd)
      .slice(0, 12)
      .map(({ b, c, T, more }) => ({
        key: b.id + '/' + c.id,
        c: kindVar(c),
        ic: kindInfo(c)[0],
        t: mark(shortT(T, 34)),
        d: more ? around(more) : null,
        from: { ic: app.shelf[b.id] ? 'park' : bIcon(b), t: b.name },
      })),
  };
}

export const goHit = (k) => {
  const [bid, id] = k.split('/');
  closeSwitch();
  if (app.shelf[bid])
    unshelve(bid, () => {
      if (id) focusCard(id);
    });
  else if (app.boards[bid]) switchTo(app.boards[bid], id ? { card: id } : {});
};

export function moveSwitch(dx, dy) {
  const a = swItems(),
    i = a.findIndex((x) => swKey(x) === ui.switcher.cur);
  if (!a.length) return;
  let to = a[clamp(i + dx, 0, a.length - 1)];
  if (dy && a[i]) {
    const c = a[i].getBoundingClientRect(),
      far = a
        .map((x): { x: any; r: DOMRect; d?: number } => ({ x, r: x.getBoundingClientRect() }))
        .filter((o) => (dy > 0 ? o.r.top > c.top + 20 : o.r.top < c.top - 20));
    to = far.length
      ? far.reduce((m, o) => {
          const d = Math.abs(o.r.top - c.top) * 4 + Math.abs(o.r.left - c.left);
          return !m || d < m.d ? { ...o, d } : m;
        }, null).x
      : a[i];
  }
  ui.switcher.cur = swKey(to);
  markSwitch();
  to.scrollIntoView({ block: 'nearest' });
}
