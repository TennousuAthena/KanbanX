import { removeCard, userEdit } from '../../core/actions.ts';
import { board, live } from '../../core/context.ts';
import { emit, snapshot } from '../../core/log.ts';
import { CK, N_TONES, ckLines, isPic, noteNames, notePics, toneCls } from '../../core/notes.ts';
import { noteW } from '../../core/sizes.ts';
import { did } from '../../core/undo.ts';
import { clamp, same, uid } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { $, $$, vpRect } from '../dom.ts';
import { commitEdit, sizeEdit } from '../edit/form.ts';
import { NOTE_PH, mediaHTML } from './note.ts';
import { pickMedia } from './place.ts';
import { ui } from '../state.ts';
import { applyCam } from '../wall/camera.ts';

/* 写长了，便签下沿和工具条跑到屏幕外：镜头跟着往上让一点。字太多时在框里滚，工具条始终够得着 */
export function seeEdit() {
  const id = board.edit && board.edit.kind === 'note' && board.edit.id,
    el = id && board.els[id],
    tb = el && $('.np-tb', el),
    v = id && (board.vis[id] || board.pos[id]);
  if (!tb || !v) return;
  const r = vpRect(),
    cam = ui.camAnim && !ui.camAnim.wall ? ui.camAnim.t : CAM,
    z = cam.z,
    top = cam.y + v.y * z,
    low = top + (el.offsetHeight + 11) * z + tb.offsetHeight - (r.height - (NARROW() ? 74 : 86)),
    up = Math.min(low, top - 16);
  if (up > 0) {
    cam.y -= up;
    if (cam === CAM) applyCam(true);
  }
  const x = cam.x + v.x * z;
  tb.style.left = ((clamp(x, 8, Math.max(8, r.width - tb.offsetWidth - 8)) - x) / z).toFixed(1) + 'px';
}

const NARROW = () => vpRect().width < 640;

export const noteTall = () => Math.max(230, Math.round((vpRect().height - 210) / Math.max(CAM.z, 0.85))) + 'px';

/* 正写着，图多了或少了：没定过宽度的，跟着图换宽度，写完就不用再变 */
export function refitEdit() {
  const c = board.edit.id === 'new' ? board.fresh.card : board.state.cards[board.edit.id];
  if (c && c.free && !c.w && board.edit.media.some(isPic)) {
    board.edit.w = noteW({ ...c, id: '', text: 'x', media: board.edit.media });
    board.needSync = true;
  }
}

/* 附件或颜色变了，只换那一块，正在写的字和光标不动 */
export function paintNoteEdit() {
  const el = board.edit && board.els[board.edit.id],
    c = board.edit && (board.edit.id === 'new' ? board.fresh && board.fresh.card : board.state.cards[board.edit.id]);
  if (!el || !c || !$('.np.ed', el)) return;
  $('.np-med', el).innerHTML = mediaHTML(c, board.edit.media, true);
  $('.np', el).className = 'np ed' + toneCls(board.edit.tone);
  $('textarea', el).placeholder = board.edit.media.length ? '添加说明，支持 Markdown' : NOTE_PH;
  $$('.np-tn button', el).forEach((b) => b.classList.toggle('on', b.dataset.v === (board.edit.tone || '')));
  sizeEdit();
  seeEdit();
}

export const NED = {
  pick: () => pickMedia({ id: board.edit.id }),
  todo: () => {
    const t = $('textarea', board.els[board.edit.id]);
    t.focus({ preventScroll: true });
    listLines(t);
  },
  tone: (b) => {
    board.edit.tone = b.dataset.v;
    paintNoteEdit();
  },
};

