import { userEdit } from '../../core/actions.ts';
import { app, board, live } from '../../core/context.ts';
import { nh } from '../../core/layout.ts';
import { noteW } from '../../core/sizes.ts';
import { clamp } from '../../core/util.ts';
import { CAM, camForCard, flyTo, focusCard, inView } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { $, $$, vpRect } from '../dom.ts';
import { relayout, renderAll } from '../main/loop.ts';
import { finishNote, noteKey, seeEdit } from '../notes/edit.ts';
import { openMedia } from '../notes/viewer.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { say, sayStale } from '../ui/toast.ts';
import { canEdit, Draft, original } from './draft.svelte.ts';
import { placeNew } from './new.ts';
import { flushSync } from 'svelte';

/* ---------- 就地编辑：打开、收下、放弃，以及表单里的按键。有哪些栏、写到哪了，在 draft.svelte.ts ---------- */
export const autosize = (t) => {
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 2 + 'px';
};

export function sizeEdit() {
  const el = board.edit && board.els[board.edit.id];
  if (!el) return;
  board.natural[board.edit.id] = board.heights[board.edit.id] = el.offsetHeight;
  board.needLayout = true;
}

function focusField(el, f?) {
  const t =
    (f && (el.querySelector(`[data-ef="${f}"]`) || el.querySelector(`[data-el="${f}"] .er:not(.locked) textarea`))) ||
    el.querySelector('textarea:not([readonly])');
  if (t) {
    t.focus({ preventScroll: true });
    t.setSelectionRange(t.value.length, t.value.length);
  }
}

/* 字太小就放大来写。卡片尽量留在屏幕上原来的地方：在哪里点的，就在哪里写；只有贴着边放不下时才往里挪 */
function nearEdit(id) {
  if (app.inBack || !board.pos[id]) return;
  const p = board.pos[id],
    r = vpRect(),
    { z } = camForCard(id),
    note =
      id === 'new' ? board.fresh && board.fresh.card.kind === 'note' : (board.state.cards[id] || {}).kind === 'note',
    wide = r.width > 620;
  const w = Math.max(p.w * z, note ? Math.min(380, r.width - 28) : 0),
    h = nh(id) * z + (note ? 66 : 0),
    L = wide ? 88 : 14,
    T = 64,
    R = r.width - 14 - w,
    D = r.height - (wide ? 76 : 70) - h;
  if (ui.lens || app.mode === 'wall' || R < L || D < T) {
    focusCard(id, false);
    return;
  }
  const x = clamp((p.x + p.w / 2) * CAM.z + CAM.x - (p.w * z) / 2, L, R);
  let y = clamp((p.y + 30) * CAM.z + CAM.y - 30 * z, T, D);
  const m = $('#minimap'),
    mm = m && m.getBoundingClientRect();
  if (mm && mm.width && x + w > mm.left - r.left - 12 && y + h > mm.top - r.top - 12)
    y = Math.max(T, mm.top - r.top - 12 - h); // 右下角别压在小地图下面
  flyTo({ z, x: x - p.x * z, y: y - p.y * z }, 260, { zoom: true });
}

export function startEdit(id, field?) {
  if (/^media:/.test(field || '')) {
    openMedia(id, field.slice(6));
    return;
  } // 双击便签上的图：看大图
  if (!live()) {
    say('回放期间无法编辑');
    return;
  }
  if (board.edit) {
    if (board.edit.id === id) return;
    commitEdit();
  }
  const c = id === 'new' ? board.fresh && board.fresh.card : board.state.cards[id];
  if (!c || !canEdit(c)) return;
  closePop();
  sayStale();
  if (id !== 'new') reveal(id);
  const orig = original(c);
  board.edit = {
    id,
    kind: c.kind,
    orig,
    ...(c.kind === 'note'
      ? { media: [...(c.media || [])], tone: c.tone || '', w: noteW(c) }
      : { form: new Draft(c, orig) }),
  }; // 附件和颜色先攒着，写完一起存
  board.sel = id === 'new' ? null : id;
  renderAll();
  const el = board.els[id];
  $$('textarea', el).forEach(autosize);
  sizeEdit();
  relayout();
  if (id === 'new' && !board.vis.new && board.pos.new) board.vis.new = { x: board.pos.new.x, y: board.pos.new.y };
  if (CAM.z < 0.85 || !inView(id, 60)) nearEdit(id);
  focusField(el, field);
  if (c.kind === 'note') {
    const t = $('textarea', el);
    if (t) t.scrollTop = t.scrollHeight;
    seeEdit();
  }
}

/* 表单还没画出来，或者卡片已经不在画面上：没有可存的，别卡在这里 */
const drawn = (el) => !!el && !!el.querySelector('[data-ef],[data-el]');

