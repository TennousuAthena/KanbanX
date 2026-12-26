import { app, board, live } from '../../core/context.ts';
import { emit, snapshot } from '../../core/log.ts';
import { mdPlain } from '../../core/md.ts';
import { N_TONES } from '../../core/notes.ts';
import { did } from '../../core/undo.ts';
import { shortT, uid } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { $, vp, vpRect } from '../dom.ts';
import { newCard } from '../edit/new.ts';
import { addMedia } from './add.ts';
import { noteTone } from './edit.ts';
import { flushNudge, gripAuto, gripEnd, gripMove, gripStart, offerDo, offerWait, readerAt, tenth } from './free.ts';
import { closePop, worldOf } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { HOSTED } from '../store/store.ts';
import { tipHide } from '../ui/tips.ts';
import { say } from '../ui/toast.ts';

/* ---------- 新建：右键、按 N、从左边拖出来 ---------- */
/* pt 是看板坐标，不给就在视野中间。带了文字就直接贴上，不带就打开来写 */
export function newNoteAt(pt, text) {
  if (!live() || app.mode === 'wall') return null;
  if (!text) {
    newCard('note', pt || {});
    return null;
  }
  const id = uid('u'),
    r = vpRect(),
    x = tenth((pt ? pt.x : (r.width / 2 - CAM.x) / CAM.z) - 113),
    y = tenth((pt ? pt.y : (r.height * 0.42 - CAM.y) / CAM.z) - 30);
  let snap = null;
  emit({
    type: 'place',
    by: 'user',
    card: {
      id,
      kind: 'note',
      free: true,
      x,
      y,
      z: Date.now(),
      text,
      short: shortT(mdPlain(text), 12),
      agent: readerAt(x + 113, y + 30),
      edited: { at: Date.now(), fields: ['new'] },
    },
  });
  did(
    '新建便签',
    () => {
      snap = snapshot(id);
      emit({ type: 'remove', by: 'user', id });
    },
    () => emit({ type: 'restore', by: 'user', ...snap }),
  );
  board.sel = id;
  say('已添加', true);
  return id;
}

export const noteSpot = () =>
  ui.pointer && app.mode === 'board' ? { x: (ui.pointer.x - CAM.x) / CAM.z, y: (ui.pointer.y - CAM.y) / CAM.z } : null;

/* 选文件。o 是 { id } 加进这张，或 { x, y } 在那里新建 */
export function pickMedia(o) {
  const i = document.createElement('input');
  i.type = 'file';
  i.multiple = true;
  i.onchange = () => {
    if (i.files.length) addMedia([...i.files], o);
  };
  i.click();
}

/* 菜单里的“粘贴”。网页自己读剪贴板要先得到允许；读不到就请用户按 ⌘V，那条路一直通 */
export async function pasteAt(pt) {
  const files = [];
  let text = '';
  try {
    if (HOSTED) {
      const p = await claude.use('paste');
      if (!p) throw 0;
      const r = await p.read();
      if (r.image) files.push(new File([r.image], '粘贴的图片.png', { type: r.image.type || 'image/png' }));
      else text = r.text || '';
    } else
      for (const it of await navigator.clipboard.read()) {
        const m = it.types.find((t) => t.startsWith('image/'));
        if (m) files.push(new File([await it.getType(m)], '粘贴的图片.' + m.slice(6).replace(/\+.*/, ''), { type: m }));
        else if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
      }
  } catch (e) {
    say(
      e && e.code === 'empty'
        ? '剪贴板为空'
        : `无法读取剪贴板，请使用 ${/Mac|iP/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'} 粘贴`,
    );
    return;
  }
  if (files.length) addMedia(files, { x: pt.x, y: pt.y });
  else if (text.trim()) newNoteAt(pt, text.trim());
  else say('剪贴板为空');
}

/* 左边的“便签”按住拖出来：手里先拿着一张空的，放下就在那里写 */
export function bindFree() {
  const b = $('#palette [data-new=note]'),
    g = $('#nrz'),
    s = $('#nsg');
  let last1 = 0;
  b.addEventListener('pointerdown', (e) => {
    if (e.button || !live()) return;
    const sx = e.clientX,
      sy = e.clientY,
      id = e.pointerId;
    let el = null;
    const mv = (ev) => {
      if (!el) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        tipHide();
        closePop();
        el = document.createElement('i');
        el.className = 'nt-ghost';
        el.style.cssText = `width:${226 * CAM.z}px;height:${92 * CAM.z}px;border-radius:${13 * CAM.z}px`;
        document.body.append(el);
        $('#app').classList.add('moving');
      }
      el.style.transform = `translate(${ev.clientX - 113 * CAM.z}px,${ev.clientY - 30 * CAM.z}px)`;
    };
    const up = (ev) => {
      b.removeEventListener('pointermove', mv);
      b.removeEventListener('pointerup', up);
      b.removeEventListener('pointercancel', up);
      removeEventListener('keydown', esc1, true);
      if (!el) return;
      el.remove();
      last1 = performance.now();
      $('#app').classList.remove('moving');
      const t = document.elementFromPoint(ev.clientX, ev.clientY);
      if (
        ev.type === 'pointerup' &&
        t &&
        t.closest('#viewport') &&
        !t.closest('#palette, #zoombar, #timeline, #minimap')
      )
        newNoteAt(worldOf(ev.clientX, ev.clientY));
    };
    const esc1 = (ev) => {
      if (ev.key === 'Escape' && el) {
        ev.preventDefault();
        ev.stopPropagation();
        up({ type: 'cancel', clientX: 0, clientY: 0 });
      }
    };
    b.setPointerCapture(id);
    b.addEventListener('pointermove', mv);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    addEventListener('keydown', esc1, true);
  });
  b.addEventListener(
    'click',
    (e) => {
      if (performance.now() - last1 < 400) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  ); // 刚拖完，松手那一下不算点击
  g.addEventListener('pointerdown', gripStart);
  g.addEventListener('pointermove', gripMove);
  g.addEventListener('pointerup', () => gripEnd(true));
  g.addEventListener('pointercancel', () => gripEnd(false));
  g.addEventListener('dblclick', gripAuto);
  addEventListener(
    'pointerdown',
    () => {
      ui.dragged = false;
    },
    true,
  );
  addEventListener(
    'click',
    (e) => {
      if (ui.dragged && e.detail && e.target.closest && e.target.closest('#viewport')) {
        e.stopPropagation();
        e.preventDefault();
      }
      ui.dragged = false;
    },
    true,
  ); // 键盘按出来的 detail 是 0，照常放行
  vp().addEventListener('dragstart', (e) => e.preventDefault()); // 图片和链接自带的那种拖动会把指针抢走
  addEventListener('pagehide', flushNudge, true);
  s.addEventListener('click', offerDo);
  s.addEventListener('pointerenter', () => offerWait(0));
  s.addEventListener('pointerleave', () => offerWait(1800));
}

/* ---------- 颜色 ---------- */
export const tonesHTML = (c) =>
  `<div class="nt-tones">${N_TONES.map(([k, t]) => `<button data-ntone="${k}" class="${(c.tone || '') === k ? 'on' : ''}" title="${t}" aria-label="${t}"></button>`).join('')}</div>`;

export const toneTo = (id, k) => {
  if (board.state.cards[id]) noteTone(id, k || '');
};
