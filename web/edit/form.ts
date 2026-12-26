import { userEdit } from '../../core/actions.ts';
import { app, board, live } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { nh } from '../../core/layout.ts';
import { noteW } from '../../core/sizes.ts';
import { clamp, clone, esc, same, shortT, uid } from '../../core/util.ts';
import { CAM, camForCard, flyTo, focusCard, inView } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { reveal } from '../canvas/folds.ts';
import { kd } from '../cards/parts.ts';
import { $, $$, vpRect } from '../dom.ts';
import { placeNew } from './new.ts';
import { relayout, renderAll } from '../main/loop.ts';
import { av } from '../mates/face.ts';
import { finishNote, noteKey, seeEdit } from '../notes/edit.ts';
import { noteEditHTML } from '../notes/note.ts';
import { openMedia } from '../notes/viewer.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { say, sayStale } from '../ui/toast.ts';

/* ---------- 就地编辑：每类卡能改哪些字段 ---------- */
const FORM = {
  goal: [
    ['title', '目标', 'line'],
    ['body', '说明', 'area'],
    ['crit', '标准', 'area'],
  ],
  constraint: [
    ['title', '约束', 'line'],
    ['why', '理由', 'area'],
  ],
  decision: [
    ['title', '决策', 'line'],
    ['why', '理由', 'area'],
    ['rejected', '未选', 'list'],
  ],
  question: [
    ['title', '问题', 'line'],
    ['context', '背景', 'area'],
    ['options', '选项', 'opts'],
  ],
  assumption: [
    ['title', '假设', 'line'],
    ['why', '理由', 'area'],
  ],
  activity: [
    ['title', '任务', 'line'],
    ['steps', '步骤', 'steps'],
  ],
  plan: [
    ['title', '任务', 'line'],
    ['sub', '备注', 'area'],
    ['steps', '步骤', 'steps'],
  ],
  result: [
    ['title', '标题', 'line'],
    ['look', '重点', 'area'],
  ], // 数字和图是 agent 量出来的，不能手改，只能评论
  note: [['text', '', 'area']],
};

const isText = (t) => t === 'line' || t === 'area';

function formValues(c) {
  const o = {};
  for (const [f, , t] of FORM[c.kind]) o[f] = isText(t) ? c[f] || '' : clone(c[f] || []);
  return o;
}

function rowHTML(type, v, i) {
  const x = `<button class="er-x" data-ed="rm" title="移除">${icon('x')}</button>`;
  if (type === 'steps') {
    const lock = v.s === 'done';
    return `<div class="er${lock ? ' locked' : ''}" data-k="${v.k}"><i class="grip"${lock ? '' : ' title="拖动排序"'}>${icon(lock ? 'check' : 'grip')}</i><textarea rows="1"${lock ? ' readonly tabindex="-1"' : ''} placeholder="步骤">${esc(v.t)}</textarea>${lock ? '' : x}</div>`;
  }
  if (type === 'opts')
    return `<div class="er" data-k="${i}"><div class="two"><textarea rows="1" placeholder="选项">${esc(v.label)}</textarea><textarea rows="1" placeholder="说明">${esc(v.detail || '')}</textarea></div>${x}</div>`;
  return `<div class="er"><textarea rows="1" placeholder="方案">${esc(v)}</textarea>${x}</div>`;
}

const ADD_ZH = { steps: '步骤', opts: '选项', list: '方案' };