export function commitEdit() {
  if (!board.edit) return;
  const E = board.edit,
    { id, form } = E,
    el = board.els[id],
    n = board.fresh,
    c = id === 'new' ? n && n.card : board.state.cards[id],
    on = drawn(el) && !!c,
    text = on && !form ? $('[data-ef="text"]', el).value.trim() : '',
    vals = on && form ? form.read() : null;
  board.edit = null;
  board.fresh = null;
  scheduleRender();
  if (document.activeElement && el && el.contains(document.activeElement)) (document.activeElement as any).blur();
  if (on && !form && c.kind === 'note') finishNote(E, c, text);
  if (!vals) return;
  const main = vals.title;
  if (id === 'new') {
    if (main) placeNew(n, vals);
    return;
  }
  if (!main) {
    say('请填写标题');
    return;
  }
  const patch = form.patch(vals);
  if (!Object.keys(patch).length) return;
  userEdit(id, patch);
  say('已保存', true);
}

/* Esc：没改就关；改过就问一句，再按一次才放弃 */
export function cancelEdit(force?) {
  if (!board.edit) return;
  if (board.edit.kind === 'note' && !force) {
    commitEdit();
    return;
  } // 便签没有“放弃”：写了就留着，不要可以撤销
  const { id, form } = board.edit,
    c = id === 'new' ? board.fresh.card : board.state.cards[id];
  if (!force && form && !form.asked && c && drawn(board.els[id]) && Object.keys(form.patch()).length) {
    form.asked = true;
    return;
  }
  board.edit = null;
  board.fresh = null;
  scheduleRender();
}

/* 页面上的一行，对应草稿里的哪一栏、第几行 */
function rowAt(row: Element) {
  const list = row.closest<HTMLElement>('[data-el]');
  return { list, f: board.edit.form.field(list.dataset.el), i: $$('.er', list).indexOf(row) };
}

/* 改了草稿，马上画出来，接着量高度 */
function redo(fn: () => void) {
  fn();
  flushSync();
  sizeEdit();
}

function addRow(list, at) {
  redo(() => board.edit.form.field(list.dataset.el).insert(at));
  const row = $$('.er', list)[at];
  $$('textarea', row).forEach(autosize);
  sizeEdit();
  focusField(row);
}

export function editClick(b) {
  const k = b.dataset.ed,
    form = board.edit && board.edit.form;
  if (k === 'save') commitEdit();
  if (k === 'cancel' || k === 'drop') cancelEdit(true);
  if (!form) return;
  if (k === 'held') {
    redo(() => (form.field(b.closest('.ef').dataset.el).held = 0));
    $$('textarea', board.els[board.edit.id]).forEach(autosize);
    sizeEdit();
  }
  if (k === 'rm') {
    const { f, i } = rowAt(b.closest('.er'));
    redo(() => f.remove(i));
  }
  if (k === 'add') {
    const list = b.closest('[data-el]');
    addRow(list, $$('.er', list).length);
  }
  if (k === 'who' && board.fresh) {
    // 新任务换人做：卡片直接滑到那条线上
    board.fresh.card.lane = board.fresh.card.agent = form.who = b.dataset.v;
    board.fresh.pos = null;
    relayout();
    focusCard('new', false);
  }
}

export function editKey(e) {
  const t = e.target;
  if (!board.edit || t.tagName !== 'TEXTAREA' || e.isComposing || e.keyCode === 229) return;
  if (board.edit.kind === 'note' && noteKey(e)) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    cancelEdit();
    return;
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    commitEdit();
    return;
  }
  const row = t.closest('.er');
  if (e.key === 'Enter' && !e.shiftKey) {
    if (row) {
      e.preventDefault();
      const two = $$('textarea', row);
      if (two.length === 2 && t === two[0]) two[1].focus({ preventScroll: true });
      else {
        const { list, i } = rowAt(row);
        addRow(list, i + 1);
      }
    } else if (t.classList.contains('line')) {
      e.preventDefault();
      commitEdit();
    }
  } else if (e.key === 'Backspace' && row && $$('textarea', row).every((x) => !x.value)) {
    e.preventDefault();
    const p = row.previousElementSibling,
      { f, i } = rowAt(row);
    redo(() => f.remove(i));
    focusField(p && p.classList.contains('er') && !p.classList.contains('locked') ? p : board.els[board.edit.id]);
  }
}

/* 拖动步骤换顺序；做完的步骤锁在最前面 */
export function gripDown(e, grip) {
  const row = grip.closest('.er'),
    { list, f, i } = rowAt(row),
    form = board.edit.form,
    me = f.rows[i];
  if (me.lock) return;
  e.preventDefault();
  form.moving = me.id;
  const put = (to: number) => {
    const on = document.activeElement as HTMLElement;
    f.move(f.rows.indexOf(me), to);
    flushSync();
    if (on !== document.activeElement && on.isConnected) on.focus({ preventScroll: true }); // 换位置时光标别丢
  };
  const mv = (ev) => {
    for (const r of $$('.er:not(.locked)', list)) {
      if (r === row) continue;
      const b = r.getBoundingClientRect(),
        mid = b.top + b.height / 2,
        all = $$('.er', list),
        at = all.indexOf(r),
        below = at > all.indexOf(row);
      if (below && ev.clientY > mid) put(at);
      else if (!below && ev.clientY < mid) {
        put(at);
        break;
      }
    }
  };
  const up = () => {
    form.moving = 0;
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}