export function finishNote(E, c, text) {
  const A = E.media,
    tone = E.tone || null,
    empty = !text && !A.length,
    nm = noteNames(text, A);
  if (E.id === 'new') {
    if (empty) return;
    const { v, hist, title, ...base } = c,
      id = uid('u'),
      card = {
        ...base,
        id,
        text,
        ...nm,
        ...(A.length ? { media: A } : {}),
        ...(tone ? { tone } : {}),
        edited: { at: Date.now(), fields: ['new'] },
      };
    if (card.free && !notePics(card).length && noteW({ ...card }) !== E.w) card.w = E.w; // 刚才写的时候多宽，存下来还是多宽；有图的听图的
    for (const m of [board.els, board.vis, board.heights, board.natural, board.pos])
      if (m.new) {
        m[id] = m.new;
        delete m.new;
      }
    if (board.els[id]) board.els[id].dataset.id = id; // 接着用写字的那张，不再冒一次
    emit({ type: 'place', by: 'user', card, pos: null });
    let snap = null;
    E.done = id;
    board.sel = id;
    did(
      '新建便签',
      () => {
        snap = snapshot(id);
        emit({ type: 'remove', by: 'user', id });
      },
      () => emit({ type: 'restore', by: 'user', ...snap }),
    );
    return;
  }
  E.done = E.id;
  if (empty) {
    removeCard(E.id);
    return;
  }
  const p = {};
  if (text !== (c.text || '').trim()) p.text = text;
  if (!same(A, c.media || [])) p.media = A;
  if (tone !== (c.tone || null)) p.tone = tone;
  if (!Object.keys(p).length) return;
  if ((c.title || '') !== nm.title) p.title = nm.title;
  if ('text' in p || 'media' in p) p.short = nm.short;
  if (c.free && !c.w && !A.some(isPic) && noteW({ ...c, ...p, id: '' }) !== E.w) p.w = E.w;
  userEdit(E.id, p, 'text' in p ? '修改便签' : 'media' in p ? '修改附件' : '更改颜色');
}

export function noteTone(id, tone) {
  const t = N_TONES.some((x) => x[0] === tone) ? tone : '';
  if (board.edit && board.edit.id === id) {
    board.edit.tone = t;
    paintNoteEdit();
    return;
  }
  const c = board.state.cards[id];
  if (!c || c.kind !== 'note' || !live() || (c.tone || '') === t) return;
  userEdit(id, { tone: t || null }, '更改颜色');
}

export function noteCheck(id, n) {
  const c = board.state.cards[id];
  if (!c || !live()) return;
  const { L, at } = ckLines(c.text),
    i = at[n];
  if (i === undefined) return;
  let on;
  L[i] = L[i].replace(CK, (_, a, x, z) => {
    on = x === ' ';
    return a + (on ? 'x' : ' ') + z;
  });
  userEdit(id, { text: L.join('\n') }, on ? '勾选清单' : '取消勾选');
}

