import DropHint from './DropHint.svelte';
import { userEdit } from '../../core/actions.ts';
import { app, board, live } from '../../core/context.ts';
import { clamp, shortT } from '../../core/util.ts';
import { $, $$ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { worldOf } from '../popover/pop.ts';
import { cardAt } from '../popover/toolbar.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { addMedia, stickNew } from './add.ts';
import { noteCopy, notePaste } from './clipboard.ts';
import { NED, noteCheck, paintNoteEdit, refitEdit, typeIn } from './edit.ts';
import { openNoteFile, playAudio, playVideo, saveMedia } from './play.ts';
import { openMedia } from './viewer.ts';

const hasFiles = (e) => {
  const T = e.dataTransfer ? [...e.dataTransfer.types] : [];
  return (
    T.includes('Files') ||
    (T.includes('text/uri-list') && !(e.target.closest && e.target.closest('input,textarea,[contenteditable=true]')))
  );
}; // 文件，或者从别的网页拖来的链接

function dropAt(e): Record<string, any> | null {
  if (!app.started || ui.viewer || !$('#intro').hidden) return null;
  const el = document.elementFromPoint(e.clientX, e.clientY),
    v = el && el.closest('#viewport');
  if (!v || ui.help || ui.lens) return null;
  if (app.mode !== 'board') return { no: '请先打开一块看板' };
  if (!live()) return { no: '回放期间无法编辑' };
  if (el.closest('#zoombar, #timeline, #minimap, #palette, #away')) return null;
  const id = cardAt(e.clientX, e.clientY),
    c = id && (id === 'new' ? board.fresh && board.fresh.card : board.state.cards[id]);
  return c && c.kind === 'note' ? { id, t: '添加到此便签' } : { ...worldOf(e.clientX, e.clientY), t: '放置于此' };
}

function dropHint(a, e?) {
  let h = $('#npd');
  if (!a) {
    if (h) h.hidden = true;
    $$('.np-in').forEach((x) => x.classList.remove('np-in'));
    return;
  }
  if (!h) {
    h = document.createElement('div');
    h.id = 'npd';
    document.body.append(h);
  }
  h.hidden = false;
  const n = e.dataTransfer.items ? e.dataTransfer.items.length : 0;
  show(h, DropHint, { ic: a.no ? 'info' : a.id ? 'note' : 'Image', t: a.no || a.t, n: a.no ? 0 : n });
  h.className = a.no ? 'no' : a.id ? 'in' : 'new';
  h.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  const on = a.id && board.els[a.id];
  $$('.np-in').forEach((x) => {
    if (x !== on) x.classList.remove('np-in');
  });
  if (on) on.classList.add('np-in');
}

export function bindNoteDrop() {
  for (const k of ['dragenter', 'dragover'] as const)
    addEventListener(
      k,
      (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        const a = dropAt(e);
        e.dataTransfer.dropEffect = a && !a.no ? 'copy' : 'none';
        dropHint(a, e);
        clearTimeout(ui.dropTimer);
        ui.dropTimer = setTimeout(() => dropHint(null), 400);
      },
      true,
    ); // 网页任何地方都接住，不然浏览器会离开这一页去打开那个文件
  addEventListener(
    'drop',
    (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(ui.dropTimer);
      const a = dropAt(e);
      dropHint(null);
      if (!a) return;
      if (a.no) {
        say(a.no);
        return;
      }
      const it = [...(e.dataTransfer.items || [])],
        F = [...e.dataTransfer.files];
      if (board.edit && a.id !== board.edit.id) commitEdit();
      if (!F.length) {
        dropLink(e.dataTransfer, a);
        return;
      }
      const dir = it
        .filter((x) => x.kind === 'file')
        .map((x) => {
          try {
            const y = x.webkitGetAsEntry();
            return !!y && y.isDirectory;
          } catch (z) {
            return false;
          }
        });
      window.focus();
      addMedia(
        F.map((f, i) => (dir[i] ? { folder: 1, name: f.name } : f)),
        a.id ? { id: a.id } : { x: a.x, y: a.y },
      );
    },
    true,
  );
}

function dropLink(dt, a) {
  const u = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => /^https?:/i.test(l));
  if (!u) return;
  const x = new DOMParser().parseFromString(dt.getData('text/html') || '', 'text/html').querySelector('a'),
    t = x ? x.textContent.replace(/[[\]\s]+/g, ' ').trim() : '',
    s = t && t !== u && !/[()]/.test(u) ? `[${shortT(t, 60)}](${u})` : u;
  if (board.edit && a.id === board.edit.id) {
    const f = $('textarea', board.els[a.id]);
    f.focus({ preventScroll: true });
    typeIn(f, s);
  } else if (a.id)
    userEdit(
      a.id,
      { text: [(board.state.cards[a.id].text || '').trimEnd(), s].filter(Boolean).join('\n'), title: '' },
      '添加链接',
    );
  else stickNew({ text: s }, a, '添加链接');
}