export function editHTML(c) {
  if (c.kind === 'note') return noteEditHTML(c);
  const [ik, label] = kindInfo(c),
    nw = c.id === 'new',
    v = board.edit.orig;
  const who =
    nw && c.kind === 'plan'
      ? board.agentIds
          .map(
            (a) => `<button class="to${c.lane === a ? ' on' : ''}" data-ed="who" data-v="${a}">${av(a, true)}</button>`,
          )
          .join('')
      : '';
  return (
    `<div class="card-hd">${kd(ik, label)}${who}</div>` +
    FORM[board.edit.kind || c.kind]
      .map(([f, lab, type]) =>
        isText(type)
          ? `<label class="ef">${lab && type !== 'line' ? `<span class="lbl">${icon(f)}${lab}</span>` : ''}<textarea rows="1" class="${type}" data-ef="${f}" placeholder="${type === 'line' ? lab : ''}">${esc(v[f])}</textarea></label>`
          : `<div class="ef${type === 'steps' && v[f].filter((s) => s.s === 'done').length > 4 ? ' hold' : ''}" data-el="${f}" data-type="${type}"><span class="lbl">${icon(f)}${lab}</span>${type === 'steps' && v[f].filter((s) => s.s === 'done').length > 4 ? `<button class="er-more" data-ed="held">${icon('check')}已完成 ${v[f].filter((s) => s.s === 'done').length} 步${icon('down')}</button>` : ''}${v[f].map((x, i) => rowHTML(type, x, i)).join('')}<button class="er-add" data-ed="add">${icon('plus')}${ADD_ZH[type]}</button></div>`,
      )
      .join('') +
    `<div class="ef-foot"><button class="btn icon" data-ed="cancel" title="取消 Esc">${icon('x')}</button><button class="btn on" data-ed="save" title="保存 ⌘↵">${icon(nw && c.kind === 'plan' ? 'up' : 'check')}${nw && c.kind === 'plan' ? '分配' : '保存'}</button></div>`
  );
}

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