/* ---------- 写字时的几个快捷键 ---------- */
export const typeIn = (t, s) => {
  if (
    s
      ? !document.execCommand('insertText', false, s)
      : t.selectionStart < t.selectionEnd && !document.execCommand('delete')
  ) {
    t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end');
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
}; // 走系统的输入，⌘Z 才退得回去

function wrapSel(t, q) {
  const { value: v, selectionStart: a, selectionEnd: b } = t,
    n = q.length,
    s = v.slice(a, b),
    out = v.slice(a - n, a) === q && v.slice(b, b + n) === q && !(q === '*' && v[a - 2] === '*' && v[a - 3] !== '*');
  if (out) {
    t.setSelectionRange(a - n, b + n);
    typeIn(t, s);
    t.setSelectionRange(a - n, b - n);
    return;
  }
  if (!s && v.slice(b, b + n) === q && v.slice(v.lastIndexOf('\n', a - 1) + 1, a).split(q).length % 2 === 0) {
    t.setSelectionRange(b + n, b + n);
    return;
  } // 光标就在收尾的记号前面：跳出去，接着写普通字
  if (s.length > 2 * n && s.startsWith(q) && s.endsWith(q) && !(q === '*' && s[1] === '*' && s[2] !== '*')) {
    typeIn(t, s.slice(n, -n));
    t.setSelectionRange(a, b - 2 * n);
    return;
  }
  typeIn(t, q + s + q);
  t.setSelectionRange(a + n, b + n);
}

const LI = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;

const lineAt = (t) => {
  const a = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1,
    z = t.value.indexOf('\n', t.selectionEnd);
  return [a, z < 0 ? t.value.length : z];
};

/* 选中的几行变成清单；已经都是清单就变回普通文字 */
function listLines(t) {
  const [a, z] = lineAt(t),
    L = t.value.slice(a, z).split('\n'),
    all = L.every((l) => !l.trim() || CK.test(l + 'x')),
    to = L.map((l) =>
      all
        ? l.replace(LI, '$1')
        : !l.trim() && L.length > 1
          ? l
          : CK.test(l + 'x')
            ? l
            : l.replace(LI, '$1').replace(/^(\s*)/, '$1- [ ] '),
    ).join('\n');
  t.setSelectionRange(a, z);
  typeIn(t, to);
  t.setSelectionRange(a + to.length, a + to.length);
}

export function noteKey(e) {
  const t = e.target,
    mod = e.metaKey || e.ctrlKey,
    k = e.key.toLowerCase(),
    hit = (f) => {
      e.preventDefault();
      f();
      return true;
    };
  if (k === 'escape') {
    e.stopPropagation();
    return hit(commitEdit);
  } // 写下的字留着；不想要就 ⌘Z
  if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i')) return hit(() => wrapSel(t, k === 'b' ? '**' : '*'));
  if (k === 'tab') {
    const [a] = lineAt(t),
      l = t.value.slice(a),
      p = t.selectionStart;
    if (!LI.test(l)) return false;
    return hit(() => {
      if (e.shiftKey) {
        const n = l.match(/^ {0,2}/)[0].length;
        if (!n) return;
        t.setSelectionRange(a, a + n);
        typeIn(t, '');
        t.setSelectionRange(p - n, p - n);
      } else {
        t.setSelectionRange(a, a);
        typeIn(t, '  ');
        t.setSelectionRange(p + 2, p + 2);
      }
    });
  }
  if (k === 'enter' && !mod && !e.shiftKey && t.selectionStart === t.selectionEnd) {
    const [a] = lineAt(t),
      p = t.selectionStart,
      l = t.value.slice(a, p),
      m = l.match(LI),
      q = !m && l.match(/^(\s*>\s?)+/);
    if (!m && !q) return false;
    const head = m ? m[0] : q[0];
    if (l.trim() === head.trim())
      return hit(() => {
        t.setSelectionRange(a, p);
        typeIn(t, '');
      }); // 空着的一项再回车：列表到此为止
    if (p < a + head.length) return false;
    return hit(() => typeIn(t, '\n' + (m ? m[1] + (m[2] || +m[3] + 1 + m[4]) + m[5] + (m[6] ? '[ ] ' : '') : head)));
  }
  return false;
}

export function bindNoteTyping() {
  /* 行首打“[] ”就是一条待办 */
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!board.edit || board.edit.kind !== 'note' || t.tagName !== 'TEXTAREA' || !t.closest('.np')) return;
    const p = t.selectionStart,
      [a] = lineAt(t);
    if (e.data === ' ' && /^\s*\[ ?\] $/.test(t.value.slice(a, p))) {
      t.setSelectionRange(a, p);
      typeIn(t, '- [ ] ');
      return;
    }
    requestAnimationFrame(seeEdit);
  });
  /* 字多到框里要滚的时候，滚轮先归它；滚到头了再动白板 */
  addEventListener(
    'wheel',
    (e) => {
      const t = !ui.viewer && !e.ctrlKey && !e.metaKey && e.target.closest && e.target.closest('.np.ed textarea');
      if (
        t &&
        t.scrollHeight > t.clientHeight + 2 &&
        (e.deltaY < 0 ? t.scrollTop > 0 : t.scrollTop + t.clientHeight < t.scrollHeight - 1)
      )
        e.stopImmediatePropagation();
    },
    { capture: true, passive: true },
  );
}
