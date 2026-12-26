import { app, board, live } from '../../core/context.ts';
import { bIcon, pIcon } from '../../core/icons.ts';
import { emit } from '../../core/log.ts';
import { did } from '../../core/undo.ts';
import { wDid } from '../actions/undo.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { $, $$ } from '../dom.ts';
import { saveIndex } from '../main/boot.ts';
import { pickLook } from '../mates/look.ts';
import { pickIcon } from '../popover/icon.ts';
import { dropHTML } from '../ui/patch.ts';
import { renderCrumb } from './crumb.ts';
import { PDOM } from './wall.ts';

/* ---------- 工作线改名 ---------- */
export function renameLane(k) {
  const f = board.frameEls[k],
    el = f && $('[data-lt]', f.hd);
  if (!el || f.renaming || !live() || app.inBack || app.mode === 'wall') return;
  const old = board.state.meta[k].title;
  f.renaming = true;
  el.contentEditable = 'true';
  el.focus({ preventScroll: true });
  getSelection().selectAllChildren(el);
  const end = (ok) => {
    if (!f.renaming) return;
    f.renaming = false;
    dropHTML(f.hd);
    el.contentEditable = 'false';
    const v = el.textContent.trim().slice(0, 16);
    if (ok && v && v !== old) {
      const go = (x) => emit({ type: 'lane', by: 'user', lane: k, patch: { title: x } });
      go(v);
      did(
        '重命名',
        () => go(old),
        () => go(v),
      );
    }
    scheduleRender();
  };
  el.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      end(true);
    }
    if (e.key === 'Escape') end(false);
  };
  el.onblur = () => end(true);
}

/* ---------- 改名：双击名字，或者点铅笔 ---------- */
function inlineRename(el, old, set) {
  if (!el || el.isContentEditable) return;
  el.contentEditable = 'true';
  el.textContent = old;
  el.focus({ preventScroll: true });
  getSelection().selectAllChildren(el);
  const end = (ok) => {
    if (!el.isContentEditable) return;
    el.onkeydown = el.onblur = null;
    el.contentEditable = 'false';
    const v = el.textContent.trim().slice(0, 14);
    el.textContent = ok && v ? v : old;
    set(ok && v ? v : old);
  };
  el.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      end(true);
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      end(false);
    }
  };
  el.onblur = () => end(true);
}

export const redrawNames = () => {
  for (const e of [...$$('.sheet-hd'), ...$$('.plabel'), $('#cr-in')]) e._h = '';
  app.wallDirty = true;
  app.wallAt = 0;
  renderCrumb();
  saveIndex();
};

function named(o, v, label) {
  const old = o.name,
    go = (x) => {
      o.name = x;
      redrawNames();
    };
  if (v === old) {
    go(old);
    return;
  }
  go(v);
  wDid(
    label,
    () => go(old),
    () => go(v),
  );
}

export const renameBoard = (b, el) =>
  inlineRename(el || (app.mode === 'board' && b === board ? $('[data-crb]') : $('.sheet-nm', b.dom.hd)), b.name, (v) =>
    named(b, v, '重命名'),
  );

/* 换图标：b: 看板，p: 项目；a: agent 换的是形象 */
export function pickFor(key, pt) {
  const id = key.slice(2),
    o = key[0] === 'b' ? app.boards[id] : app.projects.find((p) => p.id === id);
  if (key[0] === 'a') {
    pickLook(pt, id);
    return;
  }
  const was = o.icon,
    go = (v) => {
      o.icon = v;
      redrawNames();
    };
  pickIcon(pt, key[0] === 'b' ? bIcon(o) : pIcon(o), (v) => {
    go(v);
    wDid(
      '更换图标',
      () => go(was),
      () => go(v),
    );
  });
}

export const renameProj = (p, el) =>
  inlineRename(el || $('[data-nm]', PDOM[p.id]), p.name, (v) => named(p, v, '重命名'));