export function bindNoteClipboard() {
  addEventListener('paste', notePaste);
  for (const k of ['copy', 'cut']) addEventListener(k, noteCopy);
}

/* ---------- 点：勾清单、放视频音频、看大图、开文件 ---------- */
export const mediaIn = (id, mid) => {
  const c = board.view.cards[id];
  return ((board.edit && board.edit.id === id && board.edit.media) || (c && c.media) || []).find((m) => m.id === mid);
};

export function bindNoteClicks() {
  addEventListener(
    'pointerdown',
    (e) => {
      ui.downAt = { x: e.clientX, y: e.clientY };
    },
    true,
  );
  document.addEventListener('mousedown', (e) => {
    if ((e.target as any).closest && (e.target as any).closest('.np-tb,.np-x')) e.preventDefault();
  }); // 点工具时光标还留在字里
  document.addEventListener('click', (e) => {
    const q = (s) => ((e.target as any).closest ? (e.target as any).closest(s) : null),
      go = (f) => {
        e.stopImmediatePropagation();
        f();
      };
    let b;
    if ((e.target as any).closest && !q('.np,.np-tb,.np-s,.np-dt,#pane-file')) return;
    if ((b = q('[data-ned]')) && board.edit && board.edit.kind === 'note') return go(() => NED[b.dataset.ned](b));
    if ((b = q('[data-nrm]')) && board.edit && board.edit.kind === 'note')
      return go(() => {
        board.edit.media = board.edit.media.filter((m) => m.id !== b.dataset.nrm);
        refitEdit();
        paintNoteEdit();
      });
    if ((b = q('[data-ck]'))) return go(() => noteCheck(b.dataset.id, +b.dataset.ck));
    if ((b = q('[data-nz]'))) return go(() => openMedia(b.dataset.id, b.dataset.nz));
    if ((b = q('[data-nv]')))
      return go(() => (b.closest('.np-dt') ? openMedia : playVideo)(b.dataset.id, b.dataset.nv));
    if ((b = q('[data-na]'))) return go(() => playAudio(b.dataset.id, b.dataset.na));
    if ((b = q('[data-nseek]')))
      return go(() => {
        const r = b.getBoundingClientRect();
        playAudio(b.dataset.id, b.dataset.nseek, clamp((e.clientX - r.left) / r.width, 0, 1));
      });
    if ((b = q('[data-ndl]'))) return go(() => saveMedia(mediaIn(b.dataset.id, b.dataset.ndl)));
    if (
      (b = q('[data-nf]')) &&
      !(ui.downAt && e.detail && Math.hypot(e.clientX - ui.downAt.x, e.clientY - ui.downAt.y) > 5)
    )
      return go(() => openNoteFile(b.dataset.id, b.dataset.nf));
    if (q('[data-vslot]')) e.stopImmediatePropagation();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as any).matches && (e.target as any).matches('.np-f[data-nf]')) {
      e.preventDefault();
      e.stopPropagation();
      openNoteFile((e.target as any).dataset.id, (e.target as any).dataset.nf);
    }
  });
}