function focusField(el, f) {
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

export function startEdit(id, field) {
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
  if (!c || !FORM[c.kind]) return;
  closePop();
  sayStale();
  if (id !== 'new') reveal(id);
  board.edit = {
    id,
    kind: c.kind,
    orig: formValues(c),
    ...(c.kind === 'note' ? { media: [...(c.media || [])], tone: c.tone || '', w: noteW(c) } : {}),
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

function readForm(el, c) {
  const out = {},
    val = (t) => t.value.trim();
  for (const [f, , type] of FORM[board.edit && board.edit.kind] || FORM[c.kind]) {
    // 改到一半，卡片可能被答掉、被开工，种类变了：照打开时的那张表收
    const box = el.querySelector(`[data-ef="${f}"],[data-el="${f}"]`);
    if (!box) continue;
    if (isText(type)) {
      out[f] = val(box);
      continue;
    }
    const rows = $$(`[data-el="${f}"] .er`, el);
    if (type === 'list') out[f] = rows.map((r) => val($('textarea', r))).filter(Boolean);
    if (type === 'steps') out[f] = rows.map((r) => ({ k: r.dataset.k, t: val($('textarea', r)) })).filter((s) => s.t);
    if (type === 'opts')
      out[f] = rows
        .map((r) => {
          const [a, b] = $$('textarea', r).map(val),
            o = r.dataset.k === '' ? null : board.edit.orig[f][+r.dataset.k];
          if (!a) return null;
          if (!o) return { label: a, detail: b };
          return o.label === a && (o.detail || '') === b
            ? o
            : { ...o, label: a, detail: b, ...(o.label === a ? {} : { decision: a, short: shortT(a, 12) }) };
        })
        .filter(Boolean);
  }
  return out;
}

const plainSteps = (a) => (a || []).map((s) => ({ k: s.k, t: s.t }));

function formPatch(vals, orig) {
  const p = {};
  for (const f in vals) if (!same(vals[f], f === 'steps' ? plainSteps(orig.steps) : orig[f])) p[f] = vals[f];
  return p;
}

const formOn = (el) => !!el && !!el.querySelector('[data-ef],[data-el]'); // 编辑框还没画出来，或者卡片已经不在画面上：没有可存的，别卡在这里

export function commitEdit() {
  if (!board.edit) return;
  const E = board.edit,
    { id, orig } = E,
    el = board.els[id],
    n = board.fresh,
    c = id === 'new' ? n && n.card : board.state.cards[id];
  const vals = formOn(el) && c ? readForm(el, c) : null;
  board.edit = null;
  board.fresh = null;
  scheduleRender();
  if (document.activeElement && el && el.contains(document.activeElement)) document.activeElement.blur();
  if (!vals) return;
  if (E.kind === 'note') {
    if (c.kind === 'note') finishNote(E, c, vals.text);
    return;
  }
  const main = vals.title;
  if (id === 'new') {
    if (main) placeNew(n, vals);
    return;
  }
  if (!main) {
    say('请填写标题');
    return;
  }
  const patch = formPatch(vals, orig);
  if (!Object.keys(patch).length) return;
  userEdit(id, patch);
  say('已保存', true);
}

/* Esc：没改就关；改过就问一句，再按一次才放弃 */
export function cancelEdit(force) {
  if (!board.edit) return;
  if (board.edit.kind === 'note' && !force) {
    commitEdit();
    return;
  } // 便签没有“放弃”：写了就留着，不要可以撤销
  const { id, orig, asked } = board.edit,
    el = board.els[id],
    c = id === 'new' ? board.fresh.card : board.state.cards[id];
  const dirty = formOn(el) && c && Object.keys(formPatch(readForm(el, c), orig)).length;
  if (dirty && !force && !asked) {
    board.edit.asked = true;
    $('.ef-foot', el).innerHTML =
      `<span class="ask">${icon('warn')}尚未保存</span><button class="btn" data-ed="drop">${icon('trash')}放弃</button><button class="btn on" data-ed="save">${icon('check')}保存</button>`;
    return;
  }
  board.edit = null;
  board.fresh = null;
  scheduleRender();
}

function addRow(list, after) {
  const type = list.dataset.type,
    tmp = document.createElement('div');
  tmp.innerHTML = rowHTML(
    type,
    type === 'steps' ? { k: uid('s'), t: '', s: 'todo' } : type === 'opts' ? { label: '', detail: '' } : '',
    '',
  );
  const row = tmp.firstChild;
  list.insertBefore(row, after ? after.nextSibling : $('.er-add', list));
  $$('textarea', row).forEach(autosize);
  sizeEdit();
  focusField(row);
}

export function editClick(b) {
  const row = b.closest('.er'),
    k = b.dataset.ed;
  if (k === 'save') commitEdit();
  if (k === 'cancel' || k === 'drop') cancelEdit(true);
  if (k === 'held') {
    b.closest('.ef').classList.remove('hold');
    b.remove();
    $$('textarea', board.els[board.edit.id]).forEach(autosize);
    sizeEdit();
  }
  if (k === 'rm') {
    row.remove();
    sizeEdit();
  }
  if (k === 'add') addRow(b.closest('[data-el]'));
  if (k === 'who' && board.fresh) {
    // 新任务换人做：卡片直接滑到那条线上
    board.fresh.card.lane = board.fresh.card.agent = b.dataset.v;
    board.fresh.pos = null;
    $$('[data-ed="who"]', board.els.new).forEach((x) => x.classList.toggle('on', x === b));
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
      else addRow(row.parentElement, row);
    } else if (t.classList.contains('line')) {
      e.preventDefault();
      commitEdit();
    }
  } else if (e.key === 'Backspace' && row && $$('textarea', row).every((x) => !x.value)) {
    e.preventDefault();
    const p = row.previousElementSibling;
    row.remove();
    sizeEdit();
    focusField(p && p.classList.contains('er') && !p.classList.contains('locked') ? p : board.els[board.edit.id]);
  }
}

/* 拖动步骤换顺序；做完的步骤锁在最前面 */
export function gripDown(e, grip) {
  const row = grip.closest('.er'),
    list = row.parentElement;
  if (row.classList.contains('locked')) return;
  e.preventDefault();
  row.classList.add('moving');
  const mv = (ev) => {
    for (const r of $$('.er:not(.locked)', list)) {
      if (r === row) continue;
      const b = r.getBoundingClientRect(),
        mid = b.top + b.height / 2,
        below = row.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (below && ev.clientY > mid) {
        list.insertBefore(row, r.nextSibling);
      } else if (!below && ev.clientY < mid) {
        list.insertBefore(row, r);
        break;
      }
    }
  };
  const up = () => {
    row.classList.remove('moving');
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}
