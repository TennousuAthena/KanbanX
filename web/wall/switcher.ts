import { allBoards, app, board, inBoard, shelved } from '../../core/context.ts';
import { bIcon, guessIcon, icon, pIcon } from '../../core/icons.ts';
import { pending } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { stanceOf } from '../../core/lookup.ts';
import { mdPlain } from '../../core/md.ts';
import { STANCE } from '../../core/stance.ts';
import { threadsOf } from '../../core/threads.ts';
import { agoZh } from '../../core/time.ts';
import { clamp, esc, shortT } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { kindVar } from '../canvas/minimap.ts';
import { $, $$ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closePop } from '../popover/pop.ts';
import { none } from '../sidebar/inbox.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { freshen } from './make.ts';
import { TPL, unshelve } from './manage.ts';
import { paintThumb, renaming } from './paint.ts';
import { switchTo } from './switch.ts';

export function openSwitch(tpl) {
  if (ui.switcher) {
    closeSwitch();
    return;
  }
  if (board.edit) commitEdit();
  closePop();
  freshen();
  ui.switcher = { q: '', cur: board.id, tpl: tpl || null };
  const el = $('#switch');
  el.innerHTML = `<div class="sw-top">${icon('find')}<input id="sw-q" placeholder="搜索看板、卡片、评论" autocomplete="off">${app.mode === 'board' ? `<button class="btn sw-st" data-sw="st" title="关注级别">${icon(STANCE[stanceOf(board.state)][1])}${STANCE[stanceOf(board.state)][0]}</button>` : ''}<button class="btn icon" data-sw="wall" title="全部看板">${icon('wall')}</button></div><div class="sw-list"></div><button class="sw-np" data-sw="proj">${icon('plus')}项目</button>`;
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
    $$('.sw-b', el).forEach((x, i) =>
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
  ui.switcher = null;
  const el = $('#switch');
  el.hidden = true;
  el.innerHTML = '';
  $('#btn-switch').classList.remove('on');
}

export function renderSwitch() {
  const list = $('.sw-list');
  if (!ui.switcher || !list || renaming(list)) return;
  const q = ui.switcher.q.trim().toLowerCase(),
    hit = (p, b) => !q || (p.name + b.name).toLowerCase().includes(q),
    shown = [];
  setHTML(
    list,
    app.projects
      .map((p) => {
        const bs = p.boards.map((id) => app.boards[id]).filter((b) => hit(p, b));
        if (q && !bs.length) return '';
        shown.push(...bs.map((b) => b.id));
        return (
          `<section><h4><span style="color:${p.color}">${solid(pIcon(p))}</span><span data-swp="${p.id}">${esc(p.name)}</span><button class="mini" data-sw="tpl" data-p="${p.id}" title="新看板">${icon('plus')}</button></h4>` +
          (ui.switcher.tpl === p.id
            ? `<div class="sw-tpl">${Object.keys(TPL)
                .map(
                  (t) =>
                    `<button data-sw="new" data-p="${p.id}" data-t="${t}">${icon(guessIcon(t, 'Kanban'))}${t}</button>`,
                )
                .join('')}</div>`
            : '') +
          `<div class="sw-grid">${bs
            .map((b) => {
              const n = pending(b);
              return `<div class="sw-b${b === board && app.mode === 'board' ? ' here' : ''}" data-sw="go" data-swb="${b.id}" style="--pc:${p.color}"><canvas></canvas><span class="sw-nm">${icon(bIcon(b))}<span>${esc(b.name)}</span></span>${n ? `<em>${n}</em>` : ''}<span class="sw-x"><button class="mini" data-sw="ren" data-swb="${b.id}" title="重命名">${icon('edit')}</button><button class="mini" data-sw="del" data-swb="${b.id}" title="删除">${icon('trash')}</button></span></div>`;
            })
            .join('')}</div></section>`
        );
      })
      .join('') +
      shelfHits(q) +
      cardHits(q, shown) || none('find', '未找到') + note('请更换关键词。支持搜索标题、理由和评论内容'),
  );
  if (!shown.includes(ui.switcher.cur)) ui.switcher.cur = shown[0] || null;
  $$('.sw-b canvas', list).forEach((x) => paintThumb(x, app.boards[x.parentNode.dataset.swb]));
  markSwitch();
}

/* 收起来的也列在这里 */
function shelfHits(q) {
  const a = Object.values(app.shelf)
    .filter((x) => !q || x.b.name.toLowerCase().includes(q))
    .sort((x, y) => y.t - x.t);
  return a.length
    ? `<section><h4>${icon('park')}已归档</h4><div class="sw-sh">${a.map(({ b, t }) => `<button data-shelf="${b.id}">${icon(bIcon(b))}<span>${esc(b.name)}</span><small>${agoZh(t)}归档</small></button>`).join('')}</div></section>`
    : '';
}

const swItems = () => $$('.sw-b, .sw-c');

const swKey = (x) => (x.dataset.swb && x.classList.contains('sw-b') ? x.dataset.swb : x.dataset.hit);

const markSwitch = () => swItems().forEach((x) => x.classList.toggle('cur', swKey(x) === ui.switcher.cur));

/* 搜卡片：标题、理由、结论、评论都算，收着的也找得到；当前看板的排前面 */
function cardHits(q, shown) {
  if (!q) return '';
  const out = [];
  for (const b of [...allBoards(), ...shelved()])
    inBoard(b, () => {
      for (const id in board.state.cards) {
        const c = board.state.cards[id],
          T = c.title || mdPlain(c.text),
          more = [
            c.why,
            c.body,
            c.sub,
            c.look,
            c.doneLine,
            c.context,
            c.crit,
            c.summary,
            c.text,
            ...(c.rejected || []),
            ...(c.steps || []).map((s) => s.t),
            ...(c.files || []),
          ]
            .filter(Boolean)
            .map(mdPlain)
            .concat((c.media || []).map((m) => m.name || '')),
          said = threadsOf(board.state, id).flatMap((t) => t.msgs.map((m) => mdPlain(m.text)));
        const i = T.toLowerCase().indexOf(q),
          m = i < 0 ? [...more, ...said].find((x) => x.toLowerCase().includes(q)) : '';
        if (i < 0 && !m) continue;
        out.push({
          b,
          c,
          T,
          m,
          k: kindInfo(c)[0],
          r: (i === 0 ? 0 : i > 0 ? 1 : 2) + (b === board ? 0 : app.shelf[b.id] ? 0.8 : 0.5),
          at: c.upd,
        });
      }
    });
  if (!out.length) return '';
  const hl = (s) => {
      const i = s.toLowerCase().indexOf(q);
      return i < 0
        ? esc(s)
        : esc(s.slice(0, i)) + `<mark>${esc(s.slice(i, i + q.length))}</mark>` + esc(s.slice(i + q.length));
    },
    around = (s) => {
      const i = s.toLowerCase().indexOf(q),
        a = Math.max(0, i - 12);
      return hl((a ? '…' : '') + s.slice(a, a + 40));
    };
  const a = out.sort((x, y) => x.r - y.r || y.at - x.at).slice(0, 12);
  shown.push(...a.map((x) => x.b.id + '/' + x.c.id));
  return `<section><h4>${icon('find')}卡片<em>${out.length}</em></h4>${a.map((x) => `<button class="sw-c" data-hit="${x.b.id}/${x.c.id}"><span style="color:var(${kindVar(x.c)})">${icon(x.k)}</span><span><b>${hl(shortT(x.T, 34))}</b>${x.m ? `<small>${around(x.m)}</small>` : ''}</span><em>${icon(app.shelf[x.b.id] ? 'park' : bIcon(x.b))}${esc(x.b.name)}</em></button>`).join('')}${out.length > 12 ? `<p class="sw-more">其余 ${out.length - 12} 张未显示，请输入更具体的关键词</p>` : ''}</section>`;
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
        .map((x) => ({ x, r: x.getBoundingClientRect() }))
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
